import path from "node:path";

import { packCardDir } from "@/lib/packPaths";
import type { LocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import { createPrintInstallBatch } from "@/providers/shared/cardCatalogue/printInstallBatch";

import { NARUTO_CARDGAME_PACK_ID } from "../pack";
import { narutoCardgameCuratedDir } from "../curatedPaths";
import {
  NARUTO_CARDGAME_PREVIEW_SET,
  narutoCardgamePrintKey,
} from "../printKey";
import { readJsonFile } from "@/lib/fs/jsonFile";

const CDN = "https://www.naruto-cardgame.com";
const ART_NAME = "art.bandai.webp";

function welcomeReferer(folder: "en" | "jp"): string {
  return folder === "jp" ? `${CDN}/jp/welcome/` : `${CDN}/en/welcome/`;
}

type GalleryCard = {
  gallery: string;
  number: string;
  nameEn: string;
  nameJa: string;
  category: string;
  frame?: string;
  variant?: string;
  tagsEn?: readonly string[];
  tagsJa?: readonly string[];
};

type GalleryLedger = {
  setCode?: string;
  cards: GalleryCard[];
};

function loadLedger(): GalleryLedger {
  // Noms lus à l'œil : la page officielle ne publie que les images.
  return readJsonFile<GalleryLedger>(
    path.join(
      narutoCardgameCuratedDir(),
      "sources",
      "bandai-welcome-gallery.json",
    ),
  );
}

function faceUrl(langFolder: "en" | "jp", gallery: string): string {
  return `${CDN}/images/welcome/card/${langFolder}/card${gallery}.webp`;
}

const VARIANT_LABEL_EN: Record<string, string> = {
  "manga-panels": "Manga panels",
  "the-taka": "The Taka",
  wind: "Wind",
  "uchiha-clan": "Uchiha Clan",
  "jinchuriki-team7": "Jinchuriki / Team 7",
};

const VARIANT_LABEL_JA: Record<string, string> = {
  "manga-panels": "マンガパネル",
  "the-taka": "鷹",
  wind: "風",
  "uchiha-clan": "うちは一族",
  "jinchuriki-team7": "人柱力 / 第七班",
};

function displayName(card: GalleryCard, lang: "en" | "ja"): string {
  const base = lang === "ja" ? card.nameJa : card.nameEn;
  if (!card.variant) return base;
  const hint =
    lang === "ja"
      ? VARIANT_LABEL_JA[card.variant]
      : VARIANT_LABEL_EN[card.variant];
  return hint ? `${base} (${hint})` : base;
}

export async function installNarutoCardgameWelcomeGallery(
  index: LocalPrintsIndex,
  opts: { downloadFaces?: boolean } = {},
): Promise<{ prints: number; titles: number; faces: number }> {
  const ledger = loadLedger();
  const setCode = (ledger.setCode ?? NARUTO_CARDGAME_PREVIEW_SET)
    .trim()
    .toLowerCase();
  const batch = createPrintInstallBatch(index);

  for (const card of ledger.cards) {
    const printKey = narutoCardgamePrintKey(setCode, card.number);
    if (!printKey) continue;
    batch.addPrint({
      printKey,
      setCode,
      number: card.number.trim().toLowerCase(),
      cardType: "card",
      category: card.category,
      sourceUrl: faceUrl("jp", card.gallery),
      titles: [
        {
          lang: "en",
          fullName: displayName(card, "en"),
          rarity: "SAMPLE",
        },
        {
          lang: "fr",
          fullName: displayName(card, "en"),
          rarity: "SAMPLE",
        },
        {
          lang: "ja",
          fullName: displayName(card, "ja"),
          rarity: "SAMPLE",
        },
      ],
    });

    if (opts.downloadFaces === false) continue;

    for (const { lang, folder } of [
      { lang: "en", folder: "en" as const },
      // Pas de dossier FR sur le CDN Bandai : le français emprunte l'anglais.
      // JA = faces `/jp/` (texte japonais), pas le miroir EN.
      { lang: "ja", folder: "jp" as const },
    ]) {
      await batch.installFace({
        printKey,
        lang,
        destDir: packCardDir(NARUTO_CARDGAME_PACK_ID, {
          set: setCode,
          lang,
          card: card.number.trim().toLowerCase(),
        }),
        artName: ART_NAME,
        url: faceUrl(folder, card.gallery),
        referer: welcomeReferer(folder),
        minBytes: 8_000,
      });
    }
  }

  /*
    Ne pas `prunePrintsExcept` ici : le Sync pose aussi narutomarket
    (demo / promo / premium00). Un prune galerie-only effacerait ces tirages.
  */
  return batch.commit();
}
