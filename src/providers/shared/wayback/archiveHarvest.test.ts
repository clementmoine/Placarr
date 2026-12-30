import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterEach, beforeEach, expect, it } from "vitest";

import {
  catalogueSourceFiles,
  harvestCatalogueUrls,
  textChunks,
} from "./archiveHarvest";
import { createArchivePolicy } from "./archivePolicy";
import { createArchiveStore } from "./archiveStore";

const targetOf = createArchivePolicy([]);

let root: string;
const write = (file: string, text: string) => {
  const target = path.join(root, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, text);
};

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "placarr-harvest-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

it("relève listes, index et travail commité, pas le reste", async () => {
  write(
    "data/jeu/ligne/sources/liste.json",
    JSON.stringify({ image: "https://a.example/1.jpg" }).replaceAll("/", "\\/"),
  );
  write("data/jeu/ligne/cards/x/sources/non.json", '"https://a.example/2.jpg"');
  write("data/jeu/autre.json", '"https://a.example/3.jpg"');
  write("data/jeu/ligne/faces-fr.json", '"https://d.example/6.jpg"');
  write("data/jeu/ligne/card-visual-index.json", '"https://d.example/7.jpg"');
  write(
    "providers/jeu/curated/sources/annonces.json",
    '["https://www.ebay.fr/itm/123","https://web.archive.org/web/20200101000000/http://b.example/4.jpg"]',
  );
  mkdirSync(path.join(root, "data/jeu/ligne"), { recursive: true });
  const db = new DatabaseSync(path.join(root, "data/jeu/ligne/catalog.sqlite"));
  db.exec(`CREATE TABLE prints (id INTEGER, art TEXT);
    INSERT INTO prints VALUES (1, 'https://c.example/5.png'), (2, 'local.webp');`);
  db.close();

  const files = await catalogueSourceFiles({
    data: path.join(root, "data"),
    providers: path.join(root, "providers"),
  });
  const store = createArchiveStore(new DatabaseSync(":memory:"));
  expect(await harvestCatalogueUrls(store, { files, targetOf })).toBe(4);
  for (const url of [
    "https://d.example/6.jpg",
    "https://a.example/1.jpg",
    "https://c.example/5.png",
    "https://www.ebay.fr/itm/123",
  ]) {
    expect(store.find(url)?.status, url).toBe("pending");
  }
  expect(store.find("http://b.example/4.jpg")?.status).toBe("archived");
  expect(store.find("https://a.example/2.jpg")).toBeNull();
  expect(store.find("https://a.example/3.jpg")).toBeNull();
  expect(store.find("https://d.example/7.jpg")).toBeNull();
  // Une seconde récolte n'ajoute rien.
  expect(await harvestCatalogueUrls(store, { files, targetOf })).toBe(0);
});

it("découpe un gros texte sans couper une adresse", () => {
  const urls = Array.from(
    { length: 50 },
    (_, i) => `https://a.example/${i}.jpg`,
  );
  const chunks = [...textChunks(JSON.stringify(urls), 100)];
  expect(chunks.length).toBeGreaterThan(5);
  expect(chunks.join("")).toBe(JSON.stringify(urls));
  expect(
    chunks.flatMap((chunk) => chunk.match(/https:[^"]+jpg/g) ?? []),
  ).toEqual(urls);
});
