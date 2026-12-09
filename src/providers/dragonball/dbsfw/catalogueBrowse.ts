import { createDragonBallCatalogueBrowse } from "../catalogueBrowse";
import {
  DBS_FW_FACE_LANGS,
  DBS_FW_PACK_ID,
  dbsFwDbPath,
  listDbsFwCatalogueBrowsePage,
  listDbsFwRowsForLanguage,
} from "./indexStore";

export type { PrintCatalogueBrowsePageOptions as DbsFwCatalogueBrowsePageInput } from "@/providers/shared/cardCatalogue/printCatalogueBrowseSql";

const catalogue = createDragonBallCatalogueBrowse({
  packId: DBS_FW_PACK_ID,
  languages: DBS_FW_FACE_LANGS,
  defaultLanguage: "en",
  dbPath: dbsFwDbPath,
  listLanguage: listDbsFwRowsForLanguage,
  listPage: listDbsFwCatalogueBrowsePage,
});

export const buildDbsFwCatalogueBrowseRows = catalogue.buildRows;
export const clearDbsFwCatalogueBrowseCache = catalogue.clearCache;
export const listDbsFwCatalogueBrowsePageRows = catalogue.browsePage;
