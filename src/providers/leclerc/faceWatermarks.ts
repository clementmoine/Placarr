/**
 * Faces dont la source pose une surimpression (signature de vendeur…) — un
 * seul endroit, lu par le moteur de priorité du pack (`bestArtFile`) et par
 * l'installeur qui écrit la face dans l'index.
 *
 * Constat visuel, pas une règle sur la source : chaque ligne cite la page.
 */
type LeclercWatermarkedFaces = {
  setCode: string;
  /** Segment `<source>` de `art.<source>.*`. */
  source: string;
  kind: "card" | "fixeez";
  url: string;
  note: string;
};

const WATERMARKED_FACES: readonly LeclercWatermarkedFaces[] = [
  {
    setCode: "disney26",
    source: "ebay",
    kind: "fixeez",
    url: "https://www.ebay.fr/itm/237152960926",
    note: "Signature « *misslili* » sous chaque Fixeez (contrôle visuel 2026-12-16) ; les cartes de l'annonce album n'en portent pas.",
  },
];

function sourceOf(artFile: string): string {
  return (artFile.split(".")[1] ?? "").toLowerCase();
}

export function leclercFaceWatermarked(
  setCode: string,
  number: string,
  artFile: string,
): boolean {
  const set = setCode.trim().toLowerCase();
  const kind = /^f\d/i.test(number.trim()) ? "fixeez" : "card";
  const source = sourceOf(artFile);
  return WATERMARKED_FACES.some(
    (row) => row.setCode === set && row.kind === kind && row.source === source,
  );
}

/** Prédicat d'un dossier de carte, à passer à `bestArtFile`. */
export function leclercWatermarkCheck(
  setCode: string,
  number: string,
): (artFile: string) => boolean {
  return (artFile) => leclercFaceWatermarked(setCode, number, artFile);
}
