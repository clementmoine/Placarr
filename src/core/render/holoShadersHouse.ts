import type { HoloShader } from "@/core/render/holoShaders";
import {
  MOTIF_IDS,
  type MotifId,
  motifCardSvg,
  svgUrl,
} from "@/core/render/motifTile";
import { squareConfettiTile } from "@/core/render/squareConfettiTile";

/**
 * The looks this project drew before the publisher's own were transcribed.
 *
 * Ours, entirely: four CSS gradients and a turbulence grain, no external
 * texture. They were replaced in `b3e104b0` — not because they were bad, but
 * because every finish rendered identically through them, so an Enchanted print
 * and a common silver one were indistinguishable. Publisher recipes solved the
 * *distinctness* problem; these still have a character worth keeping in view.
 *
 * `aurora` is the one with real evidence behind it: its stops were measured off
 * a recording of the publisher's app, where between two frames the card's right
 * half moved 30–88 per channel while the left barely shifted, and the movement
 * was chromatic rather than a brightness change. That is one wide soft band
 * travelling and changing hue — hence stops that are few, far apart and
 * desaturated, where the everyday foil repeats a tight spectrum.
 *
 * Converted to the current shape: the old renderer dodged the sweep and the
 * grain onto the artwork as two masked layers with their own filters, which
 * this shape has no room for. They are folded into one layer here, the grain
 * screened over the sweep. Close in character, not byte-identical to what
 * shipped then — nothing pins these, so nothing pretends otherwise.
 */

/** Fractal noise as facets. Inline so a look needs no asset to exist. */
const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='g'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='1.1' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23g)'/%3E%3C/svg%3E\")";

const VERTICAL_SPECTRUM =
  "repeating-linear-gradient(90deg, #ff8a9b 0%, #ffe08a 10%, #9dffc4 20%, #8adcff 30%, #c4a2ff 40%, #ff8a9b 50%)";
const FINE_LINES =
  "linear-gradient(90deg, #555 0%, #bbb 30%, #777 45%, #ccc 70%, #555 100%)";

export const HOUSE_HOLO_SHADER_IDS = [
  "rainbowBands",
  "aurora",
  "sheen",
  "sparkle",
  "etch",
  "flare",
  "kayouLenticular",
  "squareConfetti",
  "refractor",
  "mirror",
  ...MOTIF_IDS,
] as const;

export type HouseHoloShaderId = (typeof HOUSE_HOLO_SHADER_IDS)[number];

export function isHouseHoloShaderId(
  value: unknown,
): value is HouseHoloShaderId {
  return (
    typeof value === "string" &&
    (HOUSE_HOLO_SHADER_IDS as readonly string[]).includes(value)
  );
}

/**
 * How far off-centre the light is, 0 → 1, with a rest value.
 *
 * `HoloCardImage` writes this on the DOM node rather than through React style,
 * so before the first pointer or idle frame the property does not exist at all
 * — a `calc()` without the fallback resolves to nothing and drops the whole
 * filter.
 */
const OFF_CENTRE = "var(--pointer-from-center, 0)";

/**
 * A filter that answers the light instead of ignoring it.
 *
 * Every look here used a constant string, so the pointer slid gradients around
 * and nothing ever flared: the card coasted where a real foil catches the light
 * at an angle and lets it go when you face it. `base + swing × offCentre` is the
 * cheapest honest version of that.
 */
function lit(base: number, swing: number): string {
  return `calc(${base} + ${OFF_CENTRE} * ${swing})`;
}

/** Teintes d'un motif : la bande irisée n'allume que celles qui lui répondent. */
const MOTIF_COLORS = [
  "#ff9aa8",
  "#ffe28a",
  "#a4ffc0",
  "#8fe0ff",
  "#a9a6ff",
  "#f3a4ff",
];

/** Moulin : cinq pales prennent la lumière, les cinq autres restent sombres. */
const PINWHEEL_COLORS = ["#ffffff", "#3c3c3c"];

/** Acid wash : le spectre dans l'ordre, puis l'ombre, le long du relief. */
const ACID_WASH_COLORS = [
  "#ff8a80",
  "#ffc46b",
  "#f4ff8a",
  "#8effa0",
  "#7fe6ff",
  "#8f9bff",
  "#5a5a66",
  "#4a4a55",
  "#5a5a66",
];

/** Trames serrées : une partie des points reste éteinte, sinon tout blanchit. */
const DIMMED_COLORS = [...MOTIF_COLORS, "#565656", "#747474", "#4a4a4a"];

const COLORS_OF: Partial<Record<MotifId, readonly string[]>> = {
  pinwheels: PINWHEEL_COLORS,
  acidWash: ACID_WASH_COLORS,
  bigGlitter: DIMMED_COLORS,
  disco: DIMMED_COLORS,
};

/** Entre les formes : assez sombre pour que les formes ressortent, sans éteindre la carte. */
const MOTIF_BETWEEN = "#6c6c6c";
/** Formes fines : sur ce gris elles se perdent, la vraie carte y est sombre. */
const BETWEEN_OF: Partial<Record<MotifId, string>> = {
  sequins: "#3c3c3c",
  acidWash: "#1c1c1c",
};

/** Foils sous le texte : en lumière dure ils peindraient par-dessus l'encre. */
const UNDER_TEXT: readonly MotifId[] = ["bursts", "bigGlitter"];

/**
 * Bande irisée qui se répète sans raccord : d'un coin à l'autre, un bord du
 * carreau à l'autre vaut exactement la moitié du dégradé, d'où les 50 %.
 */
const MOTIF_BAND =
  "repeating-linear-gradient(to bottom right, #ff4d6d 0%, #ffd84d 8%, #4dff9a 17%, #4dc8ff 26%, #8a5cff 34%, #1a1a2a 42%, #ff4d6d 50%)";

/**
 * Motif multiplié par une bande irisée. En lumière dure, les formes ressortent
 * aussi sur une image claire ; un simple éclaircissement les y effaçait. Sous du
 * texte, l'incrustation : elle garde noire l'encre de la carte.
 */
const motifShader = (id: MotifId): HoloShader => ({
  id,
  backgroundImage: `${svgUrl(motifCardSvg(id, COLORS_OF[id] ?? MOTIF_COLORS, BETWEEN_OF[id] ?? MOTIF_BETWEEN))}, ${MOTIF_BAND}`,
  backgroundRepeat: "no-repeat, repeat",
  backgroundSize: "100% 100%, 300% 300%",
  backgroundPosition: "center, var(--combined) center",
  backgroundBlendMode: "multiply, normal",
  mixBlendMode: UNDER_TEXT.includes(id) ? "overlay" : "hard-light",
  opacity: 0.6,
  pointerFalloff: false,
  filter: `brightness(${lit(1.05, 0.35)})`,
});

const HOUSE_SHADERS: Readonly<Record<HouseHoloShaderId, HoloShader>> = {
  /** Tight repeating spectrum: what every foil used to look like. */
  rainbowBands: {
    id: "rainbowBands",
    backgroundImage: `repeating-linear-gradient(115deg, #ff6b8b 0%, #ffe066 12%, #6bffb8 24%, #6bd5ff 36%, #b98bff 48%, #ff6b8b 60%), ${GRAIN}`,
    backgroundRepeat: "repeat, repeat",
    backgroundSize: "300% 300%, 160px 160px",
    backgroundPosition: "var(--combined) center, center",
    backgroundBlendMode: "screen",
    /*
      `overlay`, not `color-dodge`. Dodge divides by the inverse of the blend
      layer, so on a base that is already near white it saturates instantly and
      the print underneath disappears. A gold Pokémon full-art measures a mean
      luminance of 183/255 with 60% of its pixels above 200, under a mask
      covering 57% of the card — dodge turned it into a flat yellow slab.
      Overlay keeps the artwork's own luminance and tints it instead.
    */
    mixBlendMode: "overlay",
    opacity: 0.55,
    // No pre-darkening: that only existed to survive dodge's blow-out.
    // Tilt the card away and the spectrum sharpens and deepens.
    filter: `contrast(${lit(1.15, 0.5)}) saturate(${lit(1.2, 0.9)})`,
  },

  /** One wide pastel band travelling and changing hue — see the file header. */
  aurora: {
    id: "aurora",
    backgroundImage: `repeating-linear-gradient(to bottom right, #ffd9ec 0%, #cbb2ff 9%, #9fe8ff 18%, #d8ffe6 26%, #fff0b8 34%, #ffc2dd 42%, #ffd9ec 50%), ${GRAIN}`,
    backgroundRepeat: "repeat, repeat",
    // Wider than the banded look on purpose: one pass covers the card, so what
    // crosses it is a single light rather than a stack of stripes.
    // `--combined` va jusqu'à 200 % : ralenti, le carreau couvre toujours la carte.
    backgroundSize: "520% 520%, 190px 190px",
    backgroundPosition: "calc(var(--combined) * 0.38) center, center",
    backgroundBlendMode: "screen",
    // Same reasoning as `rainbowBands` — and this one carried the highest
    // opacity of the four, so it was the worst offender on a gold full-art.
    mixBlendMode: "overlay",
    opacity: 0.6,
    // Gentler swing than the banded look: one wide band, one slow bloom.
    filter: `contrast(${lit(1.05, 0.3)}) saturate(${lit(1.15, 0.6)})`,
  },

  /** One soft warm highlight, no spectrum: smooth, not diffracting. */
  sheen: {
    id: "sheen",
    // Éteint avant les bords du carreau : ils passent sur la carte.
    backgroundImage: `linear-gradient(115deg, transparent 30%, rgba(255,255,255,0.75) 45%, rgba(255,236,180,0.9) 50%, rgba(255,255,255,0.75) 55%, transparent 70%), ${GRAIN}`,
    backgroundRepeat: "no-repeat, repeat",
    backgroundSize: "200% 200%, 150px 150px",
    backgroundPosition: "var(--combined) center, center",
    backgroundBlendMode: "screen",
    // Lowest opacity of the four already, so dodge hurt it least — but a
    // highlight that erases what it crosses is not a highlight.
    mixBlendMode: "overlay",
    opacity: 0.4,
    // A specular highlight blooms as the light leaves centre, then fades.
    filter: `brightness(${lit(0.95, 0.5)}) contrast(${lit(1.1, 0.35)})`,
  },

  /** Mostly tooth: the light comes from the facets, not a travelling band. */
  sparkle: {
    id: "sparkle",
    backgroundImage: `${GRAIN}, repeating-linear-gradient(100deg, #fff6d5 0%, #ffffff 20%, #ffe9f5 40%, #ffffff 60%, #fff6d5 80%)`,
    backgroundRepeat: "repeat, repeat",
    backgroundSize: "110px 110px, 220% 220%",
    backgroundPosition: "center, var(--combined) center",
    backgroundBlendMode: "screen",
    /*
      Overlay keeps this one's character rather than costing it: the grain's
      bright facets still lighten and its dark ones still darken, which is what
      separates glitter from a uniform haze. Under dodge the facets survived but
      the card beneath them did not.
    */
    mixBlendMode: "overlay",
    opacity: 0.5,
    // The facets pop hardest off-axis, which is what glitter does.
    filter: `contrast(${lit(1.6, 1.1)})`,
  },

  /**
   * Cold-foil / etch plate coat. Drawn through the per-print etch mask
   * (`_CardEtch`) — a soft specular, not a spectrum. Kept quieter than `sheen`
   * so it reads as stamped metal rather than another holo layer.
   */
  etch: {
    id: "etch",
    backgroundImage: `linear-gradient(118deg, transparent 25%, rgba(255,255,255,0.55) 48%, rgba(255,240,210,0.7) 52%, rgba(255,255,255,0.55) 56%, transparent 75%)`,
    backgroundRepeat: "no-repeat",
    backgroundSize: "220% 220%",
    backgroundPosition: "var(--background-x, 50%) center",
    mixBlendMode: "soft-light",
    opacity: 0.35,
    filter: `brightness(${lit(0.98, 0.35)}) contrast(${lit(1.15, 0.4)})`,
  },

  /**
   * Gallery shimmer — Pokémon TCG `card__shine` lobe, Lorcana/Pokémon motion.
   *
   * The plainest look here on purpose. It suits a pack whose foil was never
   * captured: a spectrum would invent detail we do not have, while a glint
   * only claims "this copy is shiny", which is exactly what we do know.
   *
   * Paint: `.holo-flare-shimmer` (`globals.css`) — soft white lobe, -45°,
   * `soft-light` on the lobe only. Motion: `--combined` (pointer + idle lean
   * blend on mouse out), same handoff as every other CSS foil. Inline
   * `background-*` stay empty so we do not redraw a second band.
   */
  flare: {
    id: "flare",
    backgroundImage: "none",
    backgroundRepeat: "no-repeat",
    backgroundSize: "auto",
    backgroundPosition: "center",
    // Blend lives on the lobe pseudo (`.holo-flare-shimmer__sweep::after`),
    // not this full-card layer — soft-light on the rect fringes past rounded
    // corners onto the page. `normal` here keeps the wrapper a pure clip.
    mixBlendMode: "normal",
    /*
      No pointer falloff. That mask fades the foil to nothing 68% out from the
      cursor, which suits a textured holo — light only reads where you point.
      Here it cut the band into a patch around the pointer, so the glint never
      crossed the card: the one thing this look is.
    */
    pointerFalloff: false,
    layerClassName: "holo-flare-shimmer",
    // Brightest as the card turns away from you, which is when a real foil
    // catches the light; settles as you face it.
    filter: `brightness(${lit(0.95, 0.5)})`,
  },

  /**
   * Kayou HR lenticular — the flip lives on the art layer (sprite crop). This
   * coat is a light glint only; `pointerFalloff: false` so it crosses the
   * whole face like a physical lenticular laminate.
   */
  kayouLenticular: {
    id: "kayouLenticular",
    backgroundImage: `linear-gradient(-45deg, transparent 46%, rgba(255,255,255,0.55) 50%, transparent 54%)`,
    backgroundRepeat: "no-repeat",
    backgroundSize: "250% 250%",
    backgroundPosition: "var(--combined) center",
    mixBlendMode: "soft-light",
    opacity: 0.45,
    pointerFalloff: false,
    filter: `brightness(${lit(0.98, 0.25)})`,
  },

  /**
   * Éclats de confettis : chacun a sa couleur, et la bande irisée qui passe
   * dessous les allume et les éteint une par une (`difference`), au lieu de
   * balayer la carte d'un seul trait.
   */
  squareConfetti: {
    id: "squareConfetti",
    backgroundImage: `${squareConfettiTile()}, repeating-linear-gradient(115deg, #ff6b8b 0%, #ffe066 12%, #6bffb8 24%, #6bd5ff 36%, #b98bff 48%, #ff6b8b 60%)`,
    backgroundRepeat: "repeat, repeat",
    // 63 × 88 : la hauteur suit la largeur, les paillettes restent carrées.
    backgroundSize: "50% 35.8%, 300% 300%",
    backgroundPosition: "center, var(--combined) center",
    backgroundBlendMode: "difference, normal",
    mixBlendMode: "hard-light",
    opacity: 0.6,
    pointerFalloff: false,
    filter: `saturate(0.8) brightness(${lit(1.4, 0.3)})`,
  },

  /** Arc-en-ciel uni en larges bandes verticales, à fines lignes. */
  refractor: {
    id: "refractor",
    backgroundImage: `${FINE_LINES}, ${VERTICAL_SPECTRUM}`,
    backgroundRepeat: "repeat, repeat",
    backgroundSize: "7px 100%, 200% 100%",
    backgroundPosition: "center, var(--combined) center",
    backgroundBlendMode: "soft-light, normal",
    mixBlendMode: "overlay",
    opacity: 0.75,
    pointerFalloff: false,
    filter: `saturate(${lit(0.8, 0.5)}) brightness(${lit(1.05, 0.2)})`,
  },

  /** Miroir argenté, sans motif ni couleur : le reflet clair glisse, c'est tout. */
  mirror: {
    id: "mirror",
    // Mêmes gris aux deux bouts : le dégradé se répète sans couture. Assez
    // serré pour qu'un des deux reflets soit toujours sur la carte.
    backgroundImage:
      "linear-gradient(90deg, #3a3b3d 0%, #6d6e70 18%, #f4f5f6 34%, #a9abad 44%, #4b4c4e 60%, #d5d7d9 78%, #3a3b3d 100%)",
    backgroundRepeat: "repeat",
    backgroundSize: "150% 100%",
    backgroundPosition: "var(--combined) center",
    mixBlendMode: "hard-light",
    opacity: 0.7,
    pointerFalloff: false,
    filter: `brightness(${lit(1, 0.25)})`,
  },

  ...(Object.fromEntries(
    MOTIF_IDS.map((id) => [id, motifShader(id)]),
  ) as Record<MotifId, HoloShader>),
};

export function houseHoloShader(id: HouseHoloShaderId): HoloShader {
  return HOUSE_SHADERS[id];
}

/**
 * Every house look answers to its own name.
 *
 * Not a formality: a look is resolved, handed down as `shader.id`, and resolved
 * again by the face. Declaring `silver` here — which the old Lorcana-only `id`
 * type forced — sent every Pokémon card back through Lorcana's silver recipe.
 */
export function houseHoloShaderIdsAreSelfNaming(): boolean {
  return HOUSE_HOLO_SHADER_IDS.every((id) => HOUSE_SHADERS[id].id === id);
}
