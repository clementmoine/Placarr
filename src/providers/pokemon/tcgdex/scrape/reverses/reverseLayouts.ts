/** Zone brillante des reverses, par mise en page (`curated/reverse-foils.json`). */
import {
  type Ellipse,
  foilMask,
  type FrameDepth,
  MASK_FRAME,
  type PixelBox,
} from "@/providers/shared/cardFoilMask/foilMask";

import type { TcgdexCardFact } from "../../cardFacts";
import reverseFoils from "../../curated/reverse-foils.json";
import { REVERSE_FINISH } from "../../reverseFoils";

const { width: WIDTH, height: HEIGHT } = MASK_FRAME;

export type Layout = {
  id: string;
  sets: string[];
  category: string;
  material: string;
  window: PixelBox;
  frame: FrameDepth;
  corners?: number;
  /** Tout sauf l'illustration, l'illustration, ou son décor seul. */
  zone: "body" | "window" | "background";
  /** Pastille d'évolution posée sur l'illustration (centre, rayons). */
  badge?: Ellipse;
};

const REFUSED = new Set<string>(reverseFoils.refused);
/** Détourage faux, relu à l'œil : la carte garde son scan. */
export const isRefusedReverse = (cardId: string) => REFUSED.has(cardId);

export const REVERSE_LAYOUTS =
  reverseFoils.layouts as unknown as readonly Layout[];

const setOf = (cardId: string) => cardId.slice(0, cardId.lastIndexOf("-"));

/** `null` : pas de reverse attestée, ou zone inconnue. */
export function reverseLayoutOf(
  card: Pick<TcgdexCardFact, "id" | "category" | "finishes">,
): Layout | null {
  if (!card.finishes?.includes(REVERSE_FINISH)) return null;
  const setId = setOf(card.id);
  return (
    REVERSE_LAYOUTS.find(
      ({ sets, category }) =>
        category === card.category && sets.includes(setId),
    ) ?? null
  );
}

/** Blanc = brillant. */
export function reverseMaskSvg({
  window,
  frame,
  corners = 0,
  zone,
}: Layout): string {
  const [left, top, right, bottom] = window;
  const [fl, ft, fr, fb] = frame;
  const r = corners;
  if (zone !== "body") {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}"><rect width="100%" height="100%" fill="#000"/><rect x="${left}" y="${top}" width="${right - left}" height="${bottom - top}" fill="#fff"/></svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}"><rect width="100%" height="100%" fill="#000"/><rect x="${fl}" y="${ft}" width="${WIDTH - fl - fr}" height="${HEIGHT - ft - fb}" rx="${Math.min(fl, 6)}" fill="#fff"/><path d="M${left + r} ${top}H${right}V${bottom}H${left + r}a${r} ${r} 0 0 1 ${-r} ${-r}V${top + r}a${r} ${r} 0 0 1 ${r} ${-r}z" fill="#000"/></svg>`;
}

/** Décor de l'illustration : la fenêtre moins le Pokémon et la pastille. */
export const backgroundMask = (
  { window, badge }: Pick<Layout, "window" | "badge">,
  subject: ArrayLike<number>,
  evolved: boolean,
): Uint8Array =>
  foilMask(
    { window, matte: { ellipses: badge && evolved ? [badge] : [] } },
    subject,
  );
