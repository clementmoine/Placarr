import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

/**
 * `.env.example` est la documentation des variables : chaque nom lu par le
 * code y figure (renseigné ou commenté), et il ne documente rien que le code
 * ne lit plus. Le code lit ses variables par `@/lib/env` avec un nom en
 * littéral (ou dans une constante `…_ENV`) ; les sources les déclarent dans
 * `info.auth.env` ; les scripts
 * (`scripts/`, `prisma/`) gardent `process.env`.
 */

const ENV_NAME = /^[A-Z][A-Z0-9_]*$/;
const READER_CALL =
  /\b(?:readEnv|hasEnv|readEnvFlag|readEnvNumber|readEnvNumberOrNull)\(\s*(\[[^\]]*\]|"[^"]*")/g;
const AUTH_ENV = /\bauth:\s*\{[^}]*\benv:\s*\[([^\]]*)\]/g;
/** Dossier de cache surchargeable : `packCacheDir("pack", "NOM_DU_DOSSIER")`. */
const PACK_CACHE_ENV = /\bpackCacheDir\(\s*"[^"]*"\s*,\s*("[^"]*")/g;
/** Nom gardé dans une constante (`FOO_API_KEY_ENV = "…"`, `FOO_ENV_NAMES = […]`). */
const ENV_CONSTANT = /\b[A-Z0-9_]*ENV(?:_NAMES)?\s*=\s*(\[[^\]]*\]|"[^"]*")/g;
const PROCESS_ENV = /process\.env(?:\.([A-Z][A-Z0-9_]*)|\[\s*"([^"]+)"\s*\])/g;
const STRING_LITERAL = /"([^"]+)"/g;

/** Variables du système ou de l'outillage, jamais à documenter. */
const RUNTIME_PROVIDED = new Set([
  "NODE_ENV",
  "VITEST",
  "HOME",
  "CI",
  // Posée par Next selon le runtime qui exécute le code (nodejs / edge).
  "NEXT_RUNTIME",
]);

function trackedSources({ tests }: { tests: boolean }): string[] {
  return execSync("git ls-files -z -- src scripts prisma", {
    encoding: "utf8",
  })
    .split("\0")
    .filter((file) => /\.(ts|tsx|mjs|js)$/.test(file))
    .filter((file) => tests || !/\.test\.tsx?$/.test(file))
    .filter((file) => !file.startsWith("src/generated/"));
}

function literalsIn(fragment: string): string[] {
  return [...fragment.matchAll(STRING_LITERAL)].map((match) => match[1]);
}

function namesReadByCode(tests: boolean): Map<string, string> {
  const names = new Map<string, string>();
  const add = (name: string | undefined, file: string) => {
    if (!name || !ENV_NAME.test(name) || RUNTIME_PROVIDED.has(name)) return;
    if (!names.has(name)) names.set(name, file);
  };
  for (const file of trackedSources({ tests })) {
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(READER_CALL)) {
      for (const name of literalsIn(match[1])) add(name, file);
    }
    for (const pattern of [AUTH_ENV, PACK_CACHE_ENV, ENV_CONSTANT]) {
      for (const match of source.matchAll(pattern)) {
        for (const name of literalsIn(match[1])) add(name, file);
      }
    }
    for (const match of source.matchAll(PROCESS_ENV)) {
      add(match[1] ?? match[2], file);
    }
  }
  return names;
}

function namesDocumented(): Set<string> {
  const names = new Set<string>();
  for (const line of readFileSync(".env.example", "utf8").split("\n")) {
    const match = /^#?\s*([A-Z][A-Z0-9_]*)=/.exec(line);
    if (match) names.add(match[1]);
  }
  return names;
}

describe("envExampleGuard", () => {
  // Une variable des seuls tests (enregistrement des fixtures) se documente
  // aussi, mais n'oblige pas le code applicatif à la lire.
  const read = namesReadByCode(false);
  const readWithTests = namesReadByCode(true);
  const documented = namesDocumented();

  it("documente dans .env.example chaque variable lue par le code", () => {
    const missing = [...read]
      .filter(([name]) => !documented.has(name))
      .map(([name, file]) => `${name} (${file})`)
      .sort();
    expect(missing).toEqual([]);
  });

  it("ne documente pas de variable que le code ne lit plus", () => {
    const stale = [...documented]
      .filter((name) => !readWithTests.has(name))
      .sort();
    expect(stale).toEqual([]);
  });
});
