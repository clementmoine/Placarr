/**
 * Dépose chaque illustration de Konami (`sources/konamiArt.ts`) chez les
 * tirages de sa carte. Une carte réimprimée change parfois de dessin : le
 * numéro Konami donne la carte, la face montrée dit quels tirages ont ce dessin.
 */
import { existsSync } from "node:fs";
import path from "node:path";

import sharp from "sharp";

import { fileMtimeMs } from "@/lib/fs/dirs";
import { writeJsonFile } from "@/lib/fs/jsonFile";
import { packCardDir, packSyncedSourcePath } from "@/lib/packPaths";
import {
  cardArtLikeness,
  OTHER_PRINT_BELOW,
} from "@/providers/shared/cardCatalogue/cardArtLikeness";
import { readWindow } from "@/providers/shared/cardFoilMask/cardSubjects";

import { CARD_FRAMES, frameOf } from "../foil/cardFrames";
import { TEMPLATE_ART } from "../foil/foilPlan";
import type { CataloguePrint } from "../foil/syncFoilMasks";
import { YUGIOH_PACK_ID } from "../pack";
import { konamiArtFile, type KonamiArt } from "../sources/konamiArt";

/** `.illustration.` : jamais prise comme face (`core/enrich/media/faceArtMeta`). */
export const KONAMI_ILLUSTRATION_FILE = "art.konami.illustration.webp";
/** Même format des deux côtés, sinon la comparaison essaie de tourner l'image. */
const COMPARED = { width: 512, height: 512, fit: "fill" } as const;

type Linked = KonamiArt & { provider: "konami"; likeness: number };
export type KonamiLinkRun = {
  linked: number;
  prints: number;
  /** Illustrations gardées sans tirage, et pourquoi. */
  apart: {
    konamiId: number;
    why: "image-missing" | "card-unknown" | "drawing-unproven";
  }[];
};

const folderOf = ({ setCode, lang, number }: CataloguePrint) =>
  packCardDir(YUGIOH_PACK_ID, { set: setCode, lang, card: number ?? "" });

/** Dessin d'une face, sans son cadre ; `null` si sa place n'est pas connue. */
async function drawingOf(print: CataloguePrint): Promise<Buffer | null> {
  const file = path.join(folderOf(print), print.art);
  const frame = frameOf({
    kind: print.card?.kind ?? null,
    date: print.date,
    // Sans date, le gabarit actuel est essayé : la ressemblance tranchera.
    template: print.art === TEMPLATE_ART || !print.date,
  });
  // Un Pendule recadre le dessin en largeur : rien ne dit où.
  if (!frame || frame === "pendulum" || !existsSync(file)) return null;
  const window = CARD_FRAMES[frame].art;
  try {
    return await sharp(await readWindow(file, window), {
      raw: {
        width: window[2] - window[0],
        height: window[3] - window[1],
        channels: 3,
      },
    })
      .resize(COMPARED)
      .png()
      .toBuffer();
  } catch {
    return null;
  }
}

/**
 * Seuil mesuré le 2026-12-29 sur 308 faces françaises, contre l'image
 * YGOPRODeck de la même carte puis d'une autre : 98 % des mêmes dessins au-dessus
 * de 0,60, aucun dessin différent au-dessus de 0,53.
 */
export async function linkKonamiIllustrations(opts: {
  illustrations: readonly KonamiArt[];
  /** Numéro Konami → passcode de la carte. */
  passcodeOf: ReadonlyMap<number, string>;
  prints: readonly CataloguePrint[];
}): Promise<KonamiLinkRun> {
  const byCard = Map.groupBy(opts.prints, ({ card }) => card?.passcode ?? "");
  const best = new Map<CataloguePrint, Linked>();
  const apart: KonamiLinkRun["apart"] = [];
  for (const art of opts.illustrations) {
    const { konamiId } = art;
    const file = konamiArtFile(art);
    if (!existsSync(file)) {
      apart.push({ konamiId, why: "image-missing" });
      continue;
    }
    const passcode = opts.passcodeOf.get(konamiId);
    if (!passcode) {
      apart.push({ konamiId, why: "card-unknown" });
      continue;
    }
    const official = await sharp(file).resize(COMPARED).png().toBuffer();
    let shown = false;
    for (const print of byCard.get(passcode) ?? []) {
      const drawing = await drawingOf(print);
      const likeness = drawing && (await cardArtLikeness(official, drawing));
      if (likeness == null || likeness < OTHER_PRINT_BELOW) continue;
      shown = true;
      if (likeness > (best.get(print)?.likeness ?? 0)) {
        best.set(print, {
          ...art,
          provider: "konami",
          likeness: Number(likeness.toFixed(3)),
        });
      }
    }
    if (!shown) apart.push({ konamiId, why: "drawing-unproven" });
  }

  const prints: Record<string, Record<string, Linked>> = {};
  for (const [print, art] of best) {
    (prints[print.printKey] ??= {})[print.lang] = art;
    const source = konamiArtFile(art);
    const target = path.join(folderOf(print), KONAMI_ILLUSTRATION_FILE);
    if (fileMtimeMs(target) >= fileMtimeMs(source)) continue;
    await sharp(source).webp({ quality: 90 }).toFile(target);
  }
  writeJsonFile(
    packSyncedSourcePath(YUGIOH_PACK_ID, "konami-illustration-prints.json"),
    { prints, apart },
  );
  return {
    linked: opts.illustrations.length - apart.length,
    prints: best.size,
    apart,
  };
}
