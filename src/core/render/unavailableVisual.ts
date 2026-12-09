/**
 * Visuel « indisponible » en image (repli `unavailable` du registre des
 * supports) pour les rendus qui lisent une texture plutôt que du DOM : le
 * modèle WebGL d'une cartouche sans image d'étiquette. Même dessin que
 * `UnavailableVisual` : icône « image absente » et libellé traduit.
 */

/** Icône « image absente » (Lucide `image-off`, licence ISC), en 24 × 24. */
const IMAGE_OFF_ICON = [
  '<line x1="2" x2="22" y1="2" y2="22"/>',
  '<path d="M10.41 10.41a2 2 0 1 1-2.83-2.83"/>',
  '<line x1="13.5" x2="6" y1="13.5" y2="21"/>',
  '<line x1="18" x2="21" y1="12" y2="15"/>',
  '<path d="M3.59 3.59A1.99 1.99 0 0 0 3 5v14a2 2 0 0 0 2 2h14c.55 0 1.052-.22 1.41-.59"/>',
  '<path d="M21 15V5a2 2 0 0 0-2-2H9"/>',
].join("");

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Image SVG (URL `data:`) du visuel, aux proportions de la zone qui la reçoit
 * (largeur / hauteur), pour qu'une texture étirée sur l'étiquette garde un
 * texte droit.
 */
export function unavailableVisualImageUrl(
  label: string,
  aspect: number,
): string {
  const height = 512;
  const width = Math.round(
    height * (Number.isFinite(aspect) && aspect > 0 ? aspect : 1),
  );
  const short = Math.min(width, height);
  const icon = short * 0.3;
  // Le libellé tient sur une ligne, à 90 % de la largeur au plus.
  const fontSize = Math.min(
    short * 0.09,
    (width * 0.9) / (Math.max(label.length, 1) * 0.62),
  );
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<rect width="${width}" height="${height}" fill="#18181b"/>` +
    `<g transform="translate(${(width - icon) / 2} ${height * 0.5 - icon * 0.95}) scale(${icon / 24})" fill="none" stroke="#a1a1aa" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${IMAGE_OFF_ICON}</g>` +
    `<text x="${width / 2}" y="${height * 0.5 + fontSize * 1.6}" fill="#a1a1aa" font-family="system-ui, -apple-system, sans-serif" font-size="${fontSize.toFixed(1)}" font-weight="600" letter-spacing="${(fontSize * 0.05).toFixed(1)}" text-anchor="middle">${escapeXml(label.toUpperCase())}</text>` +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
