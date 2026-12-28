import { describe, expect, it } from "vitest";

import { dbsCgTutorialTexture } from "./tutorialApp";

describe("dbsCgTutorialTexture", () => {
  it.each([
    ["comlang_image/card/bt1-001f", "bt1-001", "art"],
    ["comlang_image/card/bt1-001b", "bt1-001", "back"],
    ["comlang_image/card/bt1-073s", "bt1-073", "art"],
    ["comlang_image/card/sd8-02", "sd8-02", "art"],
    ["comlang_image/card/p-095", "p-095", "art"],
  ])("%s", (path, key, role) => {
    expect(dbsCgTutorialTexture(path)).toEqual({ key, role });
  });

  it("ignore le reste de l'application", () => {
    expect(
      dbsCgTutorialTexture("comlang_image/battle_bg/iccardbg_01"),
    ).toBeNull();
  });
});
