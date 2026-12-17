/**
 * Mise en page d'une carte dans l'interface d'un client Unity : de la taille
 * du rectangle qui l'accueille à la distance de la caméra, en hauteurs de
 * carte.
 *
 * Mathématiques pures : les objets (rectangles, canevas, caméra) sont lus
 * ailleurs (`serializedInstances`). Rien ici ne connaît un jeu.
 */

export type Vec2 = readonly [number, number];

/** Un `RectTransform`, tel que sérialisé. */
export type RectNode = {
  name: string;
  anchorMin: Vec2;
  anchorMax: Vec2;
  anchoredPosition: Vec2;
  sizeDelta: Vec2;
  pivot: Vec2;
  /** Échelle locale (x, y) et profondeur locale. */
  scale: Vec2;
  z: number;
  /** Ratio imposé par un ajusteur « tenir dans le parent », ou `null`. */
  fitInParentAspect: number | null;
};

export type CardViewInput = {
  /** Taille du canevas racine, dans ses unités. */
  canvas: Vec2;
  /** Du premier enfant du canevas jusqu'au rectangle de la carte. */
  chain: readonly RectNode[];
  /** Champ vertical de la caméra du canevas, en degrés. */
  fovDeg: number;
  /** Largeur et hauteur de référence de la carte, en unités d'objet. */
  cardSize: Vec2;
};

/** Où la caméra voit la carte, en hauteurs de carte. */
export type CardView = {
  /** Distance de la caméra au plan de la carte. */
  distance: number;
  /** Décalage du centre de la carte par rapport à l'axe optique (x, y). */
  offset: Vec2;
  /** Part de la hauteur d'écran qu'occupe la carte. */
  screenFraction: number;
  /** Vrai si un rectangle de la chaîne porte une échelle différente de 1. */
  scaled: boolean;
  /**
   * Vrai si le centre sérialisé tombe hors de l'écran : l'interface est
   * rangée, le client la ramène à l'affichage et le décalage n'est pas lu.
   */
  parked: boolean;
};

/** Le plus grand rectangle de ce ratio qui tient dans `parent`. */
export function fitInParent(parent: Vec2, aspect: number): Vec2 {
  const height = Math.min(parent[1], parent[0] / aspect);
  return [height * aspect, height];
}

/**
 * Taille d'un rectangle et position de son coin bas-gauche dans son parent,
 * selon ses ancres : `taille = parent × (ancreMax − ancreMin) + sizeDelta`.
 */
export function rectInParent(
  parent: Vec2,
  node: RectNode,
): { size: Vec2; min: Vec2 } {
  if (node.fitInParentAspect !== null) {
    const size = fitInParent(parent, node.fitInParentAspect);
    return {
      size,
      min: [(parent[0] - size[0]) / 2, (parent[1] - size[1]) / 2],
    };
  }
  const axis = (i: 0 | 1): [number, number] => {
    const span = node.anchorMax[i] - node.anchorMin[i];
    const size = parent[i] * span + node.sizeDelta[i];
    const reference =
      parent[i] * (node.anchorMin[i] + span * node.pivot[i]) +
      node.anchoredPosition[i];
    return [size, reference - node.pivot[i] * size];
  };
  const [width, minX] = axis(0);
  const [height, minY] = axis(1);
  return { size: [width, height], min: [minX, minY] };
}

/**
 * La vue de la carte : le client met la carte à l'échelle
 * `largeur du rectangle / largeur de référence`, dans un canevas que sa
 * caméra remplit exactement à la distance du plan.
 */
export function cardView(input: CardViewInput): CardView | null {
  let size: Vec2 = input.canvas;
  let min: Vec2 = [0, 0];
  let scale = 1;
  let depth = 0;
  let scaled = false;
  for (const node of input.chain) {
    const placed = rectInParent(size, node);
    min = [min[0] + placed.min[0] * scale, min[1] + placed.min[1] * scale];
    // L'échelle s'applique autour du pivot : le coin se déplace d'autant.
    const own = node.scale[0];
    if (Math.abs(own - 1) > 1e-4 || Math.abs(node.scale[1] - 1) > 1e-4) {
      scaled = true;
      min = [
        min[0] + placed.size[0] * node.pivot[0] * scale * (1 - own),
        min[1] + placed.size[1] * node.pivot[1] * scale * (1 - node.scale[1]),
      ];
    }
    depth += node.z * scale;
    scale *= own;
    size = placed.size;
  }
  const cardHeight = (size[0] / input.cardSize[0]) * input.cardSize[1] * scale;
  if (!(cardHeight > 0) || !(input.fovDeg > 0)) return null;
  const centre: Vec2 = [
    min[0] + (size[0] * scale) / 2,
    min[1] + (size[1] * scale) / 2,
  ];
  const plane =
    input.canvas[1] / (2 * Math.tan((input.fovDeg * Math.PI) / 360));
  return {
    distance: (plane + depth) / cardHeight,
    offset: [
      (centre[0] - input.canvas[0] / 2) / cardHeight,
      (centre[1] - input.canvas[1] / 2) / cardHeight,
    ],
    screenFraction: cardHeight / input.canvas[1],
    scaled,
    parked:
      centre[0] < 0 ||
      centre[1] < 0 ||
      centre[0] > input.canvas[0] ||
      centre[1] > input.canvas[1],
  };
}
