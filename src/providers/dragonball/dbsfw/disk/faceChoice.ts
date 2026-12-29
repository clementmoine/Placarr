import {
  createCardFaceChoice,
  type CardFaceRole,
  type StoredFace as SharedStoredFace,
} from "@/providers/shared/cardFaces";

export const DBS_FW_FACE_SOURCES = [
  "dbscards",
  "bandai",
  "cardnexus",
  "client",
] as const;

export type DbsFwFaceSource = (typeof DBS_FW_FACE_SOURCES)[number];

const choice = createCardFaceChoice<DbsFwFaceSource>({
  sources: DBS_FW_FACE_SOURCES,
  coverProvenance: "catalog",
  publisherSamples: ["bandai"],
});

export type DbsFwFaceRole = CardFaceRole;
export type DbsFwStoredFace = SharedStoredFace<DbsFwFaceSource>;

export const dbsFwFaceFilename = choice.faceFilename;
export const dbsFwFaceFileOf = choice.faceFileOf;
export const dbsFwFaceSourceOf = choice.faceSourceOf;
export const pickBestFwFace = choice.pickBestFace;
export const resolveFwFaceFile = choice.resolveFaceFile;
export const recordFwFaceDecision = choice.recordFaceDecision;
