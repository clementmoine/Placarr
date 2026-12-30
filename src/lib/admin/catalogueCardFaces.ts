/**
 * Inventaire des faces d'une carte du catalogue admin : tous les dumps
 * `art.<source>.*` (chaque hôte est gardé, l'affichage re-ranke), l'illustration
 * B (`art.*-b.*`) et les versos propres à la carte (`back.*` dans le dossier de
 * la carte). Les dos de pack / de set ne sont pas des faces de la carte ; la
 * tuile « Dos · set » liste à part ses propres candidats de dos commun.
 *
 * Pack-agnostique : lit `cards/{lang}/{set}/{card}/` et l'arbre set-first
 * encore en place sur certains packs (`cards/{set}/{lang}/{card}/`). Le dossier
 * vient de l'identité de la tuile et de l'URL d'art qu'elle affiche (la face
 * peut vivre sous un autre set que `row.set`).
 */
import { readdirSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";

import { cataloguePackServerHooks } from "@/core/catalog/cataloguePackHooksStore";
import { sharesCardNumbers } from "@/core/identify/localeNumbering";
import {
  catalogueDiskCard,
  type CatalogueCardRow,
  type CatalogueFaceFile,
  type CatalogueFaceFileRole,
} from "@/lib/admin/catalogueCards";
import {
  catalogueCorpusPack,
  cataloguePackInfo,
  type CataloguePackId,
} from "@/lib/admin/cataloguePackQueries";
import {
  matchPrintsAssetRest,
  resolvePrintFace,
} from "@/lib/media/resolvePrintFace";
import { assetsCardUrl, assetsPackBase } from "@/lib/packAssetUrls";
import {
  listSetBackCandidates,
  packCardsDir,
  resolveSetBackPath,
  splitAssetsPackPath,
} from "@/lib/packPaths";
import { isDirectory as isDir } from "@/lib/fs/dirs";
import { versionedLocalMediaUrl } from "@/lib/media/versionedMediaUrl";
import { sha256Hex } from "@/providers/shared/cardCatalogue/discoverDistinctBacks";

const LANG_SEGMENT = /^[a-z]{2}([a-z]{2})?$/;
const IMAGE_FILE = /\.(jpe?g|png|webp|gif|avif)$/i;
const FACE_B_FILE = /^art\.[^/]*-b\.[a-z0-9]+$/i;
const ROLE_ORDER: Record<CatalogueFaceFileRole, number> = {
  face: 0,
  "face-b": 1,
  back: 2,
  "common-back": 3,
};

type FaceRowInput = Pick<
  CatalogueCardRow,
  | "printKey"
  | "set"
  | "card"
  | "lang"
  | "artUrl"
  | "thumbUrl"
  | "kind"
  | "artFallbackFrom"
>;

/** The file on disk the tile's art URL serves. */
type ShownTarget = {
  filePath: string;
  lang: string;
  set: string;
  card: string;
  file: string;
  donorPrintKey?: string;
};

type DiskPair = { set: string; card: string };

function safeSegment(value: string | undefined): value is string {
  return Boolean(
    value &&
    value !== "." &&
    !value.includes("..") &&
    !value.includes("/") &&
    !value.includes("\\"),
  );
}

function langDirsUnder(abs: string): string[] {
  try {
    return readdirSync(abs).filter(
      (name) => LANG_SEGMENT.test(name) && isDir(path.join(abs, name)),
    );
  } catch {
    return [];
  }
}

/** `/…/cards/{lang}/{set}/{card}/{file}` → its disk identity. */
function cardFileFromAssetUrl(
  url: string | undefined,
): (DiskPair & { lang: string; file: string }) | null {
  if (!url || !url.startsWith("/")) return null;
  const parts = url.split("?")[0]!.split("/");
  const at = parts.lastIndexOf("cards");
  if (at < 0 || parts.length !== at + 5) return null;
  try {
    const [lang, set, card, file] = parts
      .slice(at + 1)
      .map((p) => decodeURIComponent(p));
    if (!LANG_SEGMENT.test(lang ?? "")) return null;
    if (![set, card, file].every(safeSegment)) return null;
    return { lang: lang!, set: set!, card: card!, file: file! };
  } catch {
    return null;
  }
}

/**
 * What the tile actually displays: a direct `cards/…` file, or the file the
 * `/prints/{stem}/face` role URL resolves to (same resolver as `/assets`).
 */
function shownTarget(
  cardsRoot: string,
  rootLangs: readonly string[],
  row: FaceRowInput,
): ShownTarget | null {
  const url = row.artUrl?.split("?")[0];
  if (!url?.startsWith("/assets/")) return null;
  const direct = cardFileFromAssetUrl(url);
  if (direct) {
    const langFirst = path.join(
      cardsRoot,
      direct.lang,
      direct.set,
      direct.card,
      direct.file,
    );
    const setFirst = path.join(
      cardsRoot,
      direct.set,
      direct.lang,
      direct.card,
      direct.file,
    );
    return {
      ...direct,
      filePath: rootLangs.includes(direct.lang) ? langFirst : setFirst,
      ...(row.artFallbackFrom ? { donorPrintKey: row.artFallbackFrom } : {}),
    };
  }
  let segments: string[];
  try {
    segments = url
      .slice("/assets/".length)
      .split("/")
      .filter(Boolean)
      .map((p) => decodeURIComponent(p));
  } catch {
    return null;
  }
  const split = splitAssetsPackPath(segments);
  if (!split || split.rest[0] !== "prints") return null;
  const matched = matchPrintsAssetRest(split.pack, split.rest);
  if (!matched || matched.role === "thumb") return null;
  const hit = resolvePrintFace({ pack: split.pack, ...matched });
  if (!hit) return null;
  return {
    filePath: hit.filePath,
    lang: hit.disk.lang,
    set: hit.disk.set,
    card: hit.disk.card,
    file: hit.artFile,
    ...(hit.source === "borrowed" && hit.donorPrintKey
      ? { donorPrintKey: hit.donorPrintKey }
      : row.artFallbackFrom
        ? { donorPrintKey: row.artFallbackFrom }
        : {}),
  };
}

function diskPairs(pack: CataloguePackId, row: FaceRowInput): DiskPair[] {
  const pairs: DiskPair[] = [];
  const push = (pair: DiskPair | null) => {
    if (!pair || !safeSegment(pair.set) || !safeSegment(pair.card)) return;
    if (pairs.some((p) => p.set === pair.set && p.card === pair.card)) return;
    pairs.push(pair);
  };
  // A borrowed face lives in the donor's folder — never this card's faces.
  if (!row.artFallbackFrom) {
    push(cardFileFromAssetUrl(row.artUrl));
    push(cardFileFromAssetUrl(row.thumbUrl));
  }
  push({
    set: row.set,
    card: catalogueDiskCard(pack, row.printKey, { card: row.card }),
  });
  push({ set: row.set, card: row.card });
  return pairs;
}

function classify(
  file: string,
): { role: CatalogueFaceFileRole; source: string } | null {
  if (!IMAGE_FILE.test(file)) return null;
  const lower = file.toLowerCase();
  const stem = (prefix: string) => {
    const middle = file.slice(prefix.length).replace(/\.[^.]+$/, "");
    return middle.replace(/-b$/i, "") || "legacy";
  };
  if (lower.startsWith("art.")) {
    const bare = file.slice(0, file.lastIndexOf(".")) === "art";
    return {
      role: FACE_B_FILE.test(file) ? "face-b" : "face",
      source: bare ? "legacy" : stem("art."),
    };
  }
  if (lower.startsWith("back.")) {
    const bare = file.slice(0, file.lastIndexOf(".")) === "back";
    return { role: "back", source: bare ? "legacy" : stem("back.") };
  }
  return null;
}

function remoteFace(row: FaceRowInput): CatalogueFaceFile | null {
  const url = row.artUrl?.trim();
  if (!url || !/^https?:\/\//i.test(url)) return null;
  try {
    const parsed = new URL(url);
    const file = parsed.pathname.split("/").filter(Boolean).pop() ?? url;
    return {
      lang: row.lang,
      role: "face",
      file,
      source: parsed.hostname,
      url,
      shown: true,
    };
  } catch {
    return null;
  }
}

function listWithRoot(
  pack: CataloguePackId,
  row: FaceRowInput,
  rootLangs: readonly string[],
): CatalogueFaceFile[] {
  if (row.kind === "pack-back" || row.kind === "set-back") return [];
  const corpus = catalogueCorpusPack(pack);
  const cardsRoot = packCardsDir(corpus);
  const seenDirs = new Set<string>();
  const out: CatalogueFaceFile[] = [];
  const shown = shownTarget(cardsRoot, rootLangs, row);
  let shownListed = false;

  const scan = (dir: string, lang: string, pair: DiskPair) => {
    if (seenDirs.has(dir)) return;
    seenDirs.add(dir);
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      return;
    }
    for (const file of names) {
      const kind = classify(file);
      if (!kind) continue;
      const url = assetsCardUrl(
        corpus,
        { lang, set: pair.set, card: pair.card },
        file,
      );
      if (out.some((f) => f.lang === lang && f.url === url)) continue;
      const isShown =
        url === row.artUrl || path.join(dir, file) === shown?.filePath;
      if (isShown) shownListed = true;
      out.push({
        lang,
        ...kind,
        file,
        url,
        shown: isShown,
        ...(isShown && shown?.donorPrintKey
          ? { borrowedFrom: shown.donorPrintKey }
          : {}),
      });
    }
  };

  const ownNumbering = cataloguePackInfo(pack)?.ownNumberingLocales;
  const sameCard = (lang: string) =>
    sharesCardNumbers(ownNumbering, row.lang, lang);
  for (const pair of diskPairs(pack, row)) {
    for (const lang of rootLangs.filter(sameCard)) {
      scan(path.join(cardsRoot, lang, pair.set, pair.card), lang, pair);
    }
    const setFirst = path.join(cardsRoot, pair.set);
    for (const lang of langDirsUnder(setFirst).filter(sameCard)) {
      scan(path.join(setFirst, lang, pair.card), lang, pair);
    }
  }

  if (shown && !shownListed) {
    const kind = classify(shown.file);
    if (kind) {
      out.push({
        lang: shown.lang,
        ...kind,
        file: shown.file,
        url: assetsCardUrl(corpus, shown, shown.file),
        shown: true,
        borrowedFrom:
          shown.donorPrintKey ?? `${shown.lang}/${shown.set}/${shown.card}`,
      });
    }
  }

  if (!out.some((f) => f.role !== "back")) {
    const remote = remoteFace(row);
    if (remote) out.unshift(remote);
  }

  const tileLang = row.lang.toLowerCase();
  return out.sort(
    (a, b) =>
      Number(b.lang === tileLang) - Number(a.lang === tileLang) ||
      a.lang.localeCompare(b.lang) ||
      Number(b.shown) - Number(a.shown) ||
      ROLE_ORDER[a.role] - ROLE_ORDER[b.role] ||
      a.file.localeCompare(b.file),
  );
}

/** Every face file of one catalogue tile's print, tile locale first. */
export function listCatalogueCardFaceFiles(
  pack: CataloguePackId,
  row: FaceRowInput,
): CatalogueFaceFile[] {
  const rootLangs = langDirsUnder(packCardsDir(catalogueCorpusPack(pack)));
  return listWithRoot(pack, row, rootLangs);
}

function realPath(file: string): string {
  try {
    return realpathSync(file);
  } catch {
    return file;
  }
}

/**
 * Candidats de dos commun d'une tuile « Dos · set », le dos servi en tête,
 * un seul exemplaire par contenu. `null` quand le set n'a qu'un seul verso
 * distinct : rien à comparer.
 */
function setBackCandidateFiles(
  pack: CataloguePackId,
  row: Pick<CatalogueCardRow, "set" | "lang">,
): CatalogueFaceFile[] | null {
  const corpus = catalogueCorpusPack(pack);
  const lang = row.lang === "—" ? "" : row.lang.toLowerCase();
  const files = listSetBackCandidates(corpus, row.set, lang);
  if (files.length < 2) return null;
  const served = resolveSetBackPath(corpus, row.set, lang || undefined);
  const shownPath = served ? realPath(served) : null;
  const cards = packCardsDir(corpus);
  const candidates = files
    .map((filePath): CatalogueFaceFile & { filePath: string } => {
      const file = path.basename(filePath);
      const rel = path.relative(cards, filePath).split(path.sep);
      return {
        // `cards/<lang>/<set>/back…` porte sa langue ; l'arbre legacy
        // `cards/<set>/back…` garde celle de la tuile.
        lang: rel.length === 3 ? rel[0]! : row.lang,
        role: "common-back",
        file,
        source: file.split(".").length > 2 ? file.split(".")[1]! : "legacy",
        url: `${assetsPackBase(corpus)}/cards/${rel.map(encodeURIComponent).join("/")}`,
        shown: realPath(filePath) === shownPath,
        filePath,
      };
    })
    .sort(
      (a, b) =>
        Number(b.shown) - Number(a.shown) || a.file.localeCompare(b.file),
    );
  // Une copie identique (ancien arbre `cards/<set>/` gardé à côté du nouveau)
  // n'est pas une autre option : seul le premier exemplaire reste.
  const seen = new Set<string>();
  const distinct: CatalogueFaceFile[] = [];
  for (const { filePath, ...face } of candidates) {
    let hash: string;
    try {
      hash = sha256Hex(readFileSync(filePath));
    } catch {
      continue;
    }
    if (seen.has(hash)) continue;
    seen.add(hash);
    distinct.push(face);
  }
  return distinct.length < 2 ? null : distinct;
}

/** Admin grid page: attach face inventory + counts to each face tile. */
export function attachCatalogueFaceFiles(
  pack: CataloguePackId,
  rows: readonly CatalogueCardRow[],
): CatalogueCardRow[] {
  const rootLangs = langDirsUnder(packCardsDir(catalogueCorpusPack(pack)));
  return rows.map((row) => {
    if (row.kind === "set-back") {
      const faceFiles = setBackCandidateFiles(pack, row);
      return faceFiles
        ? {
            ...row,
            faceFiles,
            faceCount: faceFiles.length,
            faceCountAllLangs: faceFiles.length,
            specificBackCount: 0,
          }
        : row;
    }
    if (row.kind === "pack-back") return row;
    const faceFiles = [
      ...listWithRoot(pack, row, rootLangs),
      // Faces « en plus » du pack (illustrations du jeu) : non possédées.
      ...(cataloguePackServerHooks(pack).supplementalFaces?.({
        printKey: row.printKey,
        set: row.set,
        card: row.card,
        lang: row.lang,
      }) ?? []),
    ];
    const tileLang = row.lang.toLowerCase();
    const owned = faceFiles.filter((f) => !f.borrowedFrom && !f.supplemental);
    const rectos = owned.filter((f) => f.role !== "back");
    return {
      ...row,
      faceFiles,
      faceCount: rectos.filter((f) => f.lang === tileLang).length,
      faceCountAllLangs: rectos.length,
      specificBackCount: owned.filter(
        (f) => f.role === "back" && f.lang === tileLang,
      ).length,
    };
  });
}

/**
 * URL locales de la grille admin versionnées par la date du fichier : une face
 * réinstallée sous le même nom s'affiche sans recharger la page.
 */
export function versionCatalogueRowUrls(
  rows: readonly CatalogueCardRow[],
): CatalogueCardRow[] {
  return rows.map((row) => ({
    ...row,
    artUrl: versionedLocalMediaUrl(row.artUrl),
    ...(row.thumbUrl ? { thumbUrl: versionedLocalMediaUrl(row.thumbUrl) } : {}),
    ...(row.faceFiles
      ? {
          faceFiles: row.faceFiles.map((face) => ({
            ...face,
            url: versionedLocalMediaUrl(face.url),
          })),
        }
      : {}),
  }));
}
