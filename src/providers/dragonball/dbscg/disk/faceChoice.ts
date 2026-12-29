/**
 * Which stored face a DBS Masters print shows.
 *
 * Ranking = shared `cardFaces` (pixels + provenance). No FACE_PRIORITY lists —
 * size already settles dbscards vs Deckplanet vs Bandai in practice.
 */
import { BANDAI_TCG_PLUS_SOURCE } from "@/providers/shared/bandaiTcgPlus/source";
import {
  createCardFaceChoice,
  type CardFaceRole,
  type StoredFace as SharedStoredFace,
} from "@/providers/shared/cardFaces";

/** Every source a stored face can come from. */
export const DBS_FACE_SOURCES = [
  "dbscards",
  "bandai",
  "deckplanet",
  "cardnexus",
  "tutorial-app",
  BANDAI_TCG_PLUS_SOURCE,
] as const;

export type DbsFaceSource = (typeof DBS_FACE_SOURCES)[number];

const choice = createCardFaceChoice<DbsFaceSource>({
  sources: DBS_FACE_SOURCES,
  coverProvenance: "catalog",
  publisherSamples: ["bandai", BANDAI_TCG_PLUS_SOURCE],
});

export type DbsFaceRole = CardFaceRole;
export type StoredFace = SharedStoredFace<DbsFaceSource>;

export const dbsFaceFilename = choice.faceFilename;
export const dbsFaceFileOf = choice.faceFileOf;
export const dbsFaceSourceOf = choice.faceSourceOf;
export const pickBestFace = choice.pickBestFace;
export const parseFaceDecision = choice.parseFaceDecision;
export const recordFaceDecision = choice.recordFaceDecision;

/** Displayed file — dumps are ranked every time (`face.json` is not SSOT). */
export const resolveDbsArtFilenameSync = choice.resolveFaceFile;
