import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { NextRequest } from "next/server";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ dir: "" }));

vi.mock("@/lib/auth", () => ({
  requireOwner: async () => ({ user: { id: "u1", role: "user" } }),
}));
vi.mock("@/lib/runtimeData", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/runtimeData")>()),
  uploadsDir: () => h.dir,
}));
vi.mock("@/lib/media/uploadsPath", () => ({
  UPLOADS_PREFIX: "/uploads/",
  uploadsFilePath: (url: string) => path.join(h.dir, path.basename(url)),
}));

import { POST } from "./route";

function crop(body: unknown) {
  return POST(
    new NextRequest("http://localhost/api/images/crop", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );
}

const url = "/uploads/a.webp";
const box = { left: 1, top: 1, width: 10, height: 10 };

describe("POST /api/images/crop", () => {
  beforeEach(async () => {
    h.dir = fs.mkdtempSync(path.join(tmpdir(), "crop-"));
    await sharp({
      create: { width: 40, height: 40, channels: 3, background: "red" },
    })
      .webp()
      .toFile(path.join(h.dir, "a.webp"));
  });
  afterEach(() => fs.rmSync(h.dir, { recursive: true, force: true }));

  it("accepte le rectangle et le quadrilatère de la fenêtre de recadrage", async () => {
    const common = { url, role: "cover", rotate: 0 };
    const points = [
      { x: 0.4, y: 0.2 },
      { x: 30.5, y: 0 },
      { x: 30, y: 30 },
      { x: 0, y: 30 },
    ];
    expect((await crop({ ...common, crop: box })).status).toBe(200);
    expect((await crop({ ...common, quad: { points } })).status).toBe(200);
  });

  it("refuse en 400 un corps invalide", async () => {
    for (const body of [
      { crop: box },
      { url },
      { url, crop: { ...box, width: "10" } },
      { url, crop: { ...box, left: -1 } },
      { url, crop: box, rotate: "90" },
      { url, quad: { points: [{ x: 1 }] } },
    ]) {
      expect((await crop(body)).status, JSON.stringify(body)).toBe(400);
    }
    expect(fs.readdirSync(h.dir)).toEqual(["a.webp"]);
  });
});
