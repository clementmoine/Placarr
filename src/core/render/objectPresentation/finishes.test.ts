import { describe, expect, it } from "vitest";

import {
  faceFinish,
  HOUSE_SHINE_BAND,
  houseShineBandCenter,
  houseShineSweep,
  objectWrapping,
} from "@/core/render/objectPresentation/finishes";

describe("finitions des faces (ADR-048, étape 5)", () => {
  it("le dessous d'un disque est sa finition optique, toujours", () => {
    expect(
      faceFinish({ support: "disc", face: "back", opticalKind: "dvd" }),
    ).toEqual({ kind: "optical", disc: "dvd" });
    expect(faceFinish({ support: "disc", face: "front" })).toBeNull();
  });

  it("la face à plat d'une carte brillante passe par le moteur foil", () => {
    expect(
      faceFinish({ support: "flat", face: "front", finish: "Holo" }),
    ).toEqual({ kind: "foil", finish: "Holo" });
    expect(
      faceFinish({ support: "flat", face: "front", finish: "None" }),
    ).toBeNull();
    expect(faceFinish({ support: "flat", face: "front" })).toBeNull();
  });

  it("tout autre support brillant reçoit le brillant maison sur sa face avant", () => {
    for (const support of ["case", "book", "cartridge", "disc"] as const)
      expect(
        faceFinish({
          support,
          face: "front",
          finish: "Steelbook holographique",
        }),
      ).toEqual({ kind: "house" });
    expect(
      faceFinish({ support: "case", face: "back", finish: "Holo" }),
    ).toBeNull();
  });

  it("édition brillante déclarée sur l'objet : brillant maison sur un support à modèle seulement", () => {
    for (const support of ["case", "book", "cartridge", "disc"] as const)
      expect(
        faceFinish({ support, face: "front", shinyEdition: true }),
      ).toEqual({ kind: "house" });
    expect(
      faceFinish({ support: "flat", face: "front", shinyEdition: true }),
    ).toBeNull();
    expect(
      faceFinish({ support: "case", face: "back", shinyEdition: true }),
    ).toBeNull();
  });

  it("un tirage scellé est un emballage, pas une finition", () => {
    expect(
      faceFinish({ support: "flat", face: "front", finish: "Sealed" }),
    ).toBeNull();
    expect(objectWrapping({ finish: "Sealed" })).toBe("sealed-bag");
    expect(objectWrapping({ sealedBag: true })).toBe("sealed-bag");
    expect(objectWrapping({ finish: "Holo" })).toBeNull();
  });
});

describe("balayage du brillant maison", () => {
  it("traverse la face d'un bord à l'autre, en boucle", () => {
    const positions = Array.from({ length: 60 }, (_, i) =>
      houseShineSweep(i * 0.1),
    );
    expect(Math.min(...positions)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...positions)).toBeLessThanOrEqual(200);
    expect(Math.max(...positions) - Math.min(...positions)).toBeGreaterThan(
      150,
    );
  });
});

describe("bande du brillant maison sur une face", () => {
  it("suit le reflet CSS : hors champ en haut, au milieu, hors champ en bas", () => {
    expect(houseShineBandCenter(0)).toBeCloseTo(-0.5);
    expect(houseShineBandCenter(100)).toBeCloseTo(0.5);
    expect(houseShineBandCenter(200)).toBeCloseTo(1.5);
  });

  it("garde une bande d'un cinquième de la face, comme le lobe CSS", () => {
    expect(HOUSE_SHINE_BAND.halfHeight).toBeCloseTo(0.1);
    expect(HOUSE_SHINE_BAND.opacity).toBeCloseTo(0.7);
  });
});
