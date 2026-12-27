/**
 * Pack-agnostic `/assets/<pack>/prints/{stem}/{role}` resolve.
 *
 * Stem = shelf item slug without finish (`s1-cl0001-fr`). Disk bytes stay
 * under `cards/{lang}/{set}/{id}/`. Naruto Carddass adds owned/borrowed
 * ranking; other packs resolve owned files (criteria rank + locale borrow).
 * `face.json` is not display SSOT — sync / Affiche re-rank from observations.
 */
import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

import { sharesCardNumbers } from "@/core/identify/localeNumbering";
import { parsePrintKey, printCardFolder } from "@/core/identify/printKey";
import { catalogueFaceRankScore } from "@/core/enrich/media/catalogueFaceRank";
import { resolveFaceArtMetaForDig } from "@/core/enrich/media/faceArtMeta";
import {
  catalogueCorpusPack,
  cataloguePackInfo,
} from "@/lib/admin/cataloguePackQueries";
import { canonicalAssetPack } from "@/lib/packAssetUrls";
import { packCardsDir } from "@/lib/packPaths";
import { probeFaceFileDimensionsSync } from "@/providers/shared/faceFileDimensions";
import {
  providerModuleProviding,
  providerModulesForPack,
} from "@/providers/shared/packOwner";
import {
  LANG_SEGMENT,
  matchPrintsAssetRestFor,
  type PrintFaceRole,
} from "./printsAssetRest";
// (Naruto-specific resolution is now provided via the `resolvePrintFace` /
// `matchPrintsAssetRest` hooks on the narutocarddass module — see packOwner.)

export type { PrintFaceRole } from "./printsAssetRest";

export type PrintFaceHit = {
  filePath: string;
  artFile: string;
  source: "owned" | "borrowed";
  donorPrintKey?: string;
  disk: { lang: string; set: string; card: string };
};

/**
 * PrintKey `game:` segment for an assets pack id.
 * Taken from registry `printGames` on the pack's dataPack owner
 * (`naruto/kayou` → `kayou`); falls back to the first path segment.
 */
export function printKeyGameForPack(pack: string): string {
  const corpus = catalogueCorpusPack(pack) || canonicalAssetPack(pack);
  for (const mod of providerModulesForPack(corpus)) {
    const game = mod.printGames?.[0]?.trim();
    if (game) return game.toLowerCase();
  }
  return (corpus.split("/")[0] || corpus).toLowerCase();
}

/**
 * Preferred: `prints / {set}-{id}-{lang} / role`
 * Legacy: lang/set/card, lang/slug, or encoded printKey shapes.
 */
export function matchPrintsAssetRest(
  pack: string,
  rest: readonly string[],
): { printKey: string; lang: string; role: PrintFaceRole } | null {
  const hookMod = providerModuleProviding(
    canonicalAssetPack(pack),
    "matchPrintsAssetRest",
  );
  if (hookMod?.matchPrintsAssetRest) {
    return hookMod.matchPrintsAssetRest(rest);
  }
  return matchPrintsAssetRestFor(rest, { game: printKeyGameForPack(pack) });
}

/**
 * Owned face basename — best `art.*` by {@link catalogueFaceRankScore}
 * (pixels + provenance + stamped artKind). Same criteria as Catalogue → Cards.
 */
function pickOwnedArtFile(
  cardDir: string,
  role: PrintFaceRole,
  pack: string,
): string | null {
  if (!existsSync(cardDir) || !statSync(cardDir).isDirectory()) return null;
  let names: string[] = [];
  try {
    names = readdirSync(cardDir);
  } catch {
    return null;
  }
  if (role === "thumb") {
    const thumb = names.find((n) => /^thumb\.(jpe?g|png|webp|gif)$/i.test(n));
    if (thumb) return thumb;
  }
  if (role === "face-b") {
    return (
      names.find((n) => /^art\.[^/]*-b\.(jpe?g|png|webp|gif)$/i.test(n)) ?? null
    );
  }
  const arts = names.filter(
    (n) => /^art\./i.test(n) && /\.(jpe?g|png|webp|gif)$/i.test(n),
  );
  if (!arts.length) return null;
  if (arts.length === 1) return arts[0]!;
  const corpus = catalogueCorpusPack(pack) || canonicalAssetPack(pack);
  const provenanceOf = providerModuleProviding(
    corpus,
    "coverProvenanceForArtFile",
  )?.coverProvenanceForArtFile;
  arts.sort((a, b) => {
    const pathA = path.join(cardDir, a);
    const pathB = path.join(cardDir, b);
    const dimsA = probeFaceFileDimensionsSync(pathA);
    const dimsB = probeFaceFileDimensionsSync(pathB);
    const metaA = resolveFaceArtMetaForDig({ artFile: a });
    const metaB = resolveFaceArtMetaForDig({ artFile: b });
    return (
      catalogueFaceRankScore({
        artFile: b,
        width: dimsB?.width,
        height: dimsB?.height,
        coverProvenance: provenanceOf?.(b),
        artKind: metaB.artKind,
        watermarked: metaB.watermarked,
      }) -
        catalogueFaceRankScore({
          artFile: a,
          width: dimsA?.width,
          height: dimsA?.height,
          coverProvenance: provenanceOf?.(a),
          artKind: metaA.artKind,
          watermarked: metaA.watermarked,
        }) || a.localeCompare(b)
    );
  });
  return arts[0] ?? null;
}

function resolveOwnedPrintFace(opts: {
  pack: string;
  printKey: string;
  lang: string;
  role: PrintFaceRole;
}): PrintFaceHit | null {
  const id = parsePrintKey(opts.printKey);
  if (!id) return null;
  // Certains packs rangent `3` dans `003` : le dossier exact passe d'abord.
  const cards = [
    ...new Set(
      [
        id.number,
        id.number.replace(/^\d{1,2}$/, (n) => n.padStart(3, "0")),
      ].map((number) => printCardFolder(number, id.grouping)),
    ),
  ];
  const lang = opts.lang.trim().toLowerCase();
  const cardsRoot = packCardsDir(opts.pack);
  const tryFolder = (code: string, card: string): PrintFaceHit | null => {
    const dir = path.join(cardsRoot, code, id.set, card);
    const artFile = pickOwnedArtFile(dir, opts.role, opts.pack);
    if (!artFile) return null;
    const filePath = path.join(dir, artFile);
    if (!existsSync(filePath) || !statSync(filePath).isFile()) return null;
    return {
      filePath,
      artFile,
      source: code === lang ? "owned" : "borrowed",
      ...(code === lang ? {} : { donorPrintKey: opts.printKey }),
      disk: { lang: code, set: id.set, card },
    };
  };
  const tryLang = (code: string): PrintFaceHit | null => {
    for (const card of cards) {
      const hit = tryFolder(code, card);
      if (hit) return hit;
    }
    return null;
  };

  const owned = tryLang(lang);
  if (owned) return owned;

  // Locale borrow — same print, another *language* folder (IT←EN…).
  // Skip set-first legacy dirs (`sd`, `nr`, …) sitting next to `fr`/`en`.
  let langs: string[] = [];
  try {
    langs = readdirSync(cardsRoot).filter((name) => {
      if (!LANG_SEGMENT.test(name)) return false;
      try {
        return statSync(path.join(cardsRoot, name)).isDirectory();
      } catch {
        return false;
      }
    });
  } catch {
    return null;
  }
  const ownNumbering = cataloguePackInfo(
    catalogueCorpusPack(opts.pack),
  )?.ownNumberingLocales;
  for (const code of langs) {
    if (code.toLowerCase() === lang) continue;
    if (!sharesCardNumbers(ownNumbering, lang, code)) continue;
    const hit = tryLang(code.toLowerCase());
    if (hit) return hit;
  }
  return null;
}

/**
 * Resolve print-role URL onto disk. Delegates to the pack's provider when it
 * declares `resolvePrintFace` (e.g. Naruto Carddass borrow chains); otherwise
 * owned-folder only.
 */
export function resolvePrintFace(opts: {
  pack: string;
  printKey: string;
  lang: string;
  role?: PrintFaceRole;
}): PrintFaceHit | null {
  const pack = canonicalAssetPack(opts.pack);
  const role = opts.role ?? "face";
  // Delegate to the pack's provider when it declares a custom resolver
  // (e.g. Naruto Carddass borrow chains). Otherwise owned-folder only.
  const hookMod = providerModuleProviding(pack, "resolvePrintFace");
  if (hookMod?.resolvePrintFace) {
    const hit = hookMod.resolvePrintFace({
      printKey: opts.printKey,
      lang: opts.lang,
      role,
    });
    return hit ?? null;
  }
  return resolveOwnedPrintFace({
    pack,
    printKey: opts.printKey,
    lang: opts.lang,
    role,
  });
}
