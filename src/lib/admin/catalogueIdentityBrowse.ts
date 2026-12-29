/**
 * Admin Catalogue identity browse — sqlite SSOT, all TCG packs.
 *
 * Un pack qui tient son propre index le déclare (`catalog.hubHooks`,
 * `identityRows`, ADR-050) ; les autres passent par LocalPrintsIndex,
 * `data/<pack>/catalog.sqlite`.
 *
 * @see docs/catalogue_contract.md
 */
import {
  allCataloguePackServerHooks,
  cataloguePackServerHooks,
} from "@/core/catalog/cataloguePackHooksStore";
import type { CatalogueCardRow } from "@/lib/admin/catalogueCards";
import {
  cataloguePackInfo,
  type CataloguePackId,
} from "@/lib/admin/cataloguePackQueries";
import {
  isLocaleSpecificFace,
  loadLocaleSpecificFaces,
} from "@/lib/admin/localeSpecificFaces";
import { sqliteMtimeMs } from "@/lib/fs/dirs";
import { assetsCardUrl } from "@/lib/packAssetUrls";
import { packCatalogDb } from "@/lib/packPaths";
import {
  createLocalPrintsIndex,
  type LocalPrintSearchRow,
} from "@/providers/shared/cardCatalogue/localPrintsIndex";
import { printCardFolder } from "@/core/identify/printKey";

type Cache = { mtimeMs: number; rows: CatalogueCardRow[] };
const localCache = new Map<string, Cache>();

/**
 * Ligne de face du navigateur de catalogue, une fois l'image résolue (langue
 * empruntée comprise) : libellé « set · carte — nom », vignette à part si
 * elle diffère de l'image, rareté, imprimée ou non. Partagée par le
 * parcours complet et la page SQL.
 */
export function catalogueFaceRow(input: {
  pack: CataloguePackId;
  row: LocalPrintSearchRow;
  set: string;
  diskCard: string;
  artLang: string;
  artUrl: string;
  thumbFile: string;
  missingArt: boolean;
  languageSpecific: boolean;
}): CatalogueCardRow {
  const { pack, row, set, diskCard, artLang, artUrl, thumbFile } = input;
  const name = row.fullName?.trim() || undefined;
  const label = name
    ? `${set} · ${diskCard} — ${name}`
    : `${set} · ${diskCard}`;
  const donor = artUrl
    ? cataloguePackServerHooks(pack).faceDonor?.({
        printKey: row.printKey,
        sourceUrl: row.sourceUrl ?? null,
      })
    : null;
  return {
    printKey: row.printKey,
    set,
    card: diskCard,
    lang: row.lang,
    artUrl,
    ...(thumbFile
      ? {
          thumbUrl: assetsCardUrl(
            pack,
            { set, lang: artLang, card: diskCard },
            thumbFile,
          ),
        }
      : {}),
    hasFoil: false,
    label,
    ...(name ? { name } : {}),
    ...(row.rarity?.trim() ? { rarity: row.rarity.trim() } : {}),
    ...(row.printed === 0 || row.printed === false ? { printed: false } : {}),
    missingArt: input.missingArt,
    ...(artLang !== row.lang && artUrl ? { artLocaleFrom: artLang } : {}),
    ...(donor ? { artFallbackFrom: donor } : {}),
    languageSpecific: input.languageSpecific,
    kind: "face",
  };
}

function buildLocalPrintsBrowseRows(
  pack: CataloguePackId,
): CatalogueCardRow[] | null {
  const index = createLocalPrintsIndex(pack);
  if (!index.hasIdentityCorpus()) return null;

  const file = packCatalogDb(pack);
  const mtimeMs = sqliteMtimeMs(file);
  const hit = localCache.get(pack);
  if (hit && hit.mtimeMs === mtimeMs) return hit.rows;

  const packInfo = cataloguePackInfo(pack);
  const locales = packInfo?.catalogueLocales ?? (["fr", "en"] as const);
  const bestFaceAcrossLocales =
    packInfo?.localeArt?.bestFaceAcrossLocales === true;
  const localeSpecificFaces = bestFaceAcrossLocales
    ? loadLocaleSpecificFaces(pack)
    : null;

  const byKeyLang = new Map<string, CatalogueCardRow>();
  for (const lang of locales) {
    for (const row of index.listRowsForLanguage(lang)) {
      const diskCard = printCardFolder(row.number, row.grouping);
      const set = (row.setCode || row.cardType || "").trim() || "—";
      const languageSpecific = bestFaceAcrossLocales
        ? isLocaleSpecificFace(localeSpecificFaces, set, diskCard)
        : true;

      let artLang = row.lang;
      let artFile = row.art?.trim() || row.thumb?.trim() || "";
      let thumbFile =
        row.thumb?.trim() && row.thumb.trim() !== artFile
          ? row.thumb.trim()
          : "";

      /*
        Neutral prints (bestFaceAcrossLocales): borrow any locale's face when
        the tile lang has a title but no art yet — same contract as cards-index.
      */
      if (!artFile && bestFaceAcrossLocales && !languageSpecific) {
        const borrowed = index.lookupAssets(row.printKey, {
          preferLang: row.lang,
        });
        if (borrowed?.art || borrowed?.thumb) {
          artLang = borrowed.lang;
          artFile = borrowed.art?.trim() || borrowed.thumb?.trim() || "";
          thumbFile =
            borrowed.thumb?.trim() && borrowed.thumb.trim() !== artFile
              ? borrowed.thumb.trim()
              : "";
        }
      }

      const artUrl = artFile
        ? assetsCardUrl(pack, { set, lang: artLang, card: diskCard }, artFile)
        : "";
      byKeyLang.set(
        `${row.printKey}\0${row.lang}`,
        catalogueFaceRow({
          pack,
          row,
          set,
          diskCard,
          artLang,
          artUrl,
          thumbFile,
          missingArt: !artUrl,
          languageSpecific,
        }),
      );
    }
  }
  const rows = [...byKeyLang.values()].sort((a, b) => {
    const setCmp = a.set.localeCompare(b.set);
    if (setCmp !== 0) return setCmp;
    const cardCmp = a.card.localeCompare(b.card, undefined, { numeric: true });
    if (cardCmp !== 0) return cardCmp;
    return a.lang.localeCompare(b.lang);
  });
  localCache.set(pack, { mtimeMs, rows });
  return rows;
}

/**
 * Rows from identity sqlite, or `null` when this pack has no local corpus yet.
 */
export function tryBuildIdentityCatalogueRows(
  pack: CataloguePackId,
): CatalogueCardRow[] | null {
  // Le pack lit son propre index quand il l'a déclaré ; sinon l'index partagé.
  const identityRows = cataloguePackServerHooks(pack).identityRows;
  if (identityRows) return identityRows();
  return buildLocalPrintsBrowseRows(pack);
}

/** Test seam. */
export function clearIdentityCatalogueBrowseCache(): void {
  localCache.clear();
  for (const hooks of allCataloguePackServerHooks()) hooks.clearBrowseCache?.();
}
