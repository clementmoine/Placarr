/**
 * narutomarket.com/{locale}/play#sim — `NM_SIM_CARDS` (démo Gen Con).
 * Noms localisés (JA kanji) + faces CDN uploads — après tcghub pour
 * écraser les og:image mal nommés (ex. Orochimaru → K-001.webp).
 */
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { packCardDir, packStagingDir } from "@/lib/packPaths";
import type { LocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import { createPrintInstallBatch } from "@/providers/shared/cardCatalogue/printInstallBatch";

import { NARUTO_CARDGAME_PACK_ID } from "../pack";
import {
  absoluteNarutoMarketSimUrl,
  narutoMarketSimFaceUrl,
  narutoMarketSimIdentity,
  narutoMarketSimPlayUrl,
  parseNarutoMarketSimCards,
  type NarutoMarketSimCard,
} from "../parseNarutoMarketSim";
import { narutoCardgamePrintKey } from "../printKey";
import { writeJsonFile } from "@/lib/fs/jsonFile";
import { fetchHtmlPage } from "@/lib/http/htmlPage";
import { stagedPage } from "@/providers/shared/stagedPage";

const STAGING_FOLDER = "narutomarket-sim";
const ART_NAME = "art.narutomarket.webp";
const LOCALES = ["fr", "en", "ja"] as const;

function stagingRoot(): string {
  return path.join(packStagingDir(NARUTO_CARDGAME_PACK_ID), STAGING_FOLDER);
}

function stagingLocaleDir(locale: string): string {
  return path.join(stagingRoot(), locale.trim().toLowerCase() || "fr");
}

export async function harvestNarutoMarketSim(
  opts: {
    force?: boolean;
    offline?: boolean;
    locales?: readonly string[];
  } = {},
): Promise<{
  staging: string;
  locales: Record<string, { listed: number; fetched: number }>;
}> {
  const locales = opts.locales?.length ? opts.locales : LOCALES;
  const root = stagingRoot();
  mkdirSync(root, { recursive: true });
  const summary: Record<string, { listed: number; fetched: number }> = {};

  for (const locale of locales) {
    const dir = stagingLocaleDir(locale);
    const play = await stagedPage(
      path.join(dir, "play.html"),
      () =>
        fetchHtmlPage(narutoMarketSimPlayUrl(locale), {
          referer: "https://narutomarket.com/",
        }),
      opts,
    );
    const fetched = play.fetched ? 1 : 0;
    const listed = play.text ? parseNarutoMarketSimCards(play.text).length : 0;
    summary[locale] = { listed, fetched };
    writeJsonFile(path.join(dir, "meta.json"), {
      harvestedAt: new Date().toISOString(),
      locale,
      listed,
      fetched,
      url: narutoMarketSimPlayUrl(locale),
    });
  }

  return { staging: root, locales: summary };
}

function loadLocaleCards(locale: string): NarutoMarketSimCard[] {
  const playPath = path.join(stagingLocaleDir(locale), "play.html");
  if (!existsSync(playPath)) return [];
  return parseNarutoMarketSimCards(readFileSync(playPath, "utf8"));
}

export async function installNarutoMarketSim(
  index: LocalPrintsIndex,
  opts: { downloadFaces?: boolean } = {},
): Promise<{ prints: number; titles: number; faces: number; skipped: number }> {
  const byCode = new Map<
    string,
    { card: NarutoMarketSimCard; titles: { lang: string; name: string }[] }
  >();

  for (const locale of LOCALES) {
    for (const card of loadLocaleCards(locale)) {
      const cur = byCode.get(card.code);
      if (!cur) {
        byCode.set(card.code, {
          card,
          titles: [{ lang: locale, name: card.name }],
        });
      } else {
        cur.titles.push({ lang: locale, name: card.name });
        // Prefer non-empty FR/EN pagePath; keep first imagePath (same CDN).
        if (!cur.card.pagePath && card.pagePath)
          cur.card.pagePath = card.pagePath;
      }
    }
  }

  const batch = createPrintInstallBatch(index);
  let skipped = 0;

  for (const { card, titles } of byCode.values()) {
    const identity = narutoMarketSimIdentity(card.code);
    if (!identity) {
      skipped += 1;
      continue;
    }
    const printKey = narutoCardgamePrintKey(identity.setCode, identity.number);
    if (!printKey) {
      skipped += 1;
      continue;
    }

    const faceUrl = narutoMarketSimFaceUrl(card.imagePath);
    const sourceUrl = card.pagePath
      ? absoluteNarutoMarketSimUrl(card.pagePath)
      : narutoMarketSimPlayUrl("fr");

    batch.addPrint({
      printKey,
      setCode: identity.setCode,
      number: identity.number,
      cardType: "card",
      sourceUrl,
      titles: titles.map((t) => ({
        lang: t.lang,
        fullName: t.name,
        rarity: "SAMPLE",
      })),
    });

    if (opts.downloadFaces === false || !faceUrl) continue;

    // Faces sim = scans EN (même URL en /ja/play). Ne pas écraser le JA :
    // faces JA = Bandai `/jp/` (gallery) + narutomarket[ja] + Fest JP.
    for (const lang of ["en", "fr"] as const) {
      await batch.installFace({
        printKey,
        lang,
        destDir: packCardDir(NARUTO_CARDGAME_PACK_ID, {
          set: identity.setCode,
          lang,
          card: identity.number,
        }),
        artName: ART_NAME,
        url: faceUrl,
        referer: narutoMarketSimPlayUrl(lang),
        minBytes: 8_000,
      });
    }
  }

  const { prints, titles, faces } = batch.commit();
  return { prints, titles, faces, skipped };
}
