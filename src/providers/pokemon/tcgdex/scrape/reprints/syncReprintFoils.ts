/**
 * Étape de Sync : les séries dont le foil imprimé manque à TCG Live
 * (`curated/set-foils.json`). Pour chaque carte brillante, retrouve chez Live
 * la même illustration, puis écrit une face nette au bon numéro, le masque des
 * zones brillantes, et l'index que lit le catalogue.
 *
 * Le masque vient de l'éditeur s'il a dessiné celui de cette illustration, même
 * pour une autre version ; sinon il est mesuré sur les scans. Une carte sans
 * illustration ou sans masque sûrs garde son scan, sans foil inventé, et
 * l'index dit pourquoi.
 */
import { existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import sharp from "sharp";

import {
  SQUARE_FLAKES_PALETTE,
  SQUARE_FLAKES_TEXTURE,
} from "@/effects/pokemon/houseFoils";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { assetsCardUrl } from "@/lib/packAssetUrls";
import { foilPackDir } from "@/lib/packPaths";
import { POKEMON_PACK_ID, pokemonLiveDbPath } from "@/providers/pokemon/paths";
import { crosswalkNumberKey } from "@/providers/shared/setCrosswalk/learnSetCrosswalk";
import {
  fetchTcgplayerGroupFinishes,
  readTcgplayerGroupIndex,
} from "@/providers/shared/tcgplayerCatalogue/groupIndex";

import {
  listPokemonArtFiles,
  pokemonFaceFilename,
  pokemonFaceSourceOf,
} from "../../disk/faceChoice";
import {
  pokemonCardFolderId,
  pokemonPaperCardDir,
} from "../../disk/paperCardDisk";
import { TCGPLAYER_CATEGORY_ID } from "../../discoveredSets";
import { printKeyFromTcgdexIds } from "../../fetch";
import {
  clearReprintFoilsCache,
  reprintFoilsPath,
  type ReprintFoilIndex,
  type ReprintFoilPrint,
  type ReprintMaskSource,
  type ReprintRefusal,
} from "../../reprintFoils";
import { loadPokemonCatalogueSets } from "../setCrosswalks";
import { toGray, type RawImage } from "./faceAlign";
import {
  boxPixels,
  litShare,
  readFoil,
  showsFoil,
  WINDOW_SIZE,
  windowMask,
} from "./foilWindow";
import { findStamp, pasteStamp, type PrintedStamp } from "./printedStamp";
import {
  cleanMask,
  coverStage,
  foilInkGap,
  foilMaskFromGap,
  hasStageMedallion,
  maskCredibility,
  officialZones,
  printContrast,
  transplantDigits,
  transplantNumber,
  withoutStamp,
  type FaceBox,
} from "./reprintFace";
import {
  alignedScan,
  findReprint,
  listScans,
  liveArt,
  liveArtsByName,
  loadImage,
  resizeImage,
  type LiveArt,
  type Reprint,
} from "./reprintSearch";
import {
  layoutOfBundle,
  SET_FINISHES,
  SET_FOILS,
  type CardLayout,
  type SetFinishes,
  type SetFoil,
} from "./setFoils";
import { finishesByCard } from "./soldFinishes";
import { squareFlakes } from "./squareFlakes";

const MASK_FILE = "mask.webp";
const REVERSE_MASK_FILE = "mask-ph.webp";
const LANGS = ["fr", "en"] as const;
/** Plus petite tache gardée au bord, en part de la carte. */
const MIN_PATCH = 0.001;
/** À augmenter quand le calcul change : la Sync refait les cartes d'avant. */
const METHOD = 7;
/** Bas de carte : encre opaque, sert à régler l'exposition du scan. */
const OPAQUE_BOX: FaceBox = [0.12, 0.62, 0.88, 0.88];
/** Relevé : 0,8 et plus pour un scan net, 0 ou moins pour un scan inutile. */
const MIN_CREDIBILITY = 0.5;
/** Part de fenêtre éclairée : 0,27 au moins relevé, 0,02 pour un masque qui ne
 *  fait briller que le cadre. */
const MIN_WINDOW_LIT = 0.15;
const FOIL_FINISH = "holo";

type Card = { localId: string; titles: Record<string, string> };
type Scan = { file: string; image: RawImage };
type Face = {
  lang: string;
  dir: string;
  live: LiveArt;
  clean: RawImage;
  scans: Scan[];
};
type Rebuilt = NonNullable<ReprintFoilPrint["foil"]>;
type Refusal = { reason: ReprintRefusal; closest?: string };
type MeasuredMask = { printKey: string; file: string };

const cardArt = (bundle: string) => bundle.replace(/_[a-z]+_(?=\d+$)/, "_");

/** Cartes d'une série du catalogue, titres par langue. */
function catalogueCards(setId: string): Card[] {
  const cards = new Map<string, Card>();
  for (const lang of LANGS) {
    const set = loadPokemonCatalogueSets(lang).find(
      (row) => row.setId === setId,
    );
    for (const { localId, title } of set?.cards ?? []) {
      const card = cards.get(localId) ?? { localId, titles: {} };
      card.titles[lang] = title;
      cards.set(localId, card);
    }
  }
  return [...cards.values()].sort(
    (a, b) => Number.parseInt(a.localId, 10) - Number.parseInt(b.localId, 10),
  );
}

/** L'illustration de la carte, d'après le scan qui la montre le mieux. */
async function searchReprint(
  db: DatabaseSync,
  setId: string,
  card: Card,
): Promise<Reprint | null> {
  let best: Reprint | null = null;
  for (const [lang, title] of Object.entries(card.titles)) {
    const dir = pokemonPaperCardDir({ setId, lang, localId: card.localId });
    const candidates = liveArtsByName(db, title, lang);
    for (const { file } of await listScans(dir)) {
      const found = await findReprint(file, candidates);
      if (found && found.similarity > (best?.similarity ?? 0)) best = found;
      if (found) break;
    }
  }
  return best;
}

/**
 * Une langue suffit à reconnaître la carte ; les autres la reprennent dans la
 * leur, même si leur scan est plein de reflets.
 */
async function loadFaces(
  setId: string,
  card: Card,
  reprint: LiveArt,
): Promise<Face[]> {
  const faces: Face[] = [];
  for (const lang of Object.keys(card.titles)) {
    const dir = pokemonPaperCardDir({ setId, lang, localId: card.localId });
    const files = await listScans(dir);
    const live = liveArt(reprint.bundle, lang);
    if (files.length === 0 || !live) continue;
    const clean = await loadImage(live.file);
    const scans = [];
    for (const { file } of files) {
      scans.push({ file, image: await alignedScan(file, live.file, clean) });
    }
    faces.push({ lang, dir, live, clean, scans });
  }
  return faces;
}

/** Masque dessiné par l'éditeur pour cette illustration, tampon retiré. */
async function officialMask(
  face: Face,
  twins: readonly LiveArt[],
  layout: CardLayout,
  measured: (i: number) => number | undefined,
): Promise<{ mask: Uint8Array; card: string } | null> {
  const { width, height } = face.clean;
  for (const art of [face.live, ...twins]) {
    const file = path.join(path.dirname(art.file), MASK_FILE);
    if (!existsSync(file)) continue;
    const levels = toGray(await loadImage(file, { width, height })).data;
    if (litShare(levels, width, layout.window) < MIN_WINDOW_LIT) continue;
    const zones = officialZones(levels);
    return {
      mask:
        cardArt(art.bundle) === cardArt(face.live.bundle)
          ? zones
          : withoutStamp(
              zones,
              face.clean,
              await loadImage(art.file, { width, height }),
              measured,
            ),
      card: art.bundle,
    };
  }
  return null;
}

/** Zones de la fenêtre, lues sur tous les scans où le foil se voit. */
async function measuredWindow(
  faces: readonly Face[],
  layout: CardLayout,
): Promise<{ mask: Uint8Array; scans: Scan[] } | null> {
  const readings = [];
  const scans: Scan[] = [];
  for (const { clean, scans: seen } of faces) {
    const small = await resizeImage(clean, WINDOW_SIZE);
    for (const scan of seen) {
      const reading = readFoil(
        small,
        await resizeImage(scan.image, WINDOW_SIZE),
        layout.window,
      );
      if (!showsFoil(reading)) continue;
      readings.push(reading);
      scans.push(scan);
    }
  }
  if (readings.length === 0) return null;
  const { clean } = faces[0]!;
  const mask = windowMask(
    await resizeImage(clean, WINDOW_SIZE),
    readings,
    layout.window,
  );
  const sized = await sharp(Buffer.from(mask), {
    raw: { ...WINDOW_SIZE, channels: 1 },
  })
    .resize({ width: clean.width, height: clean.height, fit: "fill" })
    .toColourspace("b-w")
    .raw()
    .toBuffer();
  return { mask: Uint8Array.from(sized), scans };
}

async function reverseMask(face: Face): Promise<Uint8Array | null> {
  const file = path.join(path.dirname(face.live.file), REVERSE_MASK_FILE);
  if (!existsSync(file)) return null;
  const { width, height } = face.clean;
  return Uint8Array.from(toGray(await loadImage(file, { width, height })).data);
}

/** Bord de carte, mesuré sur le scan qui le montre le mieux. */
async function measuredBorder(
  faces: readonly Face[],
  frame: Uint8Array | null,
): Promise<Uint8Array | null> {
  let best: { zones: Uint8Array; score: number } | null = null;
  for (const { clean, scans } of faces) {
    const { width, height } = clean;
    for (const { image } of scans) {
      const gap = await sharp(
        Buffer.from(foilInkGap(clean, image, OPAQUE_BOX)),
        { raw: { width, height, channels: 1 } },
      )
        .median(7)
        .toColourspace("b-w")
        .raw()
        .toBuffer();
      const zones = foilMaskFromGap(clean, gap);
      const score = maskCredibility(zones, width, height, OPAQUE_BOX);
      if (score > (best?.score ?? MIN_CREDIBILITY)) best = { zones, score };
    }
  }
  if (!best) return null;
  const { width, height } = faces[0]!.clean;
  return cleanMask(
    best.zones,
    frame,
    width,
    Math.round(width * height * MIN_PATCH),
  );
}

async function foilMask(opts: {
  set: SetFoil;
  layout: CardLayout;
  faces: readonly Face[];
  twins: readonly LiveArt[];
  measured: ReadonlyMap<string, MeasuredMask>;
}): Promise<{ mask: Uint8Array; from: ReprintMaskSource } | null> {
  const { set, layout, faces } = opts;
  const face = faces[0]!;
  const { width, height } = face.clean;
  const inWindow = new Uint8Array(width * height);
  for (const i of boxPixels(layout.window, width, height)) inWindow[i] = 1;

  const seen = await measuredWindow(faces, layout);
  const official = await officialMask(face, opts.twins, layout, (i) =>
    inWindow[i] ? seen?.mask[i] : undefined,
  );
  if (official) {
    const mask =
      set.zone === "window"
        ? official.mask.map((value, i) => (inWindow[i] ? value : 0))
        : official.mask;
    return { mask, from: { kind: "official", card: official.card } };
  }
  if (!seen) {
    const shared = opts.measured.get(cardArt(face.live.bundle));
    if (!shared || set.zone !== "window") return null;
    const { data } = toGray(await loadImage(shared.file, { width, height }));
    return {
      mask: Uint8Array.from(data),
      from: { kind: "print", printKey: shared.printKey },
    };
  }
  const frame = await reverseMask(face);
  const stage = frame && hasStageMedallion(frame, width, layout.window);
  const mask = stage ? coverStage(seen.mask, width, layout.stage) : seen.mask;
  if (set.zone === "windowAndBorder") {
    const border = await measuredBorder(faces, frame);
    if (!border) return null;
    for (let i = 0; i < mask.length; i += 1) {
      if (!inWindow[i]) mask[i] = border[i]!;
    }
  }
  return {
    mask,
    from: { kind: "scan", scans: seen.scans.map(({ file }) => scanId(file)) },
  };
}

/** `en/2016xy/005/art.pokemontcg.png` : le scan, dans le dossier des cartes. */
const scanId = (file: string) => file.split(path.sep).slice(-4).join("/");

/** Les fichiers écrits sont plus récents que tous les scans du tirage. */
function upToDate(
  setId: string,
  card: Card,
  print: ReprintFoilPrint | undefined,
): boolean {
  const done = print?.foil ?? print?.refusal;
  if (!done || done.method !== METHOD) return false;
  return Object.keys(card.titles).every((lang) => {
    const dir = pokemonPaperCardDir({ setId, lang, localId: card.localId });
    const newest = Math.max(
      0,
      ...listPokemonArtFiles(dir)
        .filter((name) => pokemonFaceSourceOf(name) !== "reconstructed")
        .map((name) => statSync(path.join(dir, name)).mtimeMs),
    );
    if (!print?.foil) return newest <= Date.parse(print!.refusal!.checkedAt);
    if (!print.foil.maskUrls[lang]) return newest === 0;
    return [MASK_FILE, pokemonFaceFilename("reconstructed")].every((name) => {
      const file = path.join(dir, name);
      return existsSync(file) && statSync(file).mtimeMs >= newest;
    });
  });
}

async function rebuildCard(opts: {
  db: DatabaseSync;
  /** `null` : motif de foil inconnu. */
  set: SetFoil | null;
  card: Card;
  measured: ReadonlyMap<string, MeasuredMask>;
  stampFor: (layout: CardLayout) => Promise<PrintedStamp | null>;
}): Promise<{ foil: Rebuilt } | { refusal: Refusal }> {
  const { set, card } = opts;
  if (!set) return { refusal: { reason: "no-attested-foil" } };
  const reprint = await searchReprint(opts.db, set.setId, card);
  const layout = reprint && layoutOfBundle(reprint.bundle);
  if (!reprint || !layout) return { refusal: { reason: "no-reprint" } };
  const faces = await loadFaces(set.setId, card, reprint);
  if (faces.length === 0) return { refusal: { reason: "no-reprint" } };
  const found = await foilMask({
    set,
    layout,
    faces,
    twins: reprint.twins.flatMap(
      ({ bundle }) => liveArt(bundle, faces[0]!.lang) ?? [],
    ),
    measured: opts.measured,
  });
  if (!found) {
    return {
      refusal: { reason: "no-visible-foil", closest: reprint.bundle },
    };
  }
  const stamp = set.stamp ? await opts.stampFor(layout) : null;
  if (set.stamp && !stamp) return { refusal: { reason: "no-stamp" } };

  const maskUrls: Record<string, string> = {};
  for (const { lang, dir, clean, scans } of faces) {
    const { width, height } = clean;
    // Le numéro est le même dans toutes les langues tant qu'il ne porte pas de
    // code de langue : le scan le plus lisible le donne à toutes.
    const [number] = (
      layout.numberByLanguage ? scans : faces.flatMap((face) => face.scans)
    )
      .filter(({ image }) => image.width === width && image.height === height)
      .map(({ image }) => ({
        image,
        contrast: printContrast(image, layout.digitsBox ?? layout.numberBox),
      }))
      .sort((a, b) => b.contrast - a.contrast);
    const face = transplantNumber(clean, number!.image, layout.numberBox);
    if (layout.digitsBox) {
      const printed = { ...clean, data: face };
      face.set(transplantDigits(printed, number!.image, layout.digitsBox));
    }
    const mask = Uint8Array.from(found.mask);
    if (stamp) pasteStamp(face, mask, stamp);
    mkdirSync(dir, { recursive: true });
    await sharp(Buffer.from(mask), { raw: { width, height, channels: 1 } })
      .blur(0.8)
      .webp({ lossless: true })
      .toFile(path.join(dir, MASK_FILE));
    await sharp(Buffer.from(face), { raw: { width, height, channels: 3 } })
      .webp({ quality: 95 })
      .toFile(path.join(dir, pokemonFaceFilename("reconstructed")));
    maskUrls[lang] = assetsCardUrl(
      POKEMON_PACK_ID,
      { set: set.setId, lang, card: pokemonCardFolderId(card.localId) },
      MASK_FILE,
    );
  }
  return {
    foil: {
      finish: FOIL_FINISH,
      material: set.foil,
      method: METHOD,
      reprintOf: reprint.bundle,
      similarity: Math.round(reprint.similarity * 100) / 100,
      maskFrom: found.from,
      maskUrls,
    },
  };
}

/**
 * Une carte refaite puis refusée retrouve son scan : la face et le masque que
 * cette étape avait écrits s'en vont, rien d'autre du dossier.
 */
export function removeRebuiltFiles(dirs: readonly string[]): void {
  for (const dir of dirs) {
    for (const name of [MASK_FILE, pokemonFaceFilename("reconstructed")]) {
      rmSync(path.join(dir, name), { force: true });
    }
  }
}

/**
 * Logo d'une série, relevé une seule fois par Sync et par fenêtre : il est posé
 * au coin de l'illustration, donc au même endroit pour les mises en page qui la
 * cadrent pareil.
 */
function stampReader(db: DatabaseSync, signal?: AbortSignal) {
  const known = new Map<string, Promise<PrintedStamp | null>>();
  const read = async (setId: string, box: FaceBox, layout: CardLayout) => {
    const cards = [];
    for (const card of catalogueCards(setId)) {
      signal?.throwIfAborted();
      const reprint = await searchReprint(db, setId, card);
      if (!reprint || !sameWindow(layoutOfBundle(reprint.bundle), layout))
        continue;
      let best: { file: string; pixels: number; live: LiveArt } | null = null;
      for (const lang of Object.keys(card.titles)) {
        const live = liveArt(reprint.bundle, lang);
        const dir = pokemonPaperCardDir({ setId, lang, localId: card.localId });
        const [scan] = await listScans(dir);
        if (live && scan && scan.pixels > (best?.pixels ?? 0)) {
          best = { ...scan, live };
        }
      }
      if (!best) continue;
      const clean = await loadImage(best.live.file);
      cards.push({
        clean,
        scan: await alignedScan(best.file, best.live.file, clean),
      });
    }
    return findStamp(cards, box);
  };
  return (stamp: NonNullable<SetFoil["stamp"]>, layout: CardLayout) => {
    const key = `${stamp.from}|${layout.window.join()}`;
    const hit = known.get(key) ?? read(stamp.from, stamp.box, layout);
    known.set(key, hit);
    return hit;
  };
}

const sameWindow = (a: CardLayout | null, b: CardLayout) =>
  a?.window.join() === b.window.join();

/** Paillettes carrées aux couleurs du motif client ; `false` sans ce motif. */
async function writeFlakes(): Promise<boolean> {
  const dir = path.join(foilPackDir(POKEMON_PACK_ID), "textures");
  const palette = path.join(dir, SQUARE_FLAKES_PALETTE);
  if (!existsSync(palette)) return false;
  const size = 1024;
  await sharp(Buffer.from(squareFlakes(await loadImage(palette), size)), {
    raw: { width: size, height: size, channels: 3 },
  })
    .webp({ lossless: true })
    .toFile(path.join(dir, SQUARE_FLAKES_TEXTURE));
  return true;
}

/** Finitions attestées de chaque carte ; `null` si la source ne répond pas. */
async function readFinishes(
  set: SetFinishes,
  signal: AbortSignal | undefined,
  onProgress: (message: string) => void,
): Promise<ReturnType<typeof finishesByCard> | null> {
  const { finish, tcgplayerGroup } = set;
  if (finish) {
    return ({ localId }) => ({
      finishes: [finish.value],
      sourceUrl: finish.sourceUrl.replace(
        "{number}",
        crosswalkNumberKey(localId),
      ),
    });
  }
  const group = readTcgplayerGroupIndex(POKEMON_PACK_ID)?.groups.find(
    (row) => row.groupId === tcgplayerGroup,
  );
  if (!group) return null;
  const listed = await fetchTcgplayerGroupFinishes({
    categoryId: TCGPLAYER_CATEGORY_ID,
    groupId: group.groupId,
    signal,
  }).catch((error: unknown) => {
    signal?.throwIfAborted();
    onProgress(
      `${set.setId} : finitions TCGplayer indisponibles (${error instanceof Error ? error.message : error}) — relevé précédent gardé`,
    );
    return null;
  });
  if (!listed) return null;
  return finishesByCard(group.cards, listed);
}

export async function syncReprintFoils(
  opts: {
    /** Limite aux séries citées. */
    sets?: readonly string[];
    signal?: AbortSignal;
    onProgress?: (message: string) => void;
  } = {},
): Promise<{ prints: number; rebuilt: number; missing: string[] }> {
  const report = { prints: 0, rebuilt: 0, missing: [] as string[] };
  const progress = opts.onProgress ?? (() => {});
  if (!existsSync(pokemonLiveDbPath()) || !(await writeFlakes())) {
    progress("données TCG Live absentes — étape sautée");
    return report;
  }
  const db = new DatabaseSync(pokemonLiveDbPath(), { readOnly: true });
  const stampOf = stampReader(db, opts.signal);
  /** Masques mesurés, par illustration, prêtables à une réimpression. */
  const measured = new Map<string, MeasuredMask>();
  const remember = (
    set: SetFoil,
    card: Card,
    printKey: string,
    foil: Rebuilt,
  ) => {
    // Un masque troué par un logo ne vaut que pour sa série.
    if (foil.maskFrom?.kind !== "scan" || set.stamp) return;
    if (set.zone !== "window") return;
    const lang = Object.keys(foil.maskUrls)[0];
    if (!lang) return;
    const dir = pokemonPaperCardDir({
      setId: set.setId,
      lang,
      localId: card.localId,
    });
    measured.set(cardArt(foil.reprintOf), {
      printKey,
      file: path.join(dir, MASK_FILE),
    });
  };
  try {
    for (const set of [...SET_FOILS, ...SET_FINISHES]) {
      const foiled = set.foil ? set : null;
      const cards = catalogueCards(set.setId);
      const previous =
        readJsonFileIfExists<ReprintFoilIndex>(reprintFoilsPath())?.prints;
      if (opts.sets && !opts.sets.includes(set.setId)) {
        for (const card of cards) {
          const printKey = printKeyFromTcgdexIds(set.setId, card.localId);
          const foil = printKey ? previous?.[printKey]?.foil : null;
          if (foiled && printKey && foil) {
            remember(foiled, card, printKey, foil);
          }
        }
        continue;
      }
      if (cards.length === 0) continue;
      const finishesOf = await readFinishes(set, opts.signal, progress);
      if (!finishesOf) continue;
      const prints: Record<string, ReprintFoilPrint> = {};
      let rebuilt = 0;
      const missing: string[] = [];
      for (const card of cards) {
        opts.signal?.throwIfAborted();
        const printKey = printKeyFromTcgdexIds(set.setId, card.localId);
        const attested = finishesOf(card);
        if (!printKey || !attested) continue;
        const known = previous?.[printKey];
        const print: ReprintFoilPrint = { ...attested };
        if (attested.finishes.includes(FOIL_FINISH)) {
          if (upToDate(set.setId, card, known)) {
            if (known?.foil) print.foil = known.foil;
            else if (known?.refusal) print.refusal = known.refusal;
          } else {
            const result = await rebuildCard({
              db,
              set: foiled,
              card,
              measured,
              stampFor: (layout) => stampOf(foiled!.stamp!, layout),
            });
            if ("foil" in result) {
              print.foil = result.foil;
              rebuilt += 1;
            } else {
              print.refusal = {
                ...result.refusal,
                method: METHOD,
                checkedAt: new Date().toISOString(),
              };
            }
          }
          if (foiled && print.foil) {
            remember(foiled, card, printKey, print.foil);
          }
          if (print.refusal)
            missing.push(`${printKey} (${print.refusal.reason})`);
        }
        if (known?.foil && !print.foil) {
          removeRebuiltFiles(
            Object.keys(known.foil.maskUrls).map((lang) =>
              pokemonPaperCardDir({
                setId: set.setId,
                lang,
                localId: card.localId,
              }),
            ),
          );
        }
        prints[printKey] = print;
      }
      // Relu juste avant : une autre série a pu être écrite entre-temps.
      writeJsonFile(reprintFoilsPath(), {
        version: 1,
        observedAt: new Date().toISOString(),
        prints: {
          ...readJsonFileIfExists<ReprintFoilIndex>(reprintFoilsPath())?.prints,
          ...prints,
        },
      } satisfies ReprintFoilIndex);
      clearReprintFoilsCache();
      report.prints += Object.keys(prints).length;
      report.rebuilt += rebuilt;
      report.missing.push(...missing);
      progress(
        `${set.setId} : ${Object.keys(prints).length} finitions, ${rebuilt} cartes reconstituées` +
          (missing.length > 0 ? `, sans foil : ${missing.join(", ")}` : ""),
      );
    }
  } finally {
    db.close();
  }
  return report;
}
