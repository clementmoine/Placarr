/**
 * Où lire la scène de chaque client, et comment en faire une `UnityCardScene`.
 *
 * Aucune valeur de scène n'est écrite ici : le rectangle d'UV vient du dump du
 * mesh, le bloc de propriétés, les globaux et les limites d'inclinaison sont
 * lus dans le code managé du client (`managedConstants`), le ratio vient du
 * dump ou de la face. Ce fichier ne porte que la recette de lecture, et ce qui
 * reste non attesté est nommé comme tel.
 *
 * Fichier du spike « écarts clients Unity » : dans le produit, la recette
 * appartient au pack d'effets et la lecture à sa Sync.
 */

import { FOIL_MAX_TILT_DEG } from "@/core/render/foil/leanPolicy";
import {
  DBS_FW_EFFECT_PACK_ID,
  LORCANA_EFFECT_PACK_ID,
  POKEMON_EFFECT_PACK_ID,
} from "@/effects";

import type {
  BlockConstant,
  GlobalConstant,
  SerializedValue,
} from "./managedConstants";

/** Une vue de carte du client : où sa caméra voit la carte. */
export type CardContext = {
  file: string;
  /** Canevas racine, rectangle de la carte et caméra, par leur nom d'objet. */
  canvas: string;
  rect: string;
  camera: string;
  fovDeg: number;
  /** Rotation monde de la caméra, quaternion `(x, y, z, w)`. */
  cameraRotation: number[];
  view: CardView;
};

/** Les réglages distincts d'un script, avec le nombre d'instances de chacun. */
export type SerializedVariants = {
  instances: number;
  variants: { values: Record<string, SerializedValue>; count: number }[];
};
import type { CardView } from "./sceneLayout";
import { basisFacingCamera } from "./unityCardMath";
import type {
  UnityCardBasis,
  UnityCardScene,
  UnityUvRect,
  Vec3,
} from "./unityCardMath";
import type { UnityCardRendererOptions } from "./unityCardRenderer";

export type ClientSceneRecipe = {
  /** Fichier du dump qui porte le rectangle d'UV du mesh, sous le kit foil. */
  uvRectFile: string | null;
  /** Champs du client qui bornent le glisser : déport maximal et profondeur. */
  tiltFields: { limit: string; depth: string } | null;
  /**
   * Script de base des rectangles qui accueillent une carte, et champs
   * statiques qui portent sa taille de référence.
   */
  cardRects: {
    baseClass: string;
    sizeType: string;
    width: string;
    height: string;
  } | null;
  /**
   * Vecteur du bloc de propriétés auquel la face fait front au repos
   * (la lumière de la carte), ou `null`.
   */
  restFacesVector: string | null;
  timeUniform: UnityCardRendererOptions["timeUniform"];
  patchFragment?: UnityCardRendererOptions["patchFragment"];
  output: UnityCardRendererOptions["output"];
  tiltPhase?: UnityCardRendererOptions["tiltPhase"];
  /** Corrections d'adaptation propres au client, avec leur preuve. */
  adaptations: SceneFact[];
};

/** Ce que la route `/api/admin/foil-deltas/scene` relit dans le client. */
export type SceneDump = {
  uvRect: UnityUvRect | null;
  aspect: number | null;
  managed: "read" | "absent";
  block: BlockConstant[];
  globals: GlobalConstant[];
  /** Bornes du glisser telles que le constructeur du script les pose. */
  tilt: { limit: number; depth: number; source: string; type: string } | null;
  /** Champs sérialisés qui remplacent une valeur du bloc par défaut. */
  overrides: { uniform: string; type: string; field: string }[];
  /** Réglages réels des scripts, lus dans les scènes et prefabs du client. */
  serialized: Record<string, SerializedVariants>;
  /** Vues de carte du client, de la plus grande à l'écran à la plus petite. */
  contexts: CardContext[];
};

export type SceneFact = {
  label: string;
  value: string;
  /** Fichier ou symbole du client qui porte la valeur ; `null` : non attesté. */
  proof: string | null;
};

/**
 * Distance de caméra tant qu'aucune scène de client n'est lue : une inconnue
 * assumée, réglable sur la page, commune à tous les finishes.
 */
export const UNATTESTED_CAMERA_DISTANCE = 3;

/**
 * L'adaptation Metal → GLSL lie `INTERP1` à la normale et `INTERP2` à la
 * position ; le fragment normalise `INTERP2` (normale) et soustrait `INTERP1`
 * à la caméra (position). On rend à chacun sa grandeur.
 */
function swapPositionAndNormal(source: string): string {
  const position = "vec3 INTERP1 = vs_NORMAL0;";
  const normal = "vec3 INTERP2 = vs_TEXCOORD4.xyz;";
  if (!source.includes(position) || !source.includes(normal)) return source;
  return source
    .replace(position, "vec3 INTERP1 = vs_TEXCOORD4.xyz;")
    .replace(normal, "vec3 INTERP2 = vs_WORLD_NORMAL;")
    .replace("void main() {", "in vec3 vs_WORLD_NORMAL;\nvoid main() {");
}

const RECIPES: Record<string, ClientSceneRecipe> = {
  [POKEMON_EFFECT_PACK_ID]: {
    uvRectFile: "card-uv-rect.json",
    tiltFields: { limit: "dragLimit", depth: "dragResolution" },
    cardRects: {
      baseClass: "CardRectTransformMover",
      sizeType: "Card3D",
      width: "cardWidth",
      height: "cardHeight",
    },
    restFacesVector: "_LightDirection",
    timeUniform: "builtin",
    output: "opaque",
    adaptations: [],
  },
  [DBS_FW_EFFECT_PACK_ID]: {
    uvRectFile: null,
    tiltFields: null,
    cardRects: null,
    restFacesVector: null,
    timeUniform: "timeParameters",
    patchFragment: swapPositionAndNormal,
    output: "opaque",
    adaptations: [
      {
        label: "Position et normale",
        value: "INTERP1 = position monde, INTERP2 = normale monde",
        proof:
          "vertex Metal de Frost/Card ; FrostCard.frag (normalize(INTERP2), caméra − INTERP1)",
      },
      {
        label: "Temps",
        value: "_TimeParameters.x, en secondes",
        proof:
          "struct d'uniformes du fragment Metal (renommé _Time à l'extraction)",
      },
    ],
  },
  [LORCANA_EFFECT_PACK_ID]: {
    uvRectFile: null,
    tiltFields: null,
    cardRects: null,
    restFacesVector: null,
    timeUniform: "builtin",
    output: "premultiplied",
    tiltPhase: { uniform: "_Tilt", amplitudeFloat: "_TimeFactor" },
    adaptations: [
      {
        label: "Alpha de sortie",
        value: "prémultiplié, gardé (coins et liseré transparents)",
        proof:
          "shaders d'UI Canvas, Blend One OneMinusSrcAlpha ; SV_TARGET0.xyz = α × couleur",
      },
      {
        label: "Phase au repos",
        value: "_TimeFactor × cos(t), comme la variante _SCROLLMODE_TIME",
        proof:
          "CardFoilSilver___SCROLLMODE_TIME.frag (s = _TimeFactor · _CosTime.w)",
      },
      {
        label: "Phase sous le pointeur",
        value: "pointeur borné à ± _TimeFactor au total",
        proof: null,
      },
    ],
  },
};

export function clientSceneRecipe(packId: string): ClientSceneRecipe | null {
  return RECIPES[packId] ?? null;
}

export function declaredPackIds(): string[] {
  return Object.keys(RECIPES);
}

/**
 * Pose au repos : la face regarde sa lumière quand le client en pose une
 * (`N·L = 1`), sinon la caméra d'Unity (qui regarde vers +Z).
 */
export function restBasis(light: readonly number[] | null): UnityCardBasis {
  const raw: Vec3 = light
    ? [light[0] ?? 0, light[1] ?? 0, light[2] ?? 0]
    : [0, 0, -1];
  const length = Math.hypot(raw[0], raw[1], raw[2]) || 1;
  const normal: Vec3 = [raw[0] / length, raw[1] / length, raw[2] / length];
  // Haut du monde, sauf carte à plat : alors le fond de la scène.
  const up: Vec3 = Math.abs(normal[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];
  const t: Vec3 = [
    up[1] * normal[2] - up[2] * normal[1],
    up[2] * normal[0] - up[0] * normal[2],
    up[0] * normal[1] - up[1] * normal[0],
  ];
  const tLength = Math.hypot(t[0], t[1], t[2]) || 1;
  // u vers la droite de qui regarde la face.
  const tangent: Vec3 = [-t[0] / tLength, -t[1] / tLength, -t[2] / tLength];
  const bitangent: Vec3 = [
    tangent[1] * normal[2] - tangent[2] * normal[1],
    tangent[2] * normal[0] - tangent[0] * normal[2],
    tangent[0] * normal[1] - tangent[1] * normal[0],
  ];
  return { tangent, bitangent, normal };
}

/** La valeur la plus fréquente d'un champ parmi les instances d'un script. */
export function majorityValue(
  type: SerializedVariants | undefined,
  field: string,
): { value: SerializedValue; count: number; instances: number } | null {
  if (!type) return null;
  const counts = new Map<string, { value: SerializedValue; count: number }>();
  for (const variant of type.variants) {
    const value = variant.values[field];
    if (value === undefined) continue;
    const key = JSON.stringify(value);
    const entry = counts.get(key) ?? { value, count: 0 };
    entry.count += variant.count;
    counts.set(key, entry);
  }
  const best = [...counts.values()].sort((a, b) => b.count - a.count)[0];
  return best ? { ...best, instances: type.instances } : null;
}

/** La scène et ses preuves, à partir de ce que la route a relu. */
export function sceneFromDump(
  recipe: ClientSceneRecipe,
  dump: SceneDump,
  faceAspect: number,
  cameraDistance: number,
  context: CardContext | null = null,
): { scene: UnityCardScene; facts: SceneFact[] } {
  const facts: SceneFact[] = [];
  const floats: Record<string, number> = {};
  const vectors: Record<string, readonly number[]> = {};
  for (const constant of dump.block) {
    const shown = Array.isArray(constant.value)
      ? `(${constant.value.join(", ")})`
      : String(constant.value);
    // Le réglage sérialisé du champ qui remplace cette valeur, s'il est lu.
    const override = dump.overrides.find(
      (entry) => entry.uniform === constant.uniform,
    );
    const real = override
      ? majorityValue(dump.serialized[override.type], override.field)
      : null;
    if (override && real && typeof real.value === "boolean") {
      floats[constant.uniform] = real.value ? 1 : 0;
      facts.push({
        label: constant.uniform,
        value: `${real.value ? 1 : 0} (${real.count} instances sur ${real.instances})`,
        proof: `${override.type}.${override.field}, sérialisé`,
      });
      continue;
    }
    // Une bascule que le client recalcule par carte n'est pas une mesure.
    const skipped = constant.toggle && constant.overridable;
    facts.push({
      label: constant.uniform,
      value: skipped
        ? `${shown} par défaut, recalculé par carte : non appliqué`
        : constant.overridable
          ? `${shown} (le client peut le remplacer à l'exécution)`
          : shown,
      proof: constant.source,
    });
    if (skipped) continue;
    if (Array.isArray(constant.value))
      vectors[constant.uniform] = constant.value;
    else floats[constant.uniform] = constant.value;
  }

  const globals = dump.globals.map((global) => {
    facts.push({
      label: global.uniform,
      value: `Σ dt × ${global.speed ?? 1}, replié sur ${global.wrap} s`,
      proof: global.source,
    });
    if (global.speed === null) {
      facts.push({
        label: `Vitesse de ${global.uniform}`,
        value: "1",
        proof: null,
      });
    }
    return {
      name: global.uniform,
      kind: "accumulatedTime" as const,
      speed: global.speed ?? 1,
      wrap: global.wrap,
    };
  });

  // Les bornes sérialisées font foi ; le constructeur n'est qu'un défaut.
  const tiltType = dump.tilt ? dump.serialized[dump.tilt.type] : undefined;
  const limit = recipe.tiltFields
    ? majorityValue(tiltType, recipe.tiltFields.limit)
    : null;
  const depth = recipe.tiltFields
    ? majorityValue(tiltType, recipe.tiltFields.depth)
    : null;
  const bounds =
    limit &&
    depth &&
    typeof limit.value === "number" &&
    typeof depth.value === "number"
      ? {
          limit: limit.value,
          depth: depth.value,
          proof: `${dump.tilt!.type} sérialisé, ${limit.count} instances sur ${limit.instances} (déport ${limit.value}, profondeur ${depth.value})`,
        }
      : dump.tilt
        ? {
            limit: dump.tilt.limit,
            depth: dump.tilt.depth,
            proof: `${dump.tilt.source}, valeur du constructeur (déport ${dump.tilt.limit}, profondeur ${dump.tilt.depth})`,
          }
        : null;
  const maxTiltDeg = bounds
    ? (Math.atan2(bounds.limit, bounds.depth) * 180) / Math.PI
    : FOIL_MAX_TILT_DEG;
  facts.push({
    label: "Inclinaison au bord",
    value: `${maxTiltDeg.toFixed(1)}°`,
    proof: bounds?.proof ?? null,
  });
  facts.push({
    label: "UV du mesh",
    value: dump.uvRect
      ? `u de ${dump.uvRect.u0.toFixed(3)} à ${dump.uvRect.u1.toFixed(3)}, v de ${dump.uvRect.v0.toFixed(3)} à ${dump.uvRect.v1.toFixed(3)}`
      : "0 à 1",
    proof: dump.uvRect ? recipe.uvRectFile : null,
  });
  facts.push({
    label: "Ratio de la face",
    value: (dump.aspect ?? faceAspect).toFixed(4),
    proof: dump.aspect ? recipe.uvRectFile : "dimensions de la face",
  });
  if (context) {
    facts.push({
      label: "Distance de la caméra",
      value: `${context.view.distance.toFixed(2)} hauteurs de carte (carte à ${(context.view.screenFraction * 100).toFixed(0)} % de la hauteur d'écran, champ ${context.fovDeg}°)`,
      proof: `${context.file} : ${context.canvas} / ${context.rect}, caméra ${context.camera}`,
    });
    facts.push({
      label: "Décalage de la carte",
      value: context.view.parked
        ? "interface rangée hors écran : centrée par défaut"
        : `(${context.view.offset[0].toFixed(2)}, ${context.view.offset[1].toFixed(2)}) hauteurs de carte`,
      proof: context.view.parked ? null : `${context.canvas} / ${context.rect}`,
    });
    if (context.view.scaled) {
      facts.push({
        label: "Échelle",
        value: "un rectangle de la chaîne porte une échelle sérialisée ≠ 1",
        proof: `${context.canvas} / ${context.rect}`,
      });
    }
  } else {
    facts.push({
      label: "Distance de la caméra",
      value: `${cameraDistance} hauteurs de carte`,
      proof: null,
    });
  }
  if (dump.managed === "absent") {
    facts.push({
      label: "Constantes du code",
      value: "aucun assemblage managé sous staging (client natif)",
      proof: null,
    });
  }

  return {
    scene: {
      uvRect: dump.uvRect,
      aspect: dump.aspect ?? faceAspect,
      // La carte fait face à la caméra de sa vue quand elle est lue.
      rest: context
        ? basisFacingCamera(context.cameraRotation)
        : restBasis(
            recipe.restFacesVector
              ? (vectors[recipe.restFacesVector] ?? null)
              : null,
          ),
      cameraDistance: context ? context.view.distance : cameraDistance,
      cameraOffset:
        context && !context.view.parked ? context.view.offset : [0, 0],
      maxTiltDeg,
      propertyBlock: { floats, vectors },
      globals,
    },
    facts: [...facts, ...recipe.adaptations],
  };
}
