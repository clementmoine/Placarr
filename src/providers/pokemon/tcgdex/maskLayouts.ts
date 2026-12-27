/** Mises en page de foil proposées au banc d'essai des masques de l'admin. */
import type { PixelBox } from "@/providers/shared/cardFoilMask/foilMask";
import type { PackMaskLayout } from "@/types/cataloguePackHooks";

import generatedFoils from "./curated/generated-foils.json";
import reverseFoils from "./curated/reverse-foils.json";
import soldFoils from "./curated/sold-foils.json";
import type { EraLayout } from "./scrape/communityMasks/generatedSources";

type DeclaredLayout = EraLayout & {
  sets?: readonly string[];
  series?: readonly string[];
  rarities?: readonly string[];
  category?: string;
  trainerTypes?: readonly string[];
};

const DECLARED = [
  ...generatedFoils.eras,
  ...soldFoils.layouts,
  // Les reverses dont seul le décor brille ; les autres n'ont rien à détourer.
  ...reverseFoils.layouts
    .filter(({ zone }) => zone === "background")
    .map(({ sets, category, window }) => ({ sets, category, window })),
] as unknown as readonly DeclaredLayout[];

/** `pokemon:sm4-30` comme `sm4_en_030`. */
const setOf = (printKey: string): string =>
  printKey.replace(/^[^:]*:/, "").replace(/(_[a-z]+_|-)[^-_]+$/, "");

/** Mises en page déclarées pour la série de cette carte, à l'état de base. */
export function pokemonMaskLayouts(printKey: string): PackMaskLayout[] {
  const set = setOf(printKey);
  const series = /^[a-z]+/.exec(set)?.[0] ?? "";
  return DECLARED.filter(
    ({ sets, series: all }) => sets?.includes(set) || all?.includes(series),
  ).map(
    ({ zone, window, depicts, frame, rarities, category, trainerTypes }) => ({
      label: [
        trainerTypes?.join(", ") ??
          category ??
          rarities?.filter((name) => name !== "*").join(", "),
        zone,
        (window as PixelBox).join(" "),
      ]
        .filter(Boolean)
        .join(" · "),
      layout: { zone, window, depicts, frame },
    }),
  );
}
