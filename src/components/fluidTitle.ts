/**
 * Taille d'un titre de tuile (objet ou étagère), relative à sa taille de base. La largeur de la
 * tuile règle déjà la base (unités de conteneur) ; la longueur du titre la
 * réduit un peu pour qu'un titre long tienne davantage dans ses deux lignes.
 */
const TITLE_SCALE_STEPS: ReadonlyArray<
  readonly [maxChars: number, scale: number]
> = [
  [22, 1],
  [32, 0.9],
];
const TITLE_SCALE_FLOOR = 0.8;

export function fluidTitleScale(title: string): number {
  const length = title.trim().length;
  for (const [maxChars, scale] of TITLE_SCALE_STEPS) {
    if (length <= maxChars) return scale;
  }
  return TITLE_SCALE_FLOOR;
}
