/**
 * Faces d'un autre tirage, rangées là par une source qui ne connaît que le
 * numéro de la carte.
 *
 * La face de l'éditeur, adressée par l'identifiant exact du tirage, sert de
 * témoin. Une face tenue qui montre une autre illustration est mise de côté
 * (`other-print.art.<source>.<ext>`, invisible du classement, jamais effacée) et
 * son adresse est retenue : la Sync suivante ne la redemande pas.
 */
import { existsSync, readFileSync, renameSync, statSync } from "node:fs";
import path from "node:path";

import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";

import {
  cardArtLikeness,
  OTHER_PRINT_BELOW,
  SAME_PRINT_FROM,
  SURELY_SAME_PRINT,
} from "./cardArtLikeness";

export type OtherPrintsLedger = {
  /** `<tirage>/<fichier>` → tailles comparées : rien n'est relu sans raison. */
  checked: Record<string, string>;
  /** `<tirage>` → adresses qui servent un autre tirage. */
  refused: Record<string, string[]>;
  /**
   * `<tirage>/<fichier>` de même illustration, mais pas identiques au témoin :
   * peut-être une version tamponnée. À redemander une fois.
   */
  near: Record<string, true>;
  dirty: boolean;
};

function ledgerPath(cacheRoot: string): string {
  return path.join(cacheRoot, "logs", "faces-other-print.json");
}

export function loadOtherPrints(cacheRoot: string): OtherPrintsLedger {
  const raw = readJsonFileIfExists<Partial<OtherPrintsLedger>>(
    ledgerPath(cacheRoot),
  );
  return {
    checked: raw?.checked ?? {},
    refused: raw?.refused ?? {},
    near: raw?.near ?? {},
    dirty: false,
  };
}

export function saveOtherPrints(
  cacheRoot: string,
  ledger: OtherPrintsLedger,
): void {
  if (!ledger.dirty) return;
  writeJsonFile(ledgerPath(cacheRoot), {
    checked: ledger.checked,
    refused: ledger.refused,
    near: ledger.near,
  });
  ledger.dirty = false;
}

/** `art.shop.webp` → `other-print.art.shop.webp`. */
export function otherPrintFilename(faceFile: string): string {
  return `other-print.${faceFile}`;
}

/** Met une face de côté : gardée sur le disque, hors du classement. */
export function setAsideFace(cardDir: string, faceFile: string): void {
  renameSync(
    path.join(cardDir, faceFile),
    path.join(cardDir, otherPrintFilename(faceFile)),
  );
}

/** Ces mêmes octets ont-ils déjà été écartés de ce dossier ? */
export function isSetAside(
  cardDir: string,
  faceFile: string,
  bytes: number,
): boolean {
  const aside = path.join(cardDir, otherPrintFilename(faceFile));
  return existsSync(aside) && statSync(aside).size === bytes;
}

export function refuseUrls(
  ledger: OtherPrintsLedger,
  print: string,
  urls: readonly string[],
): void {
  const known = ledger.refused[print] ?? [];
  const next = [...new Set([...known, ...urls])];
  if (next.length === known.length) return;
  ledger.refused[print] = next;
  ledger.dirty = true;
}

/** Tailles de la face et du témoin : elles changent si l'un des deux change. */
function comparedSizes(cardDir: string, file: string, reference: string) {
  const size = (name: string) => statSync(path.join(cardDir, name)).size;
  return `${size(file)}:${size(reference)}`;
}

/** La recherche a eu lieu : cette face est la meilleure qu'on puisse tenir. */
export function settleFace(
  ledger: OtherPrintsLedger,
  print: string,
  cardDir: string,
  file: string,
  reference: string,
): void {
  const slot = `${print}/${file}`;
  ledger.checked[slot] = comparedSizes(cardDir, file, reference);
  delete ledger.near[slot];
  ledger.dirty = true;
}

/**
 * Remet à l'endroit une carte à deux faces dont la source a rangé la face
 * éveillée en recto : le témoin dit lequel des deux fichiers est le recto.
 * Rien n'est retéléchargé. Un verso qui répète le recto est mis de côté.
 */
export async function rightTwoSidedFace(input: {
  ledger: OtherPrintsLedger;
  print: string;
  cardDir: string;
  reference: string;
  art: string;
  back: string;
}): Promise<"kept" | "swapped"> {
  const { ledger, print, cardDir, reference, art, back } = input;
  const slot = `${print}/${art}`;
  if (ledger.checked[slot] === comparedSizes(cardDir, art, reference)) {
    return "kept";
  }
  const bytes = (name: string) => readFileSync(path.join(cardDir, name));
  const witness = bytes(reference);
  const front = await cardArtLikeness(witness, bytes(art));
  const verso = await cardArtLikeness(witness, bytes(back));
  if (verso == null || verso < SAME_PRINT_FROM) return "kept";
  if (front != null && front >= OTHER_PRINT_BELOW) {
    setAsideFace(cardDir, back);
    return "kept";
  }
  const spare = path.join(cardDir, `${art}.swap`);
  renameSync(path.join(cardDir, art), spare);
  renameSync(path.join(cardDir, back), path.join(cardDir, art));
  renameSync(spare, path.join(cardDir, back));
  return "swapped";
}

/**
 * Compare les faces tenues au témoin et met de côté celles d'un autre tirage.
 * Un score entre les deux seuils ne prouve rien : la face reste.
 */
export async function setAsideOtherPrints(input: {
  ledger: OtherPrintsLedger;
  print: string;
  cardDir: string;
  /** Fichier témoin, dans le même dossier. */
  reference: string;
  faces: readonly { file: string; urls: readonly string[] }[];
}): Promise<string[]> {
  const { ledger, print, cardDir } = input;
  const referencePath = path.join(cardDir, input.reference);
  const aside: string[] = [];
  for (const face of input.faces) {
    const file = path.join(cardDir, face.file);
    const slot = `${print}/${face.file}`;
    const sizes = comparedSizes(cardDir, face.file, input.reference);
    if (ledger.checked[slot] === sizes) continue;
    const likeness = await cardArtLikeness(
      readFileSync(referencePath),
      readFileSync(file),
    );
    ledger.dirty = true;
    if (likeness == null || likeness >= OTHER_PRINT_BELOW) {
      ledger.checked[slot] = sizes;
      if (likeness != null && likeness < SURELY_SAME_PRINT) {
        ledger.near[slot] = true;
      }
      continue;
    }
    setAsideFace(cardDir, face.file);
    delete ledger.checked[slot];
    refuseUrls(ledger, print, face.urls);
    aside.push(face.file);
  }
  return aside;
}

/**
 * La face qui montre ce tirage, parmi les adresses d'un même numéro.
 *
 * La première qui convient n'est pas toujours la bonne : une version tamponnée
 * (« Judge », « Collector ») garde l'illustration de la carte de base. La
 * recherche s'arrête donc sur une image quasi identique au témoin, sinon elle
 * rend la plus proche. Les adresses d'un autre tirage sont retenues et ne
 * seront plus demandées. Sans témoin, la première réponse est gardée.
 */
export async function bestProvenFace<T extends { buf: Buffer | null }>(input: {
  ledger: OtherPrintsLedger;
  print: string;
  urls: readonly string[];
  reference: Buffer | null;
  /** Rend la première face servie et l'adresse qui l'a servie. */
  download: (urls: readonly string[]) => Promise<T & { url?: string }>;
}): Promise<T> {
  const { ledger, print, reference } = input;
  const refused = new Set(ledger.refused[print] ?? []);
  let left = input.urls.filter((url) => !refused.has(url));
  let best: { face: T; likeness: number } | null = null;
  for (;;) {
    const got = await input.download(left);
    if (!got.buf || !reference || !got.url) return best?.face ?? got;
    const likeness = await cardArtLikeness(reference, got.buf);
    // Illisible : rien ne dit que c'est un autre tirage.
    if (likeness == null) return best?.face ?? got;
    if (likeness < SAME_PRINT_FROM) refuseUrls(ledger, print, [got.url]);
    else if (!best || likeness > best.likeness) best = { face: got, likeness };
    left = left.slice(left.indexOf(got.url) + 1);
    if (best && (likeness >= SURELY_SAME_PRINT || left.length === 0)) {
      return best.face;
    }
  }
}
