import { readFileSync } from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/http/httpClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/http/httpClient")>()),
  httpGet: h.get,
}));

import {
  ensureRedumpBarcodeIndex,
  __resetRedumpIndexForTests,
  __setRedumpIndexForTests,
  listRedumpBarcodePreview,
} from "./barcodeIndex";
import { fetchRedumpBarcodeHit, fetchRedumpMetadataByBarcode } from "./fetch";
import { parseRedumpBarcodeExport, parseRedumpDiscPage } from "./parse";

const fixture = (name: string) =>
  readFileSync(path.join(__dirname, "fixtures", name), "utf8");

describe("parse Redump", () => {
  it("lit l'export des codes-barres (espaces, CRLF, plusieurs codes)", () => {
    const rows = parseRedumpBarcodeExport(fixture("barcodes-excerpt.dat"));
    expect(rows[0]).toEqual({
      discId: 2,
      barcodes: [
        "711719279228",
        "711719279624",
        "711719887324",
        "711719887423",
        "711719887621",
      ],
    });
    expect(rows.find((row) => row.discId === 20811)?.barcodes).toEqual([
      "5030931030260",
    ]);
  });

  it("lit la fiche d'un disque", () => {
    expect(parseRedumpDiscPage(fixture("disc-20811.html"), 20811)).toEqual({
      discId: 20811,
      url: "http://redump.org/disc/20811/",
      title: "2002 FIFA World Cup",
      localTitle: "Coupe du Monde FIFA 2002",
      system: "Sony PlayStation 2",
      region: "France",
      languages: ["French"],
      serials: ["SLES-50797"],
      edition: "Original",
      barcodes: ["5030931030260"],
    });
  });
});

describe("Redump par code-barres", () => {
  beforeEach(() => {
    __setRedumpIndexForTests(
      parseRedumpBarcodeExport(fixture("barcodes-excerpt.dat")),
    );
    h.get.mockReset();
    h.get.mockResolvedValue({ data: fixture("disc-20811.html") });
  });
  afterEach(() => __resetRedumpIndexForTests());

  it("identifie le disque et donne titre local, plateforme et code produit", async () => {
    const hit = await fetchRedumpBarcodeHit("5030931030260");
    expect(hit).toMatchObject({
      title: "Coupe du Monde FIFA 2002",
      aliases: ["2002 FIFA World Cup"],
      platformKey: "ps2",
      regionalTitles: [{ region: "fr", text: "Coupe du Monde FIFA 2002" }],
    });
    const metadata = await fetchRedumpMetadataByBarcode("5030931030260");
    expect(metadata?.externalIds).toEqual({
      redump: "20811",
      productCode: "SLES-50797",
    });
  });

  it("ne lit aucune fiche pour un code absent de l'index", async () => {
    expect(await fetchRedumpBarcodeHit("0045496462321")).toBeNull();
    expect(h.get).not.toHaveBeenCalled();
  });

  it("rejette une fiche qui ne porte pas le code", async () => {
    __setRedumpIndexForTests([{ discId: 20811, barcodes: ["4012927081761"] }]);
    expect(await fetchRedumpBarcodeHit("4012927081761")).toBeNull();
  });

  it("liste les codes-barres du corpus dans un aperçu textuel", async () => {
    const db = await ensureRedumpBarcodeIndex();
    expect(db).not.toBeNull();
    if (!db) return;
    const page = listRedumpBarcodePreview(db, {
      query: "5030931030260",
      page: 1,
      limit: 24,
    });
    expect(page.total).toBe(1);
    expect(page.entries[0]).toEqual({
      discId: 20811,
      barcodes: ["5030931030260"],
    });
  });
});
