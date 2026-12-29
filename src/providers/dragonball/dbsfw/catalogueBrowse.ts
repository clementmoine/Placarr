import { createDragonBallCatalogueBrowse } from "../catalogueBrowse";
import {
  DBS_FW_FACE_LANGS,
  DBS_FW_PACK_ID,
  dbsFwDbPath,
  dbsFwLocalArtFilename,
  listDbsFwCatalogueBrowsePage,
  listDbsFwRowsForLanguage,
} from "./indexStore";

const catalogue = createDragonBallCatalogueBrowse({
  packId: DBS_FW_PACK_ID,
  languages: DBS_FW_FACE_LANGS,
  defaultLanguage: "en",
  dbPath: dbsFwDbPath,
  localArt: dbsFwLocalArtFilename,
  listLanguage: listDbsFwRowsForLanguage,
  listPage: listDbsFwCatalogueBrowsePage,
});

export const buildDbsFwCatalogueBrowseRows = catalogue.buildRows;
export const clearDbsFwCatalogueBrowseCache = catalogue.clearCache;
export const listDbsFwCatalogueBrowsePageRows = catalogue.browsePage;
