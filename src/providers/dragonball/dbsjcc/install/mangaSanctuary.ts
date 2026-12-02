import { dbsJccSourcePath } from "../pack";

export {
  installDbsJccPressPackshots as installDbsJccMangaSanctuaryPackshots,
  type InstallPressPackshotsReport as InstallMangaSanctuaryReport,
} from "./pressPackshots";
import type { PressPackshotLedger } from "./pressPackshots";
import { readJsonFile } from "@/lib/fs/jsonFile";

/** Article MS d'origine : page citée + faits relevés (forme libre). */
type MangaSanctuaryLedger = {
  source: string;
  observed: string;
  page: string;
  note?: string;
  facts: Record<string, unknown>;
  products: unknown[];
};

const pressPackshotsLedgerJson = readJsonFile<PressPackshotLedger>(
  dbsJccSourcePath("press-packshots.json"),
);

const mangaSanctuaryLedgerJson = readJsonFile<MangaSanctuaryLedger>(
  dbsJccSourcePath("manga-sanctuary-packshots.json"),
);

export function mangaSanctuaryPackshotLedger() {
  return mangaSanctuaryLedgerJson;
}

export function mangaSanctuaryIngestPackshots() {
  return pressPackshotsLedgerJson.products.filter(
    (row) => row.host === "manga-sanctuary" && row.ingest,
  );
}
