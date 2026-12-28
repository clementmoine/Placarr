/** Séries à reconstituer et mises en page, lues dans `curated/set-foils.json`. */
import setFoils from "../../curated/set-foils.json";
import type { FaceBox } from "./reprintFace";

/** Série dont la Sync lit les finitions vendues. */
export type SetFinishes = {
  setId: string;
  observedAt: string;
  /** Série TCGplayer dont la vente atteste les finitions. */
  tcgplayerGroup?: number;
  /** Finition de toute la série, absente de TCGplayer, et le scan témoin. */
  finish?: { value: string; sourceUrl: string };
};

/** Série dont le motif de foil est attesté : ses cartes sont refaites. */
export type SetFoil = SetFinishes & {
  foil: string;
  zone: "window" | "windowAndBorder";
  evidence: string;
  /** Logo imprimé en plus, relevé sur les scans de la série `from`. */
  stamp?: { box: FaceBox; from: string };
  /**
   * Cartes dont les scans habituels cachent le foil, et la page Pokéllector qui
   * le montre. À regarder carte par carte : en 2021, la même source ne montre
   * que la version mate, et la mesure s'y trompe.
   */
  foilScan?: { page: string; code: string; cards: readonly string[] };
};

export type CardLayout = {
  liveSets: readonly string[];
  window: FaceBox;
  /** Numéro et symbole de série, repris du scan. */
  numberBox: FaceBox;
  /** Numéro seul, quand il ne tient pas dans la même zone que le symbole. */
  digitsBox?: FaceBox;
  /** Le code imprimé porte la langue : ne pas le reprendre d'une autre. */
  numberByLanguage?: boolean;
  stage: {
    medallion: readonly [number, number, number];
    bannerBottom: number;
  };
};

export const SET_FOILS = setFoils.sets as unknown as readonly SetFoil[];
/** Séries brillantes dont aucune source ne nomme le motif. */
export const SET_FINISHES = setFoils.finishes as readonly (SetFinishes & {
  foil?: undefined;
})[];
const LAYOUTS = setFoils.layouts as unknown as readonly CardLayout[];

/** Mise en page d'une carte TCG Live (`sv3_fr_038`), `null` si inconnue. */
export function layoutOfBundle(bundle: string): CardLayout | null {
  const lead = /^[a-z]+/.exec(bundle)?.[0] ?? "";
  return (
    LAYOUTS.find((layout) =>
      layout.liveSets.some((stem) => lead.startsWith(stem)),
    ) ?? null
  );
}
