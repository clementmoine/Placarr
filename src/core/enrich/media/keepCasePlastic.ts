/**
 * Keep-case polycarbonate tint for CaseBox3D plastic edges.
 *
 * Distinctive shell colours (PS2 blue, Switch 2 red, Wii U blue…) only when the
 * platform ships a polycarbonate keep-case — cardboard-era keys are handled by
 * CaseBox3D's spine-wrap mode instead (`usesKeepCaseShell`).
 */

import {
  isBluRayFormatLabel,
  isCdRomFormatLabel,
  isDvdFormatLabel,
} from "@/core/enrich/media/opticalDisc";

export type KeepCasePlasticRecipe = {
  /** Mid-tone CSS color for the polycarbonate shell. */
  base: string;
  /** Lighter rim / highlight stop. */
  highlight: string;
  /** Darker recess stop. */
  shade: string;
};

/** Translucent black / anthracite — modern Sony / default DVD-style. */
const SMOKE: KeepCasePlasticRecipe = {
  base: "oklch(0.22 0.01 260)",
  highlight: "oklch(0.32 0.012 260)",
  shade: "oklch(0.14 0.008 260)",
};

/** Clear gray-white polycarbonate — DS / Switch keep-cases. */
const CLEAR_TRANSLUCENT: KeepCasePlasticRecipe = {
  base: "oklch(0.88 0.01 250)",
  highlight: "oklch(0.95 0.006 250)",
  shade: "oklch(0.72 0.015 250)",
};

const RECIPES: Record<string, KeepCasePlasticRecipe> = {
  // Sony
  ps1: {
    base: "oklch(0.18 0.01 260)",
    highlight: "oklch(0.28 0.012 260)",
    shade: "oklch(0.1 0.008 260)",
  },
  ps2: {
    base: "oklch(0.38 0.14 255)",
    highlight: "oklch(0.48 0.16 255)",
    shade: "oklch(0.24 0.12 255)",
  },
  ps3: SMOKE,
  ps4: {
    base: "oklch(0.2 0.03 250)",
    highlight: "oklch(0.3 0.04 250)",
    shade: "oklch(0.12 0.02 250)",
  },
  ps5: {
    base: "oklch(0.2 0.035 250)",
    highlight: "oklch(0.3 0.045 250)",
    shade: "oklch(0.12 0.025 250)",
  },
  psp: SMOKE,
  psvita: SMOKE,

  // Microsoft — green-tinted translucent
  xbox: {
    base: "oklch(0.32 0.12 145)",
    highlight: "oklch(0.42 0.14 145)",
    shade: "oklch(0.2 0.1 145)",
  },
  xbox360: {
    base: "oklch(0.55 0.02 100)",
    highlight: "oklch(0.7 0.025 100)",
    shade: "oklch(0.38 0.015 100)",
  },
  xboxone: {
    base: "oklch(0.28 0.08 145)",
    highlight: "oklch(0.38 0.1 145)",
    shade: "oklch(0.16 0.06 145)",
  },
  xboxseries: {
    base: "oklch(0.26 0.09 145)",
    highlight: "oklch(0.36 0.11 145)",
    shade: "oklch(0.15 0.07 145)",
  },

  // Nintendo optical keep-cases
  gamecube: SMOKE,
  wii: {
    base: "oklch(0.78 0.02 250)",
    highlight: "oklch(0.9 0.015 250)",
    shade: "oklch(0.58 0.025 250)",
  },
  wiiu: {
    base: "oklch(0.42 0.12 250)",
    highlight: "oklch(0.55 0.14 250)",
    shade: "oklch(0.28 0.1 250)",
  },
  switch: CLEAR_TRANSLUCENT,
  switch2: {
    base: "oklch(0.42 0.18 25)",
    highlight: "oklch(0.52 0.2 25)",
    shade: "oklch(0.28 0.15 25)",
  },
  ds: CLEAR_TRANSLUCENT,
  "3ds": {
    // Retail 3DS keep-cases are the same clear/white plastic family as Wii.
    base: "oklch(0.92 0.008 250)",
    highlight: "oklch(0.97 0.005 250)",
    shade: "oklch(0.78 0.012 250)",
  },

  // Films et albums (clé = format du support, `mediaCaseShell`)
  dvd: {
    base: "oklch(0.17 0.005 260)",
    highlight: "oklch(0.27 0.008 260)",
    shade: "oklch(0.1 0.004 260)",
  },
  bluray: {
    base: "oklch(0.45 0.13 250)",
    highlight: "oklch(0.58 0.14 250)",
    shade: "oklch(0.3 0.11 250)",
  },
  "audio-cd": CLEAR_TRANSLUCENT,

  // Sega
  dreamcast: {
    base: "oklch(0.72 0.06 70)",
    highlight: "oklch(0.85 0.05 70)",
    shade: "oklch(0.5 0.07 55)",
  },
  saturn: {
    base: "oklch(0.35 0.02 260)",
    highlight: "oklch(0.48 0.025 260)",
    shade: "oklch(0.22 0.015 260)",
  },
};

/**
 * Plastic shell recipe for a video-game platform key.
 * Unknown / cardboard-era platforms → generic smoke (never a guessed brand hue).
 */
export function keepCasePlasticRecipe(
  platformKey?: string | null,
): KeepCasePlasticRecipe {
  const key = (platformKey || "").toLowerCase().trim();
  if (!key) return SMOKE;
  return RECIPES[key] ?? SMOKE;
}

/**
 * True when retail copies ship in a polycarbonate keep-case (PS2, Switch…).
 * Cardboard-era platforms (N64, Game Boy…) use the spine-wrap box instead.
 */
export function usesKeepCaseShell(platformKey?: string | null): boolean {
  const key = (platformKey || "").toLowerCase().trim();
  return Boolean(key && Object.prototype.hasOwnProperty.call(RECIPES, key));
}

/** Coque d'un boîtier de film ou d'album, lue sur un format déclaré. */
export type MediaCaseShell = "dvd" | "bluray" | "audio-cd";

/**
 * Le format déclaré (fait `media-format`, sinon nom de l'étagère) donne la
 * coque : boîtier DVD noir, Blu-ray bleu, boîtier cristal de CD. Un autre
 * format (vinyle, VHS…) n'en reçoit pas : pas de coque devinée.
 */
export function mediaCaseShell(format?: string | null): MediaCaseShell | null {
  if (isBluRayFormatLabel(format)) return "bluray";
  if (isDvdFormatLabel(format)) return "dvd";
  if (isCdRomFormatLabel(format)) return "audio-cd";
  return null;
}

/** Épaisseur rapportée à la hauteur, sans scan de la tranche (mesures du commerce). */
const MEDIA_CASE_DEPTH: Record<MediaCaseShell, number> = {
  // 14 mm pour 190 mm
  dvd: 0.074,
  // 11 mm pour 171 mm
  bluray: 0.064,
  // 10 mm pour 142 mm (boîtier cristal standard)
  "audio-cd": 0.07,
};

export function caseShellDepthRatio(shell?: string | null): number | null {
  const key = (shell || "").toLowerCase().trim();
  return Object.prototype.hasOwnProperty.call(MEDIA_CASE_DEPTH, key)
    ? MEDIA_CASE_DEPTH[key as MediaCaseShell]
    : null;
}
