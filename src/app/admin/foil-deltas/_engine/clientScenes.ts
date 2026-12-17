/**
 * Où lire la scène de chaque client, et comment en faire une `UnityCardScene`.
 *
 * Aucune valeur de scène n'est écrite ici : le rectangle d'UV vient du dump du
 * mesh, le bloc de propriétés, les globaux et les limites d'inclinaison sont
 * lus dans le code managé du client (`lib/unity/managedConstants`), le ratio vient du
 * dump ou de la face. Ce fichier ne porte que la recette de lecture, et ce qui
 * reste non attesté est nommé comme tel.
 *
 * Fichier du spike « écarts clients Unity » : dans le produit, la recette
 * appartient au pack d'effets et la lecture à sa Sync.
 */

import { FOIL_MAX_TILT_DEG } from "@/core/render/foil/leanPolicy";
import type { FoilMaterial, FoilTextureRole } from "@/core/render/foil/types";
import {
  FROST_EFFECTS_LAYER_COUNT_NAMES,
  frostCardFragmentForKeywords,
  frostEffectsLayerMax,
} from "@/lib/unity/frostCardVariants";

import {
  majorityValue,
  resolveBlockConstant,
  type BlockConstant,
  type BlockOverride,
  type GlobalConstant,
  type SerializedVariants,
} from "@/lib/unity/managedConstants";
import type { CardContext } from "@/lib/unity/serializedInstances";

import { fusionWorldCardBundle } from "@/providers/dragonball/dbsfw/masks";

import type { ClientMaterial } from "@/lib/unity/clientMaterials";
import type { VaryingRole } from "./faithfulFragment";
import {
  DBS_FW_EFFECT_PACK_ID,
  LORCANA_EFFECT_PACK_ID,
  POKEMON_EFFECT_PACK_ID,
} from "@/effects";

import { POKEMON_CLIENT_CARD_VIEW } from "@/effects/pokemon/clientView";
import { basisFacingCamera } from "@/core/render/foil/cardPose";
import {
  cardViewpoint,
  meshFace,
  restPose,
  tiltPhaseLawOf,
  type FoilScene,
} from "@/core/render/foil/scene";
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
  /**
   * Scène que l'extraction a écrite, sous le kit foil : le sens de la face du
   * mesh, et tout ce que le banc ne relit pas lui-même dans le client.
   */
  sceneFile?: string;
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
  /** Vue que le pack déclare : celle sur laquelle le banc s'ouvre. */
  cardView?: { canvas: string; rect: string };
  /**
   * Vecteur du bloc de propriétés auquel la face fait front au repos
   * (la lumière de la carte), ou `null`.
   */
  restFacesVector: string | null;
  timeUniform: UnityCardRendererOptions["timeUniform"];
  patchFragment?: UnityCardRendererOptions["patchFragment"];
  output: UnityCardRendererOptions["output"];
  tiltPhase?: UnityCardRendererOptions["tiltPhase"];
  /**
   * Où retraduire le fragment du client, quand l'extraction l'a simplifié :
   * bundle sous staging, shader, variante, et ce que porte chaque
   * interpolateur.
   */
  fragmentSource?: {
    bundle: string;
    shader: string;
    varyings: Readonly<Record<string, VaryingRole>>;
    /** La source Metal qui correspond à ce nom de fragment extrait. */
    selectVariant(fragments: readonly string[], file: string): string | null;
  };
  arraySlices?: UnityCardRendererOptions["arraySlices"];
  scriptedColors?: UnityCardRendererOptions["scriptedColors"];
  /** Le matériau tel que le client le lie, quand le pack le lie autrement. */
  patchMaterial?: (material: FoilMaterial) => FoilMaterial;
  /**
   * Shaders de carte d'un client mobile, reconnus à leurs deux variantes de
   * défilement et non à leur nom : bundle, mots-clés, propriétés que le
   * client remplit par carte, et fichier du pack pour une texture du client.
   */
  scrollShaders?: {
    bundle: string;
    tilt: string;
    time: string;
    decoderPackage: string;
    roles: Readonly<Record<string, FoilTextureRole>>;
    packTexture(name: string): string;
  };
  /**
   * Les matériaux que le client livre par carte : où les lire, et comment
   * relier une face du pack au bundle de sa carte.
   */
  cardMaterials?: {
    sharedBundles: readonly string[];
    cardOfFace(
      url: string,
    ): { set: string; folder: string; lang: string } | null;
    cardOfBundle(file: string): { set: string; folder: string } | null;
    /** Nom du fragment extrait qui correspond à ces mots-clés. */
    fragmentFor(keywords: readonly string[]): string;
    /**
     * Propriété de la plaque de texte : le banc y garde la plaque du
     * catalogue, qui porte les encarts de coût que le client pose à
     * l'exécution.
     */
    textSlot: string;
    /** Rang d'un matériau pour une langue ; négatif : pas un rendu de carte. */
    rank(material: ClientMaterial, lang: string): number;
  };
  /**
   * Projet en espace linéaire, quand c'est attesté : bundles où lire le
   * drapeau sRGB de chaque texture, et nom Unity d'un fichier du pack.
   */
  linearColorSpace?: {
    proof: string;
    textureBundles: readonly string[];
    unityName(file: string): string;
  };
  /** Corrections d'adaptation propres au client, avec leur preuve. */
  adaptations: SceneFact[];
};

/** Ce que la route `/api/admin/foil-deltas/scene` relit dans le client. */
export type SceneDump = {
  /** Scène écrite par l'extraction (`sceneFile`), relue. */
  extracted?: FoilScene | null;
  uvRect: UnityUvRect | null;
  aspect: number | null;
  /** Hauteur de la face du mesh, en unités d'objet. */
  faceHeight: number | null;
  /** Hauteur de référence d'une carte dans le code du client, même unité. */
  cardHeight: number | null;
  managed: "read" | "absent";
  block: BlockConstant[];
  globals: GlobalConstant[];
  /** Bornes du glisser telles que le constructeur du script les pose. */
  tilt: { limit: number; depth: number; source: string; type: string } | null;
  /** Champs sérialisés qui remplacent une valeur du bloc par défaut. */
  overrides: BlockOverride[];
  /** Réglages réels des scripts, lus dans les scènes et prefabs du client. */
  serialized: Record<string, SerializedVariants>;
  /** Vues de carte du client, de la plus grande à l'écran à la plus petite. */
  contexts: CardContext[];
  /** Drapeau sRGB des textures du client, par nom normalisé. */
  textureSrgb: Record<string, boolean>;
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

/** Même choix de variante que l'extraction : par nombre d'EffectsLayers. */
function frostVariant(
  fragments: readonly string[],
  file: string,
): string | null {
  const named = /EFFECTS_LAYER_COUNT_([A-Z]+)/.exec(file)?.[1] ?? "ZERO";
  const want = FROST_EFFECTS_LAYER_COUNT_NAMES.findIndex(
    (name) => name === named,
  );
  let best: string | null = null;
  let bestScore = -1;
  for (const source of fragments) {
    if (frostEffectsLayerMax(source) !== want) continue;
    let score = source.length;
    if (want === 0 && /HoloMap|_HoloMask|_FoilMask/.test(source)) score += 1e9;
    if (want > 0 && /_EffectsLayer1Tex\b/.test(source)) score += 1e9;
    if (/_FrontTex|_FrameTex|_CharaTex/.test(source)) score += 1e5;
    if (score > bestScore) {
      bestScore = score;
      best = source;
    }
  }
  return best;
}

/**
 * Chaque couche d'effets a sa propre texture dans le client ; le pack les
 * regroupe en tableaux pour le fragment extrait.
 */
function frostClientBindings(material: FoilMaterial): FoilMaterial {
  const textures = { ...material.textures };
  for (const [packed, single] of [
    ["_EffectsLayersTex", "Tex"],
    ["_EffectsLayersMotion", "Motion"],
  ] as const) {
    const layers = textures[packed]?.arrayLayers;
    if (!layers) continue;
    layers.forEach((layer, index) => {
      textures[`_EffectsLayer${index + 1}${single}`] = layer;
    });
    delete textures[packed];
  }
  return { ...material, textures };
}

const RECIPES: Record<string, ClientSceneRecipe> = {
  [POKEMON_EFFECT_PACK_ID]: {
    uvRectFile: "card-uv-rect.json",
    sceneFile: "scene.json",
    tiltFields: { limit: "dragLimit", depth: "dragResolution" },
    cardRects: {
      baseClass: "CardRectTransformMover",
      sizeType: "Card3D",
      width: "cardWidth",
      height: "cardHeight",
    },
    cardView: POKEMON_CLIENT_CARD_VIEW,
    restFacesVector: "_LightDirection",
    timeUniform: "builtin",
    output: "opaque",
    adaptations: [],
  },
  [DBS_FW_EFFECT_PACK_ID]: {
    uvRectFile: null,
    sceneFile: "scene.json",
    tiltFields: null,
    cardRects: null,
    restFacesVector: null,
    timeUniform: "builtin",
    output: "opaque",
    fragmentSource: {
      bundle: "packdata_assets_shader.bundle",
      shader: "Frost/Card",
      varyings: {
        INTERP0: "uv",
        INTERP1: "worldPosition",
        INTERP2: "worldNormal",
      },
      selectVariant: frostVariant,
    },
    arraySlices: { _FrameTex: ["frameUrl", null, "frameTopUrl"] },
    patchMaterial: frostClientBindings,
    cardMaterials: {
      sharedBundles: [
        "packdata_assets_shader.bundle",
        "packdata_assets_card_materials.bundle",
        "packdata_assets_card_premiumtex.bundle",
        "packdata_assets_card_frame.bundle",
      ],
      cardOfFace(url) {
        const match = /\/cards\/([a-z]+)\/([a-z0-9]+)\/([^/]+)\//i.exec(url);
        return match
          ? { lang: match[1]!, set: match[2]!, folder: match[3]! }
          : null;
      },
      cardOfBundle: fusionWorldCardBundle,
      fragmentFor: frostCardFragmentForKeywords,
      textSlot: "_Frame2Tex",
      rank(material, lang) {
        // `Card` : la carte en main ; `CardField` : la vignette sur le terrain.
        if (material.name !== "Card" && material.name !== "CardField") {
          return -1;
        }
        const text = material.textures._Frame2Tex?.name ?? "";
        const spoken = new RegExp(`_${lang}$`, "i").test(text) ? 4 : 0;
        return (material.name === "Card" ? 2 : 0) + spoken;
      },
    },
    linearColorSpace: {
      proof:
        "constantes du fragment : (1 ; 0,6038 ; 0,0999) est la conversion linéaire exacte du sRGB (1 ; 0,8 ; 0,35)",
      textureBundles: [
        "packdata_assets_shader.bundle",
        "packdata_assets_card_materials.bundle",
        "packdata_assets_card_premiumtex.bundle",
      ],
      // Le pack nomme ses fichiers `client-<nom Unity en minuscules>`.
      unityName: (file) => file.replace(/^client-/, "").replace(/\.\w+$/, ""),
    },
    adaptations: [
      {
        label: "Fragment",
        value: "retraduit du bundle, sans simplification",
        proof: "packdata_assets_shader.bundle, shader Frost/Card (Metal)",
      },
      {
        label: "Position et normale",
        value: "INTERP1 = position monde, INTERP2 = normale monde",
        proof:
          "vertex Metal de Frost/Card ; fragment : normalize(INTERP2), caméra − INTERP1",
      },
      {
        label: "Temps",
        value: "_TimeParameters.x, en secondes",
        proof: "bloc FGlobals du fragment Metal",
      },
      {
        label: "Cadre",
        value:
          "tableau de textures : tranche 0 sous le Middle, tranche 2 au-dessus",
        proof: "fragment : texture(_FrameTex, vec3(uv, 0.0)) et (uv, 2.0)",
      },
      {
        label: "Plaque de texte",
        value: "_Frame2Tex, après le holo ; _UseChara 0, _UseFrame2 1",
        proof: "les cinq matériaux de packdata_assets_card_materials.bundle",
      },
      {
        label: "Espace colorimétrique",
        value: "linéaire : textures sRGB décodées, sortie encodée",
        proof:
          "constantes du fragment : (1 ; 0,6038 ; 0,0999) = sRGB (1 ; 0,8 ; 0,35) converti ; drapeaux sRGB lus par texture",
      },
      {
        label: "Reflet d'environnement",
        value: "cubemap imposé par le shader, lu aux niveaux 4 et 5",
        proof:
          "m_NonModifiableTextures du shader ; orientation des faces non attestée",
      },
    ],
  },
  [LORCANA_EFFECT_PACK_ID]: {
    sceneFile: "scene.json",
    uvRectFile: null,
    tiltFields: null,
    cardRects: null,
    restFacesVector: null,
    timeUniform: "builtin",
    output: "premultiplied",
    tiltPhase: { uniform: "_Tilt", amplitudeFloat: "_TimeFactor" },
    scrollShaders: {
      bundle: "data.unity3d",
      tilt: "_SCROLLMODE_TILT",
      time: "_SCROLLMODE_TIME",
      decoderPackage: "@arkntools/unity-js-tools",
      roles: {
        _Motif: "art",
        _MotifMask: "foilMask",
        _TopLayerMask: "varnishMask",
        _SecondTopLayerMask: "secondVarnishMask",
        _NormalMap: "normals",
      },
      packTexture: (name) => `${name.toLowerCase()}.webp`,
    },
    scriptedColors: {
      _HotFoilColor: "hotFoilColor",
      _SecondHotFoilColor: "secondHotFoilColor",
    },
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
        label: "Couleur de plaque",
        value:
          "écrite sur _HotFoilColor et _SecondHotFoilColor seulement, quand le fragment les lit",
        proof:
          "seuls noms de couleur que les scripts Lorcana.CardFX écrivent (global-metadata.dat)",
      },
      {
        label: "Texture par défaut",
        value: "celle que le shader déclare, pour un slot non lié",
        proof: "shaderProps.json (m_ParsedForm.m_PropInfo)",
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

/** Rang de la vue que le pack déclare ; la première, sans déclaration. */
export function declaredViewIndex(
  recipe: ClientSceneRecipe | null,
  contexts: readonly CardContext[],
): number {
  const declared = recipe?.cardView;
  return Math.max(
    contexts.findIndex(
      ({ canvas, rect, view }) =>
        canvas === declared?.canvas && rect === declared.rect && !view.scaled,
    ),
    0,
  );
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
    const applied = resolveBlockConstant(
      constant,
      dump.overrides,
      dump.serialized,
    );
    if (applied.value === null) {
      // Une bascule que le client recalcule par carte n'est pas une mesure.
      facts.push({
        label: constant.uniform,
        value: `${shown} par défaut, recalculé par carte : non appliqué`,
        proof: constant.source,
      });
      continue;
    }
    const fromCode = applied.source === constant.source;
    facts.push({
      label: constant.uniform,
      value: !fromCode
        ? String(applied.value)
        : constant.overridable
          ? `${shown} (le client peut le remplacer à l'exécution)`
          : shown,
      proof: applied.source,
    });
    if (Array.isArray(applied.value)) vectors[constant.uniform] = applied.value;
    else floats[constant.uniform] = applied.value;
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
  const extracted = dump.extracted;
  const viewpoint = cardViewpoint(extracted);
  const uvRect = dump.uvRect ?? extracted?.mesh.uvRect.value ?? null;
  const aspect =
    dump.aspect ?? (viewpoint ? viewpoint.width / viewpoint.height : null);
  facts.push({
    label: "UV du mesh",
    value: uvRect
      ? `u de ${uvRect.u0.toFixed(3)} à ${uvRect.u1.toFixed(3)}, v de ${uvRect.v0.toFixed(3)} à ${uvRect.v1.toFixed(3)}`
      : "0 à 1",
    proof: dump.uvRect
      ? recipe.uvRectFile
      : (extracted?.mesh.uvRect.source ?? null),
  });
  facts.push({
    label: "Ratio de la face",
    value: (aspect ?? faceAspect).toFixed(4),
    proof: dump.aspect
      ? recipe.uvRectFile
      : viewpoint
        ? extracted!.mesh.size.source
        : "dimensions de la face",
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
  } else if (viewpoint) {
    facts.push({
      label: "Distance de la caméra",
      value: `${(viewpoint.eyeDistance / viewpoint.height).toFixed(2)} hauteurs de carte, champ ${extracted!.camera.fovDeg.value}°`,
      proof: extracted!.camera.distance.source,
    });
  } else {
    facts.push({
      label: "Distance de la caméra",
      value: `${cameraDistance} hauteurs de carte`,
      proof: null,
    });
  }
  const tiltPhaseLaw = tiltPhaseLawOf(extracted);
  if (recipe.tiltPhase) {
    facts.push({
      label: "Phase sous le pointeur",
      value: tiltPhaseLaw
        ? `(${tiltPhaseLaw.rest.join(", ")}) + ${tiltPhaseLaw.perRadian} × angle de la carte en radians`
        : "comme au repos",
      proof: extracted?.motion?.tiltPhase.source ?? null,
    });
  }
  if (dump.managed === "absent") {
    facts.push({
      label: "Constantes du code",
      value: "aucun assemblage managé sous staging (client natif)",
      proof: null,
    });
  }

  // Les vues comptent en hauteurs de carte de référence ; la scène, en unités
  // d'objet du mesh.
  const faceHeight =
    dump.faceHeight ?? viewpoint?.height ?? dump.cardHeight ?? 1;
  const unit = context ? (dump.cardHeight ?? faceHeight) : faceHeight;
  const offset = context && !context.view.parked ? context.view.offset : [0, 0];

  return {
    scene: {
      uvRect,
      aspect: aspect ?? faceAspect,
      faceHeight,
      // La carte fait face à la caméra de sa vue quand elle est lue.
      rest: context
        ? basisFacingCamera(context.cameraRotation)
        : (restPose(extracted) ??
          restBasis(
            recipe.restFacesVector
              ? (vectors[recipe.restFacesVector] ?? null)
              : null,
          )),
      face: meshFace(extracted),
      tiltPhaseLaw,
      cameraDistance: context
        ? context.view.distance * unit
        : (viewpoint?.eyeDistance ?? cameraDistance * unit),
      cameraOffset: [offset[0]! * unit, offset[1]! * unit],
      maxTiltDeg,
      propertyBlock: { floats, vectors },
      globals,
    },
    facts: [...facts, ...recipe.adaptations],
  };
}

/** Nom de texture ramené à des minuscules séparées par des tirets. */
export function normalizedTextureName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Le matériau en espace linéaire : sortie encodée en sRGB, et chaque texture
 * décodée ou non selon le drapeau lu dans le client. Une texture de carte
 * (rôle) est une couleur ; une texture que le client ne connaît pas garde son
 * réglage.
 */
export function linearMaterial(
  recipe: ClientSceneRecipe,
  dump: SceneDump,
  material: FoilMaterial,
): FoilMaterial {
  const space = recipe.linearColorSpace;
  if (!space) return material;
  type Binding = FoilMaterial["textures"][string];
  const flag = (binding: Binding): Binding => {
    if (binding.arrayLayers) {
      return { ...binding, arrayLayers: binding.arrayLayers.map(flag) };
    }
    if (binding.role) return { ...binding, srgb: true };
    if (!binding.file) return binding;
    const known =
      dump.textureSrgb[normalizedTextureName(space.unityName(binding.file))];
    return known === undefined ? binding : { ...binding, srgb: known };
  };
  return {
    ...material,
    linearOutput: true,
    textures: Object.fromEntries(
      Object.entries(material.textures).map(([slot, binding]) => [
        slot,
        flag(binding),
      ]),
    ),
  };
}

/** Formats que la route de textures sait décoder (RGBA32, DXT1, DXT5). */
const SERVED_TEXTURE_FORMATS = new Set([4, 10, 12]);

/**
 * Un matériau du client, tel quel : mots-clés, flottants, couleurs et
 * textures viennent du bundle de la carte, plus aucune recette du pack.
 *
 * Les textures en tableau et les cubemaps restent liés par le renderer
 * (tranches du catalogue, cubemap du shader). Une texture dont le format
 * n'est pas servi reste non liée, donc rendue par sa constante.
 */
export function foilMaterialFromClient(
  packId: string,
  recipe: ClientSceneRecipe,
  client: ClientMaterial,
): FoilMaterial | null {
  const source = recipe.cardMaterials;
  if (!source) return null;
  const textures: FoilMaterial["textures"] = {};
  for (const [slot, texture] of Object.entries(client.textures)) {
    if (!texture) continue;
    if (slot === source.textSlot) {
      textures[slot] = { role: "ink", srgb: true };
    } else if (texture.kind === "array") {
      if (recipe.arraySlices?.[slot]) textures[slot] = { srgb: texture.srgb };
    } else if (
      texture.kind === "2d" &&
      SERVED_TEXTURE_FORMATS.has(texture.format)
    ) {
      const query = new URLSearchParams({
        pack: packId,
        bundle: texture.bundle,
        name: texture.name,
      });
      textures[slot] = {
        file: `/api/admin/foil-deltas/texture?${query.toString()}`,
        srgb: texture.srgb,
        wrap: texture.wrap,
        filter: "bilinear",
        mipmaps: texture.mips > 1,
      };
    }
  }
  return {
    graph: "client",
    keywords: client.keywords,
    fragment: source.fragmentFor(client.keywords),
    linearOutput: Boolean(recipe.linearColorSpace),
    textures,
    floats: client.floats,
    colors: client.colors,
  };
}

/** Les matériaux d'une carte qui sont des rendus de carte, le meilleur d'abord. */
export function rankedClientMaterials(
  recipe: ClientSceneRecipe,
  materials: readonly ClientMaterial[],
  faceUrl: string,
): ClientMaterial[] {
  const source = recipe.cardMaterials;
  const lang = source?.cardOfFace(faceUrl)?.lang;
  if (!source || !lang) return [];
  return materials
    .map((material, index) => ({
      material,
      index,
      rank: source.rank(material, lang),
    }))
    .filter((entry) => entry.rank >= 0)
    .sort((a, b) => b.rank - a.rank || a.index - b.index)
    .map((entry) => entry.material);
}

/** Un matériau du client absent du pack, tel que la route le rend. */
export type ScrollClientMaterial = {
  name: string;
  graph: string;
  keywords: string[];
  fragment: string | null;
  fragmentTime: string | null;
  floats: Record<string, number>;
  colors: Record<string, number[]>;
  textures: Record<
    string,
    {
      name: string;
      wrap: "repeat" | "clamp";
      filter: "point" | "bilinear" | "trilinear";
      mipmaps: boolean;
      /** Fichier du pack qui porte déjà cette texture, ou `null`. */
      packFile: string | null;
    }
  >;
};

/** Adresse d'une ressource du client mobile d'un pack. */
export function scrollClientUrl(
  packId: string,
  kind: "fragment" | "texture",
  name: string,
): string {
  const query = new URLSearchParams({ pack: packId, [kind]: name });
  return `/api/admin/foil-deltas/scroll-client?${query.toString()}`;
}

/**
 * Le matériau du banc pour un matériau du client absent du pack : les
 * propriétés que le client remplit par carte deviennent des rôles, les autres
 * textures viennent du pack quand il les a, sinon du client.
 */
export function foilMaterialFromScrollClient(
  packId: string,
  recipe: ClientSceneRecipe,
  client: ScrollClientMaterial,
): FoilMaterial | null {
  const source = recipe.scrollShaders;
  if (!source || !client.fragment) return null;
  const textures: FoilMaterial["textures"] = {};
  for (const [slot, texture] of Object.entries(client.textures)) {
    const role = source.roles[slot];
    textures[slot] = role
      ? { role }
      : {
          file:
            texture.packFile ??
            scrollClientUrl(packId, "texture", texture.name),
          wrap: texture.wrap,
          filter: texture.filter,
          mipmaps: texture.mipmaps,
        };
  }
  return {
    graph: client.graph,
    keywords: client.keywords,
    fragment: client.fragment,
    ...(client.fragmentTime ? { fragmentTime: client.fragmentTime } : {}),
    textures,
    floats: client.floats,
    colors: client.colors,
  };
}

/**
 * La carte d'exemple que le client range dans le matériau lui-même : ses
 * textures de rôle, servies depuis le client.
 */
export function scrollClientExampleFace(
  packId: string,
  recipe: ClientSceneRecipe,
  client: ScrollClientMaterial,
): {
  imageUrl: string;
  maskUrl: string | null;
  varnishMaskUrl: string | null;
  secondVarnishMaskUrl: string | null;
  label: string;
} | null {
  const source = recipe.scrollShaders;
  if (!source) return null;
  const byRole = new Map<FoilTextureRole, string>();
  for (const [slot, texture] of Object.entries(client.textures)) {
    const role = source.roles[slot];
    if (role)
      byRole.set(role, scrollClientUrl(packId, "texture", texture.name));
  }
  const art = byRole.get("art");
  if (!art) return null;
  return {
    imageUrl: art,
    maskUrl: byRole.get("foilMask") ?? null,
    varnishMaskUrl: byRole.get("varnishMask") ?? null,
    secondVarnishMaskUrl: byRole.get("secondVarnishMask") ?? null,
    label: "carte d'exemple du client",
  };
}
