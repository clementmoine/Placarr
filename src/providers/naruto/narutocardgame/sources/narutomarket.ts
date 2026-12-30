/**
 * narutomarket.com — checklist + faces des cartes révélées (démo Gen Con,
 * promos Chakra, Premium vol.00…). Dump HTML staging → install Sync.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { printCardFolder } from "@/core/identify/printKey";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { fetchHtmlPage } from "@/lib/http/htmlPage";
import { packCardDir, packStagingDir } from "@/lib/packPaths";
import type { LocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import { createPrintInstallBatch } from "@/providers/shared/cardCatalogue/printInstallBatch";
import { stagedPage } from "@/providers/shared/stagedPage";

import { narutoCardgameCuratedDir } from "../curatedPaths";
import { NARUTO_CARDGAME_PACK_ID } from "../pack";
import {
  absoluteNarutoMarketUrl,
  narutoMarketDetailUrl,
  narutoMarketFaceUrl,
  narutoMarketIdentity,
  narutoMarketListingUrl,
  parseNarutoMarketDataCards,
  parseNarutoMarketListingSlugs,
  type NarutoMarketCard,
} from "../parseNarutoMarket";
import { narutoCardgamePrintKey } from "../printKey";

const STAGING_FOLDER = "narutomarket-faces";
const ART_NAME = "art.narutomarket.webp";
const REFERER = "https://narutomarket.com/fr/cards";

type FaceOverride = {
  /** Remplace l’URL market (face officielle). */
  url?: string;
  artName?: string;
  referer?: string;
  webpQuality?: number;
  /** Ne pas installer de face (mock IA / placeholder). Titres OK. */
  skipFace?: boolean;
  note?: string;
};

type FaceOverridesLedger = {
  faces: Record<string, FaceOverride>;
};

function normalizeLocale(locale?: string): string {
  return (locale ?? "fr").trim().toLowerCase() || "fr";
}

/**
 * FR reste à la racine du staging (dumps déjà là). Autres locales → sous-dossier
 * (`ja/listing.html`, `ja/details/…`).
 */
function stagingDirForLocale(locale: string): string {
  const root = path.join(
    packStagingDir(NARUTO_CARDGAME_PACK_ID),
    STAGING_FOLDER,
  );
  const code = normalizeLocale(locale);
  return code === "fr" ? root : path.join(root, code);
}

function loadFaceOverrides(): FaceOverridesLedger {
  return (
    readJsonFileIfExists<FaceOverridesLedger>(
      path.join(
        narutoCardgameCuratedDir(),
        "sources",
        "narutomarket-face-overrides.json",
      ),
    ) ?? { faces: {} }
  );
}

export async function harvestNarutoMarketCards(
  opts: {
    force?: boolean;
    offline?: boolean;
    locale?: string;
  } = {},
): Promise<{
  staging: string;
  listed: number;
  details: number;
  fetched: number;
  locale: string;
}> {
  const locale = normalizeLocale(opts.locale);
  const dir = stagingDirForLocale(locale);
  const fetchPage = (url: string) => () =>
    fetchHtmlPage(url, { referer: REFERER });
  let fetched = 0;

  const listing = await stagedPage(
    path.join(dir, "listing.html"),
    fetchPage(narutoMarketListingUrl(locale)),
    { ...opts, sourceUrl: narutoMarketListingUrl(locale) },
  );
  if (listing.fetched) fetched += 1;
  const slugs = listing.text ? parseNarutoMarketListingSlugs(listing.text) : [];

  let details = 0;
  for (const slug of slugs) {
    const page = await stagedPage(
      path.join(dir, "details", `${slug}.html`),
      fetchPage(narutoMarketDetailUrl(slug, locale)),
      { ...opts, sourceUrl: narutoMarketDetailUrl(slug, locale) },
    );
    if (page.fetched) fetched += 1;
    if (page.text != null) details += 1;
  }

  writeJsonFile(path.join(dir, "meta.json"), {
    harvestedAt: new Date().toISOString(),
    locale,
    referer: narutoMarketListingUrl(locale),
    listed: slugs.length,
    details,
    fetched,
  });

  return { staging: dir, listed: slugs.length, details, fetched, locale };
}

function loadHarvestedCards(locale = "fr"): NarutoMarketCard[] {
  const dir = stagingDirForLocale(locale);
  const detailsDir = path.join(dir, "details");
  const out: NarutoMarketCard[] = [];
  const seen = new Set<string>();

  if (existsSync(detailsDir)) {
    for (const name of readdirSync(detailsDir)) {
      if (!name.endsWith(".html")) continue;
      const html = readFileSync(path.join(detailsDir, name), "utf8");
      const card = parseNarutoMarketDataCards(html)[0];
      if (!card || seen.has(card.slug)) continue;
      seen.add(card.slug);
      out.push(card);
    }
  }

  if (out.length) return out;

  const listingPath = path.join(dir, "listing.html");
  if (!existsSync(listingPath)) return [];
  return parseNarutoMarketDataCards(readFileSync(listingPath, "utf8"));
}

function rarityFor(card: NarutoMarketCard): string {
  if (/promo/i.test(card.edition) || /yankees/i.test(card.edition)) {
    return "Promo";
  }
  if (/premium/i.test(card.edition)) return "Premium";
  if (
    card.state.toLowerCase().includes("exemple") ||
    /gen con/i.test(card.edition)
  ) {
    return "SAMPLE";
  }
  return card.type || "Unknown";
}

function faceUrlFor(card: NarutoMarketCard, override?: FaceOverride): string {
  if (override?.skipFace) return "";
  if (override?.url) return override.url;
  return card.imagePath ? narutoMarketFaceUrl(card.imagePath) : "";
}

export async function installNarutoMarketCards(
  index: LocalPrintsIndex,
  opts: {
    downloadFaces?: boolean;
    /** Staging locale (`fr` root, `ja` sous-dossier). */
    locale?: string;
    /** Langues de titres à écrire depuis les noms de cette locale. */
    titleLangs?: readonly string[];
  } = {},
): Promise<{
  prints: number;
  titles: number;
  faces: number;
  skippedArtwork: number;
  skippedFaces: number;
  locale: string;
}> {
  const locale = normalizeLocale(opts.locale);
  const titleLangs =
    opts.titleLangs ??
    (locale === "ja" ? (["ja"] as const) : (["fr", "en"] as const));
  // Le site sert le même scan anglais sur toutes ses pages : une page japonaise
  // n'apporte une face que si son image n'est pas celle de la page française.
  const faceLang = locale === "ja" ? "ja" : "en";
  const englishImages = new Set(
    locale === "ja" ? loadHarvestedCards("fr").map((c) => c.imagePath) : [],
  );
  const overrides = loadFaceOverrides();
  const batch = createPrintInstallBatch(index);
  let skippedArtwork = 0;
  let skippedFaces = 0;
  const referer = narutoMarketListingUrl(locale);

  for (const card of loadHarvestedCards(locale)) {
    const identity = narutoMarketIdentity(card);
    if (!identity) {
      if (card.artwork) skippedArtwork += 1;
      continue;
    }
    const printKey = narutoCardgamePrintKey(
      identity.setCode,
      identity.number,
      identity.grouping,
    );
    if (!printKey) continue;

    const override = overrides.faces[card.slug];
    const faceUrl = faceUrlFor(card, override);

    batch.addPrint({
      printKey,
      setCode: identity.setCode,
      number: identity.number,
      grouping: identity.grouping ?? null,
      cardType: "card",
      category: card.type || card.kind || null,
      sourceUrl: absoluteNarutoMarketUrl(card.pagePath),
      titles: titleLangs.map((lang) => ({
        lang,
        fullName: card.name,
        rarity: rarityFor(card),
      })),
    });

    if (override?.skipFace) {
      skippedFaces += 1;
      continue;
    }
    if (opts.downloadFaces === false || !faceUrl) continue;
    if (faceLang === "ja" && (override || englishImages.has(card.imagePath))) {
      continue;
    }

    await batch.installFace({
      printKey,
      lang: faceLang,
      destDir: packCardDir(NARUTO_CARDGAME_PACK_ID, {
        set: identity.setCode,
        lang: faceLang,
        card: printCardFolder(identity.number, identity.grouping),
      }),
      artName: override?.artName ?? ART_NAME,
      url: faceUrl,
      referer: override?.referer ?? referer,
      minBytes: 8_000,
      webpQuality: override?.webpQuality ?? 90,
    });
  }

  return { ...batch.commit(), skippedArtwork, skippedFaces, locale };
}
