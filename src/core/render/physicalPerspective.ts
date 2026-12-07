/** CSS focal length in pixels for a physical object's displayed width. */
export function physicalPerspective(width: number) {
  return Math.max(1400, width * 4);
}

/** Match CSS perspective at z=0 while keeping the model's fitted size. */
export function cartridgeCameraProjection(
  height: number,
  halfHeight: number,
  modelWidth: number,
) {
  const pixelsPerUnit = height / (2 * halfHeight);
  const focalLength = physicalPerspective(modelWidth * pixelsPerUnit);
  return {
    distance: focalLength / pixelsPerUnit,
    verticalFov: (2 * Math.atan(height / (2 * focalLength)) * 180) / Math.PI,
  };
}

/**
 * Portée de la toile WebGL d'une cartouche, en multiple du plus grand côté
 * de la face : de profil et inclinée, une cartouche se projette jusqu'à
 * ~1,4 fois sa hauteur (Atari, NES) et une cartouche en paysage jusqu'à
 * ~1,9 fois sa hauteur, soit ~1,1 fois sa largeur ; perspective comprise,
 * 1,5 laisse de la marge à toutes les orientations permises.
 */
export const CARTRIDGE_CANVAS_REACH = 1.5;

export type CartridgeCanvasBox = {
  /** Taille de la toile en multiples de la largeur et de la hauteur de la face. */
  width: number;
  height: number;
  /** Part de la toile occupée par la face, en largeur et en hauteur. */
  face: { x: number; y: number };
};

/**
 * Toile carrée centrée sur la face (`aspect` = largeur / hauteur de la
 * face) : le modèle peut tourner sans être coupé, sa taille à l'écran reste
 * réglée sur la face.
 */
export function cartridgeCanvasBox(aspect: number): CartridgeCanvasBox {
  const ratio = aspect > 0 ? aspect : 1;
  const side = CARTRIDGE_CANVAS_REACH * Math.max(1, ratio);
  const width = side / ratio;
  const height = side;
  return { width, height, face: { x: 1 / width, y: 1 / height } };
}
