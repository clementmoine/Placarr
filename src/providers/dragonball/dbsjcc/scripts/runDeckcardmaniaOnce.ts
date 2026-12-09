/**
 * One-shot live crawl + install for DeckCardMania dbsjcc wiring.
 * Not part of the permanent scripts surface — run via `pnpm exec tsx`.
 */
import { harvestDbsJccDeckcardmania } from "../harvest/deckcardmania";
import { installDbsJccDeckcardmania } from "../install/deckcardmania";
import { createLocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import { DBS_JCC_PACK_ID } from "../pack";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

async function main(): Promise<void> {
  const harvest = await harvestDbsJccDeckcardmania({ delayMs: 250 });
  rawLog.info("harvest", harvest);

  const index = createLocalPrintsIndex(DBS_JCC_PACK_ID);
  const install = await installDbsJccDeckcardmania(index, {
    downloadFaces: true,
  });
  rawLog.info("install", JSON.stringify(install, null, 2));
}

main().catch((err) => {
  rawLog.error(err);
  process.exit(1);
});
