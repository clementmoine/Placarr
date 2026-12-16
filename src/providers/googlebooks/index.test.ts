import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("axios", () => ({ default: { get: vi.fn() } }));
import axios from "axios";

import { compileAllBarcodeTypeResults } from "@/core/identify/lookup/sourceAssembly";
import { runBarcodeLookups } from "@/core/identify/lookup/lookups";
import type { createBarcodeLookupTaskBuilders } from "@/core/catalog/barcode";
import type { BarcodeLookupType } from "@/types/providerModule";

import { googlebooksModule } from "./index";

const mockedGet = vi.mocked(axios.get);
const SCANNED = "9782505003786";

type Identifiers = Array<{ type: string; identifier: string }>;

function volume(title: string, industryIdentifiers?: Identifiers) {
  return { id: title, volumeInfo: { title, industryIdentifiers } };
}

const isbn13 = (identifier: string): Identifiers => [
  { type: "ISBN_13", identifier },
];

function answerWith(...items: unknown[]) {
  mockedGet.mockResolvedValue({ data: { items } } as never);
}

/** Scan réel du seul provider : sa tâche, son slot, sans autre source. */
function scan(type: "books" | null) {
  const deps = googlebooksModule.contributeBarcodeLookupDeps!() as never;
  const taskType: BarcodeLookupType = type ?? "generic";
  const builders = new Proxy({} as never, {
    get: () => () =>
      googlebooksModule.buildBarcodeTasks!(deps, taskType, {
        barcode: SCANNED,
      }),
  }) as ReturnType<typeof createBarcodeLookupTaskBuilders>;
  return runBarcodeLookups({
    cleanedBarcode: SCANNED,
    type,
    contextPlatformKey: null,
    taskBuilders: builders,
  });
}

beforeEach(() => mockedGet.mockReset());

describe("réponse de Google Books au scan d'un ISBN", () => {
  it.each(["books", null] as const)(
    "arrive au résultat « livres » (type %s)",
    async (type) => {
      answerWith(volume("Naruto - Tome 37", isbn13(SCANNED)));

      const payload = await scan(type);
      expect(payload.googlebooks?.title).toBe("Naruto - Tome 37");

      const results = await compileAllBarcodeTypeResults({
        cleanedBarcode: SCANNED,
        type,
        payload,
      });
      expect(results.books?.provider).toBe("Google Books");
      expect(results.books?.cleanName).toContain("Naruto");
      expect(results.games).toBeNull();
    },
  );

  it("laisse hors du slot l'édition étrangère, dont l'ISBN diffère", async () => {
    answerWith(volume("Naruto 37", isbn13("9783646703771")));
    expect((await scan("books")).googlebooks).toBeNull();
  });

  it("laisse hors du slot une fiche sans ISBN", async () => {
    answerWith(
      volume("Naruto 37"),
      volume("Naruto", [{ type: "OTHER", identifier: SCANNED }]),
    );
    expect((await scan("books")).googlebooks).toBeNull();
  });

  it("retient la fiche de l'ISBN scanné, pas la première rendue", async () => {
    answerWith(
      volume("Naruto 37", isbn13("9783646703771")),
      volume("Naruto - Tome 37", isbn13(SCANNED)),
    );
    expect((await scan("books")).googlebooks?.title).toBe("Naruto - Tome 37");
  });
});
