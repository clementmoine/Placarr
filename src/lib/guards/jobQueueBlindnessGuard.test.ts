import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { catalogLegacyWorkKinds } from "@/core/catalog/catalog";

/**
 * La file de jobs ne connaît aucun provider (ADR-003, addendum « sortes
 * historiques »).
 *
 * Un job de catalogue porte un `providerId` et s'exécute par le registre
 * (`@/core/catalog/catalog`). Importer un provider depuis `jobs/`, ou y écrire
 * la sorte de job d'un corpus, c'est recâbler à la main ce que le provider
 * déclare (`catalog.refresh`, `catalog.legacyWorkKind`).
 *
 * Seul `providers/shared/` est commun, comme pour `adminProviderBlindnessGuard`.
 * Aucune exception : ne pas en ajouter.
 */
const JOBS_DIR = "src/core/collect/jobs";
/** `from "…"`, `import "…"`, `import("…")`, `require("…")`, alias ou relatif. */
const NAMED_PROVIDER_IMPORT =
  /(?:from|import|require)\s*\(?\s*["'`](?:@\/|(?:\.{1,2}\/)+(?:src\/)?)providers\/(?!shared\/)[^"'`]*["'`]/g;

/** Là où la sorte historique d'un corpus ne doit pas être écrite. */
const KIND_BLIND_ROOTS = [
  "src/core",
  "src/lib",
  "src/app",
  "src/components",
  "scripts",
];

function sourceFiles(root: string): string[] {
  return readdirSync(path.join(process.cwd(), root), {
    recursive: true,
    encoding: "utf8",
  })
    .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
    .map((name) => path.join(root, name));
}

const read = (file: string) =>
  readFileSync(path.join(process.cwd(), file), "utf8");

describe("jobQueueBlindnessGuard", () => {
  it("reconnaît toutes les formes d'import d'un provider nommé", () => {
    const named = [
      'import { x } from "@/providers/demo/pipeline";',
      'await import("@/providers/demo/pipeline");',
      'await import(\n  "@/providers/demo/pipeline"\n);',
      'import "../../../providers/demo";',
    ];
    for (const line of named) {
      expect(line.match(NAMED_PROVIDER_IMPORT), line).toHaveLength(1);
    }
    expect(
      'from "@/providers/shared/packOwner"'.match(NAMED_PROVIDER_IMPORT),
    ).toBeNull();
  });

  it("n'importe aucun provider nommé depuis la file de jobs", () => {
    const files = sourceFiles(JOBS_DIR);
    expect(files.length).toBeGreaterThan(5);
    const found = files.flatMap((file) =>
      (read(file).match(NAMED_PROVIDER_IMPORT) ?? []).map(
        (line) => `${file}: ${line}`,
      ),
    );
    expect(found).toEqual([]);
  });

  it("ne nomme aucune sorte de job déclarée par un provider", () => {
    const kinds = catalogLegacyWorkKinds();
    expect(kinds.length).toBeGreaterThan(0);
    const found = KIND_BLIND_ROOTS.flatMap(sourceFiles).flatMap((file) => {
      const source = read(file);
      return kinds
        .filter((kind) => source.includes(kind))
        .map((kind) => `${file}: ${kind}`);
    });
    expect(found).toEqual([]);
  });
});
