/**
 * Audit des sources sur des objets réels de la collection : chaque source
 * candidate appelée seule, avec les entrées du pipeline (titre, code-barres,
 * étagère, plateforme, printKey). Écrit un JSON (une ligne par appel).
 * Lecture seule côté base ; requêtes réseau vers les sources.
 *
 *   pnpm exec tsx scripts/providerItemAudit.ts <sortie.json> [--parallel]
 *
 * Séquentiel par défaut : en parallèle, le repli anti-bot et les limites par
 * hôte font attendre les sources les unes derrière les autres et inventent
 * des timeouts (2026-12-02 : 16 sources « en timeout », 2 réellement).
 */
import { writeFileSync } from "node:fs";

import { prisma } from "@/lib/db/prisma";
import { metadataProviderResolverMap } from "@/core/catalog/bootstrap";
import { metadataCandidatesForType } from "@/core/enrich/selection";
import { buildBookMetadataSearchQueries } from "@/core/enrich/search/bookSearch";
import { buildBoardGameMetadataSearchQueries } from "@/core/enrich/boardGame";
import { buildPriceSearchQueries } from "@/core/commerce/pricing/searchQueries";
import {
  buildGameMetadataSearchQueries,
  buildMetadataAlignmentNames,
} from "@/core/enrich/titles/metadataSearchQueries";
import { resolveGameMetadataPlatform } from "@/core/enrich/platform";
import { isMetadataTitleAligned } from "@/core/enrich/titles/metadataTitleAlign";
import { shelfQualifiedTitles } from "@/core/enrich/titles/shelfQualifiedTitle";
import type { MediaType } from "@/types/providerRegistry";
import type { MetadataResult } from "@/types/metadataProvider";

const OUT = process.argv[2]!;
const PARALLEL = process.argv.includes("--parallel");
const PER_SHELF: Record<string, number> = { "Nintendo DS": 6 };

type Row = {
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

function queriesFor(
  type: string,
  name: string,
  shelf: string,
  platform?: string | null,
) {
  if (type === "books") return buildBookMetadataSearchQueries(name, shelf);
  if (type === "boardgames")
    return buildBoardGameMetadataSearchQueries(name, shelf);
  if (type === "games")
    return buildGameMetadataSearchQueries(name, platform ?? undefined, shelf);
  if (type === "movies" || type === "musics")
    return buildPriceSearchQueries([name], shelf);
  return [name];
}

async function withTimeout<T>(
  p: Promise<T>,
  ms: number,
): Promise<T | "timeout"> {
  let timer: NodeJS.Timeout | undefined;
  const t = new Promise<"timeout">(
    (r) => (timer = setTimeout(() => r("timeout"), ms)),
  );
  try {
    return await Promise.race([p, t]);
  } finally {
    clearTimeout(timer);
  }
}

async function pickItems() {
  const shelves = await prisma.shelf.findMany({
    select: { id: true, name: true, type: true },
  });
  const picked: Array<{
    name: string;
    barcode: string | null;
    printKey: string | null;
    setCode: string | null;
    shelf: string;
    type: string;
  }> = [];
  for (const s of shelves) {
    const n = PER_SHELF[s.name] ?? (s.type === "tcg" ? 1 : 2);
    const items = await prisma.item.findMany({
      where: { shelfId: s.id },
      select: {
        name: true,
        barcode: true,
        printKey: true,
        setCode: true,
        condition: true,
      },
      orderBy: { name: "asc" },
    });
    if (!items.length) continue;
    // Mélange : avec et sans code-barres, loose et complets.
    const withBc = items.filter((i) => i.barcode);
    const without = items.filter((i) => !i.barcode);
    const chosen: typeof items = [];
    for (let k = 0; chosen.length < Math.min(n, items.length); k++) {
      const from = k % 2 === 0 ? withBc : without;
      const pick = from.shift() ?? (k % 2 === 0 ? without : withBc).shift();
      if (!pick) break;
      chosen.push(pick);
    }
    for (const i of chosen)
      picked.push({
        name: i.name,
        barcode: i.barcode,
        printKey: i.printKey,
        setCode: i.setCode,
        shelf: s.name,
        type: s.type,
      });
  }
  return picked;
}

async function main() {
  const items = await pickItems();
  console.log(`objets: ${items.length}`);
  const rows: Row[] = [];
  for (const it of items) {
    const type = it.type as MediaType;
    const platform =
      type === "games"
        ? (resolveGameMetadataPlatform(undefined, it.shelf, type) ?? null)
        : null;
    const lookupQueries = queriesFor(type, it.name, it.shelf, platform);
    const names = buildMetadataAlignmentNames(it.name);
    const alternateNames = shelfQualifiedTitles(it.name, it.shelf);
    const providers = metadataCandidatesForType(type);
    console.log(`→ ${it.shelf} / ${it.name} (${providers.length} sources)`);
    const runOne = async (p: (typeof providers)[number]) => {
      const base = {
        item: it.name,
        shelf: it.shelf,
        type,
        barcode: it.barcode,
        provider: p.id,
      };
      const adapter = metadataProviderResolverMap.get(p.id);
      if (!adapter) {
        rows.push({ ...base, outcome: "no-adapter", ms: 0 });
        return;
      }
      const t0 = Date.now();
      try {
        const r = (await withTimeout(
          adapter.resolve({
            name: it.name,
            type,
            barcode: it.barcode,
            platform,
            printKey: it.printKey,
            setCode: it.setCode,
            shelfName: it.shelf,
            lookupQueries,
          }),
          60_000,
        )) as MetadataResult | null | "timeout";
        const ms = Date.now() - t0;
        if (r === "timeout")
          return void rows.push({ ...base, outcome: "timeout", ms });
        if (!r) return void rows.push({ ...base, outcome: "empty", ms });
        const aligned =
          Boolean(it.printKey) ||
          isMetadataTitleAligned(r, names, undefined, {
            shelfType: type,
            alternateNames,
          });
        rows.push({
          ...base,
          outcome: "ok",
          ms,
          title: r.title ?? null,
          aligned,
          image: Boolean(
            r.imageUrl || r.attachments?.some((a) => a.type === "cover"),
          ),
          platformKey: r.platformKey ?? null,
          expectedPlatform: platform,
          resultBarcode: r.barcode ?? null,
        });
      } catch (error) {
        rows.push({
          ...base,
          outcome: "error",
          ms: Date.now() - t0,
          error: (error instanceof Error ? error.message : String(error)).slice(
            0,
            200,
          ),
        });
      }
    };
    if (PARALLEL) await Promise.all(providers.map(runOne));
    else for (const p of providers) await runOne(p);
    writeFileSync(OUT, JSON.stringify(rows, null, 1));
  }
  await prisma.$disconnect();
  console.log(`lignes: ${rows.length}`);
  process.exit(0);
}
main();
