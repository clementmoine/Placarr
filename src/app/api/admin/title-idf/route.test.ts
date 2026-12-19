import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const h = vi.hoisted(() => ({
  authReturn: { user: { id: "admin-1", role: "admin" } } as unknown,
  findFirst: vi.fn(),
  enqueue: vi.fn(),
  summary: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requireAdmin: vi.fn(async () => h.authReturn),
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { backgroundWorkJob: { findFirst: h.findFirst } },
}));
vi.mock("@/core/collect/jobs/workQueue", () => ({
  BACKGROUND_WORK_KIND: { titleIdfRebuild: "titleIdfRebuild" },
  BACKGROUND_WORK_STATUS: { pending: "pending", running: "running" },
  enqueueBackgroundWorkJob: h.enqueue,
}));
vi.mock("@/core/enrich/titles/tokenCorpusRebuild", () => ({
  readTokenCorpusIndexSummary: h.summary,
}));

import { GET, POST } from "./route";

describe("/api/admin/title-idf", () => {
  beforeEach(() => {
    h.authReturn = { user: { id: "admin-1", role: "admin" } } as unknown;
    h.findFirst.mockReset();
    h.enqueue.mockReset();
    h.summary.mockReset();
  });

  it("refuse sans admin", async () => {
    h.authReturn = NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 },
    );
    expect((await GET()).status).toBe(401);
    expect((await POST()).status).toBe(401);
    expect(h.enqueue).not.toHaveBeenCalled();
  });

  it("décrit l'index en place et le job en cours", async () => {
    h.summary.mockReturnValue({
      builtAt: "2026-12-19T10:00:00.000Z",
      docCount: 12,
      tokenCount: 40,
    });
    h.findFirst.mockResolvedValue({ id: "job-1", status: "running" });
    const body = await (await GET()).json();
    expect(body).toEqual({
      index: {
        builtAt: "2026-12-19T10:00:00.000Z",
        docCount: 12,
        tokenCount: 40,
      },
      job: { id: "job-1", status: "running" },
    });
  });

  it("met un seul job en file", async () => {
    h.enqueue.mockResolvedValue({ id: "job-2", status: "pending" });
    const res = await POST();
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({
      job: { id: "job-2", status: "pending" },
    });
    expect(h.enqueue).toHaveBeenCalledWith({
      kind: "titleIdfRebuild",
      payload: {},
      userId: "admin-1",
      replaceOpenForKind: true,
    });
  });
});
