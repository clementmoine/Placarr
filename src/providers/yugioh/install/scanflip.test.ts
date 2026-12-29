import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { packCardDir } from "@/lib/packPaths";
import { createLocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import type { ScanflipCardRow } from "@/providers/shared/scanflip/client";

import { YUGIOH_PACK_ID } from "../pack";
import {
  installYugiohScanflip,
  mergeScanflipCards,
  scanflipFaceDonor,
  yugiohScanflipLedgerPath,
  yugiohScanflipSetsToRead,
} from "./scanflip";

/** Adresse du CDN : signature, réglages, puis chemin du fichier en base64. */
const cdn = (file: string) =>
  `https://media.scanflip.fr/signature/rs:fill:425:625:1/${Buffer.from(
    `http://dbx/yugioh/${file}?v=1`,
  ).toString("base64url")}`;
const LOST = cdn("cards/fr%20(france)/m/mrd/mrd-f001.jpg");

const row = (over: Partial<ScanflipCardRow>): ScanflipCardRow => ({
  id: "id",
  slug: "ast-fr007",
  code: "AST-FR007",
  name: "Mercure",
  imageCdn: "https://media.scanflip.fr/ast7",
  imageLowResCdn: null,
  expansionName: null,
  rarityCode: null,
  rarityName: null,
  version: null,
  formerName: null,
  generalType: null,
  releaseDate: null,
  ...over,
});

describe("mergeScanflipCards", () => {
  it("garde la liste connue quand le site n'en rend qu'une partie", () => {
    const merged = mergeScanflipCards(
      [
        row({ rarityName: "Rare" }),
        row({ slug: "mrd-f001", code: "MRD-F001" }),
      ],
      [row({ id: "autre", imageCdn: "https://media.scanflip.fr/neuf" })],
    );
    expect(merged.map((card) => card.code)).toEqual(["AST-FR007", "MRD-F001"]);
    expect(merged[0]).toMatchObject({
      rarityName: "Rare",
      imageCdn: "https://media.scanflip.fr/neuf",
    });
  });
});

describe("scanflipFaceDonor", () => {
  const image = (file: string) => cdn(`cards/fr%20(france)/x/${file}`);

  it.each([
    ["yugioh:op08-fr001", "mago-fr006.jpg", "yugioh:mago-fr006"],
    ["yugioh:agov-frsp1", "agov-fr012-scr.jpg", "yugioh:agov-fr012"],
    // Même nombre, autre carte : la dorée, la « spéciale ».
    ["yugioh:mvp1-frg49", "mvp1-fr049.jpeg", "yugioh:mvp1-fr049"],
    ["yugioh:rds-frsp1", "rds-fr001.jpg", "yugioh:rds-fr001"],
  ])("%s montre le scan %s d'un autre tirage", (key, file, donor) => {
    expect(scanflipFaceDonor(key, image(file))).toBe(donor);
  });

  it.each([
    ["yugioh:db-fr92", "db-fr92-v2.jpg"],
    ["yugioh:mrd-f001", "mrd-fr001.jpg"],
    // Le scan est français, seul son nom de fichier porte un code anglais.
    ["yugioh:lavd-fro38", "LAVD-ENO38.png"],
    ["yugioh:sr01-frtkn", "sr01-frtkn.png"],
  ])("%s montre bien son propre scan %s", (key, file) => {
    expect(scanflipFaceDonor(key, image(file))).toBeNull();
  });

  it("ne dit rien d'une image d'un autre site", () => {
    expect(
      scanflipFaceDonor("yugioh:mamo-fr001", "https://shop.test/x/2.html"),
    ).toBeNull();
    expect(scanflipFaceDonor("yugioh:mamo-fr001", null)).toBeNull();
  });
});

describe("installYugiohScanflip", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(path.join(os.tmpdir(), "scanflip-"));
    vi.stubEnv("PLACARR_DATA_DIR", root);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  });

  const dir = (set: string, card: string) =>
    packCardDir(YUGIOH_PACK_ID, { set, lang: "fr", card });

  function seededIndex() {
    const index = createLocalPrintsIndex(YUGIOH_PACK_ID);
    const cards = [
      ["mrd", "f001", "art.scanflip.webp", LOST],
      ["mrd", "f002", "art.scanflip.webp", LOST.replace("f001", "f002")],
      ["mrd", "f003", "art.ygocards.webp", "https://static.ygocards.fr/x"],
      ["mztm", "fr009", "art.scanflip.webp", cdn("cards/en%20(monde)/m.png")],
      [
        "mamo",
        "fr001",
        "art.scanflip.webp",
        cdn("fallback-cards-images/M.png"),
      ],
    ] as const;
    index.writePrints(
      cards.map(([setCode, number]) => ({
        printKey: `yugioh:${setCode}-${number}`,
        setCode,
        number,
        cardType: setCode,
        titles: [{ lang: "fr", fullName: number, rarity: "Rare" }],
      })),
    );
    index.writeAssets(
      cards.map(([setCode, number, art, sourceUrl]) => ({
        printKey: `yugioh:${setCode}-${number}`,
        lang: "fr",
        art,
        sourceUrl,
      })),
    );
    mkdirSync(dir("mrd", "f002"), { recursive: true });
    writeFileSync(path.join(dir("mrd", "f002"), "art.scanflip.webp"), "la");
    return index;
  }

  it("refait une face notée dont le fichier a disparu, et elle seule", async () => {
    const png = await sharp({
      create: { width: 8, height: 8, channels: 3, background: "#0a0" },
    })
      .png()
      .toBuffer();
    const fetchImage = vi.fn(async () => png);
    const index = seededIndex();

    const first = await installYugiohScanflip(index, { fetchImage });
    expect(first.faces).toBe(1);
    expect(fetchImage.mock.calls).toEqual([[LOST]]);
    expect(existsSync(path.join(dir("mrd", "f001"), "art.scanflip.webp"))).toBe(
      true,
    );
    expect(
      index.lookupRow("yugioh:mrd-f001", { language: "fr" }),
    ).toMatchObject({ rarity: "Rare", art: "art.scanflip.webp" });

    await installYugiohScanflip(index, { fetchImage });
    expect(fetchImage).toHaveBeenCalledTimes(1);
  });

  it("ne relit que les séries à image manquante ou à titre sans rareté", () => {
    const index = seededIndex();
    // `mrd` : f002 a son fichier, f001 et f003 l'attendent.
    expect([...yugiohScanflipSetsToRead(index)].sort()).toEqual([
      "mamo",
      "mrd",
      "mztm",
    ]);

    mkdirSync(dir("dr1", "fr001"), { recursive: true });
    writeFileSync(path.join(dir("dr1", "fr001"), "art.scanflip.webp"), "la");
    const write = (rarity: string | null) =>
      index.writePrints([
        {
          printKey: "yugioh:dr1-fr001",
          setCode: "dr1",
          number: "fr001",
          cardType: "dr1",
          titles: [{ lang: "fr", fullName: "maitre kyonshee", rarity }],
        },
      ]);
    write(null);
    expect(yugiohScanflipSetsToRead(index).has("dr1")).toBe(true);
    write("Commune");
    expect(yugiohScanflipSetsToRead(index).has("dr1")).toBe(false);
  });

  it("nomme un tirage d'après la page, sans prendre une carte anglaise", async () => {
    const index = seededIndex();
    const ledger = yugiohScanflipLedgerPath();
    mkdirSync(path.dirname(ledger), { recursive: true });
    writeFileSync(
      ledger,
      JSON.stringify({
        cards: [
          row({
            code: "AST-FR000",
            name: "La Fin d'Anubis",
            rarityName: "Secrète Rare",
            generalType: "monstre-a-effet",
          }),
          row({ code: "EP1-EN000", name: "Card of Sanctity" }),
        ],
      }),
    );
    await installYugiohScanflip(index, { downloadFaces: false });
    expect(
      index.lookupRow("yugioh:ast-fr000", { language: "fr" }),
    ).toMatchObject({
      fullName: "La Fin d'Anubis",
      rarity: "Secrète Rare",
      cardType: "monster",
    });
    expect(index.lookupRow("yugioh:ep1-en000", { language: "fr" })).toBeNull();
  });

  it("ne télécharge rien quand les faces sont coupées", async () => {
    const fetchImage = vi.fn(async () => null);
    await installYugiohScanflip(seededIndex(), {
      downloadFaces: false,
      fetchImage,
    });
    expect(fetchImage).not.toHaveBeenCalled();
  });
});
