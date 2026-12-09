import type { LocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import {
  dbsJccChitoroshopLedgerPath,
  type ChitoroshopFaceRow,
} from "../harvest/chitoroshop";
import {
  installDbsJccJapaneseShopFaces,
  type InstallJapaneseShopFacesReport,
} from "./japaneseShopFaces";

export type InstallChitoroshopJaReport = InstallJapaneseShopFacesReport;

export async function installDbsJccChitoroshopJa(
  index: LocalPrintsIndex,
  opts: { downloadFaces?: boolean } = {},
): Promise<InstallChitoroshopJaReport> {
  return installDbsJccJapaneseShopFaces<ChitoroshopFaceRow>(index, opts, {
    ledgerPath: dbsJccChitoroshopLedgerPath(),
    source: "chitoroshop",
    referer: "https://chitoroshop.com/",
    titleLanguage: "en",
    title: (row) => row.titleEn,
  });
}
