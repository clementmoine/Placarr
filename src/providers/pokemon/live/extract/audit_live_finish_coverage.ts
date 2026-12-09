/**
 * Structural audit: Live foil rows that catalogue finishes cannot select.
 *
 * For each FR dump entry, ask whether `holo` / `reverse` / `firstedition` /
 * `wpromo` alone would cover every foil Live key. Dual-foil dumps where the
 * catalogue typically lists only one finish are the risk surface that
 * `live-std` / `live-ph` synthesizes.
 *
 *   tsx scripts/pokemon/audit_live_finish_coverage.ts
 *   tsx scripts/pokemon/audit_live_finish_coverage.ts -- --strict
 */

import { existsSync } from "node:fs";
import path from "node:path";

import { LIVE_SET_NON_CATALOGUE } from "@/effects/pokemon/setAliases";
import {
  isPaperFoilVariant,
  listPaperBundleIds,
  paperCard,
  type PaperCardEntry,
} from "@/effects/pokemon/resolveEffect";
import { unreachableLiveKeys } from "@/effects/pokemon/liveFinishVariants";
import { dataRoot } from "@/lib/runtimeData";

// Server-side: installs the SQLite lookups over the client-safe stubs.
// Without it the pack answers empty and every audit reports zero.
import "@/effects/pokemon/cardFoilIndex";
import { parseAuditArgs as parseArgs } from "@/providers/pokemon/live/extract/cliArgs";
import { writeJsonFile } from "@/lib/fs/jsonFile";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

const REPORT_PATH = path.join(
  dataRoot(),
  "pokemon",
  "logs",
  "live-finish-coverage.json",
);

function liveSetFromBundle(bundle: string): string {
  return bundle.split("_")[0] ?? bundle;
}

function foilKeys(entry: PaperCardEntry): Array<"std" | "ph"> {
  const keys: Array<"std" | "ph"> = [];
  for (const key of ["std", "ph"] as const) {
    if (isPaperFoilVariant(entry[key])) keys.push(key);
  }
  return keys;
}

function main() {
  const { strict } = parseArgs(process.argv.slice(2));
  const bundles = listPaperBundleIds().filter((id) => /_fr_/i.test(id));

  let foilRows = 0;
  let dualFoil = 0;
  let nonCatalogue = 0;
  /** Dual-foil rows where holo alone cannot reach ph (needs live-ph or reverse). */
  let holoOnlyMissesPh = 0;
  /** Dual-foil rows where reverse alone cannot reach std (needs live-std or holo). */
  let reverseOnlyMissesStd = 0;
  const samples: {
    bundle: string;
    foil: Array<"std" | "ph">;
    holoUnreachable: Array<"std" | "ph">;
  }[] = [];

  for (const bundle of bundles) {
    const entry = paperCard(bundle);
    if (!entry) continue;
    const keys = foilKeys(entry);
    if (keys.length === 0) continue;
    foilRows += 1;

    const set = liveSetFromBundle(bundle);
    if (LIVE_SET_NON_CATALOGUE.has(set)) {
      nonCatalogue += 1;
      continue;
    }

    if (keys.length === 2) {
      dualFoil += 1;
      const holoGap = unreachableLiveKeys(entry, ["holo"]);
      if (holoGap.includes("ph")) {
        holoOnlyMissesPh += 1;
        if (samples.length < 25) {
          samples.push({
            bundle,
            foil: keys,
            holoUnreachable: holoGap,
          });
        }
      }
      if (unreachableLiveKeys(entry, ["reverse"]).includes("std")) {
        reverseOnlyMissesStd += 1;
      }
    }
  }

  const report = {
    generatedAt: new Date().toISOString(),
    frBundles: bundles.length,
    foilRows,
    dualFoil,
    nonCatalogue,
    holoOnlyMissesPh,
    reverseOnlyMissesStd,
    samples,
  };
  writeJsonFile(REPORT_PATH, report);

  rawLog.info(`Live finish coverage (FR dump)`);
  rawLog.info(`  Bundles:                 ${bundles.length}`);
  rawLog.info(`  Foil rows:               ${foilRows}`);
  rawLog.info(`  Dual-foil:               ${dualFoil}`);
  rawLog.info(`  Non-catalogue:           ${nonCatalogue}`);
  rawLog.info(`  Holo-only misses ph:     ${holoOnlyMissesPh}`);
  rawLog.info(`  Reverse-only misses std: ${reverseOnlyMissesStd}`);
  rawLog.info(`  Report: ${path.relative(process.cwd(), REPORT_PATH)}`);
  if (samples.length) {
    rawLog.info(`  Samples (holo→miss ph):`);
    for (const s of samples.slice(0, 8)) {
      rawLog.info(
        `    ${s.bundle} foil=[${s.foil}] gap=[${s.holoUnreachable}]`,
      );
    }
  }

  if (strict && !existsSync(path.join(dataRoot(), "pokemon", "cards.json"))) {
    rawLog.error("strict: cards.json missing");
    process.exit(1);
  }
}

main();
