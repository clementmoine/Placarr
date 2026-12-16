import { beforeEach, describe, expect, it, vi } from "vitest";

const getFreshProviderEvidence = vi.fn();
const putProviderEvidence = vi.fn();

vi.mock("@/core/enrich/providerEvidenceStore", () => ({
  PROVIDER_EVIDENCE_SEARCH_KIND: "search",
  PROVIDER_EVIDENCE_SEARCH_TTL_MS: 30 * 60 * 1000,
  getFreshProviderEvidence: (...args: unknown[]) =>
    getFreshProviderEvidence(...args),
  putProviderEvidence: (...args: unknown[]) => putProviderEvidence(...args),
}));

import { createLog } from "@/lib/log";

import {
  createSearchEvidenceStore,
  defineSearchEvidence,
} from "./searchEvidence";

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((v) => typeof v === "string");
const spec = {
  isSearchUrl: (url: string) => url.includes("/search?q="),
  isYield: isStrings,
};
const SEARCH_URL = "https://shop.example/search?q=zelda";

describe("searchEvidence", () => {
  beforeEach(() => {
    getFreshProviderEvidence.mockReset();
    putProviderEvidence.mockReset();
  });

  it("relit une preuve de recherche fraîche de la bonne forme", async () => {
    getFreshProviderEvidence.mockResolvedValueOnce({
      kind: "search",
      yieldJson: ["a", "b"],
    });
    const evidence = defineSearchEvidence({ providerId: "shop", ...spec });
    expect(await evidence.read(SEARCH_URL)).toEqual(["a", "b"]);
    expect(getFreshProviderEvidence).toHaveBeenCalledWith("shop", SEARCH_URL);
  });

  it("ignore une autre sorte, une autre forme ou une URL qui n'est pas une recherche", async () => {
    const evidence = defineSearchEvidence({ providerId: "shop", ...spec });
    getFreshProviderEvidence.mockResolvedValueOnce({
      kind: "detail",
      yieldJson: ["a"],
    });
    expect(await evidence.read(SEARCH_URL)).toBeNull();
    getFreshProviderEvidence.mockResolvedValueOnce({
      kind: "search",
      yieldJson: [1],
    });
    expect(await evidence.read(SEARCH_URL)).toBeNull();
    expect(await evidence.read("https://shop.example/p/1")).toBeNull();
    expect(getFreshProviderEvidence).toHaveBeenCalledTimes(2);
  });

  it("écrit la preuve avec la durée de vie des recherches", async () => {
    const store = createSearchEvidenceStore(spec);
    await store.promote("shop-b", SEARCH_URL, ["x"]);
    await store.promote(" ", SEARCH_URL, ["x"]);
    await store.promote("shop-b", "https://shop.example/p/1", ["x"]);
    expect(putProviderEvidence).toHaveBeenCalledTimes(1);
    expect(putProviderEvidence).toHaveBeenCalledWith({
      providerId: "shop-b",
      url: SEARCH_URL,
      kind: "search",
      yieldJson: ["x"],
      ttlMs: 30 * 60 * 1000,
    });
  });

  it("n'écrit pas une liste vide sans réponse vide certifiée", async () => {
    // Une page de challenge, une analyse qui échoue ou une requête en erreur
    // donnent aussi une liste vide : la garder ferait croire au worker, pour
    // toute la durée de la preuve, que la recherche n'a rien donné.
    const evidence = defineSearchEvidence({ providerId: "shop", ...spec });
    await evidence.promote(SEARCH_URL, []);
    expect(putProviderEvidence).not.toHaveBeenCalled();
    await evidence.promote(SEARCH_URL, [], { answeredEmpty: true });
    expect(putProviderEvidence).toHaveBeenCalledWith(
      expect.objectContaining({ yieldJson: [] }),
    );
  });

  it("reconnaît un résultat vide qui n'est pas un tableau par isEmpty", async () => {
    const isHandles = (value: unknown): value is { handles: string[] } =>
      typeof value === "object" && value !== null && "handles" in value;
    const store = createSearchEvidenceStore({
      isSearchUrl: spec.isSearchUrl,
      isYield: isHandles,
      isEmpty: (value) => value.handles.length === 0,
    });
    await store.promote("shop", SEARCH_URL, { handles: [] });
    expect(putProviderEvidence).not.toHaveBeenCalled();
    await store.promote("shop", SEARCH_URL, { handles: ["a"] });
    expect(putProviderEvidence).toHaveBeenCalledTimes(1);
  });

  it("une erreur de base ne casse ni la lecture ni l'écriture", async () => {
    const evidence = defineSearchEvidence({ providerId: "shop", ...spec });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    getFreshProviderEvidence.mockRejectedValueOnce(new Error("db"));
    putProviderEvidence.mockRejectedValueOnce(new Error("db"));
    expect(await evidence.read(SEARCH_URL)).toBeNull();
    await expect(evidence.promote(SEARCH_URL, ["x"])).resolves.toBeUndefined();
    warn.mockRestore();
  });

  describe("readOrSearch", () => {
    const log = createLog("Shop");
    const evidence = defineSearchEvidence({ providerId: "shop", ...spec });

    it("rend la preuve fraîche sans lancer la recherche", async () => {
      const info = vi.spyOn(console, "info").mockImplementation(() => {});
      const search = vi.fn();
      getFreshProviderEvidence.mockResolvedValue({
        kind: "search",
        yieldJson: ["a"],
      });
      expect(await evidence.readOrSearch(SEARCH_URL, log, search)).toEqual([
        "a",
      ]);
      expect(info).toHaveBeenLastCalledWith(
        `[Shop] Search evidence hit for ${SEARCH_URL}`,
      );
      await evidence.readOrSearch(SEARCH_URL, log, search, "Series");
      expect(info).toHaveBeenLastCalledWith(
        `[Shop] Series evidence hit for ${SEARCH_URL}`,
      );
      expect(search).not.toHaveBeenCalled();
      expect(putProviderEvidence).not.toHaveBeenCalled();
      info.mockRestore();
    });

    it("une preuve vide certifiée sert aussi", async () => {
      const info = vi.spyOn(console, "info").mockImplementation(() => {});
      const search = vi.fn();
      getFreshProviderEvidence.mockResolvedValueOnce({
        kind: "search",
        yieldJson: [],
      });
      expect(await evidence.readOrSearch(SEARCH_URL, log, search)).toEqual([]);
      expect(search).not.toHaveBeenCalled();
      info.mockRestore();
    });

    it("sans preuve, cherche puis promeut sous l'identifiant donné", async () => {
      getFreshProviderEvidence.mockResolvedValueOnce(null);
      const store = createSearchEvidenceStore(spec);
      expect(
        await store.readOrSearch("shop-b", SEARCH_URL, log, async () => ["x"]),
      ).toEqual(["x"]);
      expect(putProviderEvidence).toHaveBeenCalledTimes(1);
      expect(putProviderEvidence).toHaveBeenCalledWith(
        expect.objectContaining({
          providerId: "shop-b",
          url: SEARCH_URL,
          yieldJson: ["x"],
        }),
      );
    });

    it("rend un résultat vide sans le promouvoir", async () => {
      getFreshProviderEvidence.mockResolvedValueOnce(null);
      expect(
        await evidence.readOrSearch(SEARCH_URL, log, async () => []),
      ).toEqual([]);
      expect(putProviderEvidence).not.toHaveBeenCalled();
    });

    it("une recherche en erreur remonte et ne promeut rien", async () => {
      getFreshProviderEvidence.mockResolvedValueOnce(null);
      await expect(
        evidence.readOrSearch(SEARCH_URL, log, async () => {
          throw new Error("réseau");
        }),
      ).rejects.toThrow("réseau");
      expect(putProviderEvidence).not.toHaveBeenCalled();
    });
  });
});
