import type { LocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import {
  dbsJccHatatoyLedgerPath,
  type HatatoyFaceRow,
} from "../harvest/hatatoy";
import {
  installDbsJccJapaneseShopFaces,
  type InstallJapaneseShopFacesReport,
} from "./japaneseShopFaces";

export type InstallHatatoyJaReport = InstallJapaneseShopFacesReport;

export async function installDbsJccHatatoyJa(
  index: LocalPrintsIndex,
  opts: { downloadFaces?: boolean } = {},
): Promise<InstallHatatoyJaReport> {
  return installDbsJccJapaneseShopFaces<HatatoyFaceRow>(index, opts, {
    ledgerPath: dbsJccHatatoyLedgerPath(),
    source: "hatatoy",
    referer: "https://hatatoy.shop/",
    titleLanguage: "ja",
    title: (row) => row.titleJa,
  });
}
