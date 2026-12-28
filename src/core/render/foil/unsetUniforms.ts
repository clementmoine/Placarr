/**
 * Garde « uniforme lu sans valeur ». Un flottant que personne ne pose vaut 0
 * en WebGL, sans erreur : un global renommé par le client fige ou éteint un
 * foil en silence. Lecture du source, sans contexte WebGL : utilisable par
 * l'audit des écarts (`foilUniformGaps`) et par les tests.
 */
import { baseLevelUniform, declaredCubes } from "@/lib/unity/cubeLevels";

import { propertyBlockValue, timeGlobals } from "./scene";
import type { FoilMaterial } from "./types";

/** Ce que `webgl/renderer.ts` pose pour tout matériau, sans déclaration. */
const ENGINE_UNIFORMS = new Set([
  "_Time",
  "_CosTime",
  "_SinTime",
  "_TimeParameters",
  "_Tilt",
  "_DeviceRotationDegrees",
  "_WorldSpaceCameraPos",
  "unity_WorldTransformParams",
  // Zéro est leur valeur : caméra en perspective, aucun biais de mip.
  "unity_OrthoParams",
  "_GlobalMipBias",
]);

/** Matrices de la pose et `*_ST` (identité par défaut), `*_TexelSize`. */
const ENGINE_UNIFORM_PATTERN =
  /^hlslcc_mtx4x4unity_(?:WorldToObject|ObjectToWorld|MatrixV)$|_ST$|_TexelSize$/;

const UNIFORM_DECLARATION =
  /\buniform\s+(?:(?:lowp|mediump|highp)\s+)?(?:float|vec[234])\s+(\w+)/g;

/**
 * Uniformes numériques que le fragment lit et que ni le matériau ni le moteur
 * ne posent. Les textures ont leur propre repli et n'y figurent pas.
 */
export function unsetFragmentUniforms(
  fragmentSource: string,
  material: Pick<
    FoilMaterial,
    "floats" | "colors" | "scene" | "shaderDefaults"
  >,
): string[] {
  const provided = new Set([
    ...ENGINE_UNIFORMS,
    ...Object.keys(material.floats),
    ...Object.keys(material.colors),
    ...Object.keys(material.shaderDefaults?.floats ?? {}),
    ...Object.keys(material.shaderDefaults?.colors ?? {}),
    ...timeGlobals(material.scene).map(({ name }) => name),
  ]);
  const cubeLevels = new Set(
    declaredCubes(fragmentSource).map(baseLevelUniform),
  );
  return [...fragmentSource.matchAll(UNIFORM_DECLARATION)]
    .map((match) => match[1]!)
    .filter(
      (name) =>
        !provided.has(name) &&
        propertyBlockValue(material.scene, name) === null &&
        !ENGINE_UNIFORM_PATTERN.test(name) &&
        !cubeLevels.has(name) &&
        // Déclaré mais jamais lu : le compilateur l'élimine.
        (fragmentSource.match(new RegExp(`\\b${name}\\b`, "g"))?.length ?? 0) >
          1,
    );
}
