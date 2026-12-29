/**
 * Étape de Sync : foils des holos d'avant 2011, absentes de TCG Live. Le masque
 * vient des dépôts de `curated/community-foils.json`, dessinés sur le scan
 * anglais ; il est recalé sur la face que chaque langue affiche.
 *
 * Une carte sans motif attesté, sans masque ou dont la face ne se recale pas
 * garde son scan, sans foil.
 */
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";

import sharp from "sharp";

import { runWithConcurrency } from "@/lib/async";
import { fileMtimeMs } from "@/lib/fs/dirs";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { assetsCardUrl } from "@/lib/packAssetUrls";
import { POKEMON_PACK_ID } from "@/providers/pokemon/paths";
import {
  type FrameDepth,
  MASK_FRAME,
} from "@/providers/shared/cardFoilMask/foilMask";
import { SUBJECT_MODEL } from "@/providers/shared/cardFoilMask/subjectModel";

import { readTcgdexCardFacts, type TcgdexCardFact } from "../../cardFacts";
import {
  clearCommunityFoilsCache,
  communityFoilsPath,
  type CommunityFoilIndex,
  type CommunityFoilPrint,
} from "../../communityFoils";
import { resolvePokemonArtFilename } from "../../disk/faceChoice";
import {
  pokemonCardFolderId,
  pokemonPaperCardDir,
} from "../../disk/paperCardDisk";
import { printKeyFromTcgdexIds } from "../../fetch";
import { hasOfficialFoilEntry } from "../../officialFoilEntry";
import { writeHouseTextures } from "../houseTextures";
import { warpFace } from "../reprints/faceAlign";
import { scanPose } from "../reprints/reprintSearch";
import {
  clipToWindow,
  combineMasks,
  sheetCell,
  type SheetIndex,
  withFrame,
} from "./combineMasks";
import {
  catalogueNumber,
  cutoutSets,
  cutoutWindow,
  existsPlain,
  foiledSets,
  foilsSubject,
  frameOfCard,
  frameWithoutStrip,
  isRefused,
  MASK_SOURCES,
  patternOfCard,
  prefersCutout,
  setOfCard,
  STAGE_BADGE,
  SUBJECT_BADGE,
} from "./communitySources";
import {
  generatedMethod,
  isEvolved,
  isGeneratedHolo,
  layoutOfCard,
  pokemonSubjects,
} from "./generatedSources";
import { sourceFile, type MaskSource } from "./sourceFile";

/** À augmenter quand le calcul change : la Sync refait les cartes d'avant. */
const METHOD = 1;
const MASK_FILE = "mask.webp";
const SHEET_INDEX_FILE = "Foil_Index.json";
const LANGS = ["fr", "en"] as const;
/** Scan sur lequel les deux dépôts ont dessiné. */
const REFERENCE_LANG = "en";
/**
 * Sous cette ressemblance, le masque déborde. Relevé sur planche : tout est
 * calé à partir de 0,45, plusieurs faces ne le sont plus en dessous.
 */
const MIN_SIMILARITY = 0.45;
const DOWNLOADS = 4;
const CARDS = 2;

type Report = { prints: number; written: number; missing: string[] };

/** Image par carte : l'opacité est le foil. */
async function loadCutout(file: string): Promise<Uint8Array> {
  return Uint8Array.from(
    await sharp(file)
      .resize({ ...MASK_FRAME, fit: "fill" })
      .ensureAlpha()
      .extractChannel("alpha")
      .raw()
      .toBuffer(),
  );
}

/** Case de planche, remise à sa place dans le cadre commun. */
async function loadSheetMask(
  file: string,
  { cell, window }: NonNullable<ReturnType<typeof sheetCell>>,
): Promise<Uint8Array> {
  const [left, top, right, bottom] = window;
  const width = right - left;
  // Deux passes : dans une seule, sharp agrandirait avant de découper.
  const cut = await sharp(file).greyscale().extract(cell).png().toBuffer();
  const pixels = await sharp(cut)
    .resize({ width, height: bottom - top, fit: "fill" })
    .toColourspace("b-w")
    .raw()
    .toBuffer();
  const out = new Uint8Array(MASK_FRAME.width * MASK_FRAME.height);
  for (let y = top; y < bottom; y += 1) {
    out.set(
      pixels.subarray((y - top) * width, (y - top + 1) * width),
      y * MASK_FRAME.width + left,
    );
  }
  return out;
}

type Drawn = {
  mask: Uint8Array;
  from: { name: string; url: string }[];
  agreement?: number;
};

const fromSources = (used: readonly MaskSource[]) =>
  used.map((source) => ({
    name: MASK_SOURCES[source].name,
    url: MASK_SOURCES[source].url,
  }));

async function drawMask(opts: {
  setId: string;
  cardId: string;
  sheets: SheetIndex;
  evolved: ReadonlySet<string>;
  signal?: AbortSignal;
}): Promise<Drawn | null> {
  const { setId, cardId, signal } = opts;
  const window = cutoutWindow(setId);
  const cell = sheetCell(opts.sheets, cardId);
  if (!window && !cell) return null;
  const cutoutFile = await sourceFile("cutouts", `${cardId}.png`, signal);
  const onSubject = foilsSubject(cardId);
  const lit = (mask: Uint8Array) =>
    onSubject ? mask.map((value) => 255 - value) : mask;
  const cutout = cutoutFile && lit(await loadCutout(cutoutFile));
  if (!cell) {
    if (!cutout || !window) return null;
    const badge = opts.evolved.has(cardId) ? STAGE_BADGE : null;
    return {
      mask: clipToWindow(cutout, window, badge),
      from: fromSources(["cutouts"]),
    };
  }
  const sheetFile = await sourceFile("sheets", `${setId}.png`, signal);
  if (!sheetFile) return null;
  const badge = onSubject ? SUBJECT_BADGE : null;
  const sheet = lit(await loadSheetMask(sheetFile, cell));
  if (!cutout) {
    return {
      mask: clipToWindow(sheet, cell.window, badge),
      from: fromSources(["sheets"]),
    };
  }
  const { used, mask, agreement } = combineMasks(
    cutout,
    sheet,
    cell.window,
    prefersCutout(cardId),
  );
  return {
    mask: badge ? clipToWindow(mask, cell.window, badge) : mask,
    agreement,
    from: fromSources(used),
  };
}

const cardDir = (setId: string, lang: string, localId: string) =>
  pokemonPaperCardDir({ setId, lang, localId });

/** Masque recalé sur chaque face affichée, jamais sur une carte de l'éditeur. */
export async function writeMasks(
  setId: string,
  localId: string,
  mask: Uint8Array,
  frame: FrameDepth | null,
  fileName = MASK_FILE,
): Promise<Pick<CommunityFoilPrint, "maskUrls" | "faces"> | null> {
  const printKey = printKeyFromTcgdexIds(setId, localId);
  if (printKey && hasOfficialFoilEntry(printKey, REFERENCE_LANG)) return null;
  const reference = displayedFace(setId, REFERENCE_LANG, localId);
  if (!reference) return null;
  const maskUrls: Record<string, string> = {};
  const faces: CommunityFoilPrint["faces"] = {};
  for (const lang of LANGS) {
    const face = displayedFace(setId, lang, localId);
    if (!face) continue;
    const { width, height } = await sharp(face).metadata();
    const { pose, score } =
      face === reference
        ? { pose: [0, 0, 1, 1, 0] as const, score: 1 }
        : await scanPose(reference, face);
    const similarity = Math.round(score * 100) / 100;
    faces[lang] = { file: path.basename(face), similarity };
    // Gardée au relevé, sans masque : la Sync ne la mesure pas à chaque fois.
    if (similarity < MIN_SIMILARITY) continue;
    const ownFrame =
      frame && lang !== REFERENCE_LANG ? frameWithoutStrip(setId) : null;
    const drawn = frame && !ownFrame ? withFrame(mask, frame) : mask;
    const warped = warpFace(
      { data: drawn, ...MASK_FRAME, channels: 1 },
      pose,
      width,
      height,
    ).data as Uint8Array;
    const data = ownFrame
      ? withFrame(warped, ownFrame, { width, height })
      : warped;
    const dir = path.dirname(face);
    await sharp(Buffer.from(data), {
      raw: { width, height, channels: 1 },
    })
      .webp({ lossless: true })
      .toFile(path.join(dir, fileName));
    maskUrls[lang] = assetsCardUrl(
      POKEMON_PACK_ID,
      { set: setId, lang, card: pokemonCardFolderId(localId) },
      fileName,
    );
  }
  return Object.keys(maskUrls).length > 0 ? { maskUrls, faces } : null;
}

export function displayedFace(
  setId: string,
  lang: string,
  localId: string,
): string | null {
  const dir = cardDir(setId, lang, localId);
  const name = resolvePokemonArtFilename(dir, lang);
  return name ? path.join(dir, name) : null;
}

/** Même calcul, mêmes faces affichées, masques plus récents qu'elles. */
export function upToDate(
  setId: string,
  localId: string,
  print: Pick<CommunityFoilPrint, "method" | "faces" | "maskUrls"> | undefined,
  method: string,
  fileName = MASK_FILE,
): boolean {
  if (print?.method !== method) return false;
  return LANGS.every((lang) => {
    const face = displayedFace(setId, lang, localId);
    const done = print.faces[lang];
    if (!done) return !face;
    if (!face || path.basename(face) !== done.file) return false;
    if (!print.maskUrls[lang]) return done.similarity < MIN_SIMILARITY;
    return (
      fileMtimeMs(path.join(path.dirname(face), fileName)) >= fileMtimeMs(face)
    );
  });
}

/** Cartes à masquer d'une série : celles des dépôts et celles à détourer. */
function coveredCards(
  sheets: SheetIndex,
  setId: string,
  facts: readonly TcgdexCardFact[],
): { cards: string[]; generated: ReadonlySet<string> } {
  const own = facts.filter(({ id }) => setOfCard(id) === setId);
  const generated = new Set(own.filter(isGeneratedHolo).map(({ id }) => id));
  const published = cutoutSets().includes(setId)
    ? own.map(({ id }) => id)
    : (sheets[setId]?.cards ?? []);
  return {
    cards: [...new Set([...published, ...generated])].filter(
      (cardId) => !isRefused(cardId),
    ),
    generated,
  };
}

export async function syncCommunityFoils(
  opts: {
    /** Limite aux séries citées. */
    sets?: readonly string[];
    /** Temps de détourage accordé, et modèle déjà présent (essais). */
    subjects?: { budgetMs?: number; modelDir?: string };
    signal?: AbortSignal;
    onProgress?: (message: string) => void;
  } = {},
): Promise<Report> {
  const { signal } = opts;
  const progress = opts.onProgress ?? (() => {});
  const report: Report = { prints: 0, written: 0, missing: [] };
  const facts = readTcgdexCardFacts("en")?.cards ?? [];
  const byId = new Map(facts.map((card) => [card.id, card]));
  const evolved = new Set(facts.filter(isEvolved).map(({ id }) => id));
  let sheets: SheetIndex;
  try {
    const file = await sourceFile("sheets", SHEET_INDEX_FILE, signal);
    sheets = JSON.parse(readFileSync(file!, "utf8")) as SheetIndex;
  } catch (error) {
    signal?.throwIfAborted();
    progress(
      `masques de la communauté indisponibles (${error instanceof Error ? error.message : error}) — relevé précédent gardé`,
    );
    return report;
  }

  await writeHouseTextures();
  const subjects = pokemonSubjects({ ...opts.subjects, signal });
  const wanted = foiledSets().filter(
    (setId) => !opts.sets || opts.sets.includes(setId),
  );
  try {
    for (const setId of wanted) {
      signal?.throwIfAborted();
      const previous =
        readJsonFileIfExists<CommunityFoilIndex>(communityFoilsPath())
          ?.prints ?? {};
      const { cards, generated } = coveredCards(sheets, setId, facts);
      const prints: Record<string, CommunityFoilPrint> = {};
      const missing: string[] = [];
      let written = 0;
      // Les petits fichiers d'abord, à plusieurs ; le calcul ensuite.
      const failed = new Set<string>();
      const later: string[] = [];
      const unclear: string[] = [];
      await runWithConcurrency(
        cards.filter((cardId) => !generated.has(cardId)),
        DOWNLOADS,
        async (cardId) => {
          signal?.throwIfAborted();
          await sourceFile("cutouts", `${cardId}.png`, signal).catch(() => {
            signal?.throwIfAborted();
            failed.add(cardId);
          });
        },
      );
      await runWithConcurrency(cards, CARDS, async (cardId) => {
        signal?.throwIfAborted();
        const localId = catalogueNumber(cardId);
        const printKey = printKeyFromTcgdexIds(setId, localId);
        if (!printKey) return;
        const known = previous[printKey];
        const material = patternOfCard(cardId)!;
        // Un masque détouré ici porte déjà le bord de la carte.
        const cutHere = generated.has(cardId);
        const frame = cutHere
          ? null
          : frameOfCard(cardId, byId.get(cardId)?.name ?? "");
        const method = [
          METHOD,
          material,
          ...(cutHere
            ? [generatedMethod(byId.get(cardId)!)]
            : [
                MASK_SOURCES.cutouts.url,
                MASK_SOURCES.sheets.url,
                evolved.has(cardId),
                prefersCutout(cardId),
                ...(foilsSubject(cardId) ? ["subject"] : []),
              ]),
          ...(frame
            ? [frame.join(","), frameWithoutStrip(setId)?.join(",")]
            : []),
        ].join("|");
        if (failed.has(cardId) || upToDate(setId, localId, known, method)) {
          if (known) prints[printKey] = known;
          return;
        }
        let drawn: Drawn | null;
        let done: Awaited<ReturnType<typeof writeMasks>>;
        try {
          if (cutHere) {
            const face = displayedFace(setId, REFERENCE_LANG, localId);
            const mask = face
              ? await subjects.maskOf(
                  cardId,
                  face,
                  layoutOfCard(byId.get(cardId)!),
                )
              : "unclear";
            if (typeof mask === "string") {
              (mask === "later" ? later : unclear).push(cardId);
              if (mask === "later" && known) prints[printKey] = known;
              return;
            }
            drawn = {
              mask,
              from: [{ name: "Placarr", url: SUBJECT_MODEL.url }],
            };
          } else {
            drawn = await drawMask({ setId, cardId, sheets, evolved, signal });
          }
          // Une carte de la série sans masque n'est pas brillante : rien à dire.
          if (!drawn) return;
          done = await writeMasks(setId, localId, drawn.mask, frame);
        } catch {
          // Une carte illisible ne prive pas les autres : la Sync la reprendra.
          signal?.throwIfAborted();
          failed.add(cardId);
          if (known) prints[printKey] = known;
          return;
        }
        if (!done) {
          missing.push(cardId);
          return;
        }
        written += 1;
        prints[printKey] = {
          material,
          ...(existsPlain(cardId) ? { alsoPlain: true } : {}),
          ...done,
          maskFrom: drawn.from,
          ...(drawn.agreement === undefined
            ? {}
            : { agreement: Math.round(drawn.agreement * 100) / 100 }),
          method,
        };
      });
      // Une carte retirée de la liste perd le masque que cette étape avait écrit.
      const kept = Object.fromEntries(
        Object.entries(previous).filter(([key, print]) => {
          const dirs = Object.values(print.maskUrls);
          const ours = dirs.some((url) => url.includes(`/${setId}/`));
          if (!ours || prints[key]) return true;
          for (const lang of Object.keys(print.maskUrls)) {
            const localId = key.slice(key.lastIndexOf("-") + 1);
            rmSync(path.join(cardDir(setId, lang, localId), MASK_FILE), {
              force: true,
            });
          }
          return false;
        }),
      );
      writeJsonFile(communityFoilsPath(), {
        version: 1,
        observedAt: new Date().toISOString(),
        prints: { ...kept, ...prints },
      } satisfies CommunityFoilIndex);
      clearCommunityFoilsCache();
      report.prints += Object.keys(prints).length;
      report.written += written;
      report.missing.push(...missing);
      progress(
        `${setId} : ${Object.keys(prints).length} foils, ${written} masques posés` +
          (missing.length > 0
            ? `, face non recalée : ${missing.join(", ")}`
            : "") +
          (failed.size > 0
            ? `, ${failed.size} cartes en échec, à reprendre`
            : "") +
          (later.length > 0
            ? `, ${later.length} à détourer à la prochaine Sync`
            : "") +
          (unclear.length > 0
            ? `, sans détourage net : ${unclear.join(", ")}`
            : ""),
      );
    }
  } finally {
    await subjects.close();
  }
  return report;
}
