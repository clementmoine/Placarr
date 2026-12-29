import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  attachCatalogueFaceFiles,
  listCatalogueCardFaceFiles,
  versionCatalogueRowUrls,
} from "@/lib/admin/catalogueCardFaces";
import type { CatalogueCardRow } from "@/lib/admin/catalogueCards";

const roots: string[] = [];

afterEach(() => {
  vi.unstubAllEnvs();
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

function dataRootWith(files: string[]): string {
  const root = mkdtempSync(path.join(os.tmpdir(), "cat-faces-"));
  roots.push(root);
  vi.stubEnv("PLACARR_DATA_DIR", root);
  vi.stubEnv("PLACARR_EFFECTS_DIR", root);
  for (const rel of files) {
    const abs = path.join(root, rel);
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, "img");
  }
  return root;
}

function row(over: Partial<CatalogueCardRow>): CatalogueCardRow {
  return {
    printKey: "lorcana:1-001",
    set: "1",
    card: "001",
    lang: "fr",
    artUrl: "",
    hasFoil: false,
    label: "1 · 001",
    ...over,
  };
}

describe("listCatalogueCardFaceFiles", () => {
  it("lists every recto host per locale, tile locale and shown face first", () => {
    dataRootWith([
      "lorcana/cards/fr/1/001/art.coleka.webp",
      "lorcana/cards/fr/1/001/art.carddass.jpg",
      "lorcana/cards/fr/1/001/thumb.webp",
      "lorcana/cards/fr/1/001/mask.webp",
      "lorcana/cards/en/1/001/art.webp",
      "lorcana/cards/fr/1/002/art.other.webp",
    ]);
    const files = listCatalogueCardFaceFiles(
      "lorcana",
      row({ artUrl: "/assets/lorcana/cards/fr/1/001/art.coleka.webp" }),
    );
    expect(files.map((f) => `${f.lang}:${f.role}:${f.file}`)).toEqual([
      "fr:face:art.coleka.webp",
      "fr:face:art.carddass.jpg",
      "en:face:art.webp",
    ]);
    expect(files[0]).toMatchObject({ shown: true, source: "coleka" });
    expect(files[1]).toMatchObject({ shown: false, source: "carddass" });
    expect(files[2]).toMatchObject({ source: "legacy" });
    expect(files[2]!.url).toBe("/assets/lorcana/cards/en/1/001/art.webp");
  });

  it("nomme le tirage d'origine d'une face copiée dans le dossier de la carte", () => {
    dataRootWith([
      "lorcana/cards/fr/1/001/art.shop.webp",
      "lorcana/cards/fr/1/001/art.other.webp",
    ]);
    const files = listCatalogueCardFaceFiles(
      "lorcana",
      row({
        artUrl: "/assets/lorcana/cards/fr/1/001/art.shop.webp",
        artFallbackFrom: "lorcana:2-006",
      }),
    );
    expect(files.map((f) => [f.file, f.shown, f.borrowedFrom])).toEqual([
      ["art.shop.webp", true, "lorcana:2-006"],
      ["art.other.webp", false, undefined],
    ]);
  });

  it("keeps card-specific backs and illustration B, never pack/set backs", () => {
    dataRootWith([
      "lorcana/cards/back.webp",
      "lorcana/cards/fr/1/back.fr.webp",
      "lorcana/cards/fr/1/001/art.tcdb.jpg",
      "lorcana/cards/fr/1/001/art.tcdb-b.jpg",
      "lorcana/cards/fr/1/001/back.tcdb.jpg",
    ]);
    const files = listCatalogueCardFaceFiles("lorcana", row({}));
    expect(files.map((f) => `${f.role}:${f.file}:${f.source}`)).toEqual([
      "face:art.tcdb.jpg:tcdb",
      "face-b:art.tcdb-b.jpg:tcdb",
      "back:back.tcdb.jpg:tcdb",
    ]);
  });

  it("sépare les cartes qui n'ont que le numéro en commun (japonais)", () => {
    dataRootWith([
      "pokemon/cards/fr/neo4/107/art.tcgdex.webp",
      "pokemon/cards/en/neo4/107/art.tcgdex.webp",
      "pokemon/cards/ja/neo4/107/art.dittobase.webp",
    ]);
    const langsFor = (lang: string) =>
      listCatalogueCardFaceFiles(
        "pokemon",
        row({ printKey: "pokemon:neo4-107", set: "neo4", card: "107", lang }),
      ).map((face) => face.lang);
    expect(langsFor("fr")).toEqual(["fr", "en"]);
    expect(langsFor("ja")).toEqual(["ja"]);
  });

  it("reads set-first trees (Pokémon) and the folder the art URL points at", () => {
    dataRootWith([
      "pokemon/cards/sv1/en/001/art.webp",
      "pokemon/cards/sv1/fr/001/art.tcgdex.webp",
    ]);
    const files = listCatalogueCardFaceFiles(
      "pokemon",
      row({ printKey: "pokemon:sv1-001", set: "sv1", card: "001" }),
    );
    expect(files.map((f) => `${f.lang}:${f.file}`)).toEqual([
      "fr:art.tcgdex.webp",
      "en:art.webp",
    ]);
  });

  it("marks the file a /prints/ role URL resolves to as shown", () => {
    dataRootWith([
      "lorcana/cards/fr/1/001/art.only.webp",
      "lorcana/cards/fr/1/001/back.x.webp",
    ]);
    const files = listCatalogueCardFaceFiles(
      "lorcana",
      row({ artUrl: "/assets/lorcana/prints/1-001-fr/face" }),
    );
    expect(files.map((f) => `${f.file}:${f.shown}`)).toEqual([
      "art.only.webp:true",
      "back.x.webp:false",
    ]);
  });

  it("lists a face borrowed from another print as shown, outside the counts", () => {
    dataRootWith([
      "lorcana/cards/fr/1/001/back.x.webp",
      "lorcana/cards/fr/2/001/art.donor.webp",
      "lorcana/cards/fr/2/001/art.other.webp",
    ]);
    const tile = row({
      artUrl: "/assets/lorcana/cards/fr/2/001/art.donor.webp",
      artFallbackFrom: "lorcana:2-001",
    });
    const files = listCatalogueCardFaceFiles("lorcana", tile);
    expect(files.map((f) => `${f.file}:${f.shown}:${f.borrowedFrom}`)).toEqual([
      "art.donor.webp:true:lorcana:2-001",
      "back.x.webp:false:undefined",
    ]);
    const [counted] = attachCatalogueFaceFiles("lorcana", [tile]);
    expect(counted).toMatchObject({
      faceCount: 0,
      faceCountAllLangs: 0,
      specificBackCount: 1,
    });
  });

  it("counts a remote-only face (no disk bytes) once", () => {
    dataRootWith([]);
    const files = listCatalogueCardFaceFiles(
      "lorcana",
      row({ artUrl: "https://cdn.example.test/cards/001.png" }),
    );
    expect(files).toEqual([
      expect.objectContaining({
        lang: "fr",
        role: "face",
        source: "cdn.example.test",
        url: "https://cdn.example.test/cards/001.png",
        shown: true,
      }),
    ]);
  });

  it("ignores traversal in set / card segments", () => {
    dataRootWith(["lorcana/cards/fr/1/001/art.webp"]);
    expect(
      listCatalogueCardFaceFiles(
        "lorcana",
        row({ set: "..", card: "../1/001" }),
      ),
    ).toEqual([]);
  });
});

describe("attachCatalogueFaceFiles", () => {
  it("adds tile / all-locale face counts and specific back count", () => {
    dataRootWith([
      "lorcana/cards/fr/1/001/art.a.webp",
      "lorcana/cards/fr/1/001/art.b.webp",
      "lorcana/cards/fr/1/001/back.x.webp",
      "lorcana/cards/en/1/001/art.c.webp",
    ]);
    const [face, back] = attachCatalogueFaceFiles("lorcana", [
      row({}),
      row({ kind: "pack-back", printKey: "back", card: "back" }),
    ]);
    expect(face).toMatchObject({
      faceCount: 2,
      faceCountAllLangs: 3,
      specificBackCount: 1,
    });
    expect(face!.faceFiles).toHaveLength(4);
    expect(back!.faceFiles).toBeUndefined();
    expect(back!.faceCount).toBeUndefined();
  });
});

describe("attachCatalogueFaceFiles — dos de set", () => {
  it("liste les candidats de dos commun du set, le dos affiché en tête", () => {
    const root = dataRootWith([
      "lorcana/cards/fr/1/back.tcdb.jpg",
      "lorcana/cards/fr/1/back.ja.webp",
      "lorcana/cards/1/back.webp",
      "lorcana/cards/fr/1/001/art.webp",
    ]);
    writeFileSync(path.join(root, "lorcana/cards/fr/1/back.tcdb.jpg"), "tcdb");
    const [back] = attachCatalogueFaceFiles("lorcana", [
      row({
        printKey: "lorcana:__set-back-1__",
        card: "back",
        kind: "set-back",
        label: "Dos · 1",
        artUrl: "/assets/lorcana/backs/sets/1/fr",
      }),
    ]);
    expect(
      back!.faceFiles?.map((f) => `${f.role}:${f.source}:${f.shown}`),
    ).toEqual(["common-back:legacy:true", "common-back:tcdb:false"]);
    expect(back!.faceFiles?.map((f) => f.url)).toEqual([
      "/assets/lorcana/cards/1/back.webp",
      "/assets/lorcana/cards/fr/1/back.tcdb.jpg",
    ]);
    expect(back).toMatchObject({ faceCount: 2, specificBackCount: 0 });
  });

  it("une tuile de dos partagée entre langues (—) cherche dans chaque dossier de langue", () => {
    const root = dataRootWith([
      "lorcana/cards/1/back.webp",
      "lorcana/cards/fr/1/back.tcdb.jpg",
      "lorcana/cards/fr/1/001/art.webp",
    ]);
    writeFileSync(path.join(root, "lorcana/cards/fr/1/back.tcdb.jpg"), "tcdb");
    const [back] = attachCatalogueFaceFiles("lorcana", [
      row({ printKey: "lorcana:__set-back-1__", kind: "set-back", lang: "—" }),
    ]);
    expect(
      back!.faceFiles?.map((f) => `${f.lang}:${f.file}:${f.shown}`),
    ).toEqual(["—:back.webp:true", "fr:back.tcdb.jpg:false"]);
  });

  it("une copie identique du dos servi (ancien emplacement) n'est pas un candidat", () => {
    const root = dataRootWith([
      "lorcana/cards/fr/1/back.webp",
      "lorcana/cards/1/back.webp",
      "lorcana/cards/fr/1/back.tcdb.jpg",
    ]);
    writeFileSync(path.join(root, "lorcana/cards/fr/1/back.tcdb.jpg"), "tcdb");
    const [back] = attachCatalogueFaceFiles("lorcana", [
      row({ printKey: "lorcana:__set-back-1__", kind: "set-back", lang: "—" }),
    ]);
    expect(back!.faceFiles?.map((f) => `${f.url}:${f.shown}`)).toEqual([
      "/assets/lorcana/cards/fr/1/back.webp:true",
      "/assets/lorcana/cards/fr/1/back.tcdb.jpg:false",
    ]);
    expect(back!.faceCount).toBe(2);
  });

  it("une copie identique seule n'ouvre pas de fenêtre", () => {
    dataRootWith(["lorcana/cards/fr/1/back.webp", "lorcana/cards/1/back.webp"]);
    const [back] = attachCatalogueFaceFiles("lorcana", [
      row({ printKey: "lorcana:__set-back-1__", kind: "set-back", lang: "—" }),
    ]);
    expect(back!.faceFiles).toBeUndefined();
  });

  it("un dos de set sans autre candidat n'ouvre pas de fenêtre", () => {
    dataRootWith(["lorcana/cards/fr/1/back.webp"]);
    const [back] = attachCatalogueFaceFiles("lorcana", [
      row({ printKey: "lorcana:__set-back-1__", kind: "set-back" }),
    ]);
    expect(back!.faceFiles).toBeUndefined();
  });
});

describe("versionCatalogueRowUrls", () => {
  it("versionne l'art, la vignette et chaque face locale ; laisse le reste", () => {
    dataRootWith([
      "lorcana/cards/fr/1/001/art.ebay.jpg",
      "lorcana/cards/fr/1/001/thumb.webp",
    ]);
    const [out] = versionCatalogueRowUrls([
      row({
        artUrl: "/assets/lorcana/cards/fr/1/001/art.ebay.jpg",
        thumbUrl: "/assets/lorcana/cards/fr/1/001/thumb.webp",
        faceFiles: [
          {
            lang: "fr",
            role: "face",
            file: "art.ebay.jpg",
            source: "ebay",
            url: "/assets/lorcana/cards/fr/1/001/art.ebay.jpg",
            shown: true,
          },
          {
            lang: "fr",
            role: "face",
            file: "x.jpg",
            source: "remote",
            url: "https://cdn.example/x.jpg",
            shown: false,
          },
        ],
      }),
    ]);
    expect(out!.artUrl).toMatch(/art\.ebay\.jpg\?v=[a-z0-9]+$/);
    expect(out!.thumbUrl).toMatch(/thumb\.webp\?v=[a-z0-9]+$/);
    expect(out!.faceFiles?.[0]?.url).toBe(out!.artUrl);
    expect(out!.faceFiles?.[1]?.url).toBe("https://cdn.example/x.jpg");
  });
});
