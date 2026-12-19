import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  access: vi.fn(),
  dataDir: "",
}));

vi.mock("@/lib/auth", () => ({
  readSession: h.access,
  requireOwner: h.access,
}));
vi.mock("@/lib/runtimeData", () => ({
  dataRoot: () => h.dataDir,
  diagnosticsDir: () => path.join(h.dataDir, "diagnostics"),
}));

import { POST } from "./route";

function post(body: unknown) {
  return new NextRequest("http://localhost/api/scan/crash-report", {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
}

const report = {
  startedAt: 1_000,
  open: true,
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X)",
  crumbs: [
    { at: 1_000, step: "open" },
    { at: 1_500, step: "camera-live", detail: { width: 1920, height: 1080 } },
    { at: 3_500, step: "barcode", detail: { value: "3344422764353" } },
  ],
};

describe("POST /api/scan/crash-report", () => {
  beforeEach(() => {
    h.dataDir = mkdtempSync(path.join(tmpdir(), "scan-crash-"));
    h.access.mockResolvedValue({ user: { id: "u1" } });
  });
  afterEach(() => {
    rmSync(h.dataDir, { recursive: true, force: true });
  });

  it("range le rapport d'une session de scan tuée, une ligne par rapport", async () => {
    const response = await POST(post(report));
    expect(response.status).toBe(204);

    const lines = readFileSync(
      path.join(h.dataDir, "diagnostics", "scan-crashes.jsonl"),
      "utf8",
    )
      .trim()
      .split("\n");
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toMatchObject({
      lastStep: "barcode",
      startedAt: 1_000,
      crumbs: report.crumbs,
    });
  });

  it("refuse un rapport mal formé ou trop gros", async () => {
    expect((await POST(post("pas du json"))).status).toBe(400);
    expect((await POST(post({ ...report, crumbs: "x" }))).status).toBe(400);
    const many = Array.from({ length: 200 }, (_, i) => ({ at: i, step: "s" }));
    expect((await POST(post({ ...report, crumbs: many }))).status).toBe(400);
  });

  it("suit le contrôle d'accès des routes de scan", async () => {
    h.access.mockResolvedValue(
      NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    );
    expect((await POST(post(report))).status).toBe(401);
  });
});
