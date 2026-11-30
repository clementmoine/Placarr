import { describe, expect, it } from "vitest";

import { detectCartridgeLabelCrop } from "./cartridgeLabelCrop";

type Rgb = [number, number, number];

/** Image synthétique : coque unie, étiquette texturée, bandes imprimées. */
function cartridge(options: {
  size?: number;
  shell: Rgb;
  /** Bord de l'étiquette (fraction), identique des quatre côtés. */
  label: number;
  /** Bande unie imprimée en haut de l'étiquette (fraction de hauteur). */
  topBand?: { color: Rgb; height: number };
  padding?: number;
}) {
  const size = options.size ?? 200;
  const data = new Uint8ClampedArray(size * size * 4);
  const pad = Math.round((options.padding ?? 0) * size);
  const start = Math.round(options.label * size);
  const end = size - start;
  const bandEnd = options.topBand
    ? start + Math.round(options.topBand.height * size)
    : start;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 4;
      const opaque = x >= pad && y >= pad && x < size - pad && y < size - pad;
      let color: Rgb = options.shell;
      if (x >= start && x < end && y >= start && y < end) {
        color =
          options.topBand && y < bandEnd
            ? options.topBand.color
            : // Art texturé : damier coloré.
              (x >> 2) % 2 === (y >> 2) % 2
              ? [220, 60, 90]
              : [40, 120, 200];
      }
      data.set([...color, opaque ? 255 : 0], o);
    }
  }
  return { data, width: size, height: size };
}

function expectCrop(
  crop: ReturnType<typeof detectCartridgeLabelCrop>,
  expected: { left: number; top: number; right: number; bottom: number },
) {
  expect(crop).not.toBeNull();
  expect(crop!.left).toBeCloseTo(expected.left, 1);
  expect(crop!.top).toBeCloseTo(expected.top, 1);
  expect(crop!.left + crop!.width).toBeCloseTo(expected.right, 1);
  expect(crop!.top + crop!.height).toBeCloseTo(expected.bottom, 1);
}

describe("detectCartridgeLabelCrop", () => {
  it("retire une coque large autour de l'étiquette", () => {
    expectCrop(
      detectCartridgeLabelCrop(
        cartridge({ shell: [160, 160, 160], label: 0.15 }),
      ),
      { left: 0.15, top: 0.15, right: 0.85, bottom: 0.85 },
    );
  });

  it("retire une coque fine et une marge transparente", () => {
    expectCrop(
      detectCartridgeLabelCrop(
        cartridge({ shell: [40, 40, 40], label: 0.08, padding: 0.03 }),
      ),
      { left: 0.08, top: 0.08, right: 0.92, bottom: 0.92 },
    );
  });

  it("garde la bande imprimée unie d'une autre couleur que la coque", () => {
    expectCrop(
      detectCartridgeLabelCrop(
        cartridge({
          shell: [40, 40, 40],
          label: 0.1,
          topBand: { color: [245, 245, 245], height: 0.12 },
        }),
      ),
      { left: 0.1, top: 0.1, right: 0.9, bottom: 0.9 },
    );
  });

  it("ignore un relief moulé de la coque (encoche) sous l'étiquette", () => {
    const image = cartridge({ shell: [170, 170, 170], label: 0.15 });
    // Encoche : quelques lignes au grain faible, couleur de coque.
    for (let y = 176; y < 184; y++) {
      for (let x = 0; x < image.width; x++) {
        const shade = x % 2 ? 150 : 190;
        image.data.set([shade, shade, shade], (y * image.width + x) * 4);
      }
    }
    expectCrop(detectCartridgeLabelCrop(image), {
      left: 0.15,
      top: 0.15,
      right: 0.85,
      bottom: 0.85,
    });
  });

  it("garde le haut ombré de l'étiquette jusqu'à la rainure du boîtier", () => {
    // Coque claire ; l'étiquette commence à une rainure sombre (ligne 30),
    // puis un dégradé uni remonte vers le blanc avant l'art (ligne 44).
    const image = cartridge({ shell: [190, 190, 190], label: 0.15 });
    for (let y = 30; y < 44; y++) {
      const shade = y === 30 ? 120 : Math.min(250, 140 + (y - 30) * 8);
      for (let x = 30; x < 170; x++) {
        image.data.set([shade, shade, shade], (y * image.width + x) * 4);
      }
    }
    // Biseau de coque au-dessus de la rainure.
    for (let y = 22; y < 30; y++) {
      const shade = y % 3 ? 200 : 175;
      for (let x = 0; x < image.width; x++) {
        image.data.set([shade, shade, shade], (y * image.width + x) * 4);
      }
    }
    expectCrop(detectCartridgeLabelCrop(image), {
      left: 0.15,
      top: 0.15,
      right: 0.85,
      bottom: 0.85,
    });
  });

  it("ne prend pas le fond en dégradé du creux sur les côtés", () => {
    // Fond du creux entre la rainure du rebord (colonne 20) et l'étiquette
    // (colonne 30) : il s'assombrit vers l'extérieur, mais c'est la coque.
    const image = cartridge({ shell: [150, 150, 150], label: 0.15 });
    for (let x = 20; x < 30; x++) {
      const shade = x === 20 ? 110 : 190 - (29 - x) * 4;
      for (let y = 0; y < image.height; y++) {
        image.data.set([shade, shade, shade], (y * image.width + x) * 4);
        const mirror = image.width - 1 - x;
        image.data.set([shade, shade, shade], (y * image.width + mirror) * 4);
      }
    }
    expectCrop(detectCartridgeLabelCrop(image), {
      left: 0.15,
      top: 0.15,
      right: 0.85,
      bottom: 0.85,
    });
  });

  it("ne déborde pas sur une coque sombre au-dessus d'un bandeau blanc", () => {
    const image = cartridge({
      shell: [40, 40, 40],
      label: 0.1,
      topBand: { color: [245, 245, 245], height: 0.12 },
    });
    // Biseau sombre de la coque juste au-dessus du bandeau.
    for (let y = 14; y < 20; y++) {
      const shade = 30 + (y - 14) * 2;
      for (let x = 0; x < image.width; x++) {
        image.data.set([shade, shade, shade], (y * image.width + x) * 4);
      }
    }
    expectCrop(detectCartridgeLabelCrop(image), {
      left: 0.1,
      top: 0.1,
      right: 0.9,
      bottom: 0.9,
    });
  });

  it("renonce sur une image sans étiquette reconnaissable", () => {
    const flat = cartridge({ shell: [90, 90, 90], label: 0.5 });
    expect(detectCartridgeLabelCrop(flat)).toBeNull();
  });
});
