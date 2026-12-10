/**
 * Faces d'un objet enregistrées par l'utilisateur (colonne `Item.faces`,
 * ADR-048 étape 6) : une entrée par face du support — l'image choisie pour la
 * face, et l'empreinte perceptuelle lue sur l'image affichée quand sa pièce
 * jointe n'en a pas (E7, ADR-042). La face avant garde son image dans
 * `Item.imageUrl` ; elle n'y porte que son empreinte.
 *
 * La colonne est un JSON libre en base : tout passe par `readItemFaces`, qui
 * écarte ce qu'il ne reconnaît pas.
 */

export const STORED_FACE_KINDS = [
  "front",
  "back",
  "spine",
  "top",
  "end",
] as const;

export type StoredFaceKind = (typeof STORED_FACE_KINDS)[number];

/** dHash 64 bits en chaîne binaire, comme `Attachment.perceptualHash`. */
const DHASH_PATTERN = /^[01]{64}$/;

/** Empreinte dHash 64 bits (chaîne binaire) de l'image `url`. */
export type FaceFingerprint = { url: string; hash: string };

/**
 * Finition déclarée d'une face : `shiny` = édition brillante (steelbook,
 * couverture holographique…), rendue par le brillant maison (ADR-048 § 5).
 */
export type StoredFaceFinish = "shiny";

export type StoredFace = {
  url?: string;
  fingerprint?: FaceFingerprint;
  finish?: StoredFaceFinish;
};

export type ItemFaces = Partial<Record<StoredFaceKind, StoredFace>>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function readFingerprint(value: unknown): FaceFingerprint | undefined {
  if (!isRecord(value)) return undefined;
  const url = readText(value.url);
  const hash = readText(value.hash);
  return url && hash && DHASH_PATTERN.test(hash) ? { url, hash } : undefined;
}

function compactFace(face: StoredFace): StoredFace | undefined {
  const out: StoredFace = {};
  if (face.url) out.url = face.url;
  if (face.fingerprint) out.fingerprint = face.fingerprint;
  if (face.finish) out.finish = face.finish;
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Faces reconnues dans la valeur stockée ; `{}` pour une valeur absente. */
export function readItemFaces(value: unknown): ItemFaces {
  if (!isRecord(value)) return {};
  const faces: ItemFaces = {};
  for (const kind of STORED_FACE_KINDS) {
    const entry = value[kind];
    if (!isRecord(entry)) continue;
    const face = compactFace({
      url: readText(entry.url),
      fingerprint: readFingerprint(entry.fingerprint),
      finish: entry.finish === "shiny" ? "shiny" : undefined,
    });
    if (face) faces[kind] = face;
  }
  return faces;
}

/** Image choisie pour la face, ou `null` (choix automatique). */
export function itemFaceUrl(
  value: unknown,
  face: StoredFaceKind,
): string | null {
  return readItemFaces(value)[face]?.url ?? null;
}

/**
 * Faces après l'enregistrement de la fenêtre d'édition : une URL pose la face,
 * `null` la rend au choix automatique, `undefined` la laisse telle quelle.
 */
export function withItemFaceUrls(
  value: unknown,
  urls: Partial<Record<StoredFaceKind, string | null | undefined>>,
): ItemFaces {
  const faces = readItemFaces(value);
  for (const kind of STORED_FACE_KINDS) {
    if (!(kind in urls) || urls[kind] === undefined) continue;
    const face = compactFace({
      ...faces[kind],
      url: readText(urls[kind]),
    });
    if (face) faces[kind] = face;
    else delete faces[kind];
  }
  return faces;
}

/** Empreinte enregistrée pour la face, seulement si elle décrit l'image `url`. */
export function itemFaceFingerprint(
  value: unknown,
  face: StoredFaceKind,
  url: string | null | undefined,
): FaceFingerprint | null {
  const fingerprint = readItemFaces(value)[face]?.fingerprint;
  return fingerprint && url && fingerprint.url === url.trim()
    ? fingerprint
    : null;
}

export function withItemFaceFingerprint(
  value: unknown,
  face: StoredFaceKind,
  fingerprint: FaceFingerprint | null,
): ItemFaces {
  const faces = readItemFaces(value);
  const next = compactFace({
    ...faces[face],
    fingerprint: readFingerprint(fingerprint),
  });
  if (next) faces[face] = next;
  else delete faces[face];
  return faces;
}

/**
 * Faces après le retrait d'une image : celles qui la désignent reviennent au
 * choix automatique ; `null` quand aucune n'est touchée.
 */
export function itemFacesClearedBy(
  value: unknown,
  matches: (url: string) => boolean,
): ItemFaces | null {
  const faces = readItemFaces(value);
  const cleared: Partial<Record<StoredFaceKind, null>> = {};
  for (const kind of STORED_FACE_KINDS) {
    const url = faces[kind]?.url;
    if (url && matches(url)) cleared[kind] = null;
  }
  return Object.keys(cleared).length > 0
    ? withItemFaceUrls(faces, cleared)
    : null;
}

/**
 * Champ du formulaire d'édition et de l'API pour l'image de chaque face
 * éditable : une seule table de correspondance entre l'écran et la colonne.
 */
export const FACE_IMAGE_FIELDS = {
  back: "backImageUrl",
  spine: "spineImageUrl",
  top: "topImageUrl",
  end: "endImageUrl",
} as const;

export type EditableStoredFace = keyof typeof FACE_IMAGE_FIELDS;

export const EDITABLE_STORED_FACES = Object.keys(
  FACE_IMAGE_FIELDS,
) as EditableStoredFace[];

/**
 * Images de faces envoyées par le formulaire : une chaîne pose la face (vide
 * = automatique), `null` la rend au choix automatique ; un champ absent n'est
 * pas touché.
 */
export function faceImageUrlsFromBody(
  body: Record<string, unknown>,
): Partial<Record<EditableStoredFace, string | null>> {
  const urls: Partial<Record<EditableStoredFace, string | null>> = {};
  for (const face of EDITABLE_STORED_FACES) {
    const field = FACE_IMAGE_FIELDS[face];
    if (!(field in body)) continue;
    const value = body[field];
    if (typeof value === "string") urls[face] = value.trim() || null;
    else if (value === null) urls[face] = null;
  }
  return urls;
}

/** Finition déclarée pour la face, ou `null`. */
export function itemFaceFinish(
  value: unknown,
  face: StoredFaceKind,
): StoredFaceFinish | null {
  return readItemFaces(value)[face]?.finish ?? null;
}

export function withItemFaceFinish(
  value: unknown,
  face: StoredFaceKind,
  finish: StoredFaceFinish | null,
): ItemFaces {
  const faces = readItemFaces(value);
  const next = compactFace({ ...faces[face], finish: finish ?? undefined });
  if (next) faces[face] = next;
  else delete faces[face];
  return faces;
}

/**
 * Édition brillante envoyée par le formulaire (`shinyEdition`) : `shiny`,
 * `null` pour la retirer, `undefined` quand le champ est absent.
 */
export function faceFinishFromBody(
  body: Record<string, unknown>,
): StoredFaceFinish | null | undefined {
  if (!("shinyEdition" in body)) return undefined;
  return body.shinyEdition === true ? "shiny" : null;
}
