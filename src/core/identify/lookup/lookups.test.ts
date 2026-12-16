import { describe, expect, it, vi } from "vitest";

vi.mock("@/core/catalog/catalog", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/core/catalog/catalog")>()),
  scrapeCatalogRetailerLookupEntries: () => [],
}));

const movieByTitle = vi.hoisted(() => vi.fn());
vi.mock("@/core/catalog/barcode", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/core/catalog/barcode")>();
  return {
    ...actual,
    // Recherches secondaires sans réseau : seule la recherche de film répond.
    createGameBarcodeEnrichmentDeps: () => ({
      ...actual.createGameBarcodeEnrichmentDeps(),
      fetchReferencePriceByBarcode: undefined,
      fetchGameMediaByBarcode: undefined,
      fetchMovieByTitle: movieByTitle,
    }),
  };
});

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { createBarcodeLookupTaskBuilders } from "@/core/catalog/barcode";
import { PROVIDER_MODULES } from "@/core/catalog/registry";
import type { BarcodeLookupType } from "@/types/providerModule";

import { mapBarcodeLookups, runBarcodeLookups } from "./lookups";

describe("mapBarcodeLookups", () => {
  it("recopie les slots déclarés par un provider (réponse d'OGDB, de Redump…)", () => {
    const hit = { title: "Mario Kart DS", platformKey: "ds" };
    const { payload } = mapBarcodeLookups(
      "games",
      { ogdb: hit, redump: null, inconnu: { title: "x" } },
      null,
    );
    expect(payload.ogdb).toEqual(hit);
    expect(payload.redump).toBeNull();
    expect((payload as unknown as Record<string, unknown>).inconnu).toBe(
      undefined,
    );
  });

  it("une source qui n'a pas encore répondu laisse son slot vide", () => {
    const { payload } = mapBarcodeLookups(
      "games",
      { sd: { igdb_metadata: { name: "Mario Kart DS" } } },
      null,
    );
    expect(payload.sd?.igdb_metadata?.name).toBe("Mario Kart DS");
    expect(payload.pc).toBeNull();
    expect(payload.ebay).toEqual([]);
  });

  it("ne recopie pas brut un slot que le mapping du type lit déjà", () => {
    const { payload } = mapBarcodeLookups("games", { pc: "pas un hit" }, null);
    expect(payload.pc).toBeNull();
  });

  it("un slot d'annonces déclaré par un provider ne garde que des annonces nommées, quel que soit le type", () => {
    const listings = [{ name: "Mario Kart DS" }, { name: " " }, { prix: 3 }];
    for (const type of ["games", "books", "musics", "movies", null]) {
      const { payload } = mapBarcodeLookups(
        type,
        { ebay: listings, freakxy: "pas une liste" },
        null,
      );
      expect(payload.ebay, String(type)).toEqual([{ name: "Mario Kart DS" }]);
      expect(payload.freakxy, String(type)).toEqual([]);
    }
  });

  it("aucun fichier de l'identification ne nomme un slot déclaré par un provider", () => {
    const owned = PROVIDER_MODULES.flatMap((providerModule) =>
      Object.keys(providerModule.barcodeLookupSlots ?? {}),
    );
    expect(owned.length).toBeGreaterThan(0);
    const root = path.join(process.cwd(), "src/core/identify");
    const files = readdirSync(root, {
      recursive: true,
      encoding: "utf8",
    }).filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"));
    expect(files).toContain(path.join("lookup", "lookups.ts"));
    expect(files).toContain("boardGameSignal.ts");
    for (const file of files) {
      const source = readFileSync(path.join(root, file), "utf8");
      for (const key of owned) {
        // `payload.x`, `"x"` comme nom de slot, ou `{ x: … }`.
        expect(source, `${file} nomme ${key}`).not.toMatch(
          new RegExp(`\\.${key}\\b|["'\`]${key}["'\`]|\\b${key}\\??:`),
        );
      }
    }
  });
});

/**
 * Slots « objet » (valeur vide `null`) déclarés par un provider, et types de
 * scan pour lesquels sa tâche tourne. Établi sur les constructeurs de tâches ;
 * un slot sans type est rempli après coup par une recherche secondaire.
 */
const PROVIDER_OBJECT_SLOT_TYPES: Record<string, BarcodeLookupType[]> = {
  philibert: ["boardgames", "generic"],
  okkazeo: ["boardgames", "generic"],
  espritjeu: ["boardgames", "generic"],
  playin: ["boardgames", "generic"],
  myludo: ["boardgames", "generic"],
  discogs: ["musics"],
  deezer: ["musics", "generic"],
  ogdb: ["games", "generic"],
  redump: ["games", "generic"],
  dvdfr: ["movies", "generic"],
  bubble: ["books", "generic"],
  googlebooks: ["books", "generic"],
  tmdb: [],
};

const SCAN_TYPES: BarcodeLookupType[] = [
  "games",
  "books",
  "musics",
  "movies",
  "boardgames",
  "hardware",
  "generic",
];

function slotOf(payload: unknown, key: string): unknown {
  return (payload as Record<string, unknown>)[key];
}

describe("slots objet des providers : tableau slot × type", () => {
  it("le tableau couvre tous les slots objet déclarés", () => {
    const declared = PROVIDER_MODULES.flatMap((providerModule) =>
      Object.entries(providerModule.barcodeLookupSlots ?? {})
        .filter(([, empty]) => empty() === null)
        .map(([key]) => key),
    );
    expect(declared.sort()).toEqual(
      Object.keys(PROVIDER_OBJECT_SLOT_TYPES).sort(),
    );
  });

  it("chaque tâche ne tourne que pour les types du tableau", () => {
    // Code-barres vide : les tâches sans injection s'arrêtent avant le réseau.
    const noopDeps = new Proxy(
      {},
      { get: () => () => Promise.resolve(null) },
    ) as never;
    const actual = Object.fromEntries(
      Object.keys(PROVIDER_OBJECT_SLOT_TYPES).map((key) => [
        key,
        [] as string[],
      ]),
    );
    for (const type of SCAN_TYPES) {
      for (const providerModule of PROVIDER_MODULES) {
        const owned = Object.keys(
          providerModule.barcodeLookupSlots ?? {},
        ).filter((key) => key in actual);
        if (owned.length === 0) continue;
        const tasks =
          providerModule.buildBarcodeTasks?.(noopDeps, type, { barcode: "" }) ??
          {};
        for (const [key, task] of Object.entries(tasks)) {
          void task.catch(() => null);
          if (owned.includes(key)) actual[key]!.push(type);
        }
      }
    }
    expect(actual).toEqual(PROVIDER_OBJECT_SLOT_TYPES);
  });

  for (const [key, types] of Object.entries(PROVIDER_OBJECT_SLOT_TYPES)) {
    for (const type of types) {
      it(`${key} × ${type} : la réponse titrée entre telle quelle`, () => {
        const hit = { title: "Un titre", priceCents: 1200, autre: ["x"] };
        const scanType = type === "generic" ? null : type;
        expect(
          slotOf(
            mapBarcodeLookups(scanType, { [key]: hit }, null).payload,
            key,
          ),
        ).toBe(hit);
        expect(
          slotOf(
            mapBarcodeLookups(scanType, { [key]: null }, null).payload,
            key,
          ),
        ).toBeNull();
      });
    }
  }

  it("une réponse sans titre laisse vide tout slot objet de provider", () => {
    for (const bad of [{ title: "  " }, { title: 3 }, {}, "texte"]) {
      for (const [key, types] of Object.entries(PROVIDER_OBJECT_SLOT_TYPES)) {
        for (const type of types) {
          const scanType = type === "generic" ? null : type;
          expect(
            slotOf(
              mapBarcodeLookups(scanType, { [key]: bad }, null).payload,
              key,
            ),
            `${key} × ${type}`,
          ).toBeNull();
        }
      }
    }
  });

  it("un slot du core que le type ne lit pas garde sa forme propre", () => {
    const sd = { igdb_metadata: { name: "Mario Kart DS" } };
    expect(mapBarcodeLookups("hardware", { sd }, null).payload.sd).toBe(sd);
  });
});

describe("recherche de film par titre d'annonce", () => {
  const listings = [{ name: "Aladdin" }];
  const run = (type: string | null) =>
    runBarcodeLookups({
      cleanedBarcode: "3760133691557",
      type,
      contextPlatformKey: null,
      taskBuilders: new Proxy({} as never, {
        get: () => () => ({ ebay: Promise.resolve(listings) }),
      }) as ReturnType<typeof createBarcodeLookupTaskBuilders>,
    });

  it("range la réponse dans le slot de sa source : films et scan sans type", async () => {
    const hit = { title: "Aladdin", imageUrl: "x" };
    movieByTitle.mockResolvedValue(hit);
    for (const type of ["movies", null]) {
      expect((await run(type)).tmdb, String(type)).toEqual(hit);
    }
    movieByTitle.mockClear();
    for (const type of ["games", "books", "musics", "boardgames", "hardware"]) {
      expect((await run(type)).tmdb, type).toBeNull();
    }
    expect(movieByTitle).not.toHaveBeenCalled();
  });

  it("reste vide sans titre, et ne cherche rien en enregistrement réduit", async () => {
    movieByTitle.mockResolvedValue({ title: " " });
    expect((await run("movies")).tmdb).toBeNull();
    movieByTitle.mockClear();
    vi.stubEnv("BARCODE_RECORD_SLIM", "1");
    try {
      for (const type of ["movies", null]) {
        expect((await run(type)).tmdb).toBeNull();
      }
    } finally {
      vi.unstubAllEnvs();
    }
    expect(movieByTitle).not.toHaveBeenCalled();
  });

  it.each([
    ["erreur réseau", new Error("source injoignable")],
    [
      "délai dépassé",
      Object.assign(new Error("timeout of 15000ms exceeded"), {
        code: "ECONNABORTED",
      }),
    ],
  ])(
    "un échec de la source (%s) laisse son slot vide et rend le reste",
    async (_cas, echec) => {
      const journal = vi.spyOn(console, "error").mockImplementation(() => {});
      movieByTitle.mockRejectedValue(echec);
      try {
        for (const type of ["movies", null]) {
          journal.mockClear();
          const payload = await run(type);
          expect(payload.tmdb, String(type)).toBeNull();
          expect(payload.ebay, String(type)).toEqual(listings);
          expect(journal, String(type)).toHaveBeenCalledTimes(1);
          expect(journal.mock.calls[0]!.join(" ")).toContain(echec.message);
        }
      } finally {
        journal.mockRestore();
      }
    },
  );

  it("laisse remonter une annulation demandée par l'appelant", async () => {
    const annulation = new DOMException("Job annulé", "AbortError");
    movieByTitle.mockRejectedValue(annulation);
    for (const type of ["movies", null]) {
      await expect(run(type), String(type)).rejects.toBe(annulation);
    }
  });
});
