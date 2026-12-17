"use client";

import type { CSSProperties } from "react";

import type { FoilSheetStyle } from "@/core/render/foil/types";
import { cn } from "@/lib/shared/utils";

/** Deux nombres de 0 à 1, toujours les mêmes pour une carte : ses grains. */
function cardSeed(key: string): [number, number] {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  }
  return [((hash >>> 16) & 0xffff) / 0xffff, (hash & 0xffff) / 0xffff];
}

const cssUrl = (url: string) => `url("${url}")`;

/**
 * Les couches brillantes d'une carte, dessinées par la feuille de leur source.
 *
 * Ce composant ne connaît aucun style : il pose la structure que la feuille
 * attend (une carte, ses couches), les attributs qu'elle lit, et les deux
 * images propres au tirage. La lumière arrive par les variables que le parent
 * écrit (`applyFoilPointerCss`).
 */
export function FoilSheetLayers({
  sheet,
  seed,
  mask,
  engraving,
  glow,
}: {
  sheet: FoilSheetStyle;
  /** Ce qui distingue cette carte : fixe la place de ses grains. */
  seed: string;
  /** Où la carte brille. */
  mask: string;
  /** Ce que la brillance dessine ; sans gravure, la zone elle-même. */
  engraving: string | null;
  glow?: string | null;
}) {
  const [x, y] = cardSeed(seed);
  return (
    <>
      <link rel="stylesheet" href={sheet.href} precedence="foil-sheet" />
      <div
        aria-hidden
        {...sheet.attributes}
        className={cn("foil-sheet card interactive masked", sheet.scope)}
        style={
          {
            "--mask": cssUrl(mask),
            "--foil": cssUrl(engraving ?? mask),
            "--seedx": x,
            "--seedy": y,
            "--cosmosbg": `${Math.floor(x * 734)}px ${Math.floor(y * 1280)}px`,
            "--card-scale": 1,
            ...(glow ? { "--card-glow": glow } : {}),
          } as CSSProperties
        }
      >
        {sheet.layers.map((layer) => (
          <div key={layer} className={layer} />
        ))}
      </div>
    </>
  );
}
