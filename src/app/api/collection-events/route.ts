import { type NextRequest, NextResponse } from "next/server";

import { subscribeToCollectionItems } from "@/core/collect/collectionEvents.server";
import { requireOwner } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth instanceof NextResponse) return auth;

  const encoder = new TextEncoder();
  let cleanup: (close?: boolean) => void;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      if (req.signal.aborted) {
        controller.close();
        return;
      }

      let closed = false;
      let heartbeat: ReturnType<typeof setInterval> | undefined;

      cleanup = (close = true) => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        clearTimeout(maxAge);
        unsubscribe();
        req.signal.removeEventListener("abort", onAbort);
        if (close) controller.close();
      };
      const onAbort = () => cleanup();

      const send = (event: string, data = "") => {
        if (closed) return;
        // A stalled connection can catch up by reconnecting and rereading.
        if ((controller.desiredSize ?? 0) <= -32) {
          cleanup();
          return;
        }
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${data}\n\n`),
        );
      };
      controller.enqueue(encoder.encode("retry: 3000\n\n"));
      const unsubscribe = subscribeToCollectionItems({
        userId: auth.user.id,
        changed: (data) => send("item", data),
        ready: () => {
          send("ready");
          heartbeat = setInterval(() => send("heartbeat"), 15_000);
        },
        disconnected: cleanup,
      });
      // Reauthorize periodically, including if this session expires.
      const expiresIn = new Date(auth.expires).getTime() - Date.now();
      const maxAge = setTimeout(
        cleanup,
        Number.isFinite(expiresIn)
          ? Math.max(0, Math.min(30 * 60_000, expiresIn))
          : 30 * 60_000,
      );
      req.signal.addEventListener("abort", onAbort, { once: true });
    },
    cancel() {
      cleanup?.(false);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "private, no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
