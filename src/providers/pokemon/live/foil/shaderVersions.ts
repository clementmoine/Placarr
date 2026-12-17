/**
 * Fragments Live, version par version du client.
 *
 * Chaque Extract garde les fragments de la version courante dans
 * `foil/shader-versions/<version>/` (le CDN retire vite les anciennes), puis
 * compose `foil/shaders/`, ce que le rendu sert : la version courante, sauf
 * pour un fragment qui multiplie deux temps. Sa vitesse croît alors sans fin ;
 * il cède la place à celui de la version la plus récente qui n'a pas ce défaut.
 * Constaté dans la 1.45.1, qui a remplacé un facteur de vitesse par un temps
 * cumulé en laissant `_Time.y` à côté.
 *
 * Un fragment fautif dans toutes ses versions garde la sienne, où le temps de
 * trop devient une durée fixe. Cette durée est déduite, pas lue : c'est la
 * médiane de celles qui égalent les coefficients d'avant et d'après, dans les
 * fragments dont les deux versions existent.
 *
 * Rien n'est nommé ici, ni finish, ni version, ni uniforme : le défaut se lit
 * dans le fragment, les temps dans `scene.json`, les versions sur le CDN. Une
 * version corrigée du client est donc servie dès son Extract.
 */

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

import type { FoilAttested, FoilTimeLaw } from "@/core/render/foil/scene";
import { httpGet } from "@/lib/http/httpClient";
import { createLog } from "@/lib/log";
import { extractShaderFragsFromBytes } from "@/lib/unity/shader";
import { bundleUrl, DEFAULT_UA } from "@/providers/pokemon/live/cdn";
import { fetchContentBase } from "@/providers/pokemon/live/gameSettings";

import { resolveLiveFoilName } from "./liveShaderName";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

export const SHADER_VERSIONS_DIR = "shader-versions";

/** Fragments d'une version, par finish. */
export type ShaderKit = Map<string, string>;
/** Un global de temps du client et sa loi, avec sa preuve. */
export type AttestedTime = { name: string; law: FoilTimeLaw; source: string };

const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)$/;
/** Correctifs essayés par version mineure, et mineures d'affilée sans bundle. */
const PROBED_PATCHES = 5;
const MISSING_MINORS = 2;

/** `…/Content/Android/1.45.1/` → `1.45.1`. */
export function clientVersionOf(
  contentBase: string | null | undefined,
): string | null {
  return /\/(\d+\.\d+\.\d+)\/?$/.exec(contentBase ?? "")?.[1] ?? null;
}

function newestFirst(a: string, b: string): number {
  return b.localeCompare(a, "en", { numeric: true });
}

function timeProduct(factor: string): RegExp {
  return new RegExp(
    `\\b_Time\\.\\w+ \\* ${factor}\\b|\\b${factor} \\* _Time\\.\\w+`,
  );
}

/** Vrai quand le fragment multiplie `_Time` par un global qui est un temps. */
export function multipliesTwoTimes(
  source: string,
  times: readonly string[],
): boolean {
  return times.some((name) => timeProduct(name).test(source));
}

/** Variable → vrai si sa dernière affectation, à cette ligne, porte un temps. */
function* timedLines(
  source: string,
  times: readonly string[],
): Generator<{ line: string; timed: ReadonlySet<string> }> {
  const time = new RegExp(`\\b_Time\\.|\\b(?:${times.join("|") || "$^"})\\b`);
  const timed = new Set<string>();
  for (const line of source.split("\n")) {
    yield { line, timed };
    const assigned = /^\s*(\w+)(?:\.\w+)? = (.*);/.exec(line);
    if (!assigned) continue;
    // Seul un produit direct compte : plus loin, le temps n'est qu'un terme.
    const [, name, value] = assigned;
    if (time.test(value!) && !/[+(]/.test(value!)) timed.add(name!);
    else timed.delete(name!);
  }
}

/** Remplace par `seconds` tout temps qui en multiplie déjà un autre. */
function replaceSecondTime(
  source: string,
  times: readonly string[],
  seconds: string,
): string {
  const lines: string[] = [];
  for (const { line, timed } of timedLines(source, times)) {
    let next = line;
    for (const name of times) {
      next = next.replace(timeProduct(name), (product) =>
        product.replace(new RegExp(`\\b${name}\\b`), seconds),
      );
    }
    next = next.replace(
      /\b(\w+)((?:\.\w+)? \* )_Time\.\w+/g,
      (product, name: string, between: string) =>
        timed.has(name) ? `${name}${between}${seconds}` : product,
    );
    lines.push(next);
  }
  return lines.join("\n");
}

/** Vrai quand la vitesse du fragment croît avec le temps, même indirectement. */
export function acceleratesOverTime(
  source: string,
  times: readonly string[],
): boolean {
  return replaceSecondTime(source, times, "1.0") !== source;
}

/** Plus grand coefficient qu'un fragment donne au produit de `_Time` et `factor`. */
function largestTimeCoefficient(source: string, factor: string): number {
  const product = timeProduct(factor);
  let name: string | null = null;
  let largest = 0;
  for (const line of source.split("\n")) {
    if (name) {
      const scaled = new RegExp(
        `\\b${name}(?:\\.\\w+)?\\)? \\* (?:vec\\d\\(([^)]*)\\)|(-?[\\d.]+(?:e-?\\d+)?))`,
        "g",
      );
      for (const [, list, single] of line.matchAll(scaled)) {
        for (const text of (list ?? single ?? "").split(",")) {
          const value = Math.abs(Number(text));
          if (Number.isFinite(value)) largest = Math.max(largest, value);
        }
      }
    }
    const assigned = /^\s*(\w+)(?:\.\w+)? = /.exec(line)?.[1];
    if (product.test(line)) name = assigned ?? null;
    else if (assigned === name) name = null;
  }
  return largest;
}

/**
 * Durée, en secondes, à laquelle la version fautive d'un fragment défile comme
 * la version saine : le rapport de leurs coefficients. `null` : illisible.
 */
export function equivalentSeconds(
  before: string,
  after: string,
  time: string,
): number | null {
  const factor = replacedSpeedFactor(before, after, time);
  if (!factor) return null;
  const from = largestTimeCoefficient(before, factor);
  const to = largestTimeCoefficient(after, time);
  return from > 0 && to > 0 ? from / to : null;
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1
    ? sorted[middle]!
    : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

function numericUniforms(source: string): Set<string> {
  return new Set(
    [...source.matchAll(/\buniform\s+(?:\w+\s+)?float\s+(\w+)/g)].map(
      (match) => match[1]!,
    ),
  );
}

/**
 * Le facteur de vitesse que `time` a remplacé d'une version à l'autre : le seul
 * flottant que `before` multiplie par `_Time` et que `after` ne lit plus.
 */
export function replacedSpeedFactor(
  before: string,
  after: string,
  time: string,
): string | null {
  const kept = numericUniforms(after);
  if (!kept.has(time) || numericUniforms(before).has(time)) return null;
  const gone = [...numericUniforms(before)].filter(
    (name) => !kept.has(name) && timeProduct(name).test(before),
  );
  return gone.length === 1 ? gone[0]! : null;
}

export function kitFromBundle(bytes: Uint8Array): ShaderKit {
  return new Map(
    extractShaderFragsFromBytes(bytes, {
      resolveName: resolveLiveFoilName,
    }).map(({ foil, frag }) => [foil, frag]),
  );
}

function versionDir(packDir: string, version: string): string {
  return path.join(packDir, SHADER_VERSIONS_DIR, version);
}

export function readShaderKit(packDir: string, version: string): ShaderKit {
  const dir = versionDir(packDir, version);
  if (!existsSync(dir)) return new Map();
  return new Map(
    readdirSync(dir)
      .filter((file) => file.endsWith(".frag"))
      .map((file) => [
        path.parse(file).name,
        readFileSync(path.join(dir, file), "utf8"),
      ]),
  );
}

export function keepShaderKit(
  packDir: string,
  version: string,
  kit: ShaderKit,
): void {
  const dir = versionDir(packDir, version);
  mkdirSync(dir, { recursive: true });
  for (const [name, source] of kit) {
    writeFileSync(path.join(dir, `${name}.frag`), source, "utf8");
  }
}

/** Versions gardées sur disque, plus anciennes que `version`, récentes d'abord. */
export function keptVersionsBefore(packDir: string, version: string): string[] {
  const root = path.join(packDir, SHADER_VERSIONS_DIR);
  if (!existsSync(root)) return [];
  return readdirSync(root)
    .filter((name) => VERSION_PATTERN.test(name))
    .filter((name) => newestFirst(version, name) < 0)
    .sort(newestFirst);
}

/** Fragments d'une version encore servie par le CDN ; `null` sinon. */
async function downloadShaderKit(version: string): Promise<ShaderKit | null> {
  const { contentBase, source } = await fetchContentBase({ version });
  // Chaque version publiée a ses réglages ; sans eux, elle n'existe pas.
  if (source !== "game-settings") return null;
  const res = await httpGet<ArrayBuffer>(
    bundleUrl("shadersbundle", { contentBase }),
    {
      headers: { "User-Agent": DEFAULT_UA },
      responseType: "arraybuffer",
      timeout: 60_000,
      validateStatus: () => true,
    },
  );
  if (res.status !== 200) return null;
  return kitFromBundle(new Uint8Array(res.data));
}

/**
 * Remonte les versions du CDN avant `version`, de la plus récente à la plus
 * ancienne, jusqu'à ce que `enough` soit satisfait.
 */
export async function keepEarlierKits(opts: {
  packDir: string;
  version: string;
  enough: () => boolean;
  download?: (version: string) => Promise<ShaderKit | null>;
}): Promise<void> {
  const match = VERSION_PATTERN.exec(opts.version);
  if (!match) return;
  const download = opts.download ?? downloadShaderKit;
  const major = match[1]!;
  let patch = Number(match[3]) - 1;
  let missing = 0;
  for (
    let minor = Number(match[2]);
    minor >= 0 && missing < MISSING_MINORS && !opts.enough();
    minor--, patch = PROBED_PATCHES
  ) {
    let found = false;
    for (; patch >= 0 && !opts.enough(); patch--) {
      const version = `${major}.${minor}.${patch}`;
      if (existsSync(versionDir(opts.packDir, version))) {
        found = true;
        continue;
      }
      const kit = await download(version);
      if (!kit?.size) continue;
      keepShaderKit(opts.packDir, version, kit);
      rawLog.info(`  fragments ${version} gardés → ${kit.size}`);
      found = true;
    }
    missing = found ? 0 : missing + 1;
  }
}

export type ServedShaders = {
  /** Finish → version servie, quand ce n'est pas la version courante. */
  earlier: Record<string, string>;
  /** Finishes sans version saine, ramenés à une vitesse fixe par `seconds`. */
  steadied: string[];
  /** Durée déduite des fragments dont les deux versions existent. */
  seconds: number | null;
  /** Finishes qui accélèrent encore, faute d'une durée à leur appliquer. */
  unresolved: string[];
  /**
   * Facteurs de vitesse que les fragments servis lisent encore. Le client les a
   * remplacés par un temps cumulé à une vitesse ; c'est cette vitesse.
   */
  speedFactors: Record<string, FoilAttested<number>>;
};

/**
 * Compose `shaders/` à partir des versions gardées (voir l'en-tête). `null` :
 * aucun fragment gardé, rien n'est changé.
 */
export async function serveConstantSpeedShaders(opts: {
  packDir: string;
  version: string;
  times: readonly AttestedTime[];
  download?: (version: string) => Promise<ShaderKit | null>;
}): Promise<ServedShaders | null> {
  const { packDir, times } = opts;
  const names = times.map(({ name }) => name);
  // Une version du client qui n'a pas réédité ses shaders n'est pas
  // retéléchargée : les siens sont ceux de la dernière version gardée.
  const version = existsSync(versionDir(packDir, opts.version))
    ? opts.version
    : keptVersionsBefore(packDir, opts.version)[0];
  if (!version) return null;
  const current = readShaderKit(packDir, version);
  const faulty = [...current]
    .filter(([, source]) => multipliesTwoTimes(source, names))
    .map(([name]) => name)
    .sort();

  const pick = (name: string) => {
    for (const candidate of keptVersionsBefore(packDir, version)) {
      const source = readShaderKit(packDir, candidate).get(name);
      if (source && !multipliesTwoTimes(source, names)) {
        return { version: candidate, source };
      }
    }
    return null;
  };
  if (faulty.length > 0) {
    await keepEarlierKits({
      packDir,
      version,
      // Une version gardée suffit : un finish qu'elle n'a pas est plus récent.
      enough: () => faulty.some((name) => pick(name) !== null),
      download: opts.download,
    });
  }

  const served: ServedShaders = {
    earlier: {},
    steadied: [],
    seconds: null,
    unresolved: [],
    speedFactors: {},
  };
  const found = new Map<string, AttestedTime[]>();
  const shadersDir = path.join(packDir, "shaders");
  mkdirSync(shadersDir, { recursive: true });
  served.seconds = median(
    faulty.flatMap((name) => {
      const before = pick(name)?.source;
      const after = current.get(name)!;
      if (!before || acceleratesOverTime(before, names)) return [];
      return names.flatMap(
        (time) => equivalentSeconds(before, after, time) ?? [],
      );
    }),
  );
  for (const [name, source] of current) {
    const earlier = faulty.includes(name) ? pick(name) : null;
    if (earlier) {
      served.earlier[name] = earlier.version;
      for (const time of times) {
        const factor = replacedSpeedFactor(earlier.source, source, time.name);
        if (factor) found.set(factor, [...(found.get(factor) ?? []), time]);
      }
    }
    const file = path.join(shadersDir, `${name}.frag`);
    let next = earlier?.source ?? source;
    if (acceleratesOverTime(next, names)) {
      if (served.seconds === null) {
        served.unresolved.push(name);
      } else {
        next = replaceSecondTime(next, names, served.seconds.toFixed(3));
        served.steadied.push(name);
      }
    }
    if (!existsSync(file) || readFileSync(file, "utf8") !== next) {
      writeFileSync(file, next, "utf8");
    }
  }
  for (const [factor, replacements] of found) {
    const [time] = replacements;
    // Deux temps pour un même facteur : on ne choisit pas.
    if (!time || replacements.some(({ name }) => name !== time.name)) continue;
    served.speedFactors[factor] = {
      value: time.law.speed,
      source: `${time.source} : vitesse de ${time.name}, qui remplace ce facteur dans ${replacements.length} fragments de la ${version}`,
    };
  }
  return served;
}
