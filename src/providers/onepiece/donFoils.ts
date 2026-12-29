/**
 * DON!! brillantes : les coffrets PRB publient chaque illustration trois fois,
 * normale, foil puis dorée, dans cet ordre. Le PDF officiel les montre côte à
 * côte ; ce qui change d'une version à l'autre est la zone brillante. Le mot
 * « foil » vient de la page produit, pas du PDF :
 * https://en.onepiece-cardgame.com/products/boosters/prb02.php (2026-12-28)
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import sharp from "sharp";

import { fileMtimeMs } from "@/lib/fs/dirs";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { writeFileAtomic } from "@/lib/fs/writeFileAtomic";
import { cardDiskIdFromPrintKey } from "@/lib/packAssetUrls";
import {
  foilPackDir,
  packCardDir,
  packSyncedSourcePath,
} from "@/lib/packPaths";
import {
  cardArtLikeness,
  OTHER_PRINT_BELOW,
} from "@/providers/shared/cardCatalogue/cardArtLikeness";
import { foilPairMask } from "@/providers/shared/cardFoilMask/foilPair";
import type { PrintCandidate } from "@/types/providerModule";

import {
  DON_CARDLIST_FACE,
  type DonCardlistLedger,
  donCollectorId,
} from "./donCardlist";
import { ONEPIECE_PACK_ID } from "./pack";
import { onepiecePrintKey } from "./printIdentity";

const VERSIONS = 3;
/** Un coffret complet : les autres produits n'ont qu'une poignée de DON!!. */
const MIN_PRODUCT_CARDS = 30;
/** Format des faces du PDF, doublé pour un contour doux. */
const SETTINGS = { width: 752, height: 1050, blur: 3, minShift: 6 } as const;
/** En dessous, les deux images sont les mêmes : le foil est réel, pas sa zone. */
const MIN_LIT = 0.1;
const MASKS = "textures/don";

type DonFoil = {
  /** Sous `data/onepiece/foil/textures/don/`, `null` quand rien ne se mesure. */
  mask: string | null;
  /** Empreinte des deux faces et des réglages. */
  stamp: string;
};
type DonFoils = { observed: string; prints: Record<string, DonFoil> };

const ledgerPath = () =>
  packSyncedSourcePath(ONEPIECE_PACK_ID, "don-foils.json");

/** Rang de chaque version brillante et de sa version normale. */
export function donFoilPairs(
  ledger: Pick<DonCardlistLedger, "cards">,
): { plain: number; shiny: number }[] {
  const products = new Map<string, number[]>();
  for (const { productCode, donIndex } of ledger.cards) {
    if (!productCode) continue;
    products.set(productCode, [...(products.get(productCode) ?? []), donIndex]);
  }
  return [...products.values()].flatMap((ranks) => {
    if (ranks.length < MIN_PRODUCT_CARDS || ranks.length % VERSIONS) return [];
    ranks.sort((a, b) => a - b);
    const each = ranks.length / VERSIONS;
    return ranks
      .slice(each)
      .map((shiny, i) => ({ plain: ranks[i % each]!, shiny }));
  });
}

function readFace(donIndex: number): Buffer | null {
  const disk = cardDiskIdFromPrintKey(
    onepiecePrintKey(donCollectorId(donIndex)) ?? "",
    "ja",
  );
  const file =
    disk && path.join(packCardDir(ONEPIECE_PACK_ID, disk), DON_CARDLIST_FACE);
  return file && existsSync(file) ? readFileSync(file) : null;
}

const pixels = (face: Buffer) =>
  sharp(face)
    .flatten({ background: "#fff" })
    .toColourspace("srgb")
    .resize(SETTINGS.width, SETTINGS.height, { fit: "fill" })
    .raw()
    .toBuffer();

/** Mesure les versions brillantes dont les faces ont changé. */
export async function syncOnepieceDonFoils(
  ledger: Pick<DonCardlistLedger, "cards">,
): Promise<{
  written: number;
  kept: number;
  unmeasured: number;
  refused: number;
}> {
  const known =
    readJsonFileIfExists<DonFoils>(ledgerPath())?.prints ??
    ({} as DonFoils["prints"]);
  const prints: DonFoils["prints"] = {};
  const report = { written: 0, kept: 0, unmeasured: 0, refused: 0 };
  const root = path.join(foilPackDir(ONEPIECE_PACK_ID), MASKS);
  for (const { plain, shiny } of donFoilPairs(ledger)) {
    const printKey = onepiecePrintKey(donCollectorId(shiny))!;
    const [face, foil] = [readFace(plain), readFace(shiny)];
    if (!face || !foil) {
      // Face absente cette fois : la mesure d'avant reste bonne.
      if (known[printKey]) prints[printKey] = known[printKey];
      report.refused += 1;
      continue;
    }
    const stamp = createHash("sha256")
      .update(JSON.stringify(SETTINGS))
      .update(face)
      .update(foil)
      .digest("hex");
    const before = known[printKey];
    if (
      before?.stamp === stamp &&
      (!before.mask || existsSync(path.join(root, before.mask)))
    ) {
      prints[printKey] = before;
      report.kept += 1;
      continue;
    }
    const likeness = await cardArtLikeness(face, foil);
    if (likeness === null || likeness < OTHER_PRINT_BELOW) {
      report.refused += 1;
      continue;
    }
    const { mask, lit } = await foilPairMask(
      await pixels(face),
      await pixels(foil),
      SETTINGS,
    );
    const file = lit < MIN_LIT ? null : `${donCollectorId(shiny)}.webp`;
    if (file) writeFileAtomic(path.join(root, file), mask);
    prints[printKey] = { mask: file, stamp };
    report[file ? "written" : "unmeasured"] += 1;
  }
  // Liste illisible : on garde ce qui est attesté.
  if (Object.keys(prints).length) {
    writeJsonFile(ledgerPath(), {
      observed: new Date().toISOString(),
      prints,
    } satisfies DonFoils);
  }
  return report;
}

let cache: { mtimeMs: number; prints: DonFoils["prints"] } | null = null;

/** Une version brillante n'existe qu'en foil : la normale a son propre rang. */
export function decorateOnepieceDonFoil(
  candidate: PrintCandidate,
): PrintCandidate {
  const mtimeMs = fileMtimeMs(ledgerPath());
  if (cache?.mtimeMs !== mtimeMs) {
    cache = {
      mtimeMs,
      prints: readJsonFileIfExists<DonFoils>(ledgerPath())?.prints ?? {},
    };
  }
  const foil = cache.prints[candidate.printKey];
  if (!foil) return candidate;
  return {
    ...candidate,
    finishes: ["holo"],
    plainFinishes: [],
    ...(foil.mask
      ? { foilMaskUrl: `/assets/${ONEPIECE_PACK_ID}/${MASKS}/${foil.mask}` }
      : {}),
  };
}
