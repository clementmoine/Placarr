import { EventEmitter } from "node:events";
import { NextRequest, NextResponse } from "next/server";
import { expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  authorize: vi.fn(),
  clients: [] as EventEmitter[],
}));

vi.mock("@/lib/auth", () => ({ requireOwner: h.authorize }));
vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));
vi.mock("pg", async () => {
  const { EventEmitter } = await import("node:events");
  return {
    Client: class extends EventEmitter {
      constructor() {
        super();
        h.clients.push(this);
      }
      connect = vi.fn().mockResolvedValue(undefined);
      query = vi.fn().mockResolvedValue(undefined);
      end = vi.fn().mockResolvedValue(undefined);
    },
  };
});

import { GET } from "./route";

it("requires an owner and streams only their changes on a shared database listener", async () => {
  const request = () =>
    new NextRequest("http://localhost/api/collection-events");
  h.authorize.mockResolvedValueOnce(new NextResponse(null, { status: 401 }));
  expect((await GET(request())).status).toBe(401);
  expect(h.clients).toHaveLength(0);

  const expires = new Date(Date.now() + 60_000).toISOString();
  h.authorize
    .mockResolvedValueOnce({ user: { id: "owner-a" }, expires })
    .mockResolvedValueOnce({ user: { id: "owner-b" }, expires });

  const first = await GET(request());
  const second = await GET(request());
  const a = first.body!.getReader();
  const b = second.body!.getReader();
  const decoder = new TextDecoder();
  const read = async (reader: typeof a) =>
    decoder.decode((await reader.read()).value);
  try {
    expect(first.headers.get("content-type")).toContain("text/event-stream");
    expect(await read(a)).toContain("retry:");
    expect(await read(b)).toContain("retry:");
    expect(await read(a)).toContain("event: ready");
    expect(await read(b)).toContain("event: ready");
    expect(h.clients).toHaveLength(1);

    const change = (userId: string, itemId: string) => ({
      channel: "placarr_collection_items",
      payload: JSON.stringify({
        userId,
        itemId,
        shelfId: "shelf",
        itemSlug: null,
        shelfSlug: null,
      }),
    });
    h.clients[0].emit("notification", change("owner-a", "item-a"));
    h.clients[0].emit("notification", change("owner-b", "item-b"));
    expect(await read(a)).toBe(
      'event: item\ndata: {"itemId":"item-a","shelfId":"shelf","itemSlug":null,"shelfSlug":null}\n\n',
    );
    expect(await read(b)).toContain('"itemId":"item-b"');

    h.clients[0].emit("end");
    expect((await a.read()).done).toBe(true);
    expect((await b.read()).done).toBe(true);
  } finally {
    await Promise.all([a.cancel(), b.cancel()]);
  }
});
