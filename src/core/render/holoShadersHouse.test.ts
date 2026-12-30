import { describe, expect, it } from "vitest";

import {
  HOUSE_HOLO_SHADER_IDS,
  houseHoloShader,
  houseHoloShaderIdsAreSelfNaming,
  type HouseHoloShaderId,
} from "@/core/render/holoShadersHouse";
import { HOLO_SHADER_IDS } from "@/core/render/holoShaderIds";
import { MOTIF_IDS, type MotifId } from "@/core/render/motifTile";

/** Motifs des cartes qui brillent partout, sauf l'illustration. */
const UNDER_TEXT: readonly MotifId[] = ["bursts", "bigGlitter"];

describe("holoShadersHouse", () => {
  it("names every look after itself", () => {
    expect(houseHoloShaderIdsAreSelfNaming()).toBe(true);
  });

  it("ships flare as the gallery lobe driven by --combined", () => {
    /*
      Catalogue packs without a captured foil (Carddass, …) land on house
      `flare`. Paint = gallery soft lobe (`.holo-flare-shimmer`); soft-light
      is on the lobe pseudo only so the full-card layer does not fringe
      corners. Motion = `--combined` (Lorcana/Pokémon idle handoff).
    */
    const flare = houseHoloShader("flare");
    expect(flare.layerClassName).toBe("holo-flare-shimmer");
    expect(flare.mixBlendMode).toBe("normal");
    expect(flare.pointerFalloff).toBe(false);
    expect(flare.backgroundImage).toBe("none");
    expect(flare.opacity).toBeUndefined();
  });

  it("ne reprend pas le nom d'un autre rendu, qui serait dessiné à sa place", () => {
    for (const id of HOUSE_HOLO_SHADER_IDS) {
      expect(HOLO_SHADER_IDS, id).not.toContain(id);
    }
  });

  it("garde les motifs lisibles sur une image claire", () => {
    // Un éclaircissement seul efface les formes sur un fond déjà clair.
    for (const id of MOTIF_IDS.filter((id) => !UNDER_TEXT.includes(id))) {
      expect(houseHoloShader(id).mixBlendMode, id).toBe("hard-light");
    }
  });

  it("garde chaque motif assez léger pour le style d'une carte", () => {
    for (const id of MOTIF_IDS) {
      const { length } = houseHoloShader(id).backgroundImage;
      expect(length, id).toBeLessThan(40_000);
    }
  });

  it("keeps every other house look on painted backgrounds", () => {
    for (const id of HOUSE_HOLO_SHADER_IDS) {
      if (id === "flare") continue;
      const look = houseHoloShader(id);
      expect(look.layerClassName, id).toBeUndefined();
      expect(look.backgroundImage, id).not.toBe("none");
    }
  });

  /** Couches en dégradé d'un rendu, avec leur répétition et leur taille. */
  const gradients = (id: HouseHoloShaderId) => {
    const look = houseHoloShader(id);
    const split = (value: string) => value.split(/,\s*(?![^(]*\))/);
    const image = look.backgroundImage.replace(/url\("[^"]*"\)/g, "url()");
    // Les couleurs ont leurs propres parenthèses : on coupe entre les couches.
    return image
      .split(/,\s*(?=(?:repeating-)?linear-gradient|url)/)
      .map((layer, i) => ({
        layer,
        repeat: split(look.backgroundRepeat)[i]!,
        size: split(look.backgroundSize)[i]!,
        position: split(look.backgroundPosition)[i]!,
      }))
      .filter(
        ({ layer, position }) =>
          layer.includes("gradient") && position.includes("--combined"),
      );
  };

  /** Couleur [r, v, b, a] d'un dégradé en un point de son carreau (0 → 1). */
  const colorAt = (layer: string, size: string, x: number, y: number) => {
    const [, direction, stops] = /gradient\(([^,]+),(.*)\)$/s.exec(layer)!;
    const [across, down] = size.split(" ").map(parseFloat) as [number, number];
    const [width, height] = [across * 63, down * 88];
    const angle = direction!.startsWith("to ")
      ? Math.PI - Math.atan2(height, width)
      : (parseFloat(direction!) * Math.PI) / 180;
    const [dx, dy] = [Math.sin(angle), -Math.cos(angle)];
    const length = Math.abs(width * dx) + Math.abs(height * dy);
    let at = 0.5 + ((x - 0.5) * width * dx + (y - 0.5) * height * dy) / length;
    const list = stops!.split(/,\s*(?![^(]*\))/).map((stop) => {
      const [, color, place] = /^\s*(.+?)\s+([\d.]+)%$/.exec(stop)!;
      const hex = /^#(\w{6})$/.exec(color!)?.[1];
      const rgba = hex
        ? [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)).concat(255)
        : color === "transparent"
          ? [0, 0, 0, 0]
          : color!
              .match(/[\d.]+/g)!
              .map((n, i) => (i === 3 ? Number(n) * 255 : Number(n)));
      return { rgba, place: Number(place) / 100 };
    });
    const [first, last] = [list[0]!, list.at(-1)!];
    if (layer.startsWith("repeating")) {
      const period = last.place - first.place;
      at = first.place + ((((at - first.place) % period) + period) % period);
    }
    if (at <= first.place) return first.rgba;
    if (at >= last.place) return last.rgba;
    const next = list.findIndex(({ place }) => place > at);
    const [from, to] = [list[next - 1]!, list[next]!];
    const part = (at - from.place) / (to.place - from.place);
    return from.rgba.map((v, i) => v + (to.rgba[i]! - v) * part);
  };

  it("ne montre aucune découpe quand la lumière traverse la carte", () => {
    // `--combined` dépasse 100 % : les bords du carreau passent sur la carte.
    for (const id of HOUSE_HOLO_SHADER_IDS) {
      for (const { layer, repeat, size } of gradients(id)) {
        const down = parseFloat(size.split(" ")[1]!) / 100;
        for (const step of [-0.5, -0.25, 0, 0.25, 0.5]) {
          const y = 0.5 + step / down;
          const left = colorAt(layer, size, 0, y);
          const right = colorAt(layer, size, 1, y);
          const gap =
            repeat === "repeat"
              ? Math.max(...left.map((v, i) => Math.abs(v - right[i]!)))
              : Math.max(left[3]!, right[3]!);
          expect(gap, `${id} à ${y}`).toBeLessThan(12);
        }
      }
    }
  });
});

it("laisse l'encre noire opaque quand le foil passe sous le texte", () => {
  // `overlay` garde le noir de la carte ; `hard-light` peint par-dessus.
  for (const id of UNDER_TEXT) {
    expect(houseHoloShader(id).mixBlendMode, id).toBe("overlay");
  }
});
