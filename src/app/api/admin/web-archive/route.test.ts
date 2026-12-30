import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  authReturn: { user: { id: "admin-1", role: "admin" } } as unknown,
  findFirst: vi.fn(),
  enqueue: vi.fn(),
  cancel: vi.fn(),
  configured: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requireAdmin: vi.fn(async () => h.authReturn),
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { backgroundWorkJob: { findFirst: h.findFirst } },
}));
vi.mock("@/core/collect/jobs/workQueue", () => ({
  BACKGROUND_WORK_KIND: { webArchive: "webArchive" },
  BACKGROUND_WORK_STATUS: {
    pending: "pending",
    running: "running",
    completed: "completed",
    failed: "failed",
  },
  enqueueBackgroundWorkJob: h.enqueue,
  cancelBackgroundWorkJobsOfKind: h.cancel,
}));
vi.mock("@/providers/shared/wayback/archiveStore", () => ({
  readArchiveSummary: () => null,
}));
vi.mock("@/providers/shared/wayback/savePageNow", () => ({
  savePageNowConfigured: h.configured,
}));

import { DELETE, GET, POST } from "./route";

describe("/api/admin/web-archive", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.authReturn = { user: { id: "admin-1", role: "admin" } };
    h.configured.mockReturnValue(true);
  });

  it("refuse sans admin", async () => {
    h.authReturn = NextResponse.json({}, { status: 401 });
    for (const call of [GET, POST, DELETE]) {
      expect((await call()).status).toBe(401);
    }
    expect(h.enqueue).not.toHaveBeenCalled();
    expect(h.cancel).not.toHaveBeenCalled();
  });

  it("rend l'état et le motif du dernier échec", async () => {
    h.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ status: "failed", error: "clés refusées" });
    expect(await (await GET()).json()).toEqual({
      configured: true,
      summary: null,
      job: null,
      error: "clés refusées",
    });
  });

  it("lance un seul archivage, et l'arrête", async () => {
    h.enqueue.mockResolvedValue({ id: "job-1", status: "pending" });
    h.cancel.mockResolvedValue(1);
    expect((await POST()).status).toBe(202);
    expect(h.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "webArchive", replaceOpenForKind: true }),
    );
    expect(await (await DELETE()).json()).toEqual({ cancelled: 1 });
    expect(h.cancel).toHaveBeenCalledWith("webArchive");
  });

  it("ne lance rien sans clés", async () => {
    h.configured.mockReturnValue(false);
    expect((await POST()).status).toBe(409);
    expect(h.enqueue).not.toHaveBeenCalled();
  });
});
