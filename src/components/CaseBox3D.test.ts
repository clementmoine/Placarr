import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { Book3D } from "./Book3D";
import {
  CaseBox3D,
  boxDimensions,
  caseFaceSources,
  caseDepthRatio,
  fitBoxWidth,
  spineDepthFraction,
} from "./CaseBox3D";
import {
  BOX_PITCH_LIMIT,
  caseShowsBack,
  caseTurnAfterTap,
  caseTurnToward,
  clampBoxPitch,
} from "./physicalRotation";
import {
  HERO_REST_YAW,
  idleSway,
  swayAmplitudeStep,
} from "@/core/render/physicalMotion";

describe.each([Book3D, CaseBox3D])("physical object stage", (Component) => {
  it("keeps the accessible action and only claims swipes in the viewer", () => {
    const art = { front: "/front.webp", back: "/back.webp" };
    const hero = renderToStaticMarkup(
      createElement(Component, { ...art, actionLabel: "Ouvrir" }),
    );
    const viewer = renderToStaticMarkup(
      createElement(Component, {
        ...art,
        mode: "viewer",
        actionLabel: "Tourner",
        faceTabLabel: "Face",
        backTabLabel: "Dos",
      }),
    );

    expect(hero).toContain('aria-label="Ouvrir"');
    expect(hero).not.toContain("data-no-item-swipe");
    expect(viewer).toContain('aria-label="Tourner"');
    expect(viewer).toContain('aria-pressed="false"');
    expect(viewer).toContain("data-no-item-swipe");
    expect(viewer).toContain(">Face<");
    expect(viewer).toContain(">Dos<");
    expect(viewer).toContain('src="/front.webp"');
    expect(viewer).toContain('src="/back.webp"');
  });
});

describe("clampBoxPitch", () => {
  it("keeps the box from going belly-up", () => {
    expect(clampBoxPitch(0)).toBe(0);
    expect(clampBoxPitch(90)).toBe(BOX_PITCH_LIMIT);
    expect(clampBoxPitch(-90)).toBe(-BOX_PITCH_LIMIT);
  });
});

describe("spineDepthFraction", () => {
  it("reads portrait spines as depth vs height", () => {
    // Slim DVD-style spine: 80×600 → short/long = 80/600.
    expect(spineDepthFraction(80, 600)).toEqual({
      landscape: false,
      ratio: 80 / 600,
    });
  });

  it("reads landscape N64-style strips as depth vs width", () => {
    expect(spineDepthFraction(600, 80)).toEqual({
      landscape: true,
      ratio: 80 / 600,
    });
  });

  it("caps malformed near-square spines so depth cannot explode", () => {
    expect(spineDepthFraction(100, 100).ratio).toBe(0.3);
  });
});

describe("boxDimensions", () => {
  it("derives height from the front ratio and depth from the spine", () => {
    // Front 715×1000 → ratio 0.715; portrait spine fraction 0.12 of height.
    const { heightPx, depthPx } = boxDimensions(286, 0.715, 0.12, false);
    expect(heightPx).toBeCloseTo(286 / 0.715, 5);
    expect(depthPx).toBeCloseTo(heightPx * 0.12, 5);
  });

  it("scales landscape spines against width", () => {
    const { depthPx } = boxDimensions(400, 0.8, 0.1, true);
    expect(depthPx).toBeCloseTo(40, 5);
  });
});

describe("fitBoxWidth", () => {
  it("contains the box in its stage, whichever side binds", () => {
    // Landscape DS front in a tall phone frame → width binds.
    expect(fitBoxWidth(240, 400, 1.116, 1)).toBe(240);
    // Tall PSP front in a short frame → height binds.
    expect(fitBoxWidth(300, 340, 0.58, 1)).toBeCloseTo(340 * 0.58, 5);
  });

  it("keeps a margin so the turning box never leaves its frame", () => {
    expect(fitBoxWidth(200, 1000, 0.7, 0.9)).toBeCloseTo(180, 5);
  });

  it("is zero before the stage is measured", () => {
    expect(fitBoxWidth(0, 0, 0.7, 0.9)).toBe(0);
  });
});

describe("idleSway", () => {
  it("keeps the front facing the viewer through the whole sway", () => {
    for (let t = 0; t < 60; t += 0.1) {
      const { yaw, pitch } = idleSway(t);
      const facing = Math.cos(((HERO_REST_YAW + yaw) * Math.PI) / 180);
      expect(facing).toBeGreaterThan(0.85);
      expect(Math.abs(pitch)).toBeLessThan(6);
    }
  });

  it("starts from rest so the sway eases in without a jump", () => {
    const { yaw, pitch, lift } = idleSway(0);
    expect(yaw).toBeCloseTo(0, 5);
    expect(pitch).toBeCloseTo(0, 5);
    expect(lift).toBeCloseTo(0, 5);
  });
});

describe("case turns", () => {
  it("a tap turns the box over, pushed from the side that was tapped", () => {
    expect(caseTurnAfterTap(14, true)).toBe(180);
    expect(caseTurnAfterTap(14, false)).toBe(-180);
    expect(caseShowsBack(caseTurnAfterTap(14, true))).toBe(true);
    // Dragged near the back: a tap brings the face round again.
    expect(caseShowsBack(caseTurnAfterTap(200, true))).toBe(false);
  });

  it("reads face or back from where the box actually points", () => {
    expect(caseShowsBack(0)).toBe(false);
    expect(caseShowsBack(80)).toBe(false);
    expect(caseShowsBack(100)).toBe(true);
    expect(caseShowsBack(-540)).toBe(true);
    expect(caseShowsBack(720)).toBe(false);
  });

  it("Face / Dos snap to the nearest matching half-turn", () => {
    expect(caseTurnToward(170, "face")).toBe(360);
    expect(caseTurnToward(170, "back")).toBe(180);
    expect(caseTurnToward(20, "face")).toBe(0);
    expect(caseTurnToward(20, "back")).toBe(180);
  });
});

describe("caseFaceSources", () => {
  it("passe par le proxy les médias qui exigent des identifiants", () => {
    const spine =
      "https://neoclone.screenscraper.fr/api2/mediaJeu.php?systemeid=15&jeuid=5796&media=box-2D-side(fr)";
    const faces = caseFaceSources({
      front: "/uploads/front.png",
      back: "https://cdn.example.org/back.jpg",
      spine,
    });
    expect(faces.front).toBe("/uploads/front.png");
    expect(faces.back).toBe("https://cdn.example.org/back.jpg");
    expect(faces.spine).toBe(
      `/api/media/remote?url=${encodeURIComponent(spine)}`,
    );
  });
});

describe("caseDepthRatio", () => {
  it("garde l'épaisseur lue sur la tranche quand elle existe", () => {
    expect(
      caseDepthRatio({ hasSpine: true, keepCase: false, measured: 0.2 }),
    ).toBe(0.2);
  });

  it("sans tranche : boîtier plastique épais, pochette ou CD fins", () => {
    const keepCase = caseDepthRatio({
      hasSpine: false,
      keepCase: true,
      measured: 0.2,
    });
    const sleeve = caseDepthRatio({
      hasSpine: false,
      keepCase: false,
      measured: 0.2,
    });
    expect(keepCase).toBeGreaterThan(sleeve);
    expect(sleeve).toBeGreaterThan(0);
    expect(sleeve).toBeLessThan(0.05);
  });
});

describe("swayAmplitudeStep", () => {
  it("revient doucement au balancement au repos, s'efface pendant la prise en main", () => {
    let amp = 0;
    for (let i = 0; i < 200; i++) amp = swayAmplitudeStep(amp, true);
    expect(amp).toBeGreaterThan(0.99);
    const next = swayAmplitudeStep(amp, false);
    expect(next).toBeLessThan(amp);
    expect(next).toBeGreaterThan(0.9);
  });
});

describe("finitions des faces (étape 5)", () => {
  it("le brillant maison se pose sur la face avant d'un boîtier comme d'un livre", () => {
    for (const Component of [CaseBox3D, Book3D]) {
      const plain = renderToStaticMarkup(
        createElement(Component, { front: "/front.webp", back: "/back.webp" }),
      );
      const shiny = renderToStaticMarkup(
        createElement(Component, {
          front: "/front.webp",
          back: "/back.webp",
          frontFinish: { kind: "house" },
        }),
      );
      expect(plain).not.toContain("holo-flare-shimmer");
      expect(shiny).toContain("holo-flare-shimmer");
    }
  });
});
