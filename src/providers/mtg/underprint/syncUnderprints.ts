/**
 * Masques de foil officiels de Magic Online (« white underprint »), posés par
 * la Sync. Le client est relu à chaque fois ; seuls les masques nouveaux ou
 * modifiés sont téléchargés, et une coupure ne perd que la carte en cours.
 */
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

import { parsePrintKey, printCardFolder } from "@/core/identify/printKey";
import { runWithConcurrency } from "@/lib/async";
import { writeFileAtomic } from "@/lib/fs/writeFileAtomic";
import { throwIfJobAborted } from "@/lib/http/jobAbort";
import { packStagingDir } from "@/lib/packPaths";

import { MTG_PACK_ID } from "../pack";
import { syncMtgoCards } from "./cardData";
import { composeUnderprint } from "./composeMask";
import { readFrameCatalogue } from "./frameCatalogue";
import { type FoilFactsSource, readFoilFacts } from "./foilFacts";
import { type FractureReport, measureFractureZones } from "./fractureZones";
import {
  readUnderprintLedger,
  type UnderprintLedger,
  underprintDir,
  writeUnderprintLedger,
} from "./maskLedger";
import {
  planUnderprint,
  type UnderprintFile,
  type UnderprintPlan,
  type UnderprintRefusal,
} from "./maskPlan";
import {
  downloadMtgoFile,
  mtgoGraphicsUrl,
  readMtgoClient,
} from "./mtgoClient";

export type { UnderprintLedger };

const CONCURRENCY = 2;
const DELAY_MS = 100;
const SAVE_EVERY = 100;
/** Échecs d'affilée, sans une réussite, avant de juger la source muette. */
const MAX_FAILURES = 10;

export type InstallReport = { written: number; kept: number; failed: number };

const stagingDir = () => path.join(packStagingDir(MTG_PACK_ID), "mtgo");
const stampOf = ({ art, layers, border }: UnderprintPlan) =>
  [art, ...layers, border].map((file) => file?.hash ?? "").join(",");

function maskFile(printKey: string): string {
  const print = parsePrintKey(printKey)!;
  return `${print.set}/${printCardFolder(print.number, print.grouping)}.webp`;
}

export async function installUnderprints(input: {
  plans: ReadonlyMap<string, UnderprintPlan>;
  /** Modifié sur place, puis confié à `save`. */
  ledger: UnderprintLedger;
  root: string;
  save: (ledger: UnderprintLedger) => void;
  /** `false` pour un essai sur quelques cartes : les autres restent. */
  prune?: boolean;
  download?: (file: string) => Promise<Buffer>;
  compose?: typeof composeUnderprint;
  onProgress?: (done: number, total: number) => void;
}): Promise<InstallReport> {
  const { plans, ledger, root, save } = input;
  const download =
    input.download ?? ((file) => downloadMtgoFile(mtgoGraphicsUrl(file)));
  const compose = input.compose ?? composeUnderprint;
  if (input.prune !== false) {
    for (const key of Object.keys(ledger.masks)) {
      if (!plans.has(key)) delete ledger.masks[key];
    }
  }

  // Un calque de cadre sert à des centaines de cartes : une seule lecture.
  const shared = new Map<string, Promise<Buffer>>();
  const layer = ({ path: file }: UnderprintFile) => {
    let image = shared.get(file);
    if (!image) {
      image = download(file);
      shared.set(file, image);
      image.catch(() => shared.delete(file));
    }
    return image;
  };

  const todo = [...plans].filter(([key, plan]) => {
    const entry = ledger.masks[key];
    return (
      entry?.stamp !== stampOf(plan) || !existsSync(path.join(root, entry.file))
    );
  });
  const report: InstallReport = {
    written: 0,
    kept: plans.size - todo.length,
    failed: 0,
  };
  try {
    await runWithConcurrency(
      todo,
      CONCURRENCY,
      async ([key, plan], index) => {
        throwIfJobAborted();
        try {
          const [art, border, ...layers] = await Promise.all([
            download(plan.art.path),
            plan.border && layer(plan.border),
            ...plan.layers.map(layer),
          ]);
          const file = maskFile(key);
          writeFileAtomic(
            path.join(root, file),
            await compose({
              art: { image: art, box: plan.art.box },
              layers,
              border,
            }),
          );
          ledger.masks[key] = {
            file,
            source: mtgoGraphicsUrl(plan.art.path),
            observed: new Date().toISOString(),
            stamp: stampOf(plan),
          };
          report.written += 1;
        } catch (error) {
          throwIfJobAborted();
          report.failed += 1;
          if (!report.written && report.failed >= MAX_FAILURES) throw error;
        }
        if ((index + 1) % SAVE_EVERY === 0) {
          save(ledger);
          input.onProgress?.(index + 1, todo.length);
        }
      },
      { delayMs: input.download ? 0 : DELAY_MS },
    );
  } finally {
    save(ledger);
  }
  return report;
}

export type UnderprintPlans = {
  client: string;
  plans: Map<string, UnderprintPlan>;
  /** Tirages présents sur Magic Online sans masque applicable, par raison. */
  refused: Record<UnderprintRefusal | "card", string[]>;
};

/** Lit le client et décide carte par carte, sans télécharger de masque. */
export async function planUnderprints(
  facts: FoilFactsSource,
): Promise<UnderprintPlans> {
  const client = await readMtgoClient();
  const cards = await syncMtgoCards(client);
  const database = path.join(stagingDir(), "frame.db");
  mkdirSync(stagingDir(), { recursive: true });
  writeFileAtomic(
    database,
    await downloadMtgoFile(`${client.baseUrl}/frame.db`),
  );
  const catalogue = readFrameCatalogue(database);

  const plans: UnderprintPlans["plans"] = new Map();
  const refused: UnderprintPlans["refused"] = {
    card: [],
    premium: [],
    frame: [],
    art: [],
    layer: [],
  };
  for (const [printKey, print] of Object.entries(facts.prints)) {
    const card = cards.get(print.id);
    const plan = card
      ? planUnderprint(print, card, catalogue)
      : { refused: "card" as const };
    if ("refused" in plan) refused[plan.refused].push(printKey);
    else plans.set(printKey, plan);
  }
  return { client: path.basename(client.baseUrl), plans, refused };
}

export async function syncMtgUnderprints(
  opts: {
    facts?: FoilFactsSource | null;
    /** Essai limité à ces tirages. */
    only?: ReadonlySet<string>;
    onProgress?: (done: number, total: number) => void;
  } = {},
): Promise<
  InstallReport & {
    refused: Record<string, number>;
    surge: number;
    fracture: FractureReport | null;
  }
> {
  const facts = opts.facts ?? readFoilFacts();
  if (!facts) throw new Error("relevé Scryfall des foils absent");
  const { client, plans, refused } = await planUnderprints(facts);
  const { only } = opts;
  const ledger = readUnderprintLedger();
  ledger.observed = new Date().toISOString();
  ledger.client = client;
  ledger.surge = facts.surge;
  const report = await installUnderprints({
    plans: only ? new Map([...plans].filter(([key]) => only.has(key))) : plans,
    ledger,
    root: underprintDir(),
    save: writeUnderprintLedger,
    prune: !only,
    onProgress: opts.onProgress,
  });
  const fracture = only
    ? null
    : await measureFractureZones({
        twins: facts.fracture ?? {},
        ledger,
        root: underprintDir(),
      });
  if (fracture) writeUnderprintLedger(ledger);
  return {
    ...report,
    fracture,
    surge: facts.surge.length,
    refused: Object.fromEntries(
      Object.entries(refused).map(([reason, keys]) => [reason, keys.length]),
    ),
  };
}
