/**
 * Kayou faces — official gallery enrich + narutocards / CCG / alertehit harvest.
 */

import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";

import { writeLosslessWebpFile } from "@/lib/media/losslessWebp";
import { packCardDir, packStagingDir } from "@/lib/packPaths";
import type { LocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import {
  hashNarutoCuratedJson,
  narutoDigArtefactFresh,
  promoteAndPurgeNarutoDig,
} from "@/providers/naruto/shared/promoteNarutoDig";

import {
  canonicalizeKayouNumber,
  kayouOfficialIdToCcNumber,
  type KayouChecklist,
  type KayouChecklistCard,
  type KayouChecklistSet,
} from "../identity";
import { KAYOU_TITLE_LANG, NARUTO_KAYOU_PACK_ID } from "../pack";
import { kayouPrintKey } from "../printKey";
import type { KayouOfficialCatalog } from "./crawl";
import { downloadCardFaceBytes } from "@/providers/shared/cardCatalogue/faceInstall";
import { sleep } from "@/lib/async";

// ─── kayouOfficialFaces ───

const NINJA_AGE_SET_CODE = "ninjaagebox";

function preferOfficialFace(
  card: KayouChecklistCard,
  frontImage: string,
): KayouChecklistCard {
  const url = frontImage.trim();
  if (!url) return card;
  if (card.faceUrl === url) return card;
  const alts = new Set(card.faceUrlAlternates ?? []);
  if (card.faceUrl?.trim()) alts.add(card.faceUrl.trim());
  alts.delete(url);
  return {
    ...card,
    faceUrl: url,
    faceSource: "kayouofficial",
    ...(alts.size ? { faceUrlAlternates: [...alts] } : {}),
  };
}

/**
 * Attach official `frontImage` URLs onto matching `cc.*` checklist rows, et
 * ajoute au coffret Ninja Age les cartes que seul le site officiel connaît
 * (l'édition américaine a des MR et des SP que la chinoise n'a pas).
 */
export function enrichChecklistWithOfficialFaces(
  checklist: KayouChecklist,
  catalog: KayouOfficialCatalog | null = null,
): KayouChecklist {
  if (!catalog?.series?.length) return checklist;

  const byNumber = new Map<string, string>();
  const known = new Set(
    checklist.sets.flatMap((set) =>
      set.cards.map((card) => canonicalizeKayouNumber(card.number)),
    ),
  );
  const added: KayouChecklistCard[] = [];
  for (const series of catalog.series) {
    for (const card of series.cards) {
      const number = kayouOfficialIdToCcNumber(card.idCode);
      const front = card.frontImage?.trim();
      if (!number || !front) continue;
      // Prefer landscape official scans when several idCodes collide.
      const prev = byNumber.get(number);
      const land =
        typeof card.frontWidth === "number" &&
        typeof card.frontHeight === "number" &&
        card.frontWidth > card.frontHeight;
      if (!prev || land) byNumber.set(number, front);
      if (known.has(number)) continue;
      known.add(number);
      added.push({
        printed: card.idCode,
        number,
        name: card.name.replace(/\s+/g, " ").trim() || card.idCode,
        rarity: card.rarity.trim() || null,
      });
    }
  }
  if (!byNumber.size) return checklist;

  return {
    ...checklist,
    sets: checklist.sets.map((set) => ({
      ...set,
      cards: [
        ...set.cards,
        ...(set.code === NINJA_AGE_SET_CODE ? added : []),
      ].map((card) => {
        const number = canonicalizeKayouNumber(card.number);
        const front = byNumber.get(number);
        return front ? preferOfficialFace(card, front) : card;
      }),
    })),
  };
}

// ─── narutocardsFaces ───

const STAGING_FOLDER = "kayou-faces";
const KAYOU_FACES_ARTEFACT = "kayou:kayou-faces";
const DEFAULT_SOURCE_ID = "narutocards";

/** Stable SSOT hash — checklist card ids + face URLs (force = re-harvest). */
/**
 * Disposition installée — part de l'empreinte : changer l'arborescence
 * (2026-11-22 : `set/lang` → `lang/set` de `packCardDir`) réinstalle les faces
 * à la Sync suivante au lieu de garder l'artefact « frais ».
 */
const KAYOU_FACES_INSTALL_LAYOUT = "lang-first";

export function kayouFacesContentHash(checklist: KayouChecklist): string {
  return hashNarutoCuratedJson({
    layout: KAYOU_FACES_INSTALL_LAYOUT,
    sets: checklist.sets.map((s) => ({
      code: s.code,
      cards: s.cards.map((c) => ({
        number: c.number,
        faceUrl: c.faceUrl ?? null,
        alts: c.faceUrlAlternates ?? [],
      })),
    })),
  });
}

export function kayouFacesStagingDir(): string {
  return path.join(packStagingDir(NARUTO_KAYOU_PACK_ID), STAGING_FOLDER);
}

function stagingName(set: KayouChecklistSet, card: KayouChecklistCard): string {
  const number = canonicalizeKayouNumber(card.number);
  return `${set.code}-${number}.webp`;
}

/** CDN URLs to try — narutocards.ca first, then CCG, then hitmarket. */
export function kayouFaceUrlCandidates(card: KayouChecklistCard): string[] {
  const out: string[] = [];
  const add = (url: string) => {
    const u = url.trim();
    if (u && !out.includes(u)) out.push(u);
  };
  const rank = (url: string): number => {
    if (url.includes("kayouofficial.com")) return 0;
    if (url.includes("narutopia.fr")) return 1;
    if (url.includes("wixstatic.com")) return 2;
    if (url.includes("narutodb.com")) return 3;
    if (url.includes("narutocards.ca")) return 4;
    if (url.includes("capsulecorpgear.com")) return 5;
    if (url.includes("hitmarket.fr")) return 6;
    return 7;
  };
  if (card.faceUrl?.trim()) add(card.faceUrl);
  for (const alt of card.faceUrlAlternates ?? []) add(alt);
  out.sort((a, b) => rank(a) - rank(b));
  for (const url of [...out]) {
    if (/\.webp$/i.test(url)) add(url.replace(/\.webp$/i, ".jpg"));
  }
  return out;
}

function refererForUrl(url: string, fallback: string): string {
  try {
    return new URL(url).origin + "/";
  } catch {
    return fallback;
  }
}

function artSourceId(
  card: KayouChecklistCard,
  chosenUrl: string | null,
): string {
  const tagged = card.faceSource?.trim();
  if (tagged) return tagged;
  if (chosenUrl?.includes("kayouofficial.com")) return "kayouofficial";
  if (chosenUrl?.includes("narutopia.fr")) return "narutopia";
  if (chosenUrl?.includes("wixstatic.com")) return "wixstatic";
  if (chosenUrl?.includes("narutodb.com")) return "narutodb";
  if (chosenUrl?.includes("capsulecorpgear.com")) return "capsulecorpgear";
  if (chosenUrl?.includes("hitmarket.fr")) return "alertehit";
  return DEFAULT_SOURCE_ID;
}

async function downloadImage(
  url: string,
  referer: string,
): Promise<Buffer | null> {
  return downloadCardFaceBytes(url, {
    referer,
    minBytes: 500,
    timeoutMs: 40_000,
  });
}

/**
 * CapsuleCorp `-H-` filenames mark landscape panels, but the JPEGs are often
 * portrait pivots. Do **not** rewrite pixels here — skin-tone heuristics pick
 * the wrong ±90° (wedding MRs). Prefer kayouofficial native landscape fronts,
 * else keep the portrait scan and let `landscapePrint` + CSS quarter-turn.
 */
export async function uprightKayouHorizontalScan(
  buf: Buffer,
  _sourceUrl: string,
): Promise<Buffer> {
  return buf;
}

export type KayouFaceHarvest = {
  cards: number;
  ok: number;
  skip: number;
  fail: number;
  /** Ledger frais — pas de re-download staging. */
  skippedFresh?: boolean;
};

export async function harvestKayouFaces(opts: {
  checklist: KayouChecklist;
  force?: boolean;
  stagingDir?: string;
  delayMs?: number;
  onProgress?: (message: string) => void;
  /**
   * Adresse de la face posée au dernier passage. Si la source préférée a
   * changé depuis, l'image en attente est l'ancienne : la garder la ferait
   * poser sous le nom de la nouvelle.
   */
  installedSourceUrl?: (printKey: string) => string | null;
}): Promise<KayouFaceHarvest> {
  const ledger = opts.checklist;
  const total = ledger.sets.reduce((n, s) => n + s.cards.length, 0);
  const contentHash = kayouFacesContentHash(ledger);
  if (
    narutoDigArtefactFresh({
      packId: NARUTO_KAYOU_PACK_ID,
      artefactId: KAYOU_FACES_ARTEFACT,
      contentHash,
      force: opts.force,
    })
  ) {
    opts.onProgress?.(
      `faces staging — ledger frais (${KAYOU_FACES_ARTEFACT}) → skip harvest`,
    );
    return { cards: total, ok: 0, skip: total, fail: 0, skippedFresh: true };
  }

  const staging = opts.stagingDir ?? kayouFacesStagingDir();
  mkdirSync(staging, { recursive: true });

  let ok = 0;
  let skip = 0;
  let fail = 0;
  let cards = 0;
  opts.onProgress?.(`faces staging — ${total} carte(s) checklist…`);
  for (const set of ledger.sets) {
    for (const card of set.cards) {
      cards += 1;
      const dest = path.join(staging, stagingName(set, card));
      const candidates = kayouFaceUrlCandidates(card);
      const printKey = kayouPrintKey(set.code, card.number);
      const installedUrl = printKey && opts.installedSourceUrl?.(printKey);
      const moved = Boolean(
        installedUrl && candidates[0] && installedUrl !== candidates[0],
      );
      if (moved) rmSync(dest, { force: true });
      if (!opts.force && existsSync(dest)) {
        skip += 1;
        if (cards % 500 === 0 || cards === total) {
          opts.onProgress?.(
            `faces staging — ${cards}/${total} (${ok} new, ${skip} skip, ${fail} miss)`,
          );
        }
        continue;
      }
      let buf: Buffer | null = null;
      let chosenUrl: string | null = null;
      for (const url of moved ? candidates.slice(0, 1) : candidates) {
        buf = await downloadImage(url, refererForUrl(url, set.url));
        if (buf) {
          chosenUrl = url;
          break;
        }
      }
      if (!buf) {
        fail += 1;
      } else {
        const upright = await uprightKayouHorizontalScan(buf, chosenUrl ?? "");
        await writeLosslessWebpFile(upright, dest);
        ok += 1;
      }
      if (opts.delayMs !== 0) {
        await sleep(opts.delayMs ?? 25);
      }
      if (cards % 50 === 0 || cards === total) {
        opts.onProgress?.(
          `faces staging — ${cards}/${total} (${ok} new, ${skip} skip, ${fail} miss)`,
        );
      }
    }
  }

  return { cards, ok, skip, fail };
}

export type KayouFaceInstall = { faces: number; missing: string[] };

export function installKayouFaces(
  index: LocalPrintsIndex,
  opts: {
    checklist: KayouChecklist;
    stagingDir?: string;
    lang?: string;
    force?: boolean;
  },
): KayouFaceInstall {
  const ledger = opts.checklist;
  const staging = opts.stagingDir ?? kayouFacesStagingDir();
  const lang = (opts.lang ?? KAYOU_TITLE_LANG).toLowerCase();
  const contentHash = kayouFacesContentHash(ledger);
  const missing: string[] = [];
  const assets: {
    printKey: string;
    lang: string;
    art: string;
    sourceUrl: string;
  }[] = [];

  if (
    narutoDigArtefactFresh({
      packId: NARUTO_KAYOU_PACK_ID,
      artefactId: KAYOU_FACES_ARTEFACT,
      contentHash,
      force: opts.force,
    })
  ) {
    return { faces: 0, missing: [] };
  }

  if (!existsSync(staging)) {
    return {
      faces: 0,
      missing: ledger.sets.flatMap((s) =>
        s.cards.map((c) => `${s.slug}:${c.printed}`),
      ),
    };
  }

  for (const set of ledger.sets) {
    const setCode = set.code.trim().toLowerCase();
    for (const card of set.cards) {
      const src = path.join(staging, stagingName(set, card));
      if (!existsSync(src)) {
        missing.push(`${set.slug}:${card.printed}`);
        continue;
      }
      const number = canonicalizeKayouNumber(card.number.trim().toLowerCase());
      const printKey = kayouPrintKey(setCode, number);
      if (!printKey) {
        missing.push(`${set.slug}:${card.printed}`);
        continue;
      }
      const destDir = packCardDir(NARUTO_KAYOU_PACK_ID, {
        set: setCode,
        lang,
        card: number,
      });
      mkdirSync(destDir, { recursive: true });
      const candidates = kayouFaceUrlCandidates(card);
      const sourceUrl = candidates[0] ?? set.url;
      const art = `art.${artSourceId(card, sourceUrl)}.webp`;
      copyFileSync(src, path.join(destDir, art));
      assets.push({
        printKey,
        lang,
        art,
        sourceUrl,
      });
    }
  }

  if (assets.length) index.writeAssets(assets);
  if (missing.length === 0 && assets.length > 0 && !opts.stagingDir) {
    promoteAndPurgeNarutoDig({
      packId: NARUTO_KAYOU_PACK_ID,
      artefactId: KAYOU_FACES_ARTEFACT,
      stagingRel: STAGING_FOLDER,
      contentHash,
    });
  }
  return { faces: assets.length, missing };
}
