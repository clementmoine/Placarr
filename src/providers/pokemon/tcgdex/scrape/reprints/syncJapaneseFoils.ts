/**
 * Étape de Sync : finitions, prix et foils des cartes japonaises. TCG Live n'a pas de
 * japonais ; quand la même illustration y existe, la carte reprend le foil et le
 * masque officiels de ce tirage international, qui est nommé dans l'index.
 *
 * La finition et le prix viennent de la vente (TCGplayer Japon), jamais du tirage repris. Sans
 * illustration sûre, ou si le tirage international est mat, la carte garde sa
 * finition sans foil, et l'index dit pourquoi.
 */
import { existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import sharp from "sharp";

import "@/effects/pokemon/cardFoilIndex";
import "@/effects/pokemon/liveCardsIndex";
import {
  paperMaskUrl,
  resolveEffectForPaperCard,
} from "@/effects/pokemon/resolveEffect";
import { writeJsonFile } from "@/lib/fs/jsonFile";
import { assetsCardUrl } from "@/lib/packAssetUrls";
import { textMatchKey } from "@/lib/text/fold";
import { POKEMON_PACK_ID, pokemonLiveDbPath } from "@/providers/pokemon/paths";
import { tcgplayerProductUrl } from "@/providers/shared/tcgplayerCatalogue/groupIndex";

import {
  pokemonCardFolderId,
  pokemonPaperCardDir,
} from "../../disk/paperCardDisk";
import { printKeyFromTcgdexIds } from "../../fetch";
import { tcgdexReleaseDates } from "../../indexStore";
import { refreshJapaneseListings } from "../../japaneseFinishes";
import { matchJapaneseGroups, tcgplayerTitle } from "../../japaneseGroups";
import { japanesePrintPrices, writeJapanesePrices } from "../../japanesePrices";
import {
  catalogueJapaneseSets,
  readJapaneseTcgplayerGroups,
} from "../../japaneseSets";
import {
  clearReprintFoilsCache,
  japaneseFoilsPath,
  readReprintFoils,
  type ReprintFoilIndex,
  type ReprintFoilPrint,
} from "../../reprintFoils";
import { loadPokemonCatalogueSets } from "../setCrosswalks";
import {
  findReprint,
  listScans,
  liveArt,
  loadImage,
  type LiveArt,
} from "./reprintSearch";
import { toGray } from "./faceAlign";

const LANG = "ja";
/** À augmenter quand le calcul change : la Sync refait les cartes d'avant. */
const METHOD = 1;
const MASK_FILE = "mask.webp";
const FOIL_FINISH = "holo";
/** Écart d'un pixel entre deux masques, et part de la carte qui en a un. */
const MASK_GAP = 40;
const SAME_MASK_SHARE = 0.002;

type Rebuilt = Pick<ReprintFoilPrint, "foil" | "refusal">;

/** Cartes brillantes de TCG Live, par nom anglais. */
function liveCardsByName(db: DatabaseSync): Map<string, string[]> {
  const rows = db
    .prepare(
      `SELECT DISTINCT bundle_stem AS bundle, name_en AS name FROM live_cards
        WHERE lang = 'en' AND name_en IS NOT NULL ORDER BY bundle_stem`,
    )
    .all() as { bundle: string; name: string }[];
  const out = new Map<string, string[]>();
  for (const { bundle, name } of rows) {
    const key = textMatchKey(name);
    out.set(key, [...(out.get(key) ?? []), bundle]);
  }
  return out;
}

/**
 * Masque des deux langues occidentales réunies : chacun épargne le texte de sa
 * langue, que la carte japonaise n'a pas. `null` : ils sont pareils.
 */
export function mergeMasks(
  a: ArrayLike<number>,
  b: ArrayLike<number>,
): Uint8Array | null {
  if (a.length !== b.length) return null;
  const out = Uint8Array.from(a);
  let differs = 0;
  for (let i = 0; i < out.length; i += 1) {
    if (Math.abs(a[i]! - b[i]!) > MASK_GAP) differs += 1;
    out[i] = Math.max(a[i]!, b[i]!);
  }
  return differs / out.length > SAME_MASK_SHARE ? out : null;
}

async function writeMergedMask(
  bundle: string,
  cardDir: string,
): Promise<boolean> {
  const files = ["en", "fr"].flatMap((lang) => {
    const art = liveArt(bundle, lang);
    const file = art && path.join(path.dirname(art.file), MASK_FILE);
    return file && existsSync(file) ? [file] : [];
  });
  if (files.length < 2) return false;
  const [en, fr] = await Promise.all(files.map((file) => loadImage(file)));
  const merged = mergeMasks(toGray(en!).data, toGray(fr!).data);
  if (!merged) return false;
  mkdirSync(cardDir, { recursive: true });
  await sharp(Buffer.from(merged), {
    raw: { width: en!.width, height: en!.height, channels: 1 },
  })
    .webp({ lossless: true })
    .toFile(path.join(cardDir, MASK_FILE));
  return true;
}

async function borrowFoil(
  setId: string,
  localId: string,
  scan: string,
  candidates: readonly LiveArt[],
): Promise<Rebuilt> {
  const refuse = (
    reason: "no-reprint" | "no-attested-foil",
    closest?: string,
  ): Rebuilt => ({
    refusal: {
      reason,
      method: METHOD,
      checkedAt: new Date().toISOString(),
      ...(closest ? { closest } : {}),
    },
  });
  const reprint = await findReprint(scan, candidates);
  if (!reprint) return refuse("no-reprint");
  const { bundle } = reprint;
  const live = resolveEffectForPaperCard({
    bundleId: bundle,
    preferParallel: false,
  });
  if (!live || live.variant !== "std")
    return refuse("no-attested-foil", bundle);

  const official = paperMaskUrl(bundle, live.maskTex);
  const cardDir = pokemonPaperCardDir({ setId, lang: LANG, localId });
  const maskUrl =
    official && (await writeMergedMask(bundle, cardDir))
      ? assetsCardUrl(
          POKEMON_PACK_ID,
          { set: setId, lang: LANG, card: pokemonCardFolderId(localId) },
          MASK_FILE,
        )
      : official;
  return {
    foil: {
      finish: FOIL_FINISH,
      material: live.shader,
      method: METHOD,
      reprintOf: bundle,
      similarity: Math.round(reprint.similarity * 100) / 100,
      ...(maskUrl ? { maskFrom: { kind: "official", card: bundle } } : {}),
      maskUrls: maskUrl ? { [LANG]: maskUrl } : {},
    },
  };
}

/** Le masque réuni est dans le dossier japonais, l'officiel ne l'est pas. */
const hasOwnMask = (print: ReprintFoilPrint | undefined) =>
  Object.values(print?.foil?.maskUrls ?? {}).some((url) =>
    url.includes(`/${LANG}/`),
  );

/** Déjà calculé sur la face actuelle. */
function upToDate(print: ReprintFoilPrint | undefined, scan: string): boolean {
  const done = print?.foil ?? print?.refusal;
  if (!done || done.method !== METHOD || !print?.checkedAt) return false;
  return statSync(scan).mtimeMs <= Date.parse(print.checkedAt);
}

export async function syncJapaneseFoils(
  opts: {
    /** Limite aux séries citées. */
    sets?: readonly string[];
    signal?: AbortSignal;
    onProgress?: (message: string) => void;
  } = {},
): Promise<{
  prices: number;
  finishes: number;
  foils: number;
  refused: number;
}> {
  const report = { prices: 0, finishes: 0, foils: 0, refused: 0 };
  const progress = opts.onProgress ?? (() => {});
  const groups = readJapaneseTcgplayerGroups();
  if (groups.length === 0) {
    progress("liste TCGplayer Japon absente — sautée");
    return report;
  }
  const dates = tcgdexReleaseDates(LANG);
  const sets = catalogueJapaneseSets(
    loadPokemonCatalogueSets(LANG),
    (setId) => dates.get(setId) ?? null,
  );
  const matches = matchJapaneseGroups(sets, groups);
  const wanted = new Set([...matches.values()].map(({ groupId }) => groupId));
  const { finishes, prices } = await refreshJapaneseListings({
    groups: groups.filter(({ groupId }) => wanted.has(groupId)),
    signal: opts.signal,
  });
  const priced = japanesePrintPrices(sets, matches, prices);
  writeJapanesePrices(priced);
  report.prices = Object.keys(priced).length;
  progress(`cartes japonaises : ${report.prices} avec un prix de marché`);

  if (!existsSync(pokemonLiveDbPath())) {
    progress("données TCG Live absentes — foils sautés");
    return report;
  }

  const previous = readReprintFoils(LANG)?.prints ?? {};
  const prints: Record<string, ReprintFoilPrint> = opts.sets
    ? { ...previous }
    : {};
  const save = (complete: boolean) => {
    writeJsonFile(japaneseFoilsPath(), {
      version: 1,
      observedAt: new Date().toISOString(),
      // Une Sync interrompue garde ce que la précédente avait établi.
      prints: complete ? prints : { ...previous, ...prints },
    } satisfies ReprintFoilIndex);
    clearReprintFoilsCache();
  };

  const db = new DatabaseSync(pokemonLiveDbPath(), { readOnly: true });
  try {
    const byName = liveCardsByName(db);
    let done = 0;
    for (const set of sets) {
      const products = matches.get(set.setId)?.products;
      if (!products || (opts.sets && !opts.sets.includes(set.setId))) continue;
      for (const { localId } of set.cards) {
        opts.signal?.throwIfAborted();
        const product = products.get(localId);
        const sold = product && finishes.get(product.productId);
        const printKey = printKeyFromTcgdexIds(set.setId, localId);
        if (!sold || !printKey) continue;
        const print: ReprintFoilPrint = {
          finishes: sold,
          sourceUrl: tcgplayerProductUrl(product.productId),
        };
        const cardDir = pokemonPaperCardDir({
          setId: set.setId,
          lang: LANG,
          localId,
        });
        if (sold.includes(FOIL_FINISH)) {
          const [scan] = await listScans(cardDir);
          const known = previous[printKey];
          if (scan && known && upToDate(known, scan.file)) {
            Object.assign(print, known, {
              finishes: print.finishes,
              sourceUrl: print.sourceUrl,
            });
          } else if (scan) {
            const names = byName.get(
              textMatchKey(tcgplayerTitle(product.title)),
            );
            const candidates = (names ?? []).flatMap(
              (bundle) => liveArt(bundle, "en") ?? [],
            );
            Object.assign(
              print,
              await borrowFoil(set.setId, localId, scan.file, candidates),
              { checkedAt: new Date().toISOString() },
            );
          }
        }
        // Le masque écrit ici s'en va avec le foil qui s'en servait.
        if (hasOwnMask(previous[printKey]) && !hasOwnMask(print)) {
          rmSync(path.join(cardDir, MASK_FILE), { force: true });
        }
        prints[printKey] = print;
        report.finishes += 1;
        if (print.foil) report.foils += 1;
        if (print.refusal) report.refused += 1;
      }
      done += 1;
      if (done % 10 === 0) {
        save(false);
        progress(
          `${done} séries japonaises : ${report.finishes} finitions, ${report.foils} foils repris`,
        );
      }
    }
  } finally {
    db.close();
  }
  save(true);
  progress(
    `cartes japonaises : ${report.finishes} finitions vendues, ${report.foils} foils repris d'un tirage international, ${report.refused} sans foil sûr`,
  );
  return report;
}
