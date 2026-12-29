/**
 * Écrit les masques du pack et leur index. Un masque par mise en page, et un
 * par carte quand son nom brille. Rejoué par chaque Sync : seul ce qui manque
 * est dessiné.
 */
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

import sharp from "sharp";

import { runWithConcurrency } from "@/lib/async";
import { fileMtimeMs } from "@/lib/fs/dirs";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { foilPackDir, packCardDir } from "@/lib/packPaths";
import { getLocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import {
  readWindow,
  writeFoilMask,
} from "@/providers/shared/cardFoilMask/cardSubjects";
import { MASK_FRAME } from "@/providers/shared/cardFoilMask/foilMask";
import { ccgtraderSetInfo } from "@/providers/shared/ccgtrader/setIndex";
import { fullsetSetsLedgerReadPath } from "@/providers/shared/fullset/harvestSets";
import type { FullsetSetsLedger } from "@/providers/shared/fullset/parseSets";
import { CARD_GROUP } from "@/types/cardRelations";

import { loadYugiohRelations } from "../cardRelations";
import { YUGIOH_PACK_ID } from "../pack";
import { loadRarityChoices } from "../rarityChoices";
import { loadYgoprodeckLedger } from "../ygoprodeck";
import {
  readYugipediaSetDates,
  syncYugipediaSetDates,
} from "../sources/yugipediaSets";
import { drawFoil, NAME_BAND, nameOn } from "./cardFrames";
import {
  type RarityMasks,
  type YugiohFoilIndex,
  yugiohFoilIndexPath,
} from "./foilIndex";
import {
  type FoilPlan,
  foilPlan,
  type FoilPrint,
  type FoilSkip,
} from "./foilPlan";

/** À changer avec les mesures ou les seuils : tout est redessiné. */
const MASKS_VERSION = 1;
const TEMPLATE_ASPECT = 813 / 1185;

export type CataloguePrint = FoilPrint & {
  printKey: string;
  lang: string;
  number?: string;
  /** Une des raretés de ce code, au choix de l'exemplaire. */
  choice?: boolean;
};
export type MaskRun = {
  prints: YugiohFoilIndex["prints"];
  choices: RarityMasks;
  /** Fichiers dessinés cette fois. */
  written: number;
  /** Tirages laissés mats, par raison. */
  skipped: Partial<Record<FoilSkip, number>>;
  /** Images dont le nom n'a pas pu être détouré. */
  unnamed: number;
};

/** Nom d'une image au gabarit actuel ; `null` si elle ne s'y prête pas. */
async function readName(
  face: string,
  kind: string,
): Promise<Uint8Array | null> {
  try {
    const { width, height } = await sharp(face).metadata();
    if (Math.abs(width / height / TEMPLATE_ASPECT - 1) > 0.01) return null;
    return nameOn(await readWindow(face, NAME_BAND), kind);
  } catch {
    return null;
  }
}

function withName(mask: Uint8Array, name: Uint8Array): Uint8Array {
  const [left, top, right] = NAME_BAND;
  const out = mask.slice();
  name.forEach((ink, i) => {
    const x = left + (i % (right - left));
    const y = top + Math.floor(i / (right - left));
    const at = y * MASK_FRAME.width + x;
    out[at] = Math.max(out[at]!, ink);
  });
  return out;
}

export async function writeYugiohMasks(opts: {
  prints: readonly CataloguePrint[];
  dir: string;
  faceOf: (print: CataloguePrint) => string;
  force?: boolean;
  onProgress?: (done: number, total: number) => void;
}): Promise<MaskRun> {
  const { dir, force } = opts;
  const run: MaskRun = {
    prints: {},
    choices: {},
    written: 0,
    skipped: {},
    unnamed: 0,
  };
  const choicesOf = ({ printKey, lang }: CataloguePrint) =>
    ((run.choices[printKey] ??= {})[lang] ??= {});
  const skip = (why: FoilSkip) => {
    run.skipped[why] = (run.skipped[why] ?? 0) + 1;
  };
  const assign = (print: CataloguePrint, file: string) => {
    if (print.choice) choicesOf(print)[print.rarity!] = file;
    else (run.prints[print.printKey] ??= {})[print.lang] = file;
  };

  const layouts = new Map<string, FoilPlan>();
  // Toutes les éditions d'une carte montrent la même image remontée.
  const named = new Map<string, { plan: FoilPlan; prints: CataloguePrint[] }>();
  for (const print of opts.prints) {
    if (print.choice) choicesOf(print)[print.rarity!] = null;
    const plan = foilPlan(print);
    if (typeof plan === "string") {
      skip(plan);
      continue;
    }
    if (plan.file) layouts.set(plan.file, plan);
    if (!plan.named) {
      assign(print, plan.file!);
      continue;
    }
    const known = named.get(plan.named);
    if (known) known.prints.push(print);
    else named.set(plan.named, { plan, prints: [print] });
  }

  const drawn = new Map<string, Uint8Array>();
  const layoutMask = ({ frame, zones, stars, file }: FoilPlan) => {
    const key = file ?? "";
    let mask = drawn.get(key);
    if (!mask) drawn.set(key, (mask = drawFoil(frame, zones, stars)));
    return mask;
  };
  const write = async (file: string, mask: Uint8Array) => {
    await writeFoilMask(path.join(dir, file), mask);
    run.written += 1;
  };

  mkdirSync(dir, { recursive: true });
  for (const [file, plan] of layouts) {
    if (force || !existsSync(path.join(dir, file))) {
      await write(file, layoutMask(plan));
    }
  }

  let done = 0;
  await runWithConcurrency([...named], 2, async ([file, { plan, prints }]) => {
    const target = path.join(dir, file);
    const face = opts.faceOf(prints[0]!);
    let ready = !force && fileMtimeMs(target) > fileMtimeMs(face);
    if (!ready) {
      const name = await readName(face, prints[0]!.card!.kind!);
      if (name) {
        await write(file, withName(layoutMask(plan), name));
        ready = true;
      } else run.unnamed += 1;
    }
    for (const print of prints) {
      if (ready) assign(print, file);
      else if (plan.file) assign(print, plan.file);
      else skip("name-only");
    }
    done += 1;
    if (done % 1000 === 0) opts.onProgress?.(done, named.size);
  });
  return run;
}

/** Sortie de chaque série : Fullset.fr, puis CCG Trader. */
function setDates(): (setCode: string) => string | null {
  const fullset = readJsonFileIfExists<FullsetSetsLedger>(
    fullsetSetsLedgerReadPath(YUGIOH_PACK_ID),
  );
  const listed = new Map(
    (fullset?.sets ?? []).map((set) => [
      set.ref?.toLowerCase(),
      set.releasedAt?.slice(0, 10),
    ]),
  );
  return (setCode) =>
    listed.get(setCode) ??
    ccgtraderSetInfo(YUGIOH_PACK_ID, setCode)?.releaseDate ??
    null;
}

/** Tirages du catalogue qui ont une face, avec leur carte et leur date. */
export function catalogueFoilPrints(): CataloguePrint[] {
  const db = getLocalPrintsIndex(YUGIOH_PACK_ID).ensure();
  const facts = loadYgoprodeckLedger()?.cards ?? {};
  const relations = loadYugiohRelations();
  if (!db || !relations) return [];
  const passcodeOf = new Map(
    relations.groups.flatMap((group) =>
      group.kind === CARD_GROUP
        ? group.prints.map((printKey) => [printKey, group.key] as const)
        : [],
    ),
  );
  const dateOf = setDates();
  const rows = db
    .prepare(
      `SELECT p.print_key AS printKey, lower(p.set_code) AS setCode,
              lower(p.number) AS number, a.lang, a.art, t.rarity
         FROM print_assets a
         JOIN prints p ON p.print_key = a.print_key
         LEFT JOIN print_titles t
           ON t.print_key = a.print_key AND t.lang = a.lang
        WHERE a.art IS NOT NULL AND trim(a.art) != ''
        ORDER BY p.print_key, a.lang`,
    )
    .all() as (Omit<CataloguePrint, "date" | "card" | "choice"> & {
    number: string;
  })[];
  return rows.map((row) => {
    const passcode = passcodeOf.get(row.printKey);
    const card = passcode ? facts[passcode] : undefined;
    return {
      ...row,
      date: dateOf(row.setCode),
      card:
        passcode && card
          ? { passcode, kind: card.frame, level: card.level }
          : null,
    };
  });
}

/** Un code à plusieurs raretés demande un masque pour chacune. */
export function perRarity(
  prints: readonly CataloguePrint[],
  raritiesOf = loadRarityChoices(),
): CataloguePrint[] {
  return prints.flatMap((print) => {
    const rarities = raritiesOf(print.printKey, print.lang, print.rarity);
    return rarities.length > 1
      ? rarities.map((rarity) => ({ ...print, rarity, choice: true }))
      : [print];
  });
}

export async function syncYugiohFoilMasks(
  opts: {
    force?: boolean;
    onProgress?: (done: number, total: number) => void;
  } = {},
): Promise<MaskRun | null> {
  const listed = perRarity(catalogueFoilPrints());
  // Celles qui restent sans date : une requête, gardée trente jours.
  const undated = new Set(listed.flatMap((p) => (p.date ? [] : p.setCode)));
  const looked = await syncYugipediaSetDates([...undated].sort()).catch(() =>
    readYugipediaSetDates(),
  );
  const prints = listed.map((print) => ({
    ...print,
    date: print.date ?? looked[print.setCode]?.date ?? null,
  }));
  if (!prints.length) return null;
  const previous = readJsonFileIfExists<YugiohFoilIndex>(yugiohFoilIndexPath());
  const run = await writeYugiohMasks({
    prints,
    dir: path.join(foilPackDir(YUGIOH_PACK_ID), "textures", "masks"),
    faceOf: ({ setCode, number, lang, art }) =>
      path.join(
        packCardDir(YUGIOH_PACK_ID, { set: setCode, lang, card: number! }),
        art,
      ),
    // Une première Sync interrompue reprend où elle en était.
    force: opts.force || (previous?.version ?? MASKS_VERSION) !== MASKS_VERSION,
    onProgress: opts.onProgress,
  });
  writeJsonFile(yugiohFoilIndexPath(), {
    version: MASKS_VERSION,
    observedAt: new Date().toISOString(),
    prints: run.prints,
    choices: run.choices,
  } satisfies YugiohFoilIndex);
  return run;
}
