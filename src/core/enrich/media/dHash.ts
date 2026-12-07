/**
 * dHash 64 bits (ADR-042) : une grille 9 × 8 en niveaux de gris, chaque bit
 * dit si un pixel est plus sombre que son voisin de droite. Une seule
 * formule pour le serveur (sharp) et le navigateur (canvas), pour que leurs
 * empreintes se comparent.
 */
export const DHASH_GRID = { width: 9, height: 8 } as const;

/** Empreinte en chaîne binaire, depuis la grille 9 × 8 (`channels` octets par pixel, gris en premier). */
export function dHashFromGrey(
  data: ArrayLike<number>,
  channels: number = 1,
): string {
  const { width, height } = DHASH_GRID;
  let hash = "";
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width - 1; col++) {
      const left = data[(row * width + col) * channels] ?? 0;
      const right = data[(row * width + col + 1) * channels] ?? 0;
      hash += left < right ? "1" : "0";
    }
  }
  return hash;
}
