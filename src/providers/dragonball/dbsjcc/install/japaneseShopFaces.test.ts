import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";
import { createLocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import { installDbsJccJapaneseShopFaces } from "./japaneseShopFaces";

it("adds the source title to a match and mints only with a known set", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "jcc-shop-face-"));
  vi.stubEnv("PLACARR_DATA_DIR", root);
  const index = createLocalPrintsIndex("dragonball/jcc");

  try {
    index.writePrints([
      {
        printKey: "dbsjcc:part1-d0015",
        setCode: "part1",
        number: "d0015",
        cardType: "part1",
        titles: [{ lang: "fr", fullName: "Titre français" }],
      },
    ]);
    const ledgerPath = path.join(root, "shop.json");
    const face = {
      printed: "D-15",
      number: "d0015",
      setHint: "part1",
      productUrl: "https://example.test/15",
      url: "https://example.test/15.jpg",
    };
    writeFileSync(
      ledgerPath,
      JSON.stringify({
        faces: [
          face,
          { ...face, setHint: "part2" },
          { ...face, printed: "D-16", number: "d0016", setHint: null },
          { ...face, printed: "D-17", number: "d0017", ingest: false },
        ],
      }),
    );

    const report = await installDbsJccJapaneseShopFaces(
      index,
      { downloadFaces: false },
      {
        ledgerPath,
        source: "hatatoy",
        referer: "https://example.test/",
        titleLanguage: "ja",
        title: (row) => (row.setHint === "part1" ? "カード名" : null),
      },
    );

    expect(report).toMatchObject({
      listed: 3,
      matched: 1,
      minted: 1,
      titles: 1,
      faces: 0,
      unmatched: ["D-16"],
    });
    expect(
      index.lookupRow("dbsjcc:part1-d0015", { language: "ja" })?.fullName,
    ).toBe("カード名");
    expect(
      index.lookupRow("dbsjcc:part1-d0015", { language: "fr" })?.fullName,
    ).toBe("Titre français");
    expect(index.lookupRow("dbsjcc:part2-d0015")).not.toBeNull();
  } finally {
    index.resetCache();
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  }
});

it("garde le titre d'un produit sans photo, sans rien télécharger", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "jcc-shop-nophoto-"));
  vi.stubEnv("PLACARR_DATA_DIR", root);
  const index = createLocalPrintsIndex("dragonball/jcc");

  try {
    index.writePrints([
      {
        printKey: "dbsjcc:part1-d0127",
        setCode: "part1",
        number: "d0127",
        cardType: "part1",
        titles: [{ lang: "fr", fullName: "Boule de cristal" }],
      },
    ]);
    const ledgerPath = path.join(root, "shop.json");
    writeFileSync(
      ledgerPath,
      JSON.stringify({
        faces: [
          {
            printed: "D-127",
            number: "d0127",
            setHint: "part1",
            productUrl: "https://example.test/127",
            url: null,
          },
        ],
      }),
    );

    const report = await installDbsJccJapaneseShopFaces(
      index,
      {},
      {
        ledgerPath,
        source: "hatatoy",
        referer: "https://example.test/",
        titleLanguage: "ja",
        title: () => "五星球",
      },
    );

    expect(report).toMatchObject({ matched: 1, titles: 1, faces: 0 });
    expect(report.skipped).toEqual([]);
  } finally {
    index.resetCache();
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  }
});
