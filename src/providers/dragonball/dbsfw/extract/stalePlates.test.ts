import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { pruneStaleFramePlates } from "./stalePlates";

const FILES = {
  frame: "layer.frame.webp",
  frameTop: "layer.frameTop.webp",
  frameS3tc: "layer.frame.dxt5",
  frameTopS3tc: "layer.frameTop.dxt5",
};

const NONE = {
  frame: false,
  frameTop: false,
  frameS3tc: false,
  frameTopS3tc: false,
};

function dirWithAllFramePlates(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "fw-stale-"));
  for (const f of Object.values(FILES)) writeFileSync(path.join(dir, f), "x");
  return dir;
}

describe("pruneStaleFramePlates", () => {
  it("drops every frame plate a frameless full-art did not rewrite", () => {
    // FS02-15 PARA : Front+Middle sans cadre ; le layer.frame d'une
    // extraction antérieure peignait le cadre blanc dans le WebGL.
    const dir = dirWithAllFramePlates();
    const removed = pruneStaleFramePlates(dir, FILES, NONE);
    expect(removed.sort()).toEqual(Object.values(FILES).sort());
    for (const f of Object.values(FILES)) {
      expect(existsSync(path.join(dir, f)), f).toBe(false);
    }
  });

  it("keeps the plates written during this pass", () => {
    const dir = dirWithAllFramePlates();
    const removed = pruneStaleFramePlates(dir, FILES, {
      ...NONE,
      frame: true,
      frameS3tc: true,
    });
    expect(removed.sort()).toEqual([FILES.frameTop, FILES.frameTopS3tc].sort());
    expect(existsSync(path.join(dir, FILES.frame))).toBe(true);
    expect(existsSync(path.join(dir, FILES.frameS3tc))).toBe(true);
  });

  it("never touches non-frame plates of a full layer-file record", () => {
    // L'extracteur passe tout DBS_FW_CLIENT_LAYER_FILES (picture, text,
    // middle…) : seules les quatre plaques de cadre sont candidates.
    const dir = dirWithAllFramePlates();
    const others = [
      "layer.picture.webp",
      "layer.picture.dxt5",
      "layer.middle.webp",
      "layer.text.dxt5",
    ];
    for (const f of others) writeFileSync(path.join(dir, f), "x");
    const record = {
      ...FILES,
      picture: others[0]!,
      pictureS3tc: others[1]!,
      middle: others[2]!,
      textS3tc: others[3]!,
    };
    const removed = pruneStaleFramePlates(dir, record, NONE);
    expect(removed.sort()).toEqual(Object.values(FILES).sort());
    for (const f of others) expect(existsSync(path.join(dir, f)), f).toBe(true);
  });

  it("ignores plates that are already absent", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "fw-stale-"));
    expect(pruneStaleFramePlates(dir, FILES, NONE)).toEqual([]);
  });
});
