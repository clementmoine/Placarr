import { describe, expect, it } from "vitest";

import { describeObject } from "@/core/render/objectPresentation/describeObject";
import {
  HERO_REST_YAW,
  constrainYaw,
  describedTurnLimits,
  limitedTurn,
  restYaw,
  showsBack,
  showsSpineSide,
  turnLimits,
} from "@/core/render/physicalMotion";

describe("rotation contrainte par les faces connues (E6)", () => {
  it("toutes les faces connues : rotation libre", () => {
    expect(turnLimits({ back: true, spine: true })).toBeNull();
    expect(restYaw(null)).toBe(HERO_REST_YAW);
  });

  it("sans dos : jamais retourné, quelle que soit la poussée", () => {
    const limits = turnLimits({ back: false, spine: true });
    if (!limits) throw new Error("limites attendues");
    expect(limits.flip).toBe(false);
    for (const yaw of [-720, -170, -95, 0, 95, 170, 720])
      expect(showsBack(constrainYaw(yaw, limits))).toBe(false);
    expect(showsBack(limitedTurn(0, "back", limits))).toBe(false);
  });

  it("sans tranche : se retourne par le bord ouvrant, jamais vers la tranche", () => {
    const limits = turnLimits({ back: true, spine: false });
    if (!limits) throw new Error("limites attendues");
    expect(limits.flip).toBe(true);
    for (const yaw of [-400, -200, -90, -10, 0, 10, 90, 200, 400])
      expect(showsSpineSide(constrainYaw(yaw, limits))).toBe(false);
    const back = limitedTurn(restYaw(limits), "back", limits);
    expect(showsBack(back)).toBe(true);
    expect(showsBack(limitedTurn(back, "face", limits))).toBe(false);
    // Au repos, le quart de tour montre le bord ouvrant, pas la tranche.
    expect(showsSpineSide(restYaw(limits))).toBe(false);
  });

  it("ni dos ni tranche : quelques degrés autour de la face", () => {
    const limits = turnLimits({ back: false, spine: false });
    for (const yaw of [-300, -60, 0, 60, 300]) {
      const constrained = constrainYaw(yaw, limits);
      expect(showsBack(constrained)).toBe(false);
      expect(showsSpineSide(constrained)).toBe(false);
    }
  });
});

describe("limites lues dans la description", () => {
  it("boîtier sans tranche connue : rotation contrainte", () => {
    const description = describeObject({
      item: { condition: "used", faces: { back: { url: "/dos.webp" } } },
      shelf: { type: "games", name: "PlayStation" },
      coverImage: "/face.webp",
    });
    expect(description.support).toBe("case");
    expect(describedTurnLimits(description)).toMatchObject({ flip: true });
  });

  it("livre sans dos ni tranche : ni retourné ni tourné vers la tranche", () => {
    const description = describeObject({
      item: { condition: "used" },
      shelf: { type: "books", name: "BD" },
      coverImage: "/couverture.webp",
    });
    expect(description.support).toBe("book");
    expect(describedTurnLimits(description)).toMatchObject({ flip: false });
  });

  it("cartouche et disque : dos et flancs dessinés par le modèle, rotation libre", () => {
    const cartridge = describeObject({
      item: { condition: "loose", metadata: { platformKey: "gb" } },
      shelf: { type: "games", name: "Game Boy" },
      coverImage: null,
    });
    expect(describedTurnLimits(cartridge)).toBeNull();
  });
});

describe("console nue : un modèle complet tourne librement", () => {
  it("aucune limite de rotation", () => {
    const description = describeObject({
      item: { condition: "loose", metadata: { platformKey: "n64" } },
      shelf: { type: "hardware", name: "Consoles" },
      coverImage: null,
    });
    expect(description.support).toBe("console");
    expect(describedTurnLimits(description)).toBeNull();
  });
});
