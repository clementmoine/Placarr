/**
 * La Sync tcgdex parle dans le journal admin : chaque étape s'annonce, et la
 * progression que la moisson sait déjà donner y remonte. Sans cela le job
 * tournait des minutes sans une ligne — impossible de distinguer « ça avance »
 * de « c'est bloqué ».
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harvest = vi.fn();
const enrich = vi.fn();
const logos = vi.fn();
const fullset = vi.fn();
const discover = vi.fn();
const japanese = vi.fn();
const facts = vi.fn();
const officialDecks = vi.fn();
const tournamentDecks = vi.fn();

vi.mock("./scrapeCards", () => ({
  harvestTcgdexCatalogue: (opts: unknown) => harvest(opts),
}));
vi.mock("./discoveredSets", () => ({
  syncDiscoveredPokemonSets: () => discover(),
}));
vi.mock("./japaneseSets", () => ({
  syncJapaneseSets: () => japanese(),
}));
vi.mock("./cardFacts", () => ({
  syncTcgdexCardFacts: () => facts(),
}));
vi.mock("./scrape/pokemontcg/decks", () => ({
  syncPokemontcgDecks: () => officialDecks(),
}));
vi.mock("./scrape/limitless/tournamentDecks", () => ({
  syncLimitlessDecks: () => tournamentDecks(),
}));
vi.mock("./scrape/elitefourum/cameos", () => ({
  syncPokemonCameos: async () => 812,
}));
vi.mock("./setLogos", () => ({
  ensureTcgdexSetLogoIndex: (opts: unknown) => logos(opts),
}));
vi.mock("./enrichCardDetails", () => ({
  enrichTcgdexCardDetails: (opts: unknown) => enrich(opts),
  TCGDEX_DETAIL_ENRICH_AUTO_LIMIT: 10,
  TCGDEX_DETAIL_ENRICH_FORCE_LIMIT: 100,
}));
vi.mock("@/providers/shared/fullset/harvestSets", () => ({
  harvestFullsetSets: (opts: unknown) => fullset(opts),
}));
vi.mock("./scrape/fullset/applyFullsetSetTitles", () => ({
  applyFullsetPokemonSetTitles: () => ({
    matched: 3,
    updated: 1,
    unmatched: 0,
  }),
}));

import { refreshTcgdexCatalog } from "./catalog";

let root = "";
let lines: string[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  root = fs.mkdtempSync(path.join(os.tmpdir(), "tcgdex-refresh-"));
  vi.stubEnv("PLACARR_DATA_DIR", root);
  lines = [];
  // Lignes d'information du journal commun (`@/lib/log` → console.info).
  vi.spyOn(console, "info").mockImplementation((...args: unknown[]) => {
    lines.push(args.map(String).join(" "));
  });
  harvest.mockImplementation(
    async (opts: { onProgress?: (m: string) => void }) => {
      opts.onProgress?.("fr : 180 sets annoncés");
      return { sets: 180, prints: 25000, titles: 50000 };
    },
  );
  enrich.mockImplementation(
    async (opts: { onProgress?: (m: string) => void }) => {
      opts.onProgress?.("Pokémon détails : 12 titres sans rareté…");
      return { patched: 12 };
    },
  );
  logos.mockResolvedValue(null);
  fullset.mockResolvedValue({});
  japanese.mockResolvedValue({
    sets: 169,
    cards: 9473,
    completed: ["m-p +28"],
    unattested: ["ZZ"],
  });
  facts.mockResolvedValue(undefined);
  officialDecks.mockResolvedValue(188);
  tournamentDecks.mockResolvedValue(240);
  discover.mockResolvedValue({
    sets: ["Promo McDonald's 2026 (15 cartes)"],
    added: ["Promo McDonald's 2026 (15 cartes)"],
    prints: 30,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  fs.rmSync(root, { recursive: true, force: true });
});

describe("refreshTcgdexCatalog logs", () => {
  it("announces each step and relays the harvest progress", async () => {
    await refreshTcgdexCatalog();

    const log = lines.join("\n");
    expect(log).toMatch(/── tcgdex : sets/);
    expect(log).toContain("fr : 180 sets annoncés");
    expect(log).toContain("169 séries, 9473 cartes");
    expect(log).toContain("complétées : m-p +28");
    expect(log).toContain("une seule source, laissées : ZZ");
    expect(log).toMatch(/── tcgdex : logos/);
    expect(log).toMatch(/── tcgdex : détails/);
    expect(log).toContain("12 titres sans rareté");
    expect(log).toMatch(/── tcgdex : titres FR/);
    expect(log).toContain("812 cartes");
    expect(log).toContain("188 decks");
    expect(log).toContain("240 decks");
    expect(log).toMatch(/── tcgdex : terminé .*180 sets/);
  });

  it("says why an optional step was skipped instead of swallowing it", async () => {
    logos.mockRejectedValue(new Error("CDN down"));
    fullset.mockRejectedValue(new Error("fullset 503"));
    discover.mockRejectedValue(new Error("TCGplayer 503"));
    japanese.mockRejectedValue(new Error("Limitless 503"));
    facts.mockRejectedValue(new Error("GraphQL 500"));
    officialDecks.mockRejectedValue(new Error("GitHub 503"));
    tournamentDecks.mockRejectedValue(new Error("Limitless 429"));

    await refreshTcgdexCatalog();

    const log = lines.join("\n");
    expect(log).toContain("CDN down");
    expect(log).toContain("fullset 503");
    expect(log).toContain("TCGplayer 503");
    expect(log).toContain("Limitless 503");
    expect(log).toContain("GraphQL 500");
    expect(log).toContain("GitHub 503");
    expect(log).toContain("Limitless 429");
  });

  it("stops between steps once the job is cancelled", async () => {
    const controller = new AbortController();
    harvest.mockImplementation(async () => {
      controller.abort(new Error("cancelled"));
      return { sets: 1, prints: 1, titles: 1 };
    });

    await expect(
      refreshTcgdexCatalog({ signal: controller.signal }),
    ).rejects.toThrow();
    expect(enrich).not.toHaveBeenCalled();
  });
});
