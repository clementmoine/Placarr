import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import axios from "axios";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { runWithProbeAbsences } from "@/lib/http/probeAbsences";

import { sourceFile } from "./sourceFile";

const { dir } = vi.hoisted(() => ({ dir: { path: "" } }));
vi.mock("@/lib/packPaths", async (original) => ({
  ...(await original<typeof import("@/lib/packPaths")>()),
  packStagingDir: () => dir.path,
}));

beforeEach(() => {
  dir.path = mkdtempSync(path.join(tmpdir(), "masques-"));
});
afterEach(() => vi.restoreAllMocks());

const answer = (status: number) =>
  vi.spyOn(axios, "get").mockImplementation(async (_url, config) => {
    const response = {
      status,
      statusText: "",
      headers: {},
      config,
      data: new ArrayBuffer(4),
    } as never;
    if (status === 200) return response;
    throw Object.assign(new Error(`HTTP ${status}`), {
      isAxiosError: true,
      response,
    });
  });

it("lit une absence retenue par la Sync comme une absence", async () => {
  const request = answer(404);
  const ledger = path.join(dir.path, "absences.json");
  await runWithProbeAbsences(ledger, async () => {
    expect(await sourceFile("cutouts", "lc-20.png")).toBeNull();
    // Seconde demande : la mémoire répond par une erreur, sans réseau.
    expect(await sourceFile("cutouts", "lc-20.png")).toBeNull();
  });
  expect(request).toHaveBeenCalledTimes(1);
});

it("garde le fichier reçu", async () => {
  answer(200);
  const file = await sourceFile("cutouts", "base1-4.png");
  expect(file && existsSync(file)).toBe(true);
});
