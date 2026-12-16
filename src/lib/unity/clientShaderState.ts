/**
 * Ce que le code d'un client Unity pose par-dessus la fiche d'un matériau :
 * son bloc de propriétés et ses globaux de shader, chaque valeur avec le
 * fichier et le symbole qui la portent.
 *
 * La recherche part des seuls noms d'uniformes que les fragments extraits
 * déclarent : aucune classe, aucun champ, aucun jeu n'est nommé ici.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import {
  blockConstants,
  globalConstants,
  overridingFields,
  readManagedAssembly,
  resolveBlockConstant,
  UNPROVEN,
  type BlockConstant,
  type BlockOverride,
  type GlobalConstant,
  type Proven,
  type SerializedField,
} from "./managedConstants";
import { readClientScenes } from "./serializedInstances";

export type ClientShaderState = {
  propertyBlock: Record<string, Proven<number | number[]>>;
  /** Temps cumulé : `(Σ dt × speed) % wrap`. */
  globals: Record<string, Proven<{ speed: number; wrap: number }>>;
};

/** Uniformes scalaires et vectoriels que déclarent les fragments d'un kit. */
export function declaredValueUniforms(shadersDir: string): string[] {
  if (!existsSync(shadersDir)) return [];
  const names = new Set<string>();
  for (const file of readdirSync(shadersDir)) {
    if (!file.endsWith(".frag")) continue;
    const source = readFileSync(path.join(shadersDir, file), "utf8");
    for (const match of source.matchAll(
      /uniform\s+(?:\w+\s+)?(?:float|vec[234])\s+(\w+)/g,
    )) {
      names.add(match[1]!);
    }
  }
  return [...names];
}

/**
 * Lit le dossier `Data/` d'un client. `null` quand il n'a pas d'assemblage
 * managé lisible (client natif) ou qu'aucun fragment n'est encore extrait :
 * rien n'a été lu, ce qui n'est pas « le client ne pose rien ».
 */
export async function readClientShaderState(
  dataDir: string,
  shadersDir: string,
): Promise<ClientShaderState | null> {
  const managedDir = path.join(dataDir, "Managed");
  const uniforms = declaredValueUniforms(shadersDir);
  if (uniforms.length === 0 || !existsSync(managedDir)) return null;

  let read = false;
  let block: { file: string; constants: BlockConstant[] } | null = null;
  const globals: { file: string; constant: GlobalConstant }[] = [];
  const overrides: BlockOverride[] = [];
  const layouts = new Map<string, readonly SerializedField[]>();
  for (const file of readdirSync(managedDir)) {
    if (!file.endsWith(".dll")) continue;
    const assembly = readManagedAssembly(
      new Uint8Array(readFileSync(path.join(managedDir, file))),
    );
    if (!assembly) continue;
    read = true;
    const constants = blockConstants(assembly, uniforms);
    if (constants.length > (block?.constants.length ?? 0)) {
      block = { file, constants };
    }
    for (const constant of globalConstants(assembly, uniforms)) {
      globals.push({ file, constant });
    }
    for (const override of overridingFields(assembly, uniforms)) {
      overrides.push(override);
      const layout = assembly.serializedLayout(override.type);
      if (layout) layouts.set(override.type, layout);
    }
  }
  if (!read) return null;

  const { serialized } = await readClientScenes(dataDir, layouts, null);
  const state: ClientShaderState = { propertyBlock: {}, globals: {} };
  for (const constant of block?.constants ?? []) {
    const resolved = resolveBlockConstant(constant, overrides, serialized);
    state.propertyBlock[constant.uniform] = resolved.source
      ? { ...resolved, source: `${block!.file}, ${resolved.source}` }
      : resolved;
  }
  for (const { file, constant } of globals) {
    const { speed, wrap, source, uniform } = constant;
    state.globals[uniform] =
      speed === null
        ? UNPROVEN
        : { value: { speed, wrap }, source: `${file}, ${source}` };
  }
  return state;
}
