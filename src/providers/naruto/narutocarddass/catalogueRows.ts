/**
 * Lignes de navigation du catalogue Carddass, matérialisées depuis l'index
 * des cartes : une tuile par tirage et par langue, avec l'art hérité d'un
 * tirage de même numéro quand le sien manque.
 *
 * Tout ce que ce fichier sait est propre à la ligne : canaux promo /
 * prerelease, familles de sets, chaînes d'emprunt d'art, volumes japonais,
 * numéros imprimés ou non. Le moteur commun de l'admin
 * (`lib/admin/catalogueCards`) ne connaît rien de cela ; il fournit les
 * types et les aides de fichier que l'on réutilise ici.
 */
import type {
  CardsIndexEntry,
  CardsIndexLangFiles,
  CardsIndexV1,
} from "@/effects/cardsIndex";
import { cataloguePackServerHooks } from "@/core/catalog/cataloguePackHooksStore";
import {
  artFile,
  catalogueDiskCard,
  entryHasFoil,
  packFaceAssetUrl,
  thumbFile,
  type CatalogueCardRow,
} from "@/lib/admin/catalogueCards";
import { resolveCatalogueFace } from "@/lib/admin/catalogueFacePick";
import {
  catalogueCorpusPack,
  cataloguePackInfo,
  type CataloguePackId,
} from "@/lib/admin/cataloguePackQueries";
import {
  entryIsLocaleSpecificFace,
  isLocaleSpecificFace,
  loadLocaleSpecificFaces,
} from "@/lib/admin/localeSpecificFaces";
import { printIsLandscapeCard } from "@/lib/text/artFaceOrientation";
import { orientationFromIndexSlot } from "@/lib/text/artFaceOrientationLenticular";
import { formatShippudenReference } from "@/providers/naruto/narutoshippuden/search";
import { resolvePrintScopedCatalogueFace } from "@/providers/shared/cardCatalogue/resolvePrintScopedFace";

import {
  compareNarutoCollectors,
  compareNarutoLangs,
  formatNarutoReference,
  isJpOnlyNarutoArtwork,
  isNarutoFrUnpublishedHtmlNumber,
  isNarutoJapaneseVolumeSet,
  narutoCollectorNumberKey,
  parseNarutoCollector,
} from "./identity";
import { narutoCatalogueLineForCard } from "./packs";
import { narutoPrintKeySetCode } from "./preferredLocaleAxis";
import { belongsOnNarutoPromoChecklist } from "./sources/promos";
import { isNarutoS6FrPrintedNumber } from "./sources/titles";

function langSlotHasContent(files: CardsIndexLangFiles | undefined): boolean {
  if (!files) return false;
  return Boolean(
    files.name?.trim() ||
    files.art?.trim() ||
    files.thumb?.trim() ||
    files.artUrl?.trim() ||
    files.back?.trim(),
  );
}

function pickLang(
  entry: CardsIndexEntry,
  prefer: string | undefined,
): { lang: string; files: CardsIndexLangFiles } | null {
  const langs = Object.entries(entry.langs).filter(([, files]) =>
    langSlotHasContent(files),
  );
  if (langs.length === 0) {
    // Empty shells only — keep a stub so missing-art audits still see the print.
    const all = Object.entries(entry.langs);
    if (all.length === 0) return null;
    if (prefer) {
      const hit = all.find(([lang]) => lang.toLowerCase() === prefer);
      if (hit) return { lang: hit[0], files: hit[1]! };
    }
    return { lang: all[0]![0], files: all[0]![1]! };
  }
  if (prefer) {
    const hit = langs.find(([lang]) => lang.toLowerCase() === prefer);
    if (hit) return { lang: hit[0], files: hit[1]! };
  }
  const fr = langs.find(([lang]) => lang.toLowerCase() === "fr");
  if (fr) return { lang: fr[0], files: fr[1]! };
  const en = langs.find(([lang]) => lang.toLowerCase() === "en");
  if (en) return { lang: en[0], files: en[1]! };
  const first = langs[0]!;
  return { lang: first[0], files: first[1]! };
}

export function catalogueCollectorKey(card: string): string {
  return narutoCollectorNumberKey(card) ?? card.trim().toLowerCase();
}

export function compareNarutoCatalogueRows(
  a: CatalogueCardRow,
  b: CatalogueCardRow,
): number {
  const byCard = compareNarutoCollectors(a.card, b.card);
  if (byCard !== 0) return byCard;
  const byLang = compareNarutoLangs(a.lang, b.lang);
  if (byLang !== 0) return byLang;
  return a.printKey.localeCompare(b.printKey);
}

/** FR / EN / IT / JP faces of the same number sit together; series is not the axis. */
export function mergeNarutoCatalogueFaces(
  ...groups: readonly CatalogueCardRow[][]
): CatalogueCardRow[] {
  return groups.flat().sort(compareNarutoCatalogueRows);
}

/**
 * S1 manga prerelease is a French-channel alt (~10 €) — no JA/EN/IT print.
 * Stubs must not invent JA tiles (with borrowed retail art) from sibling titles.
 */
function isNarutoMangaPrerelease(entry: {
  set: string;
  card: string;
}): boolean {
  if (entry.set.toLowerCase() === "prerelease") return true;
  return (
    parseNarutoCollector(entry.card)?.grouping?.toLowerCase() === "prerelease"
  );
}

type ArtDonor = {
  printKey: string;
  set: string;
  card: string;
  lang: string;
  file: string;
  thumb?: string;
};

function donorScore(set: string, file: string, card?: string): number {
  let score = 0;
  const setLc = set.toLowerCase();
  if (setLc !== "promo" && setLc !== "prerelease") score += 100;
  /*
    Same-art reprints (prerelease / tourney / cdf) must not outrank the retail
    sheet when both somehow have a face — the grid should show the booster art.
  */
  const grouping = parseNarutoCollector(card ?? "")?.grouping?.toLowerCase();
  if (!grouping) score += 50;
  else if (
    grouping === "prerelease" ||
    grouping === "promo" ||
    grouping === "cdf"
  ) {
    score -= 20;
  }
  if (/\.reconstructed\./i.test(file)) score += 30;
  else if (/\.corrected\./i.test(file)) score += 20;
  return score;
}

/** Promo / prerelease / cdf channel — not a retail booster membership. */
function isAltChannelPrint(printKey: string, card: string): boolean {
  const set = narutoPrintKeySetCode(printKey)?.toLowerCase();
  if (set === "promo" || set === "prerelease") return true;
  const grouping = parseNarutoCollector(card)?.grouping?.toLowerCase();
  return (
    grouping === "promo" || grouping === "prerelease" || grouping === "cdf"
  );
}

/**
 * Promo stubs may inherit retail art; a retail tile must not show a tourney /
 * promo face (TE-107 無音殺人者 ≠ PR術-107 無音殺人術).
 * When `artBorrowFrom` is set, the donor set must appear in the tile's chain.
 */
function isNarutoRetailFamilySet(set: string): boolean {
  const s = set.toLowerCase();
  return (
    s === "ninja" ||
    s === "jutsu" ||
    s === "mission" ||
    s === "client" ||
    s === "knight" ||
    s === "character"
  );
}

/** Set folder / borrow-policy key for a tile (channel beats folded home sN). */
function narutoArtChannelSet(
  printKey: string,
  card: string,
  entrySet?: string,
): string | null {
  if (isAltChannelPrint(printKey, card)) {
    const fromKey = narutoPrintKeySetCode(printKey)?.toLowerCase();
    if (fromKey === "promo" || fromKey === "prerelease") return fromKey;
    const grouping = parseNarutoCollector(card)?.grouping?.toLowerCase();
    if (grouping === "prerelease") return "prerelease";
    if (grouping === "promo" || grouping === "cdf") return "promo";
    const fromEntry = entrySet?.toLowerCase();
    if (fromEntry === "promo" || fromEntry === "prerelease") return fromEntry;
    return "promo";
  }
  const fromKey = narutoPrintKeySetCode(printKey)?.toLowerCase();
  if (fromKey) return fromKey;
  const fromEntry = (entrySet ?? "").toLowerCase();
  // Family labels (`ninja`) are not disk sets after lang-first cutover.
  if (fromEntry && !isNarutoRetailFamilySet(fromEntry)) return fromEntry;
  return null;
}

/** Disk set segment for URLs / donors — never a retail family folder. */
function narutoDiskSetForArt(
  printKey: string,
  card: string,
  entrySet?: string,
): string {
  return (
    narutoArtChannelSet(printKey, card, entrySet) ??
    (entrySet && !isNarutoRetailFamilySet(entrySet) ? entrySet : "s1")
  );
}

function donorMatchesArtBorrowChain(
  donorSet: string,
  chain: readonly string[],
): boolean {
  const set = donorSet.toLowerCase();
  if (chain.some((s) => s.toLowerCase() === set)) return true;
  // Index rows often still label the family (`ninja`) while printKeys are bare
  // (`naruto:ni-0019`) — treat as retail for s1–s5 inheritance chains.
  if (isNarutoRetailFamilySet(set)) {
    return chain.some((s) => /^s[1-5]$/i.test(s));
  }
  return false;
}

function acceptArtDonor(
  tilePrintKey: string,
  tileCard: string,
  donor: ArtDonor,
  artBorrowFrom?: Readonly<Record<string, readonly string[]>>,
  tileSetHint?: string | null,
): boolean {
  if (donor.printKey === tilePrintKey) return false;
  /*
    Carddass NI/TE (S1–S6) ≠ Bandai USA CCG N/J (S1–S28). Same digit « 100 »
    must never share a face — different backs, different games.
  */
  if (
    narutoCatalogueLineForCard(tileCard, tileSetHint ?? undefined) !==
    narutoCatalogueLineForCard(donor.card, donor.set)
  ) {
    return false;
  }
  if (
    !isAltChannelPrint(tilePrintKey, tileCard) &&
    isAltChannelPrint(donor.printKey, donor.card)
  ) {
    return false;
  }
  if (artBorrowFrom) {
    /*
      Folded keys like `s1-ni0019-prerelease` report setCode `s1` — borrow
      policy keys off the channel (`prerelease` / `promo`), not home sN.
    */
    const tileSet =
      tileSetHint?.toLowerCase() ||
      narutoArtChannelSet(tilePrintKey, tileCard) ||
      null;
    if (!tileSet) return false;
    const chain = artBorrowFrom[tileSet];
    if (!chain) return false;
    if (!donorMatchesArtBorrowChain(donor.set, chain)) return false;
  }
  return true;
}

/** Browse face band — Carddass S1 ≠ S2–S5 ≠ S6 ≠ CCG s7+. */
export function narutoFaceBandKey(setCode: string | null | undefined): string {
  if (!setCode) return "other";
  const s = setCode.toLowerCase();
  if (s === "promo" || s === "prerelease") return s;
  if (s === "s1") return "s1";
  if (/^s[2-5]$/.test(s)) return "s2-s5";
  if (s === "s6") return "s6";
  if (/^s\d+$/.test(s) && Number(s.slice(1)) >= 7) return "ccg";
  if (isNarutoJapaneseVolumeSet(s)) return "maki";
  return s;
}

/**
 * Cardboard flag for admin tiles — same semantics as checklist `printed`.
 * HTML phantoms / cancelled S6 FR → false; attested S6 inserts stay cardboard.
 */
export function cataloguePrintedFlag(
  pack: CataloguePackId,
  printKey: string,
  card: string,
  lang: string,
  slotPrinted: boolean | undefined,
): false | undefined {
  const rules = cataloguePackInfo(pack)?.cardboardPrintedRules ?? "slot";
  if (rules === "naruto-carddass") {
    const code = lang.trim().toLowerCase();
    if (code === "fr" && isNarutoFrUnpublishedHtmlNumber(card)) return false;
    if (isNarutoS6FrPrintedNumber(card)) return undefined;
    if (narutoPrintKeySetCode(printKey) === "s6" && code === "fr") return false;
  }
  if (slotPrinted === false) return false;
  return undefined;
}

function remoteArtUrl(files: CardsIndexLangFiles): string | null {
  const url = files.artUrl?.trim();
  if (url && /^https?:\/\//i.test(url)) return url;
  return null;
}

export function narutoSetCodeTag(setCode: string | null): string | null {
  if (!setCode) return null;
  const set = setCode.toLowerCase();
  if (/^s\d+$/.test(set)) return set.toUpperCase();
  const maki = /^maki(\d+)$/.exec(set);
  if (maki) {
    // Product name is 巻ノ… — never the internal slug `maki1`.
    return `巻${maki[1]}`;
  }
  if (set === "promo") return "Promo";
  if (set === "prerelease") return "Prerelease";
  return set.toUpperCase();
}

export function narutoCatalogueSetTag(
  printKey: string,
  _lang?: string | null,
): string | null {
  return narutoSetCodeTag(narutoPrintKeySetCode(printKey));
}

/** Locale tile name — attested in that language only; siblings stay in aka. */
function catalogueNames(
  pack: CataloguePackId,
  printKey: string,
  entry: CardsIndexEntry,
  files: CardsIndexLangFiles | undefined,
  lang?: string,
): { name?: string; aka?: string[]; label: string } {
  const localeScoped = files !== undefined;
  const localName = files?.nameLocaleFrom?.trim()
    ? undefined
    : files?.name?.trim();
  const preferred = localeScoped
    ? localName
    : localName || entry.name?.trim() || undefined;
  const aka = [
    ...new Set(
      [
        ...(localeScoped ? [] : [entry.name?.trim()]),
        ...Object.values(entry.langs)
          .filter((langFiles) => !langFiles.nameLocaleFrom?.trim())
          .map((langFiles) => langFiles.name?.trim()),
      ].filter((n): n is string => Boolean(n && n !== preferred)),
    ),
  ];
  const useNarutoRef =
    cataloguePackInfo(pack)?.collectorCardFolder === true &&
    Boolean(narutoCollectorNumberKey(entry.card));
  const diskCard = catalogueDiskCard(pack, printKey, entry);
  /*
    疾風伝 : afficher la ref imprimée (`忍伝-学007`), pas `gaku · gaku0007` —
    c'est ce qu'on tape sur Suruga / carddas20.
    Carddass JA : `忍-349`, pas `NI-349` — même raison (Google / boutiques).
  */
  const printed =
    pack === "naruto/shippuden"
      ? formatShippudenReference(entry.set, entry.card)
      : useNarutoRef
        ? formatNarutoReference(entry.set, entry.card, lang)
        : `${entry.set} · ${diskCard}`;
  let setTag = useNarutoRef ? narutoCatalogueSetTag(printKey, lang) : null;
  // Ref already carries « · promo » / PR-… — don't prefix another Promo.
  if (
    setTag === "Promo" &&
    (/\bpromo\b/i.test(printed) || /^PR(?:-US)?-?\d/i.test(printed))
  ) {
    setTag = null;
  }
  const withSet = setTag ? `${setTag} · ${printed}` : printed;
  const label = preferred ? `${withSet} — ${preferred}` : withSet;
  return {
    ...(preferred ? { name: preferred } : {}),
    ...(aka.length ? { aka } : {}),
    label,
  };
}

function backFile(files: CardsIndexLangFiles): string | null {
  return files.back?.trim() || null;
}

function localeSlots(
  entry: CardsIndexEntry,
  preferLang: string | undefined,
  expand: boolean,
  catalogueLocales?: readonly string[],
  opts: {
    keepEmptyLangStub?: boolean;
    inventEmptyLocales?: boolean;
  } = {},
): Array<{ lang: string; files: CardsIndexLangFiles }> {
  const langs = Object.entries(entry.langs);
  if (langs.length === 0) {
    /*
      Declared `catalogueLocales` wins — 疾風伝 must not invent FR just because
      the admin UI prefers French.

      Same-number fallback (Naruto promo) still needs a stub tile. Identity-only
      rows without a lang slot (Pokémon Live DE/IT/ES/ptbr stems, no face dump)
      must not become preferLang « incomplets ».
    */
    if (catalogueLocales?.length) {
      if (expand && opts.inventEmptyLocales) {
        return catalogueLocales.map((lang) => ({ lang, files: {} }));
      }
      if (opts.keepEmptyLangStub) {
        return [{ lang: catalogueLocales[0]!, files: {} }];
      }
      return [];
    }
    if (opts.keepEmptyLangStub) {
      return [{ lang: preferLang ?? "fr", files: {} }];
    }
    return [];
  }
  if (!expand) {
    const picked = pickLang(entry, preferLang);
    return picked ? [picked] : [];
  }
  if (catalogueLocales?.length) {
    const byLang = new Map(
      langs.map(([lang, files]) => [lang, files ?? {}] as const),
    );
    return catalogueLocales
      .map((lang) => ({
        lang,
        files: byLang.get(lang) ?? {},
      }))
      .filter((slot) => {
        if (opts.inventEmptyLocales) return true;
        return Object.keys(slot.files).length > 0;
      });
  }
  return langs
    .map(([lang, files]) => ({ lang, files: files ?? {} }))
    .sort((a, b) => compareNarutoLangs(a.lang, b.lang));
}

function donorMapKey(card: string, lang: string): string {
  return `${catalogueCollectorKey(card)}\0${lang.toLowerCase()}`;
}

/** Build browse rows from an in-memory index (also used by unit tests). */
export function buildCatalogueCardRows(
  pack: CataloguePackId,
  index: CardsIndexV1,
  preferLang?: string,
): CatalogueCardRow[] {
  const packInfo = cataloguePackInfo(pack);
  const hooks = cataloguePackServerHooks(pack);
  const allowFallback = packInfo?.sameNumberArtFallback === true;
  const artBorrowFrom = packInfo?.artBorrowFrom;
  const expandLocales = packInfo?.expandLocales === true;
  const catalogueLocales = packInfo?.catalogueLocales;
  const inventEmptyLocales = packInfo?.catalogueExpandMissingLocales === true;
  const corpusPack = catalogueCorpusPack(pack);
  const bestFaceAcrossLocales =
    packInfo?.localeArt?.bestFaceAcrossLocales === true;
  const countLocalizedNames = packInfo?.localeArt?.countLocalizedNames === true;
  const localeSpecificFaces = bestFaceAcrossLocales
    ? loadLocaleSpecificFaces(corpusPack)
    : null;
  const localeSpecificLocales =
    catalogueLocales ??
    (countLocalizedNames ? (["fr", "ja", "en"] as const) : []);
  const source = hooks.foldCardsIndex ? hooks.foldCardsIndex(index) : index;

  const donorsByNumber = new Map<string, ArtDonor[]>();
  if (allowFallback) {
    for (const [printKey, entry] of Object.entries(source.cards)) {
      for (const slot of localeSlots(
        entry,
        preferLang,
        true,
        catalogueLocales,
        { keepEmptyLangStub: allowFallback, inventEmptyLocales },
      )) {
        const file = artFile(slot.files);
        if (!file) continue;
        const key = donorMapKey(entry.card, slot.lang);
        const thumb = thumbFile(slot.files) ?? undefined;
        const candidate: ArtDonor = {
          printKey,
          set: narutoDiskSetForArt(printKey, entry.card, entry.set),
          card: entry.card,
          lang: slot.lang,
          file,
          ...(thumb ? { thumb } : {}),
        };
        const list = donorsByNumber.get(key) ?? [];
        list.push(candidate);
        donorsByNumber.set(key, list);
      }
    }
    for (const [key, list] of donorsByNumber) {
      list.sort(
        (a, b) =>
          donorScore(b.set, b.file, b.card) - donorScore(a.set, a.file, a.card),
      );
      donorsByNumber.set(key, list);
    }
  }

  const pickArtDonor = (
    tilePrintKey: string,
    tileCard: string,
    lang: string,
    tileEntrySet?: string,
  ): ArtDonor | undefined => {
    const list = donorsByNumber.get(donorMapKey(tileCard, lang));
    if (!list?.length) return undefined;
    const tileSet = narutoArtChannelSet(tilePrintKey, tileCard, tileEntrySet);
    if (artBorrowFrom && tileSet) {
      const chain = artBorrowFrom[tileSet];
      if (!chain) return undefined;
      for (const set of chain) {
        const hit = list.find(
          (d) =>
            (d.set.toLowerCase() === set.toLowerCase() ||
              isNarutoRetailFamilySet(d.set)) &&
            acceptArtDonor(tilePrintKey, tileCard, d, artBorrowFrom, tileSet),
        );
        if (hit) return hit;
      }
      return list.find((d) =>
        acceptArtDonor(tilePrintKey, tileCard, d, artBorrowFrom, tileSet),
      );
    }
    return list.find((d) => acceptArtDonor(tilePrintKey, tileCard, d));
  };

  const rows: CatalogueCardRow[] = [];
  for (const [printKey, entry] of Object.entries(source.cards)) {
    const hasFoil = entryHasFoil(entry);
    for (const slot of localeSlots(
      entry,
      preferLang,
      expandLocales,
      catalogueLocales,
      { keepEmptyLangStub: allowFallback, inventEmptyLocales },
    )) {
      const lang = slot.lang;
      if (isJpOnlyNarutoArtwork(entry.card) && lang.toLowerCase() !== "ja") {
        continue;
      }
      /*
        巻ノ memberships are the JA checklist axis. Disk attach often hangs the
        shared FR recto on `maki*` printKeys (same `cards/{family}/{id}/fr/`);
        without an EU `sN` sibling that FR shell becomes a browse tile and
        contaminates the preferred-lang FR grid with Japanese volume cards.
      */
      if (
        isNarutoJapaneseVolumeSet(narutoPrintKeySetCode(printKey)) &&
        lang.toLowerCase() !== "ja"
      ) {
        continue;
      }
      if (isNarutoMangaPrerelease(entry) && lang.toLowerCase() !== "fr") {
        continue;
      }
      /*
        JA-only tourney reprints (`te0107-promo` eBay) mint a promo printKey with
        a hung FR title + borrowed S3 art. Promo checklist (same gate as search)
        is the FR/IT attestation — never invent EU tiles for those.
      */
      if (
        packInfo?.gatePromoLocaleTiles &&
        narutoArtChannelSet(printKey, entry.card, entry.set) === "promo" &&
        (lang === "fr" || lang === "it") &&
        !belongsOnNarutoPromoChecklist(entry.card)
      ) {
        continue;
      }
      const languageSpecific = bestFaceAcrossLocales
        ? isLocaleSpecificFace(localeSpecificFaces, entry.set, entry.card) ||
          (countLocalizedNames &&
            entryIsLocaleSpecificFace(entry, localeSpecificLocales, {
              countLocalizedNames: true,
            }))
        : true;
      const names = catalogueNames(pack, printKey, entry, slot.files, lang);
      const diskCard = catalogueDiskCard(pack, printKey, entry);
      const diskSet = narutoDiskSetForArt(printKey, entry.card, entry.set);
      const identityBase = {
        printKey,
        set: diskSet,
        card: entry.card,
        hasFoil,
        label: names.label,
        languageSpecific,
        ...(names.name ? { name: names.name } : {}),
        ...(names.aka ? { aka: names.aka } : {}),
        ...(entry.rarity ? { rarity: entry.rarity } : {}),
        ...(cataloguePrintedFlag(
          pack,
          printKey,
          entry.card,
          lang,
          slot.files.printed,
        ) === false
          ? { printed: false }
          : {}),
        ...(entry.lenticularGrid
          ? { lenticularGrid: entry.lenticularGrid }
          : {}),
        ...(slot.files.nameSource ? { nameSource: slot.files.nameSource } : {}),
      };

      /*
        Same-art reprints (prerelease / promo / cdf) often hang a JA shop scan
        on the stub while the FR booster face lives on the retail printKey.
        Prefer that same-lang retail donor *before* bestFaceAcrossLocales, or
        the FR tile shows « art JA » for a card that is the same FR print.
      */
      /*
        Print-scoped face: prefer concrete `/cards/…/art.*` when disk resolve
        hits (Affiche SSOT). Carddass keeps an exclusive hook (borrow + miss →
        missingArt). Other packs soft-fill from disk only when the index has
        no basename and no remote artUrl — never override index / locale-borrow
        winners (EN arcade vs Coleka reflection).
      */
      {
        const orient = orientationFromIndexSlot(entry, slot.files);
        const landscapePrint = printIsLandscapeCard(entry);
        const identity = {
          ...identityBase,
          ...(orient.landscapeFace ? { landscapeFace: true } : {}),
          ...(orient.faceQuarterTurns
            ? { faceQuarterTurns: orient.faceQuarterTurns }
            : {}),
          ...(landscapePrint ? { landscapePrint: true } : {}),
        };
        const indexHasFace =
          Boolean(artFile(slot.files)) || Boolean(remoteArtUrl(slot.files));
        const softFillFromDisk =
          !hooks.resolvePrintScopedFace &&
          !bestFaceAcrossLocales &&
          !indexHasFace;
        const scoped = hooks.resolvePrintScopedFace
          ? hooks.resolvePrintScopedFace({ printKey, lang })
          : softFillFromDisk
            ? resolvePrintScopedCatalogueFace({
                packId: corpusPack,
                printKey,
                lang,
              })
            : null;
        if (scoped) {
          rows.push({
            ...identity,
            lang,
            ...scoped,
          });
          continue;
        }
        if (hooks.resolvePrintScopedFace) {
          const remote = remoteArtUrl(slot.files);
          if (remote) {
            rows.push({ ...identity, lang, artUrl: remote });
            continue;
          }
          const back = backFile(slot.files);
          if (back) {
            rows.push({
              ...identity,
              lang,
              artUrl: packFaceAssetUrl(
                pack,
                {
                  set: diskSet,
                  lang,
                  card: diskCard,
                },
                back,
              ),
              versoOnly: true,
            });
            continue;
          }
          rows.push({
            ...identity,
            lang,
            artUrl: "",
            missingArt: true,
          });
          continue;
        }
      }

      const tileOwnArt = artFile(slot.files);
      if (!tileOwnArt && allowFallback) {
        const donor = pickArtDonor(printKey, entry.card, lang, diskSet);
        if (donor) {
          const donorDisk = {
            set: donor.set,
            lang: donor.lang,
            card: catalogueDiskCard(pack, donor.printKey, {
              card: donor.card,
            }),
          };
          const artUrl = packFaceAssetUrl(pack, donorDisk, donor.file);
          const thumbUrl = donor.thumb
            ? packFaceAssetUrl(pack, donorDisk, donor.thumb)
            : undefined;
          rows.push({
            ...identityBase,
            lang,
            artUrl,
            ...(thumbUrl ? { thumbUrl } : {}),
            artFallbackFrom: donor.printKey,
          });
          continue;
        }
      }

      const face = resolveCatalogueFace({
        entry,
        tileLang: lang,
        tileFiles: slot.files,
        catalogueLocales,
        languageSpecific,
        bestFaceAcrossLocales,
      });
      const file = face.file;
      // Names stay on the tile locale — borrowing a recto must not paste an EN
      // title onto a FR shell (attested gap stays empty).
      const orient = orientationFromIndexSlot(entry, face.files);
      const landscapePrint = printIsLandscapeCard(entry);
      const artLocaleFrom =
        file && face.artLang.toLowerCase() !== lang.toLowerCase()
          ? face.artLang
          : undefined;
      const identity = {
        ...identityBase,
        ...(orient.landscapeFace ? { landscapeFace: true } : {}),
        ...(orient.faceQuarterTurns
          ? { faceQuarterTurns: orient.faceQuarterTurns }
          : {}),
        ...(landscapePrint ? { landscapePrint: true } : {}),
      };

      if (!file) {
        const remote = remoteArtUrl(slot.files);
        if (remote) {
          rows.push({
            ...identity,
            lang,
            artUrl: remote,
          });
          continue;
        }
        const diskId = {
          set: diskSet,
          lang,
          card: diskCard,
        };
        const back = backFile(slot.files);
        if (back) {
          rows.push({
            ...identity,
            lang,
            artUrl: packFaceAssetUrl(pack, diskId, back),
            versoOnly: true,
          });
          continue;
        }
        const donor = allowFallback
          ? pickArtDonor(printKey, entry.card, lang, diskSet)
          : undefined;
        if (donor) {
          const donorDisk = {
            set: donor.set,
            lang: donor.lang,
            card: catalogueDiskCard(pack, donor.printKey, {
              card: donor.card,
            }),
          };
          const artUrl = packFaceAssetUrl(pack, donorDisk, donor.file);
          const thumbUrl = donor.thumb
            ? packFaceAssetUrl(pack, donorDisk, donor.thumb)
            : undefined;
          rows.push({
            ...identity,
            lang,
            artUrl,
            ...(thumbUrl ? { thumbUrl } : {}),
            artFallbackFrom: donor.printKey,
          });
          continue;
        }
        rows.push({
          ...identity,
          lang,
          artUrl: "",
          missingArt: true,
        });
        continue;
      }
      const diskId = {
        set: diskSet,
        lang: face.artLang,
        card: diskCard,
      };
      const thumb = face.thumb;
      const artUrl = packFaceAssetUrl(pack, diskId, file);
      const thumbUrl = thumb
        ? packFaceAssetUrl(pack, diskId, thumb)
        : undefined;
      rows.push({
        ...identity,
        lang,
        artUrl,
        ...(thumbUrl ? { thumbUrl } : {}),
        ...(artLocaleFrom ? { artLocaleFrom } : {}),
      });
    }
  }
  if (expandLocales && hooks.collapseCatalogueIdentityRows) {
    return hooks.collapseCatalogueIdentityRows(rows);
  }
  if (expandLocales) {
    rows.sort((a, b) => {
      const setCmp = a.set.localeCompare(b.set, undefined, { numeric: true });
      if (setCmp !== 0) return setCmp;
      const cardCmp = a.card.localeCompare(b.card, undefined, {
        numeric: true,
      });
      if (cardCmp !== 0) return cardCmp;
      return compareNarutoLangs(a.lang, b.lang);
    });
    return rows;
  }
  rows.sort((a, b) => {
    const setCmp = a.set.localeCompare(b.set, undefined, { numeric: true });
    if (setCmp !== 0) return setCmp;
    return a.card.localeCompare(b.card, undefined, { numeric: true });
  });
  return rows;
}
