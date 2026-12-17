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
  /** Finishes qui accélèrent dans toutes les versions où ils existent. */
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
    unresolved: [],
    speedFactors: {},
  };
  const found = new Map<string, AttestedTime[]>();
  const shadersDir = path.join(packDir, "shaders");
  mkdirSync(shadersDir, { recursive: true });
  for (const [name, source] of current) {
    const earlier = faulty.includes(name) ? pick(name) : null;
    if (earlier) {
      served.earlier[name] = earlier.version;
      for (const time of times) {
        const factor = replacedSpeedFactor(earlier.source, source, time.name);
        if (factor) found.set(factor, [...(found.get(factor) ?? []), time]);
      }
    } else if (faulty.includes(name)) {
      served.unresolved.push(name);
    }
    const file = path.join(shadersDir, `${name}.frag`);
    const next = earlier?.source ?? source;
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
