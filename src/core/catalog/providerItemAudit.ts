/**
 * Audit des sources sur des objets réels de la collection (ex-script
 * `providerItemAudit`) : chaque source candidate appelée seule, avec les
 * entrées du pipeline (titre, code-barres, étagère, plateforme, printKey).
 * Lancé par le job `providerItemAudit`, depuis l'admin (onglet Providers).
 * Lecture seule côté base ; requêtes réseau vers les sources.
 *
 * Séquentiel : en parallèle, le repli anti-bot et les limites par hôte font
 * attendre les sources les unes derrière les autres et inventent des
 * timeouts (2026-12-02 : 16 sources « en timeout », 2 réellement).
 */
import path from "node:path";

import { settleWithin } from "@/lib/async";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { diagnosticsDir } from "@/lib/runtimeData";
import type { MetadataResult } from "@/types/metadataProvider";
import type { MediaType } from "@/types/providerRegistry";

const CALL_TIMEOUT_MS = 60_000;
const REPORT_FILE = "provider-item-audit.json";

export type ProviderItemAuditRow = {
  item: string;
  shelf: string;
  type: string;
  barcode: string | null;
  provider: string;
  outcome: "ok" | "empty" | "error" | "timeout" | "no-adapter";
  ms: number;
  title?: string | null;
  aligned?: boolean;
  image?: boolean;
  platformKey?: string | null;
  expectedPlatform?: string | null;
  resultBarcode?: string | null;
  error?: string;
};

export type ProviderItemAuditSummary = {
  provider: string;
  calls: number;
  ok: number;
  aligned: number;
  empty: number;
  error: number;
  timeout: number;
  noAdapter: number;
  medianMs: number;
};

export type ProviderItemAuditReport = {
  startedAt: string;
  finishedAt: string | null;
  items: number;
  rows: ProviderItemAuditRow[];
  summary: ProviderItemAuditSummary[];
};

type AuditItem = {
  name: string;
  barcode: string | null;
  printKey: string | null;
  setCode: string | null;
};

export type PickedAuditItem = AuditItem & { shelf: string; type: string };

/**
 * Deux objets par étagère (un seul pour les cartes), en alternant avec et
 * sans code-barres pour couvrir les deux chemins du pipeline.
 */
export function pickProviderAuditItems(
  shelves: readonly {
    name: string;
    type: string;
    items: readonly AuditItem[];
  }[],
): PickedAuditItem[] {
  const picked: PickedAuditItem[] = [];
  for (const shelf of shelves) {
    const wanted = Math.min(shelf.type === "tcg" ? 1 : 2, shelf.items.length);
    const withBarcode = shelf.items.filter((i) => i.barcode);
    const without = shelf.items.filter((i) => !i.barcode);
    for (let k = 0, taken = 0; taken < wanted; k += 1) {
      const [first, second] =
        k % 2 === 0 ? [withBarcode, without] : [without, withBarcode];
      const next = first.shift() ?? second.shift();
      if (!next) break;
      picked.push({ ...next, shelf: shelf.name, type: shelf.type });
      taken += 1;
    }
  }
  return picked;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[mid]!
    : Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
}

export function summarizeProviderItemAudit(
  rows: readonly ProviderItemAuditRow[],
): ProviderItemAuditSummary[] {
  const byProvider = new Map<string, ProviderItemAuditRow[]>();
  for (const row of rows) {
    byProvider.set(row.provider, [
      ...(byProvider.get(row.provider) ?? []),
      row,
    ]);
  }
  return [...byProvider]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([provider, list]) => {
      const count = (outcome: ProviderItemAuditRow["outcome"]) =>
        list.filter((r) => r.outcome === outcome).length;
      return {
        provider,
        calls: list.length,
        ok: count("ok"),
        aligned: list.filter((r) => r.outcome === "ok" && r.aligned).length,
        empty: count("empty"),
        error: count("error"),
        timeout: count("timeout"),
        noAdapter: count("no-adapter"),
        medianMs: median(list.map((r) => r.ms)),
      };
    });
}

export function providerItemAuditReportPath(): string {
  return path.join(diagnosticsDir(), REPORT_FILE);
}

export function readProviderItemAuditReport(): ProviderItemAuditReport | null {
  return readJsonFileIfExists<ProviderItemAuditReport>(
    providerItemAuditReportPath(),
  );
}

async function loadAuditItems(): Promise<PickedAuditItem[]> {
  const { prisma } = await import("@/lib/db/prisma");
  const shelves = await prisma.shelf.findMany({
    select: {
      name: true,
      type: true,
      items: {
        select: { name: true, barcode: true, printKey: true, setCode: true },
        orderBy: { name: "asc" },
      },
    },
  });
  return pickProviderAuditItems(shelves);
}

async function queriesFor(
  type: string,
  name: string,
  shelf: string,
  platform: string | null,
): Promise<string[]> {
  if (type === "books") {
    const { buildBookMetadataSearchQueries } =
      await import("@/core/enrich/search/bookSearch");
    return buildBookMetadataSearchQueries(name, shelf);
  }
  if (type === "boardgames") {
    const { buildBoardGameMetadataSearchQueries } =
      await import("@/core/enrich/boardGame");
    return buildBoardGameMetadataSearchQueries(name, shelf);
  }
  if (type === "games") {
    const { buildGameMetadataSearchQueries } =
      await import("@/core/enrich/titles/metadataSearchQueries");
    return buildGameMetadataSearchQueries(name, platform ?? undefined, shelf);
  }
  if (type === "movies" || type === "musics") {
    const { buildPriceSearchQueries } =
      await import("@/core/commerce/pricing/searchQueries");
    return buildPriceSearchQueries([name], shelf);
  }
  return [name];
}

/** Lance l'audit ; le rapport est réécrit après chaque objet. */
export async function runProviderItemAudit(
  opts: {
    signal?: AbortSignal;
    onProgress?: (line: string) => void;
  } = {},
): Promise<ProviderItemAuditReport> {
  const [
    { metadataProviderResolverMap },
    { metadataCandidatesForType },
    { resolveGameMetadataPlatform },
    { buildMetadataAlignmentNames },
    { isMetadataTitleAligned },
    { shelfQualifiedTitles },
  ] = await Promise.all([
    import("@/core/catalog/bootstrap"),
    import("@/core/enrich/selection"),
    import("@/core/enrich/platform"),
    import("@/core/enrich/titles/metadataSearchQueries"),
    import("@/core/enrich/titles/metadataTitleAlign"),
    import("@/core/enrich/titles/shelfQualifiedTitle"),
  ]);

  const items = await loadAuditItems();
  const report: ProviderItemAuditReport = {
    startedAt: new Date().toISOString(),
    finishedAt: null,
    items: items.length,
    rows: [],
    summary: [],
  };
  const save = () => {
    report.summary = summarizeProviderItemAudit(report.rows);
    writeJsonFile(providerItemAuditReportPath(), report);
  };
  save();

  for (const [index, it] of items.entries()) {
    if (opts.signal?.aborted) break;
    const type = it.type as MediaType;
    const platform =
      type === "games"
        ? (resolveGameMetadataPlatform(undefined, it.shelf, type) ?? null)
        : null;
    const lookupQueries = await queriesFor(type, it.name, it.shelf, platform);
    const names = buildMetadataAlignmentNames(it.name);
    const alternateNames = shelfQualifiedTitles(it.name, it.shelf);
    const providers = metadataCandidatesForType(type);
    opts.onProgress?.(
      `${index + 1}/${items.length} ${it.shelf} / ${it.name} (${providers.length} sources)`,
    );
    for (const provider of providers) {
      if (opts.signal?.aborted) break;
      const base = {
        item: it.name,
        shelf: it.shelf,
        type,
        barcode: it.barcode,
        provider: provider.id,
      };
      const adapter = metadataProviderResolverMap.get(provider.id);
      if (!adapter) {
        report.rows.push({ ...base, outcome: "no-adapter", ms: 0 });
        continue;
      }
      const t0 = Date.now();
      const settled = await settleWithin(
        adapter
          .resolve({
            name: it.name,
            type,
            barcode: it.barcode,
            platform,
            printKey: it.printKey,
            setCode: it.setCode,
            shelfName: it.shelf,
            lookupQueries,
          })
          .then(
            (value) => ({ value: value as MetadataResult | null }),
            (error: unknown) => ({ error }),
          ),
        CALL_TIMEOUT_MS,
      );
      const ms = Date.now() - t0;
      if (!settled) {
        report.rows.push({ ...base, outcome: "timeout", ms });
      } else if ("error" in settled) {
        const message =
          settled.error instanceof Error
            ? settled.error.message
            : String(settled.error);
        report.rows.push({
          ...base,
          outcome: "error",
          ms,
          error: message.slice(0, 200),
        });
      } else if (!settled.value) {
        report.rows.push({ ...base, outcome: "empty", ms });
      } else {
        const r = settled.value;
        report.rows.push({
          ...base,
          outcome: "ok",
          ms,
          title: r.title ?? null,
          aligned:
            Boolean(it.printKey) ||
            isMetadataTitleAligned(r, names, undefined, {
              shelfType: type,
              alternateNames,
            }),
          image: Boolean(
            r.imageUrl || r.attachments?.some((a) => a.type === "cover"),
          ),
          platformKey: r.platformKey ?? null,
          expectedPlatform: platform,
          resultBarcode: r.barcode ?? null,
        });
      }
    }
    save();
  }
  report.finishedAt = new Date().toISOString();
  save();
  return report;
}
