/**
 * Seule porte d'entrée vers `process.env` (règle ESLint `no-restricted-properties`).
 *
 * Chaque lecture est paresseuse : la valeur est relue à chaque appel, ce qui
 * laisse les tests modifier `process.env` en cours de route et garde la règle
 * « un jeton absent bloque la source, il ne fait pas planter l'app ».
 *
 * Les noms sont passés en littéral (`readEnv("TRAWL_URL")`) : le test
 * `lib/guards/envExampleGuard.test.ts` les retrouve dans le code et vérifie qu'ils sont tous
 * documentés dans `.env.example`, et réciproquement. Une liste de noms (alias
 * historiques) est lue dans l'ordre, la première valeur renseignée gagne.
 */

type EnvNames = string | readonly string[];

/**
 * Où lire. Par défaut `process.env` ; un test passe un objet simple. Pas
 * `NodeJS.ProcessEnv` : Next y déclare NODE_ENV obligatoire, ce qui forcerait
 * chaque appelant à le simuler.
 */
export type EnvSource = Record<string, string | undefined>;

const ON_VALUES = new Set(["1", "true", "yes", "on"]);
const OFF_VALUES = new Set(["0", "false", "no", "off"]);

function namesOf(names: EnvNames): readonly string[] {
  return typeof names === "string" ? [names] : names;
}

/** Valeur nettoyée de la première variable renseignée, `undefined` si aucune. */
export function readEnv(
  names: EnvNames,
  source: EnvSource = process.env,
): string | undefined {
  for (const name of namesOf(names)) {
    const value = source[name]?.trim();
    if (value) return value;
  }
  return undefined;
}

/** Vrai quand chaque variable nommée est renseignée (jetons d'une source). */
export function hasEnv(
  names: EnvNames,
  source: EnvSource = process.env,
): boolean {
  return namesOf(names).every((name) => Boolean(readEnv(name, source)));
}

/**
 * Interrupteur : 1/true/yes/on → vrai, 0/false/no/off → faux, sinon
 * `fallback` (valeur absente ou illisible).
 */
export function readEnvFlag(
  names: EnvNames,
  fallback: boolean,
  source: EnvSource = process.env,
): boolean {
  for (const name of namesOf(names)) {
    const value = readEnv(name, source)?.toLowerCase();
    if (!value) continue;
    if (ON_VALUES.has(value)) return true;
    if (OFF_VALUES.has(value)) return false;
  }
  return fallback;
}

type NumberOptions = {
  /** Plus petite valeur acceptée (défaut 1 : strictement positive). */
  min?: number;
  /** Tronque à l'entier (défaut vrai). */
  integer?: boolean;
  source?: EnvSource;
};

function parseNumber(
  value: string | undefined,
  { min = 1, integer = true }: Omit<NumberOptions, "source">,
): number | null {
  if (value === undefined) return null;
  const parsed = integer ? Number.parseInt(value, 10) : Number(value);
  return Number.isFinite(parsed) && parsed >= min ? parsed : null;
}

/** Nombre lu de la première variable valide, `null` si aucune. */
export function readEnvNumberOrNull(
  names: EnvNames,
  options: NumberOptions = {},
): number | null {
  for (const name of namesOf(names)) {
    const parsed = parseNumber(readEnv(name, options.source), options);
    if (parsed !== null) return parsed;
  }
  return null;
}

/** Nombre lu de la première variable valide, `fallback` sinon. */
export function readEnvNumber(
  names: EnvNames,
  fallback: number,
  options: NumberOptions = {},
): number {
  return readEnvNumberOrNull(names, options) ?? fallback;
}

/** Vrai en production (`next build`/`next start`, conteneurs). */
export function isProductionRuntime(): boolean {
  return process.env.NODE_ENV === "production";
}

/** Vrai sous Vitest : coupe les effets de bord persistants en test. */
export function isTestRuntime(): boolean {
  return Boolean(process.env.VITEST);
}
