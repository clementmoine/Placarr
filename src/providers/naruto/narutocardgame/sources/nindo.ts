/**
 * nindodb.com — listing + fiches (titres FR/EN, faces, ledger metadata).
 * Remap K-039→N-009 via identity ; prune le printKey fantôme après install.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { packCardDir, packStagingDir } from "@/lib/packPaths";
import { fetchHtmlPage } from "@/lib/http/htmlPage";
import { createPrintInstallBatch } from "@/providers/shared/cardCatalogue/printInstallBatch";
import { stagedPage } from "@/providers/shared/stagedPage";
import type { LocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";

import { NARUTO_CARDGAME_MISREAD_KAKASHI_PRINT_KEY } from "../canonicalCollector";
import { narutoCardgameCuratedDir } from "../curatedPaths";
import { NARUTO_CARDGAME_PACK_ID } from "../pack";
import { narutoCardgamePrintKey } from "../printKey";
import {
  absoluteNarutoNindoUrl,
  narutoNindoDetailUrl,
  narutoNindoFaceUrlFor,
  narutoNindoIdentity,
  narutoNindoListingUrl,
  parseNarutoNindoDetail,
  parseNarutoNindoListingSlugs,
  type NarutoNindoCard,
  type NarutoNindoFaceOverride,
} from "../parseNarutoNindo";
import { narutoCardgameSyncedSourcePath } from "../syncedSources";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { printCardFolder } from "@/core/identify/printKey";

const STAGING_FOLDER = "nindodb";
const ART_NAME = "art.nindodb.webp";
const LOCALES = ["fr", "en"] as const;

function stagingRoot(): string {
  return path.join(packStagingDir(NARUTO_CARDGAME_PACK_ID), STAGING_FOLDER);
}

function stagingLocaleDir(locale: string): string {
  return path.join(stagingRoot(), locale.trim().toLowerCase() || "fr");
}

export async function harvestNarutoNindo(
  opts: {
    force?: boolean;
    offline?: boolean;
    locales?: readonly string[];
    limit?: number;
  } = {},
): Promise<{
  staging: string;
  locales: Record<string, { listed: number; details: number; fetched: number }>;
}> {
  const locales = opts.locales?.length ? opts.locales : LOCALES;
  const root = stagingRoot();
  const fetchPage = (url: string) => () =>
    fetchHtmlPage(url, { referer: "https://nindodb.com/" });
  const summary: Record<
    string,
    { listed: number; details: number; fetched: number }
  > = {};

  for (const locale of locales) {
    const dir = stagingLocaleDir(locale);
    let fetched = 0;

    const listing = await stagedPage(
      path.join(dir, "listing.html"),
      fetchPage(narutoNindoListingUrl(locale)),
      { ...opts, sourceUrl: narutoNindoListingUrl(locale) },
    );
    if (listing.fetched) fetched += 1;
    let slugs = listing.text ? parseNarutoNindoListingSlugs(listing.text) : [];
    if (opts.limit != null && opts.limit >= 0) {
      slugs = slugs.slice(0, opts.limit);
    }

    let details = 0;
    for (const slug of slugs) {
      const page = await stagedPage(
        path.join(dir, "details", `${slug}.html`),
        fetchPage(narutoNindoDetailUrl(slug, locale)),
        { ...opts, sourceUrl: narutoNindoDetailUrl(slug, locale) },
      );
      if (page.fetched) fetched += 1;
      if (page.text != null) details += 1;
    }

    summary[locale] = { listed: slugs.length, details, fetched };
    writeJsonFile(path.join(dir, "meta.json"), {
      harvestedAt: new Date().toISOString(),
      locale,
      listed: slugs.length,
      details,
      fetched,
      url: narutoNindoListingUrl(locale),
    });
  }

  return { staging: root, locales: summary };
}

function loadLocaleCards(locale: string): NarutoNindoCard[] {
  const dir = stagingLocaleDir(locale);
  const detailsDir = path.join(dir, "details");
  if (!existsSync(detailsDir)) return [];
  const out: NarutoNindoCard[] = [];
  for (const name of readdirSync(detailsDir)) {
    if (!name.endsWith(".html")) continue;
    const slug = name.replace(/\.html$/i, "");
    const card = parseNarutoNindoDetail(
      readFileSync(path.join(detailsDir, name), "utf8"),
      slug,
      locale,
    );
    if (card) out.push(card);
  }
  return out;
}

function rarityFor(card: NarutoNindoCard, setCode: string): string {
  const r = card.rarity.trim();
  if (r) return r;
  if (setCode === "premium00") return "Premium";
  if (setCode === "promo") return "Promo";
  return "SAMPLE";
}

/** Drop `demo-k039` fantôme après remap vers `demo-n009`. */
export function pruneMisreadKakashiK039(index: LocalPrintsIndex): number {
  const keep = new Set<string>();
  for (const lang of ["en", "fr", "ja"]) {
    for (const row of index.listRowsForLanguage(lang)) {
      if (row.printKey !== NARUTO_CARDGAME_MISREAD_KAKASHI_PRINT_KEY) {
        keep.add(row.printKey);
      }
    }
  }
  if (keep.size === 0) return 0;
  return index.prunePrintsExcept(keep).removed;
}

/** Curated image attributions the source got wrong (see the JSON's notes). */
function loadNindoFaceOverrides(): Record<string, NarutoNindoFaceOverride> {
  const raw = readJsonFileIfExists<{
    faces?: Record<string, NarutoNindoFaceOverride>;
  }>(
    path.join(
      narutoCardgameCuratedDir(),
      "sources",
      "nindodb-face-overrides.json",
    ),
  );
  return raw?.faces ?? {};
}

export async function installNarutoNindo(
  index: LocalPrintsIndex,
  opts: { downloadFaces?: boolean } = {},
): Promise<{
  prints: number;
  titles: number;
  faces: number;
  skipped: number;
  pruned: number;
  ledgerPath: string;
}> {
  const byKey = new Map<
    string,
    {
      card: NarutoNindoCard;
      identity: NonNullable<ReturnType<typeof narutoNindoIdentity>>;
      titles: { lang: string; name: string; rarity: string }[];
    }
  >();
  const ledgerCards: Array<
    NarutoNindoCard & {
      printKey: string;
      setCode: string;
      number: string;
      grouping?: string | null;
    }
  > = [];

  const faceOverrides = loadNindoFaceOverrides();
  const cardsBySlug = new Map<string, NarutoNindoCard>();
  const cardsByLocale = LOCALES.map(
    (locale) => [locale, loadLocaleCards(locale)] as const,
  );
  for (const [, cards] of cardsByLocale) {
    for (const card of cards) {
      if (card.faceUrl && !cardsBySlug.has(card.slug)) {
        cardsBySlug.set(card.slug, card);
      }
    }
  }

  for (const [locale, cards] of cardsByLocale) {
    for (const card of cards) {
      const identity = narutoNindoIdentity(card);
      if (!identity) continue;
      const printKey = narutoCardgamePrintKey(
        identity.setCode,
        identity.number,
        identity.grouping,
      );
      if (!printKey) continue;

      const rarity = rarityFor(card, identity.setCode);
      const cur = byKey.get(printKey);
      if (!cur) {
        byKey.set(printKey, {
          card,
          identity,
          titles: [{ lang: locale, name: card.name, rarity }],
        });
      } else {
        cur.titles.push({ lang: locale, name: card.name, rarity });
        if (!cur.card.faceUrl && card.faceUrl) cur.card = card;
      }

      if (
        locale === "en" ||
        !ledgerCards.some((c) => c.printKey === printKey)
      ) {
        ledgerCards.push({
          ...card,
          printKey,
          setCode: identity.setCode,
          number: identity.number,
          grouping: identity.grouping ?? null,
        });
      }
    }
  }

  const batch = createPrintInstallBatch(index);
  let skipped = 0;

  for (const [printKey, { card, identity, titles }] of byKey) {
    batch.addPrint({
      printKey,
      setCode: identity.setCode,
      number: identity.number,
      grouping: identity.grouping ?? null,
      cardType: "card",
      category: card.type || null,
      sourceUrl: absoluteNarutoNindoUrl(card.pagePath),
      titles: titles.map((t) => ({
        lang: t.lang,
        fullName: t.name,
        rarity: t.rarity,
      })),
    });

    const faceUrl = narutoNindoFaceUrlFor(card, cardsBySlug, faceOverrides);
    // A corrected face replaces the wrong file already on disk.
    const corrected = Boolean(faceOverrides[card.slug]);
    if (opts.downloadFaces === false || !faceUrl) {
      if (!faceUrl) skipped += 1;
      continue;
    }

    // Scans anglais, même sur la page française : jamais rangés ailleurs.
    await batch.installFace({
      printKey,
      lang: "en",
      destDir: packCardDir(NARUTO_CARDGAME_PACK_ID, {
        set: identity.setCode,
        lang: "en",
        card: printCardFolder(identity.number, identity.grouping),
      }),
      artName: ART_NAME,
      url: faceUrl,
      referer: narutoNindoListingUrl("en"),
      minBytes: 4_000,
      ...(corrected ? { force: true } : {}),
    });
  }

  const { prints, titles, faces } = batch.commit();
  const pruned = pruneMisreadKakashiK039(index);

  const ledgerPath = narutoCardgameSyncedSourcePath("nindodb-cards.json");
  writeJsonFile(ledgerPath, {
    sourceId: "nindodb",
    harvestedAt: new Date().toISOString(),
    url: narutoNindoListingUrl("fr"),
    cards: ledgerCards.length,
    rows: ledgerCards,
  });

  return { prints, titles, faces, skipped, pruned, ledgerPath };
}
