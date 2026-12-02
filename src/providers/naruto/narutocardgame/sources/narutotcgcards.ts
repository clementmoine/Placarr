/**
 * narutotcgcards.com — hub listing + faces. Dump staging → Sync.
 * Identité partagée avec narutomarket ; faces en `art.narutotcgcards.webp`.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { printCardFolder } from "@/core/identify/printKey";
import { writeJsonFile } from "@/lib/fs/jsonFile";
import { fetchHtmlPage } from "@/lib/http/htmlPage";
import { packCardDir, packStagingDir } from "@/lib/packPaths";
import type { LocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import { createPrintInstallBatch } from "@/providers/shared/cardCatalogue/printInstallBatch";
import { stagedPage } from "@/providers/shared/stagedPage";

import { NARUTO_CARDGAME_PACK_ID } from "../pack";
import {
  absoluteNarutoTcgCardsUrl,
  narutoTcgCardsDetailUrl,
  narutoTcgCardsIdentity,
  narutoTcgCardsListingUrl,
  parseNarutoTcgCardsDetail,
  parseNarutoTcgCardsListingSlugs,
  type NarutoTcgCardsEntry,
} from "../parseNarutoTcgCards";
import { narutoCardgamePrintKey } from "../printKey";

const STAGING_FOLDER = "narutotcgcards-faces";
const ART_NAME = "art.narutotcgcards.webp";
const REFERER = "https://narutotcgcards.com/cards";

function stagingDir(): string {
  return path.join(packStagingDir(NARUTO_CARDGAME_PACK_ID), STAGING_FOLDER);
}

export async function harvestNarutoTcgCards(
  opts: {
    force?: boolean;
    offline?: boolean;
  } = {},
): Promise<{
  staging: string;
  listed: number;
  details: number;
  fetched: number;
}> {
  const dir = stagingDir();
  const fetchPage = (url: string) => () =>
    fetchHtmlPage(url, { referer: REFERER });
  let fetched = 0;

  const listing = await stagedPage(
    path.join(dir, "listing.html"),
    fetchPage(narutoTcgCardsListingUrl()),
    opts,
  );
  if (listing.fetched) fetched += 1;
  const slugs = listing.text
    ? parseNarutoTcgCardsListingSlugs(listing.text)
    : [];

  let details = 0;
  for (const slug of slugs) {
    const page = await stagedPage(
      path.join(dir, "details", `${slug}.html`),
      fetchPage(narutoTcgCardsDetailUrl(slug)),
      opts,
    );
    if (page.fetched) fetched += 1;
    if (page.text != null) details += 1;
  }

  writeJsonFile(path.join(dir, "meta.json"), {
    harvestedAt: new Date().toISOString(),
    listed: slugs.length,
    details,
    fetched,
  });

  return { staging: dir, listed: slugs.length, details, fetched };
}

function loadHarvestedEntries(): NarutoTcgCardsEntry[] {
  const detailsDir = path.join(stagingDir(), "details");
  const out: NarutoTcgCardsEntry[] = [];
  if (!existsSync(detailsDir)) return out;
  for (const name of readdirSync(detailsDir)) {
    if (!name.endsWith(".html")) continue;
    const slug = name.replace(/\.html$/, "");
    const entry = parseNarutoTcgCardsDetail(
      readFileSync(path.join(detailsDir, name), "utf8"),
      slug,
    );
    if (entry) out.push(entry);
  }
  return out;
}

function rarityFor(setCode: string): string {
  if (setCode === "promo") return "Promo";
  if (setCode === "premium00") return "Premium";
  return "SAMPLE";
}

export async function installNarutoTcgCards(
  index: LocalPrintsIndex,
  opts: { downloadFaces?: boolean } = {},
): Promise<{ prints: number; titles: number; faces: number; skipped: number }> {
  const batch = createPrintInstallBatch(index);
  let skipped = 0;

  for (const entry of loadHarvestedEntries()) {
    const identity = narutoTcgCardsIdentity(entry.slug);
    const printKey = identity
      ? narutoCardgamePrintKey(
          identity.setCode,
          identity.number,
          identity.grouping,
        )
      : null;
    if (!identity || !printKey) {
      skipped += 1;
      continue;
    }

    const faceUrl = absoluteNarutoTcgCardsUrl(entry.facePath);
    const rarity = rarityFor(identity.setCode);

    batch.addPrint({
      printKey,
      setCode: identity.setCode,
      number: identity.number,
      grouping: identity.grouping ?? null,
      cardType: "card",
      sourceUrl: absoluteNarutoTcgCardsUrl(entry.pagePath),
      titles: [
        { lang: "en", fullName: entry.name, rarity },
        { lang: "fr", fullName: entry.name, rarity },
      ],
    });

    if (opts.downloadFaces === false) continue;

    // preview gallery : même art EN pour FR (CDN welcome n'a pas de dossier FR).
    for (const lang of ["en", "fr"] as const) {
      await batch.installFace({
        printKey,
        lang,
        destDir: packCardDir(NARUTO_CARDGAME_PACK_ID, {
          set: identity.setCode,
          lang,
          card: printCardFolder(identity.number, identity.grouping),
        }),
        artName: ART_NAME,
        url: faceUrl,
        referer: REFERER,
        minBytes: 4_000,
      });
    }
  }

  return { ...batch.commit(), skipped };
}
