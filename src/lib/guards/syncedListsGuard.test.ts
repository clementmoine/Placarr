/**
 * Toute liste de `data/<pack>/sources/` lue par un provider doit pouvoir se
 * refaire : soit elle est versionnée dans `curated/sources/`, soit un module
 * chargé par l'`extract.ts` du pack l'écrit. Une liste que rien n'écrit ne
 * survit pas à la perte de `data/`.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const SRC = path.join(process.cwd(), "src");
const PROVIDERS = path.join(SRC, "providers");

/**
 * Listes sans étape qui les refasse, en attente d'une décision du
 * propriétaire (docs/backlog/2026-12-27-audit-data-rejouable.md, classe D).
 * Leur absence dégrade le catalogue sans arrêter la Sync. Ne rien ajouter ici
 * pour faire passer la garde : écrire l'étape.
 */
const AWAITING_DECISION: Record<string, readonly string[]> = {
  "dragonball/dbsjcc": ["press-packshots.json"],
  "naruto/narutocardgame": ["bandai-welcome-gallery.json"],
  "naruto/narutodatacarddass": ["ebay.json", "fril.json", "mercari.json"],
  "naruto/narutoranks": [
    "european-ns-checklist.json",
    "french-titles.json",
    "language-specific-cards.json",
  ],
  "naruto/narutoultra": ["laststicker-checklist.json"],
  pokemon: ["mcdn-gallery.json"],
};

const LIST_NAME = /"(\w[\w.-]*\.(?:json|tsv|csv))"/g;
const PATH_HELPER = /(?:SourcePath|SyncedSource\w*|SourcesDir|syncedList)\b/;
/** Appel qui écrit un fichier, ou qui déclare une liste refaite par la Sync. */
const WRITE_CALL = String.raw`(?:\bwrite\w*(?:<[^>()]*>)?\(|\bsyncedList\b|\b(?:outPath|file):)`;

const text = new Map<string, string>();
function read(file: string): string {
  let body = text.get(file);
  if (body == null) {
    body = readFileSync(file, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    text.set(file, body);
  }
  return body;
}

function resolveImport(from: string, spec: string): string | null {
  const base = spec.startsWith("@/")
    ? path.join(SRC, spec.slice(2))
    : spec.startsWith(".")
      ? path.resolve(path.dirname(from), spec)
      : null;
  if (!base) return null;
  return (
    [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")].find((file) =>
      existsSync(file),
    ) ?? null
  );
}

/** Modules de providers atteints depuis `entry`, imports dynamiques compris. */
function reachable(entry: string): Set<string> {
  const seen = new Set<string>();
  const queue = [entry];
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    for (const match of read(file).matchAll(
      /(?:from\s*|import\s*\(\s*|import\s+)"([^"]+)"/g,
    )) {
      const next = resolveImport(file, match[1]!);
      if (next?.startsWith(PROVIDERS)) queue.push(next);
    }
  }
  return seen;
}

/** Noms de listes qu'un module passe à un helper de `sources/`. */
function listNames(file: string): string[] {
  const body = read(file);
  if (!PATH_HELPER.test(body)) return [];
  return [...body.matchAll(LIST_NAME)].flatMap((match) =>
    // `sources/` passe toujours par un helper : un chemin assemblé est ailleurs.
    /path\.join\([^;]*$/.test(body.slice(0, match.index).slice(-160))
      ? []
      : [match[1]!],
  );
}

/** Valeur qui n'est que le chemin de la liste : `chemin()`, `packPath(NOM)`… */
const pathTo = (carriers: string) =>
  String.raw`(?:[\w.?]+ \?\?\s*)?(?:(?:\w*Path|path\.join)\([^;)]{0,80}?)?${carriers}`;

/**
 * Le nom suivi jusqu'à une écriture : constante qui le porte, fonction qui
 * rend son chemin, variable ou paramètre qui reçoit ce chemin.
 */
function isWritten(name: string, modules: readonly string[]): boolean {
  const shared = new Set([`"${name}"`]);
  const local = new Map(modules.map((file) => [file, new Set<string>()]));
  for (let grown = true; grown;) {
    grown = false;
    for (const file of modules) {
      const body = read(file);
      const mine = local.get(file)!;
      const carriers = [...shared, ...mine].filter((c) => body.includes(c));
      if (!carriers.length) continue;
      const any = String.raw`(?<![\w.])(?:${carriers.join("|")})(?!\w)`;
      if (new RegExp(`${WRITE_CALL}[^;]{0,200}?${any}`).test(body)) return true;
      const value = pathTo(any);
      const declarations: Array<[string, Set<string>]> = [
        [
          String.raw`export const (\w+)(?:: [^=]+)? =\s*(?:\(\) =>\s*)?${value}`,
          shared,
        ],
        [
          String.raw`export function (\w+)\([^)]*\)[^{]*\{[^}]{0,200}?return ${value}`,
          shared,
        ],
        [
          String.raw`(?:const|let) (\w+)(?:: [^=]+)? =\s*(?:\(\) =>\s*)?${value}`,
          mine,
        ],
        [
          String.raw`function (\w+)\([^)]*\)[^{]*\{[^}]{0,200}?return ${value}`,
          mine,
        ],
        [String.raw`(\w+) = ${any}(?:\(\))?,?\s*[)\n]`, mine],
      ];
      for (const [pattern, into] of declarations) {
        for (const [, found] of body.matchAll(new RegExp(pattern, "g"))) {
          if (into.has(found!)) continue;
          into.add(found!);
          grown = true;
        }
      }
    }
  }
  return false;
}

type Pack = { root: string; entries: string[] };

/** Dossier de chaque pack et modules par lesquels la Sync y entre. */
function packs(): Pack[] {
  const extracts = readdirSync(PROVIDERS, { recursive: true, encoding: "utf8" })
    .filter((file) => path.basename(file) === "extract.ts")
    .map((entry) => ({ root: path.dirname(entry), entries: [entry] }));
  return [
    ...extracts,
    {
      root: "pokemon",
      entries: ["pokemon/tcgdex/catalog.ts", "pokemon/live/extract/index.ts"],
    },
  ].sort((a, b) => a.root.localeCompare(b.root));
}

function unwrittenLists({ root, entries }: Pack): string[] {
  const dir = path.join(PROVIDERS, root);
  const modules = [
    ...new Set(
      entries.flatMap((entry) => [...reachable(path.join(PROVIDERS, entry))]),
    ),
  ].filter((file) => file.startsWith(dir + path.sep));
  const curatedDir = path.join(dir, "curated", "sources");
  const versioned = existsSync(curatedDir) ? readdirSync(curatedDir) : [];
  // Une graine versionnée nomme les listes que son étape reconstruit.
  const seeds = versioned
    .filter((file) => file.endsWith("-seed.json"))
    .map((file) => readFileSync(path.join(curatedDir, file), "utf8"))
    .join("\n");
  return [...new Set(modules.flatMap(listNames))]
    .filter(
      (name) =>
        !versioned.includes(name) &&
        !modules.some((file) => read(file).includes(`logsDir(), "${name}"`)) &&
        !seeds.includes(`"${name}"`) &&
        !isWritten(name, modules),
    )
    .sort();
}

describe("listes de data/<pack>/sources", () => {
  it.each(packs())(
    "$root : chaque liste lue a une étape qui l'écrit",
    (pack) => {
      expect(unwrittenLists(pack)).toEqual(AWAITING_DECISION[pack.root] ?? []);
    },
  );
});
