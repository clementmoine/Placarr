import { printCardFolder } from "@/core/identify/printKey";
import type { CatalogueCardRow } from "@/lib/admin/catalogueCards";
import { overscanFilterPage } from "@/lib/admin/catalogueOverscan";
import { sqliteMtimeMs } from "@/lib/fs/dirs";
import { resolveCatalogueLocalArtUrl } from "@/providers/shared/cardCatalogue/localCatalogueFace";
import type {
  PrintCatalogueBrowsePageOptions,
  PrintCatalogueBrowseRow,
} from "@/providers/shared/cardCatalogue/printCatalogueBrowseSql";

type BrowseRow = Omit<PrintCatalogueBrowseRow, "rarity"> & {
  rarity?: string | null;
};

export function createDragonBallCatalogueBrowse({
  packId,
  languages,
  defaultLanguage,
  showRarity = false,
  dbPath,
  localArt,
  listLanguage,
  listPage,
}: {
  packId: string;
  languages: readonly string[];
  defaultLanguage: string;
  showRarity?: boolean;
  dbPath: () => string;
  /** The face the card page shows, so both always agree. */
  localArt: (row: BrowseRow, lang: string) => string | null;
  listLanguage: (language: string) => BrowseRow[];
  listPage: (input: PrintCatalogueBrowsePageOptions) => {
    rows: BrowseRow[];
    total: number;
  };
}) {
  let cache: {
    path: string;
    mtimeMs: number;
    rows: CatalogueCardRow[];
  } | null = null;

  function rowToCatalogueCard(row: BrowseRow): CatalogueCardRow {
    const lang = row.lang?.trim().toLowerCase() || defaultLanguage;
    const set = row.setCode?.trim() || "—";
    const card = printCardFolder(row.number, row.grouping);
    const { artUrl, missingArt } = resolveCatalogueLocalArtUrl({
      packId,
      set,
      lang,
      card,
      sqliteArt: row.imageUrl,
      resolveDiskFile: () => localArt(row, lang),
    });
    const name = row.fullName?.trim() || undefined;
    const rarity = showRarity ? row.rarity?.trim() : undefined;
    return {
      printKey: row.printKey,
      set,
      card,
      lang,
      artUrl,
      hasFoil: false,
      label: name ? `${set}-${card} — ${name}` : `${set}-${card}`,
      ...(name ? { name } : {}),
      ...(rarity ? { rarity } : {}),
      missingArt,
      languageSpecific: true,
      kind: "face",
    };
  }

  function buildRows(): CatalogueCardRow[] {
    const file = dbPath();
    const mtimeMs = sqliteMtimeMs(file);
    if (cache?.path === file && cache.mtimeMs === mtimeMs) return cache.rows;

    const byKeyLang = new Map<string, CatalogueCardRow>();
    for (const lang of languages) {
      for (const row of listLanguage(lang)) {
        const card = rowToCatalogueCard({ ...row, lang });
        byKeyLang.set(`${card.printKey}\0${card.lang}`, card);
      }
    }
    const rows = [...byKeyLang.values()].sort(
      (a, b) =>
        a.set.localeCompare(b.set) ||
        a.card.localeCompare(b.card, undefined, { numeric: true }) ||
        a.lang.localeCompare(b.lang),
    );
    cache = { path: file, mtimeMs, rows };
    return rows;
  }

  function clearCache() {
    cache = null;
  }

  function browsePage(input: PrintCatalogueBrowsePageOptions): {
    rows: CatalogueCardRow[];
    total: number;
  } {
    // Check art on disk when filtering, as some SQL rows still have remote URLs.
    if (input.missingArtOnly || input.incompleteOnly) {
      const { missingArtOnly: _a, incompleteOnly: _i, ...base } = input;
      return overscanFilterPage({
        offset: input.offset,
        limit: input.limit,
        maxScan: 50_000,
        chunk: Math.max(input.limit, 256),
        fetchPage: (offset, limit) => {
          const page = listPage({
            ...base,
            offset,
            limit,
          });
          return {
            total: page.total,
            rows: page.rows.map(rowToCatalogueCard),
          };
        },
        keep: (row) =>
          input.incompleteOnly
            ? Boolean(row.missingArt || !row.name?.trim())
            : Boolean(row.missingArt),
      });
    }
    const page = listPage(input);
    return {
      total: page.total,
      rows: page.rows.map(rowToCatalogueCard),
    };
  }

  return { buildRows, clearCache, browsePage };
}
