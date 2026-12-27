/**
 * Liens entre cartes Naruto Data Carddass (ADR-060).
 *
 * - **Même carte** : la référence imprimée (`DN-001T`) ; une seule fiche par
 *   référence, même quand une vague suivante la reprend.
 * - **Vague** et **édition** : les pages « cardbattle » de 火の国庵 disent dans
 *   quelle vague sort une carte et si elle y est reprise (`再録`) ou redessinée.
 * - **Personnage** : la checklist ne donne qu'un nom, sans type. Tout lien est
 *   donc **déduit** : le nom est celui d'un ninja du Carddass, ou un nom
 *   japonais porté par plusieurs cartes. Les titres d'annonces sont écartés.
 */
import {
  readCataloguePrints,
  readSourcePage,
  type CataloguePrint,
} from "@/providers/shared/cardCatalogue/relationPrints";
import { createRelationGroups } from "@/providers/shared/cardCatalogue/relationGroups";
import { loadNarutoCarddassCharacterTitles } from "@/providers/naruto/narutocarddass/cardRelations";
import { hinokunianPageUrl } from "@/providers/naruto/narutocarddass/parse/hinokunian";
import {
  loadHinokunianFacts,
  type HinokunianFactsFile,
} from "@/providers/naruto/narutocarddass/scrape/hinokunian";
import { createNarutoCharacters } from "@/providers/naruto/shared/characterNames";
import {
  CARD_GROUP,
  CHARACTER_GROUP,
  type CardRelations,
  type LocalizedText,
  type RelationProof,
} from "@/types/cardRelations";

import {
  NARUTO_DATA_CARDDASS_PACK_ID,
  NARUTO_DATA_CARDDASS_PROVIDER_ID,
} from "./pack";

const FACETS = [
  { kind: "wave", label: { fr: "Vague", en: "Wave" } },
  { kind: "edition", label: { fr: "Édition", en: "Edition" } },
] as const;

const EDITIONS: Record<string, { key: string; label: LocalizedText }> = {
  再録: {
    key: "reissue",
    label: { fr: "Reprise d'une vague passée", en: "Reissue", ja: "再録" },
  },
  新イラスト: {
    key: "new-art",
    label: { fr: "Nouvelle illustration", en: "New art", ja: "新イラスト" },
  },
};

/** Un nom écrit en japonais : ni titre d'annonce, ni texte mal décodé. */
const JAPANESE_NAME =
  /^[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}ー・（）()]+$/u;
const isJapaneseName = (name: string | undefined): name is string =>
  Boolean(
    name &&
    JAPANESE_NAME.test(name) &&
    // La demi-chasse trahit un texte Shift-JIS lu en UTF-8.
    !/[\uff61-\uff9f]/.test(name) &&
    // « 九尾のナルト » est une forme, pas un nom ; « …カード » un produit.
    !/の|カード/.test(name),
  );

export type DataCarddassRelationsInput = {
  observed: string;
  /** Page de la checklist, pour une carte sans adresse propre. */
  url: string;
  prints: readonly CataloguePrint[];
  /** Noms des personnages du Carddass, toutes langues. */
  known: readonly CataloguePrint["titles"][];
  hinokunian: HinokunianFactsFile | null;
};

export function buildDataCarddassRelations({
  observed,
  url,
  prints,
  known,
  hinokunian,
}: DataCarddassRelationsInput): CardRelations {
  const counts = new Map<string, number>();
  for (const { titles } of prints) {
    if (isJapaneseName(titles.ja)) {
      counts.set(titles.ja, (counts.get(titles.ja) ?? 0) + 1);
    }
  }
  const characters = createNarutoCharacters([
    ...known,
    ...[...counts].flatMap(([ja, count]) => (count > 1 ? [{ ja }] : [])),
  ]);

  const groups = createRelationGroups();
  const byReference = new Map<string, string>();
  for (const print of prints) {
    const reference = `${print.setCode}-${print.number}`;
    byReference.set(reference, print.printKey);
    const proof: RelationProof = {
      provider: NARUTO_DATA_CARDDASS_PROVIDER_ID,
      basis: "source",
      observedAt: observed,
      confidence: 0.95,
      url: print.sourceUrl ?? url,
    };
    groups.join(
      {
        kind: CARD_GROUP,
        key: reference,
        label: print.titles.ja
          ? { ja: print.titles.ja }
          : { en: reference.toUpperCase() },
      },
      print.printKey,
      proof,
    );
    if (!isJapaneseName(print.titles.ja)) continue;
    for (const { key, label } of characters.named(print.titles)) {
      groups.join({ kind: CHARACTER_GROUP, key, label }, print.printKey, {
        ...proof,
        basis: "deduced",
        confidence: 0.85,
      });
    }
  }

  for (const { path, label, cards } of hinokunian?.releases ?? []) {
    if (!/^cardbattle\d+\.html$/.test(path)) continue;
    const proof: RelationProof = {
      provider: NARUTO_DATA_CARDDASS_PROVIDER_ID,
      basis: "source",
      observedAt: hinokunian!.capturedAt,
      confidence: 0.9,
      url: hinokunianPageUrl(path),
    };
    for (const { printed, editionNote } of cards) {
      const print = byReference.get(printed.toLowerCase());
      if (!print) continue;
      groups.join(
        {
          kind: "wave",
          key: path.replace(/\.html$/, ""),
          label: { ja: label },
        },
        print,
        proof,
      );
      const edition = EDITIONS[editionNote ?? ""];
      if (edition) groups.join({ kind: "edition", ...edition }, print, proof);
    }
  }
  return { facets: FACETS, groups: groups.list() };
}

export function loadDataCarddassRelations(): CardRelations | null {
  const prints = readCataloguePrints(NARUTO_DATA_CARDDASS_PACK_ID);
  const page = readSourcePage(
    NARUTO_DATA_CARDDASS_PACK_ID,
    "data-carddass-checklist.json",
  );
  if (!prints.length || !page) return null;
  return buildDataCarddassRelations({
    ...page,
    prints,
    known: loadNarutoCarddassCharacterTitles(),
    hinokunian: loadHinokunianFacts(),
  });
}
