/**
 * TCG Live HoloFoil / Standard shader leaf names — discovered from dump
 * (`frag-stems.json` + optional server disk scan), not an allowlist.
 * Longest-first for substring matching against MaterialManifest `_f` strings.
 *
 * **Client-safe**: no `node:*`. Disk `.frag` scan is installed on the server
 * via {@link installPokemonShaderStemScanner}.
 */

import { lazyLiveList } from "@/effects/lazyLiveList";
import { loadFragStems } from "@/lib/foilMetaLoad";

/** Widened: any dumped `.frag` stem (plus NonFoil). */
export type PokemonPaperFoilName = string;

type ShaderStemScanner = () => string[];

const g = globalThis as typeof globalThis & {
  __PLACARR_POKEMON_SHADER_SCAN__?: ShaderStemScanner;
};

/** Server: register `readdir` of `data/pokemon/foil/shaders`. */
export function installPokemonShaderStemScanner(scan: ShaderStemScanner): void {
  g.__PLACARR_POKEMON_SHADER_SCAN__ = scan;
}

function scanShaderStems(): string[] {
  return g.__PLACARR_POKEMON_SHADER_SCAN__?.() ?? [];
}

function longestFirst(names: string[]): string[] {
  return [...new Set(names)].sort(
    (a, b) => b.length - a.length || a.localeCompare(b),
  );
}

let cachedFoilNames: string[] | null = null;

/** Foil leaf names present on disk / in frag-stems meta (longest-first). */
export function listPokemonFoilNames(): string[] {
  if (cachedFoilNames) return cachedFoilNames;
  // NonFoil stays in inventory (Live longForm / routing) but is not a look.
  const stems = [...loadFragStems(), ...scanShaderStems(), "NonFoil"];
  cachedFoilNames = longestFirst(stems.filter(Boolean));
  return cachedFoilNames;
}

/** Live plain print — keep as data/routing sentinel, hide from effect UIs. */
export function isPokemonPlainPrintLeaf(name: string): boolean {
  return name.trim() === "NonFoil";
}

/** Foil leaves that are actual looks (excludes NonFoil). */
export function listPokemonEffectFoilNames(): string[] {
  return listPokemonFoilNames().filter((n) => !isPokemonPlainPrintLeaf(n));
}

/** Call after extract / frag-stems rewrite so discovery sees new leaves. */
export function invalidatePokemonFoilNamesCache(): void {
  cachedFoilNames = null;
}

/**
 * Live view of discovered foil names (lazy — safe before/after meta hydrate).
 * Prefer {@link listPokemonFoilNames} in new code.
 */
export const POKEMON_FOIL_NAMES: readonly string[] =
  lazyLiveList(listPokemonFoilNames);

/**
 * Nom du manifeste d'une carte → fragment du client. Aucune table : les noms
 * viennent des fragments extraits, et l'ancienne écriture (`HoloFoil_SWHolo_J`,
 * `…_Amplify_J`) s'y ramène comme dans le client
 * (`LegacyJSuffixedCardAssetConversionSanitizer`).
 */
export function foilManifestToShader(
  foil: string,
): PokemonPaperFoilName | null {
  const raw = foil.trim();
  if (!raw) return null;
  const names = listPokemonFoilNames();
  const foilSet = new Set(names);

  let n = raw.replace(/^TPCi\/Cards3D\/(?:HoloFoil|Standard)\//, "");
  n = n.replace(/^Cards\/(?:Foil|Standard)\//, "");
  n = n.replace(/^HoloFoil_/, "").replace(/^Standard_/, "");

  const nLower = n.toLowerCase();
  const nCompact = nLower.replace(/_/g, "");
  if (foilSet.has(raw)) return raw;
  if (foilSet.has(n)) return n;

  for (const name of names) {
    const nameLower = name.toLowerCase();
    if (
      nLower === nameLower ||
      nLower.startsWith(`${nameLower}_`) ||
      nCompact === nameLower ||
      nCompact.startsWith(nameLower)
    ) {
      return name;
    }
  }
  if (/nonfoil/i.test(n)) return "NonFoil";
  return null;
}
