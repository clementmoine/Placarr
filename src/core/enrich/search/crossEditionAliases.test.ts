import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  modules: [] as unknown[],
}));

vi.mock("@/core/catalog/catalog", () => ({
  discoverProviderModules: () => h.modules,
  isProviderConfigured: () => true,
}));

import {
  CROSS_EDITION_ALIAS_BUDGET_MS,
  withCrossEditionAliases,
} from "./crossEditionAliases";

function moduleFor(
  types: string[],
  suggest: (input: { signal?: AbortSignal }) => Promise<string[]>,
) {
  return {
    info: { id: `p-${types.join("-")}`, types },
    suggestCrossEditionAliases: vi.fn(suggest),
  };
}

describe("withCrossEditionAliases", () => {
  beforeEach(() => {
    h.modules = [];
    vi.useRealTimers();
  });

  it("ajoute les alias des sources qui couvrent le type", async () => {
    const books = moduleFor(["books"], async () => ["Attack on Titan"]);
    const games = moduleFor(["games"], async () => ["Hors sujet"]);
    h.modules = [books, games];

    const result = await withCrossEditionAliases(
      {
        title: "L'Attaque des Titans",
        aliases: ["SNK"],
        authors: [{ name: "Hajime Isayama" }],
      },
      "books",
    );

    expect(result.aliases).toEqual(["SNK", "Attack on Titan"]);
    expect(games.suggestCrossEditionAliases).not.toHaveBeenCalled();
  });

  it("n'attend pas une source qui ne répond pas et coupe sa requête", async () => {
    vi.useFakeTimers();
    let aborted = false;
    h.modules = [
      moduleFor(
        ["books"],
        ({ signal }) =>
          new Promise<string[]>(() => {
            signal?.addEventListener("abort", () => {
              aborted = true;
            });
          }),
      ),
    ];
    const metadata = { title: "Death Note", authors: [{ name: "Ohba" }] };

    const pending = withCrossEditionAliases(metadata, "books");
    await vi.advanceTimersByTimeAsync(CROSS_EDITION_ALIAS_BUDGET_MS);

    await expect(pending).resolves.toBe(metadata);
    expect(aborted).toBe(true);
  });

  it("ne demande rien sans titre", async () => {
    const books = moduleFor(["books"], async () => ["x"]);
    h.modules = [books];
    const metadata = { title: "  ", authors: [] };
    await expect(withCrossEditionAliases(metadata, "books")).resolves.toBe(
      metadata,
    );
    expect(books.suggestCrossEditionAliases).not.toHaveBeenCalled();
  });
});
