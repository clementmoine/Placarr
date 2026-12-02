/**
 * Placement CSS d'une image pour qu'une zone `crop` (fractions 0–1) remplisse
 * exactement son cadre : l'image est agrandie et décalée, jamais redécoupée.
 * Même calcul que le `drawImage` du modèle 3D de cartouche ; sert à poser une
 * étiquette sur sa coque comme à cadrer une affiche sur son contenu.
 */
export type CropFraction = {
  left: number;
  top: number;
  width: number;
  height: number;
};

const pct = (value: number) => `${Number((value * 100).toFixed(2))}%`;

export function cropImagePlacement(crop: CropFraction): {
  left: string;
  top: string;
  width: string;
  height: string;
} {
  return {
    left: pct(-crop.left / crop.width),
    top: pct(-crop.top / crop.height),
    width: pct(1 / crop.width),
    height: pct(1 / crop.height),
  };
}
