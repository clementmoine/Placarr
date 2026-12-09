import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { PROVIDER_MODULES } from "./registry";

/** Short aliases still quoted outside provider modules (e.g. tests, legacy strings). */
const PROVIDER_ALIAS_TERMS = ["bgg", "boardgamegeek"] as const;

const PROVIDER_TERMS = [
  ...new Set([
    ...PROVIDER_MODULES.map((module) => module.info.id),
    ...PROVIDER_ALIAS_TERMS,
  ]),
].sort();

type ProviderTerm = (typeof PROVIDER_TERMS)[number];
type ProviderLiteralInventory = Record<
  string,
  Partial<Record<ProviderTerm, number>>
>;

/** Empty = zero quoted provider ids outside `src/providers/` (+ tests). */
const ALLOWED_PROVIDER_LITERALS: ProviderLiteralInventory = {
  /*
    Faux positif assumé. Les slugs de **printKey** (`dbscg`, `dbsfw`,
    `onepiece`, …) s'écrivent comme l'id du provider correspondant. Ce ne
    sont pas des références à un provider : la table `printGame` vit sur
    `tcgcards/sites.ts` (+ Bandai set dans `cardsFrPrintRef`, + extras Naruto
    dans ingest) exprès, pour que `core/` n'ait jamais à nommer un TCG.

    À ne pas confondre avec ce que le garde des imports frères interdit, lui,
    pour de bon — voir `providers/shared/sharedBlindness.test.ts`.
  */
  "src/providers/shared/sealedProducts/ingest.ts": {
    dbsjcc: 1,
  },
  "src/providers/shared/tcgcards/cardsFrPrintRef.ts": {
    dbscg: 1,
    dbsfw: 1,
    onepiece: 1,
    mtg: 1,
    yugioh: 1,
  },
  "src/providers/shared/sealedProducts/rebuildFromStaging.ts": { onepiece: 2 },
  /*
    Vague TCG locale (ADR-014) : l'id de **pack** catalogue / effets /
    staging dbscards est volontairement le même slug que le provider
    `createLocalTcgLine` (un dossier data = une ligne = un module). Ce n'est
    pas du câblage core→provider — c'est le registre des packs et le lien
    site→pack. Renommer les packs casserait `data/<pack>/`.
  */
  "src/lib/admin/cataloguePacks.ts": {
    mtg: 9,
    onepiece: 8,
    yugioh: 8,
  },
  /*
    Extract targets = pack ids pour OPTCG / YGO / MTG (même collision
    pack/provider que cataloguePacks). Un `case` par ligne.
  */
  "src/lib/admin/catalogueExtractRunner.ts": {
    mtg: 1,
    onepiece: 1,
    yugioh: 1,
  },
  "src/effects/mtg/index.ts": { mtg: 1 },
  "src/effects/onepiece/index.ts": { onepiece: 1 },
  "src/effects/yugioh/index.ts": { yugioh: 1 },
  // Pack id = provider id (même collision OPTCG).
  "src/providers/shared/sealedProducts/langCoverage.ts": { onepiece: 1 },
  /*
    TCG Cards site table — `packId` / `printGame` are data-pack / printKey
    slugs, identical to the provider id for MTG / OPTCG / YGO / Lorcana /
    Pokémon (same collision as cataloguePacks).
  */
  "src/providers/shared/tcgcards/sites.ts": {
    dbscg: 1,
    dbsfw: 1,
    mtg: 2,
    onepiece: 2,
    yugioh: 2,
  },
  /*
    List dump paths / face install — foilPackDataDir("yugioh"|"mtg"|"onepiece")
    is the catalogue pack slug (same collision as sites.ts).
  */
  "src/providers/shared/tcgcards/scrapeList.ts": {
    mtg: 1,
    onepiece: 1,
    yugioh: 1,
  },
};

/**
 * Same idea for provider ids used as **unquoted object keys** (`philibert: …`).
 * The quoted-literal sweep above cannot see those, which is how two tables of
 * provider knowledge survived in core (the queue knobs, closed 2026-07-25, and
 * the entries below). Shrink this to `{}`.
 */
const ALLOWED_PROVIDER_KEYS: ProviderLiteralInventory = {
  // `GameLookupInputs` still names two marketplace buckets, and picks a title
  // from them in provider-preference order — tracked in docs/backlog.md.
  "src/core/identify/gameLookup.ts": { ebay: 2, freakxy: 1 },
  "src/core/identify/lookup/lookups.ts": { ebay: 1, freakxy: 1 },
  // Alias map pack extract target → CataloguePackId (même collision pack/provider).
  "src/lib/admin/cataloguePacks.ts": {
    mtg: 1,
    onepiece: 1,
    yugioh: 1,
    leclercsw15: 1,
    leclercsw16: 1,
    leclercsw18: 1,
    leclercsw19: 1,
    leclercmarvel20: 1,
    leclercmarvel21: 1,
    leclercmarvel22: 1,
    leclercmarvel23: 1,
    leclercmarvel24: 1,
    leclercdisney25: 1,
    leclercdisney26: 1,
  },
};

/**
 * Troisième angle mort : un id de provider **membre d'une alternance de regex**
 * (`/(ebay|amazon|fnac)/`). Ni la passe des littéraux entre guillemets ni celle
 * des clés d'objet ne le voient — c'est ainsi qu'une liste d'enseignes et de
 * sources a survécu dans `cleanSearchQuery` (retirée le 2026-12-03 : les noms
 * viennent du registre). Liste vide = plancher.
 */
const ALLOWED_PROVIDER_REGEX_ALTERNATIVES: ProviderLiteralInventory = {
  // Faux positif : « steam » y est un mot de plateforme PC (`pc|windows|steam`)
  // pour choisir le visuel de boîte, pas une référence au provider Steam.
  "src/app/shelves/[shelfId]/[itemId]/_parts/itemDetailFacts.tsx": { steam: 1 },
};

const SHARED_PROVIDER_DIR = path.join("src", "providers", "shared");

const SOURCE_ROOTS = ["src", "scripts"];
const SOURCE_EXTENSIONS = new Set([".cjs", ".js", ".ts", ".tsx"]);

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function listSourceFiles(dir: string, files: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const absolutePath = path.join(dir, entry.name);
    const relativePath = path.relative(process.cwd(), absolutePath);

    if (entry.isDirectory()) {
      /*
        `src/providers/shared/` est balayé comme le reste : c'est de
        l'infrastructure, pas un provider. La distinction manquait, et c'est par
        cet angle mort que du code partagé s'est mis à importer un provider
        nommément et à brancher sur des ids de pack — ce que ce garde existe
        précisément pour interdire ailleurs.
      */
      if (relativePath === "src/providers") {
        listSourceFiles(path.join(absolutePath, "shared"), files);
        continue;
      }
      if (
        relativePath.startsWith("src/providers/") &&
        !relativePath.startsWith(SHARED_PROVIDER_DIR)
      ) {
        continue;
      }
      listSourceFiles(absolutePath, files);
      continue;
    }

    if (!SOURCE_EXTENSIONS.has(path.extname(entry.name))) continue;
    if (/\.(test|spec)\.[tj]sx?$/.test(entry.name)) continue;
    if (entry.name.endsWith(".d.ts")) continue;

    files.push(absolutePath);
  }

  return files;
}

function inventoryProviderLiterals(): ProviderLiteralInventory {
  const inventory: ProviderLiteralInventory = {};
  const sourceFiles = SOURCE_ROOTS.flatMap((sourceRoot) =>
    listSourceFiles(path.join(process.cwd(), sourceRoot)),
  );

  for (const absolutePath of sourceFiles) {
    const text = fs.readFileSync(absolutePath, "utf8");
    const relativePath = path.relative(process.cwd(), absolutePath);
    const fileHits: Partial<Record<ProviderTerm, number>> = {};

    for (const term of PROVIDER_TERMS) {
      const quotedLiteral = new RegExp(
        `(["'\`])${escapeRegExp(term)}\\1`,
        "gi",
      );
      const matches = text.match(quotedLiteral);
      if (matches?.length) {
        fileHits[term] = matches.length;
      }
    }

    if (Object.keys(fileHits).length > 0) {
      inventory[relativePath] = fileHits;
    }
  }

  return Object.fromEntries(
    Object.entries(inventory).sort(([a], [b]) => a.localeCompare(b)),
  );
}

function inventoryProviderKeys(): ProviderLiteralInventory {
  const inventory: ProviderLiteralInventory = {};
  const sourceFiles = SOURCE_ROOTS.flatMap((sourceRoot) =>
    listSourceFiles(path.join(process.cwd(), sourceRoot)),
  );

  for (const absolutePath of sourceFiles) {
    const text = fs.readFileSync(absolutePath, "utf8");
    const relativePath = path.relative(process.cwd(), absolutePath);
    const fileHits: Partial<Record<ProviderTerm, number>> = {};

    for (const term of PROVIDER_TERMS) {
      // `foo:` in *key position* only — at the start of a line (optionally
      // after `{` or `,`), so prose like "pnpm foo:build" and property reads
      // are not counted. `?:` covers optional members.
      const objectKey = new RegExp(
        `(?:^|[{,])\\s*${escapeRegExp(term)}\\s*\\??\\s*:`,
        "gm",
      );
      const matches = text.match(objectKey);
      if (matches?.length) {
        fileHits[term] = matches.length;
      }
    }

    if (Object.keys(fileHits).length > 0) {
      inventory[relativePath] = fileHits;
    }
  }

  return Object.fromEntries(
    Object.entries(inventory).sort(([a], [b]) => a.localeCompare(b)),
  );
}

function inventoryProviderRegexAlternatives(): ProviderLiteralInventory {
  const inventory: ProviderLiteralInventory = {};
  const sourceFiles = SOURCE_ROOTS.flatMap((sourceRoot) =>
    listSourceFiles(path.join(process.cwd(), sourceRoot)),
  );

  for (const absolutePath of sourceFiles) {
    const text = fs.readFileSync(absolutePath, "utf8");
    const relativePath = path.relative(process.cwd(), absolutePath);
    const fileHits: Partial<Record<ProviderTerm, number>> = {};

    for (const term of PROVIDER_TERMS) {
      // `(term|` · `|term|` · `|term)` — alternative nue d'un groupe de regex
      // (`(?:` compris), au moins un voisin `|`. Sensible à la casse : les ids
      // sont en minuscules dans une regex, alors qu'une parenthèse de prose
      // « (ScreenScraper) » ou un appel `push(tcgdex)` n'ont pas de `|`.
      const id = escapeRegExp(term);
      const alternative = new RegExp(
        `(?:\\((?:\\?:)?|\\|)${id}(?=\\|)|\\|${id}(?=\\))`,
        "g",
      );
      const matches = text.match(alternative);
      if (matches?.length) {
        fileHits[term] = matches.length;
      }
    }

    if (Object.keys(fileHits).length > 0) {
      inventory[relativePath] = fileHits;
    }
  }

  return Object.fromEntries(
    Object.entries(inventory).sort(([a], [b]) => a.localeCompare(b)),
  );
}

function diffInventory(
  actual: ProviderLiteralInventory,
  allowed: ProviderLiteralInventory,
): string[] {
  const files = Array.from(
    new Set([...Object.keys(actual), ...Object.keys(allowed)]),
  ).sort();
  const differences: string[] = [];

  for (const file of files) {
    const terms = Array.from(
      new Set([
        ...Object.keys(actual[file] ?? {}),
        ...Object.keys(allowed[file] ?? {}),
      ]),
    ).sort() as ProviderTerm[];

    for (const term of terms) {
      const actualCount = actual[file]?.[term] ?? 0;
      const allowedCount = allowed[file]?.[term] ?? 0;
      if (actualCount !== allowedCount) {
        differences.push(
          `${file} ${term}: expected ${allowedCount}, got ${actualCount}`,
        );
      }
    }
  }

  return differences;
}

describe("provider-blind core guard", () => {
  it("tracks every registry provider id plus known aliases", () => {
    const registryIds = PROVIDER_MODULES.map((module) => module.info.id);
    for (const id of registryIds) {
      expect(PROVIDER_TERMS).toContain(id);
    }
  });

  it("keeps provider ids out of core object keys too", () => {
    const differences = diffInventory(
      inventoryProviderKeys(),
      ALLOWED_PROVIDER_KEYS,
    );
    expect(differences).toEqual([]);
  });

  it("keeps provider ids out of regex alternations too", () => {
    const differences = diffInventory(
      inventoryProviderRegexAlternatives(),
      ALLOWED_PROVIDER_REGEX_ALTERNATIVES,
    );
    expect(differences).toEqual([]);
  });

  it("keeps provider literals outside provider modules on a shrinking allowlist", () => {
    const actual = inventoryProviderLiterals();
    const differences = diffInventory(actual, ALLOWED_PROVIDER_LITERALS);

    expect(differences).toEqual([]);
  });
});
