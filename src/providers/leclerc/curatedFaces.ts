/**
 * Faces découpées à la main (`curated/cards/{lang}/{set}/{numéro}/art.<source>.*`)
 * → même fichier sous `data/leclerc/<set>/cards/{lang}/{set}/{numéro}/`.
 *
 * L'arbre commande : poser un fichier suffit à l'installer comme candidate.
 * `curated/sources/card-faces.json` dit d'où vient chaque source (lien
 * ouvrable) ; une face sans ligne reste sur disque mais n'entre pas dans
 * l'index (`unattested`). L'index ne pointe sur la face que si elle gagne au
 * moteur de priorité — une petite découpe ne déloge pas une grande photo.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";

import { isDirectory } from "@/lib/fs/dirs";
import { readJsonFile } from "@/lib/fs/jsonFile";
import { packCardDir } from "@/lib/packPaths";
import { isSafeSegment } from "@/providers/shared/cardCatalogue/faceFiles";
import type { LocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";

import { bestArtFile } from "./collexFaces";
import { leclercCuratedDir } from "./curatedPaths";
import { leclercWatermarkCheck } from "./faceWatermarks";
import { leclercOpForSetCode } from "./pack";
import { leclercPrintKey } from "./printKey";

const FACE_FILE = /^art\.([a-z0-9-]+)\.(png|webp|jpe?g)$/i;
const LANG_DIR = /^[a-z]{2}(?:[a-z]{2})?$/;

export type LeclercCuratedFaceSource = {
  setCode: string;
  /** Segment `<source>` de `art.<source>.*`. */
  source: string;
  /** Page d'où vient le visuel (lien ouvrable). */
  url: string;
  observed?: string;
  note?: string;
};

export type LeclercCuratedFaceFile = {
  lang: string;
  number: string;
  source: string;
  art: string;
  file: string;
};

export function leclercCuratedFaceSourcesPath(): string {
  return path.join(leclercCuratedDir(), "sources", "card-faces.json");
}

export function readLeclercCuratedFaceSources(
  file = leclercCuratedFaceSourcesPath(),
): LeclercCuratedFaceSource[] {
  if (!existsSync(file)) return [];
  return (
    readJsonFile<{ sources?: LeclercCuratedFaceSource[] }>(file).sources ?? []
  );
}

function safeDirs(dir: string): string[] {
  if (!isDirectory(dir)) return [];
  return readdirSync(dir)
    .filter((name) => isSafeSegment(name) && isDirectory(path.join(dir, name)))
    .sort();
}

/** Faces posées pour une série, triées par langue puis numéro. */
export function leclercCuratedFaceFiles(
  setCode: string,
  curatedDir = leclercCuratedDir(),
): LeclercCuratedFaceFile[] {
  const cards = path.join(curatedDir, "cards");
  const out: LeclercCuratedFaceFile[] = [];
  for (const lang of safeDirs(cards).filter((name) => LANG_DIR.test(name))) {
    const setDir = path.join(cards, lang, setCode);
    for (const number of safeDirs(setDir)) {
      for (const art of readdirSync(path.join(setDir, number)).sort()) {
        const m = FACE_FILE.exec(art);
        if (!m) continue;
        out.push({
          lang,
          number,
          source: m[1]!.toLowerCase(),
          art,
          file: path.join(setDir, number, art),
        });
      }
    }
  }
  return out;
}

export async function installLeclercCuratedFaces(
  index: { writeAssets: LocalPrintsIndex["writeAssets"] },
  setCode: string,
  opts: {
    curatedDir?: string;
    sourcesFile?: string;
    cardDir?: (number: string, lang: string) => string;
  } = {},
): Promise<{ faces: number; kept: number; unattested: string[] }> {
  const op = leclercOpForSetCode(setCode);
  const sources = readLeclercCuratedFaceSources(opts.sourcesFile);
  const cardDir =
    opts.cardDir ??
    ((number: string, lang: string) =>
      packCardDir(op?.packId ?? `leclerc/${setCode}`, {
        set: setCode,
        lang,
        card: number,
      }));

  const assets: {
    printKey: string;
    lang: string;
    art: string;
    sourceUrl: string;
  }[] = [];
  const unattested: string[] = [];
  let kept = 0;
  for (const face of leclercCuratedFaceFiles(setCode, opts.curatedDir)) {
    const printKey = leclercPrintKey(setCode, face.number);
    if (!printKey) continue;
    const dir = cardDir(face.number, face.lang);
    mkdirSync(dir, { recursive: true });
    copyFileSync(face.file, path.join(dir, face.art));
    const url = sources.find(
      (row) => row.setCode === setCode && row.source === face.source,
    )?.url;
    if (!url) {
      unattested.push(face.number);
      continue;
    }
    if (
      (await bestArtFile(dir, leclercWatermarkCheck(setCode, face.number))) ===
      face.art
    ) {
      assets.push({ printKey, lang: face.lang, art: face.art, sourceUrl: url });
    } else {
      kept += 1;
    }
  }
  if (assets.length) index.writeAssets(assets);
  return { faces: assets.length, kept, unattested };
}
