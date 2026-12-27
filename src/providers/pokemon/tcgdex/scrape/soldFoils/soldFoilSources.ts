/** Foils attestés d'une carte, lus chez TCGplayer et TCGdex. */
import { crosswalkNumberKey } from "@/providers/shared/setCrosswalk/learnSetCrosswalk";
import {
  tcgplayerProductUrl,
  type TcgplayerGroup,
} from "@/providers/shared/tcgplayerCatalogue/groupIndex";
import { textMatchKey } from "@/lib/text/fold";

import soldFoils from "../../curated/sold-foils.json";
import type { TcgdexCardFact } from "../../cardFacts";
import type { SoldFoil } from "../../soldFoils";
import type { EraLayout } from "../communityMasks/generatedSources";

type SoldLayout = EraLayout & {
  series: readonly string[];
  category: string;
  /** Cartes Dresseur concernées ; toutes sans ce champ. */
  trainerTypes?: readonly string[];
};

const FOILS = soldFoils.foils;
const LAYOUTS = soldFoils.layouts as unknown as readonly SoldLayout[];
const MATERIAL = new Map(FOILS.map((foil) => [foil.finish, foil.material]));
const byName = (source: "tcgplayer" | "tcgdex") =>
  new Map(
    FOILS.flatMap((foil) =>
      foil[source].map((name) => [name.toLowerCase(), foil.finish] as const),
    ),
  );
const TCGPLAYER_NAMES = byName("tcgplayer");
const TCGDEX_NAMES = byName("tcgdex");

type CatalogueCard = {
  id: string;
  name: string;
  /** Total imprimé après la barre ; `null` pour une série de promos. */
  official: number | null;
  promo: boolean;
};

/** `Eevee - 101/149 (Cosmos Holo)`, `Tepig 15/114` ou `Hoothoot - 126`. */
const productTitle = (title: string) =>
  textMatchKey(
    title
      .replace(/\([^)]*\)/g, " ")
      .replace(/(\s-)?\s[A-Z]*\d+[a-z]?(\/\d+)?\s*$/, ""),
  );

/**
 * Produits dont le nom dit le foil, par carte. Le numéro, le total imprimé et
 * le titre doivent désigner une seule carte ; un numéro sans total ne vaut que
 * pour les promos.
 */
export function soldFoilsOnTcgplayer(
  groups: readonly Pick<TcgplayerGroup, "name" | "cards">[],
  cards: readonly CatalogueCard[],
): Map<string, { finish: string; sourceUrl: string }[]> {
  const byNumber = Map.groupBy(cards, ({ id }) =>
    crosswalkNumberKey(id.slice(id.lastIndexOf("-") + 1)),
  );
  const out = new Map<string, { finish: string; sourceUrl: string }[]>();
  for (const { name: groupName, cards: products } of groups) {
    for (const { productId, number, title } of products) {
      const finish = [...title.matchAll(/\(([^)]*)\)/g)]
        .map(([, label]) => TCGPLAYER_NAMES.get(label!.trim().toLowerCase()))
        .find(Boolean);
      if (!finish) continue;
      const total = /\/\s*(\d+)/.exec(number)?.[1];
      const lettered = /^[a-z]/i.test(number);
      if (!total && !lettered && !/promo/i.test(groupName)) continue;
      const named = productTitle(title);
      const [card, ...others] = (
        byNumber.get(crosswalkNumberKey(number)) ?? []
      ).filter(
        ({ name, official, promo }) =>
          textMatchKey(name) === named &&
          (total ? official === Number(total) : promo),
      );
      if (!card || others.length > 0) continue;
      const known = out.get(card.id) ?? [];
      if (known.some((foil) => foil.finish === finish)) continue;
      out.set(card.id, [
        ...known,
        { finish, sourceUrl: tcgplayerProductUrl(productId) },
      ]);
    }
  }
  return out;
}

/** Foils que TCGdex nomme parmi les holos ordinaires de la carte. */
export function namedHolo(
  holoFoils: TcgdexCardFact["holoFoils"],
): { finish: string; sole?: boolean }[] {
  return (holoFoils ?? []).flatMap((name) => {
    const finish = name && TCGDEX_NAMES.get(name.toLowerCase());
    if (!finish) return [];
    return [{ finish, ...(holoFoils!.length === 1 ? { sole: true } : {}) }];
  });
}

/** Une ligne par finition ; la première source citée garde le lien. */
export function mergeSoldFoils(
  attested: readonly Omit<SoldFoil, "material">[],
): SoldFoil[] {
  return [...Map.groupBy(attested, ({ finish }) => finish)].map(
    ([finish, rows]) => ({
      finish,
      material: MATERIAL.get(finish)!,
      ...(rows.some(({ sole }) => sole) ? { sole: true } : {}),
      langs: [...new Set(rows.flatMap(({ langs }) => langs))],
      sourceUrl: rows[0]!.sourceUrl,
    }),
  );
}

/** Mise en page à détourer, ou `null` : pleine illustration, époque inconnue. */
export function soldLayoutOf(
  card: Pick<TcgdexCardFact, "id" | "category" | "rarity" | "trainerType">,
): SoldLayout | null {
  if (!card.rarity || !soldFoils.rarities.includes(card.rarity)) return null;
  const prefix = /^[a-z]+/.exec(card.id)?.[0] ?? "";
  return (
    LAYOUTS.find(
      ({ series, category, trainerTypes }) =>
        category === card.category &&
        series.includes(prefix) &&
        (!trainerTypes || trainerTypes.includes(card.trainerType ?? "")),
    ) ?? null
  );
}
