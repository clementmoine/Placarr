import { describe, expect, it } from "vitest";

import { chooseRender, needsWebglSlot } from "@/core/render/renderScheduler";

const webglReady = { supported: true, slot: true, visible: true };

describe("ordonnanceur de rendu (ADR-048, couche 4)", () => {
  it("une miniature ne dépasse jamais le CSS, et reste à plat sur écran tactile", () => {
    expect(
      chooseRender({ mode: "miniature", best: "webgl", webgl: webglReady }),
    ).toBe("css");
    expect(chooseRender({ mode: "miniature", best: "css" })).toBe("css");
    expect(chooseRender({ mode: "miniature", best: "css", touch: true })).toBe(
      "flat",
    );
    expect(needsWebglSlot({ mode: "miniature", best: "webgl" })).toBe(false);
  });

  it("au repos et en grand : WebGL seulement avec une place, à l'écran, sur un appareil capable", () => {
    for (const mode of ["repos", "zoom"] as const) {
      expect(needsWebglSlot({ mode, best: "webgl" })).toBe(true);
      expect(chooseRender({ mode, best: "webgl", webgl: webglReady })).toBe(
        "webgl",
      );
      expect(
        chooseRender({
          mode,
          best: "webgl",
          webgl: { ...webglReady, slot: false },
        }),
      ).toBe("css");
      expect(
        chooseRender({
          mode,
          best: "webgl",
          webgl: { ...webglReady, visible: false },
        }),
      ).toBe("css");
      expect(
        chooseRender({
          mode,
          best: "webgl",
          webgl: { ...webglReady, supported: false },
        }),
      ).toBe("css");
      expect(chooseRender({ mode, best: "webgl" })).toBe("css");
    }
  });

  it("un support sans rendu WebGL garde son meilleur rendu, sans demander de place", () => {
    expect(
      chooseRender({ mode: "repos", best: "css", webgl: webglReady }),
    ).toBe("css");
    expect(needsWebglSlot({ mode: "zoom", best: "css" })).toBe(false);
    expect(chooseRender({ mode: "zoom", best: "flat" })).toBe("flat");
  });
});
