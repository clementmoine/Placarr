/**
 * Niveaux d'un cubemap livré en partie. Un fragment qui n'en lit que des
 * niveaux flous n'a pas besoin des plus fins : le kit livre à partir du premier
 * niveau lu, et les lectures se comptent depuis celui-ci.
 */

import { rewriteCalls } from "./glslCalls";

/** Nom de l'uniforme qui porte le premier niveau de mip livré d'un cubemap. */
export function baseLevelUniform(sampler: string): string {
  // Pas de double tiret bas : GLSL le réserve.
  return `uBaseLevel${sampler}`;
}

export function declaredCubes(source: string): string[] {
  return [...source.matchAll(/^\s*uniform\s+samplerCube\s+(\w+)\s*;/gm)].map(
    (match) => match[1]!,
  );
}

/** Compte les niveaux de chaque cubemap depuis le premier niveau livré. */
export function offsetCubeLevels(source: string): string {
  let out = source;
  for (const cube of declaredCubes(source)) {
    out = rewriteCalls(
      out,
      new RegExp(`textureLod\\(\\s*${cube}\\s*,`, "g"),
      (args) => {
        const comma = args.lastIndexOf(",");
        const level = args.slice(comma + 1).trim();
        return `textureLod(${cube},${args.slice(0, comma)}, (${level}) - ${baseLevelUniform(cube)})`;
      },
    );
  }
  return out;
}

/**
 * Le niveau de mip le plus fin qu'un fragment lit dans un cubemap, quand
 * tous ses niveaux sont des constantes ; 0 sinon.
 */
export function finestCubeLevel(source: string, cube: string): number {
  const levels = [
    ...source.matchAll(
      new RegExp(`\\(([^()]+)\\) - ${baseLevelUniform(cube)}`, "g"),
    ),
  ].map((match) => Number(match[1]));
  const reads = source.match(new RegExp(`texture\\w*\\(\\s*${cube}\\s*,`, "g"));
  if (
    levels.length === 0 ||
    levels.length !== reads?.length ||
    levels.some((level) => !Number.isFinite(level))
  ) {
    return 0;
  }
  return Math.floor(Math.min(...levels));
}
