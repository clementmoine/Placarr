/**
 * narutocardguide.com/cards-list/ — hub listing + faces CDN `/Cards/…`.
 * Dump HTML staging → install Sync (fusion demo/promo/premium00 + SAMPLE n01).
 */
import { existsSync, readFileSync } from "node:fs";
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
  absoluteNarutoCardGuideUrl,
  narutoCardGuideDisplayName,
  narutoCardGuideIdentity,
  narutoCardGuideListingUrl,
  parseNarutoCardGuideListing,
  type NarutoCardGuideCard,
} from "../parseNarutoCardGuide";
import { narutoCardgamePrintKey } from "../printKey";

const STAGING_FOLDER = "narutocardguide-faces";
const ART_NAME = "art.narutocardguide.webp";
const REFERER = "https://narutocardguide.com/cards-list/";

function stagingDir(): string {
  return path.join(packStagingDir(NARUTO_CARDGAME_PACK_ID), STAGING_FOLDER);
}

export async function harvestNarutoCardGuide(
  opts: {
    force?: boolean;
    offline?: boolean;
  } = {},
): Promise<{
  staging: string;
  listed: number;
  fetched: number;
}> {
  const dir = stagingDir();
  const listing = await stagedPage(
    path.join(dir, "listing.html"),
    () => fetchHtmlPage(narutoCardGuideListingUrl(), { referer: REFERER }),
    opts,
  );
  const fetched = listing.fetched ? 1 : 0;
  const listed = listing.text
    ? parseNarutoCardGuideListing(listing.text).length
    : 0;

  writeJsonFile(path.join(dir, "meta.json"), {
    harvestedAt: new Date().toISOString(),
    listed,
    fetched,
  });

  return { staging: dir, listed, fetched };
}

function loadHarvestedCards(): NarutoCardGuideCard[] {
  const listingPath = path.join(stagingDir(), "listing.html");
  if (!existsSync(listingPath)) return [];
  return parseNarutoCardGuideListing(readFileSync(listingPath, "utf8"));
}

function rarityFor(setCode: string): string {
  if (setCode === "premium00") return "Premium";
  if (setCode === "promo") return "Promo";
  return "SAMPLE";
}

export async function installNarutoCardGuide(
  index: LocalPrintsIndex,
  opts: { downloadFaces?: boolean } = {},
): Promise<{ prints: number; titles: number; faces: number; skipped: number }> {
  const batch = createPrintInstallBatch(index);
  let skipped = 0;

  for (const card of loadHarvestedCards()) {
    const identity = narutoCardGuideIdentity(card);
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

    const faceUrl = absoluteNarutoCardGuideUrl(card.facePath);
    const display = narutoCardGuideDisplayName(card);
    const rarity = rarityFor(identity.setCode);

    batch.addPrint({
      printKey,
      setCode: identity.setCode,
      number: identity.number,
      grouping: identity.grouping ?? null,
      cardType: "card",
      sourceUrl: narutoCardGuideListingUrl(),
      titles: [
        { lang: "en", fullName: display, rarity },
        { lang: "fr", fullName: display, rarity },
        { lang: "ja", fullName: display, rarity },
      ],
    });

    if (opts.downloadFaces === false) continue;

    // Faces guide = scans EN. JA uniquement pour n01 (pas encore de face JP) ;
    // demo/promo/premium JA restent sur narutomarket[ja] / Bandai Fest JP.
    const faceLangs =
      identity.setCode === "n01"
        ? (["en", "fr", "ja"] as const)
        : (["en", "fr"] as const);
    for (const lang of faceLangs) {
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
