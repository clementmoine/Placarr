import { mkdtempSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { UnderprintPlan } from "./maskPlan";
import { installUnderprints, type UnderprintLedger } from "./syncUnderprints";

const plan = (hash: string): UnderprintPlan => ({
  art: { path: `Card_Art_WUP/${hash}.jpg`, hash, box: [0, 0, 744, 1039] },
  layers: [{ path: "frame.png", hash: "f" }],
  border: { path: "border.png", hash: "b" },
});
const empty = (): UnderprintLedger => ({
  observed: "",
  client: "",
  surge: [],
  masks: {},
});

let root = "";
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "underprint-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("installUnderprints", () => {
  const run = (
    plans: [string, UnderprintPlan][],
    ledger: UnderprintLedger,
    asked: string[],
    fail?: (file: string) => boolean,
  ) =>
    installUnderprints({
      plans: new Map(plans),
      ledger,
      root,
      save: () => {},
      download: async (file) => {
        asked.push(file);
        if (fail?.(file)) throw new Error("coupure");
        return Buffer.from("x");
      },
      compose: async () => Buffer.from("masque"),
    });

  it("écrit le masque avec sa provenance, puis ne le redemande plus", async () => {
    const asked: string[] = [];
    const ledger = empty();
    const plans: [string, UnderprintPlan][] = [["mtg:blb-65", plan("a")]];
    expect(await run(plans, ledger, asked)).toMatchObject({ written: 1 });
    expect(ledger.masks["mtg:blb-65"]).toMatchObject({
      file: "blb/65.webp",
      stamp: "a,f,b",
      source:
        "http://mtgo.patch.daybreakgames.com/patch/mtg/live/Graphics/Card_Art_WUP/a.jpg",
    });
    expect(existsSync(path.join(root, "blb/65.webp"))).toBe(true);

    asked.length = 0;
    expect(await run(plans, ledger, asked)).toMatchObject({
      written: 0,
      kept: 1,
    });
    expect(asked).toEqual([]);
  });

  it("refait un masque dont la source a changé ou dont le fichier manque", async () => {
    const ledger = empty();
    await run([["mtg:blb-65", plan("a")]], ledger, []);
    expect(await run([["mtg:blb-65", plan("b")]], ledger, [])).toMatchObject({
      written: 1,
    });
    rmSync(path.join(root, "blb/65.webp"));
    expect(await run([["mtg:blb-65", plan("b")]], ledger, [])).toMatchObject({
      written: 1,
    });
  });

  it("garde ce qui est fait quand un téléchargement échoue", async () => {
    const ledger = empty();
    const report = await run(
      [
        ["mtg:blb-1", plan("ko")],
        ["mtg:blb-2", plan("ok")],
      ],
      ledger,
      [],
      (file) => file.includes("ko"),
    );
    expect(report).toMatchObject({ written: 1, failed: 1 });
    expect(Object.keys(ledger.masks)).toEqual(["mtg:blb-2"]);
  });

  it("s'arrête quand la source ne répond plus du tout", async () => {
    const plans = Array.from(
      { length: 30 },
      (_, i): [string, UnderprintPlan] => [`mtg:blb-${i}`, plan(`p${i}`)],
    );
    await expect(run(plans, empty(), [], () => true)).rejects.toThrow(
      "coupure",
    );
  });

  it("retire du registre une carte qui n'a plus de masque", async () => {
    const ledger = empty();
    await run([["mtg:blb-65", plan("a")]], ledger, []);
    await run([["mtg:blb-66", plan("a")]], ledger, []);
    expect(Object.keys(ledger.masks)).toEqual(["mtg:blb-66"]);
  });
});
