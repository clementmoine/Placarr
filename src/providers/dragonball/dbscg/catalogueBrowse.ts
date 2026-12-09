import { createDragonBallCatalogueBrowse } from "../catalogueBrowse";
import {
  DBS_CG_FACE_LANGS,
  DBS_CG_PACK_ID,
  dbsCgDbPath,
  listDbsCgCatalogueBrowsePage,
  listDbsCgRowsForLanguage,
} from "./indexStore";

export type { PrintCatalogueBrowsePageOptions as DbsCgCatalogueBrowsePageInput } from "@/providers/shared/cardCatalogue/printCatalogueBrowseSql";

const catalogue = createDragonBallCatalogueBrowse({
  packId: DBS_CG_PACK_ID,
  languages: DBS_CG_FACE_LANGS,
  defaultLanguage: "fr",
  showRarity: true,
  dbPath: dbsCgDbPath,
  listLanguage: listDbsCgRowsForLanguage,
  listPage: listDbsCgCatalogueBrowsePage,
});

export const buildDbsCgCatalogueBrowseRows = catalogue.buildRows;
export const clearDbsCgCatalogueBrowseCache = catalogue.clearCache;
export const listDbsCgCatalogueBrowsePageRows = catalogue.browsePage;
