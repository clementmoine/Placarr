import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildNeuronFacts } from "@/providers/yugioh/sources/neuron/cardFacts";

let dir: string;
let dbPath: string;

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "neuron-facts-"));
  dbPath = path.join(dir, "cards.sqlite");
  const db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE MstCardInfo (language TEXT, card_id INT, card_text TEXT);
    CREATE TABLE CardSet (language TEXT, card_number TEXT, card_id INT, rarity_id INT, card_image_id INT);
    CREATE TABLE MstRarity (language TEXT, rarity_id INT, rarity_name TEXT);
    INSERT INTO MstCardInfo VALUES ('fr', 4041, 'Mage suprême en termes d''attaque et de défense.');
    INSERT INTO MstCardInfo VALUES ('en', 4041, 'The ultimate wizard in terms of attack and defense.');
    INSERT INTO MstRarity VALUES ('fr', 4, 'Ultra Rare'), ('en', 4, 'Ultra Rare');
    INSERT INTO CardSet VALUES ('fr', '25TH-FR001', 4041, 4, 9);
    INSERT INTO CardSet VALUES ('en', '25TH-EN001', 4041, 4, 9);
  `);
  db.close();
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("faits de cartes Neuron", () => {
  it("range le texte par langue, clé en minuscules", () => {
    const facts = buildNeuronFacts(dbPath, "2026-12-29", ["en", "fr"]);
    expect(facts.fr.cards["25th-fr001"]).toEqual({
      text: "Mage suprême en termes d'attaque et de défense.",
      rarity: "Ultra Rare",
      artId: 9,
    });
    expect(facts.en.cards["25th-en001"]?.text).toBe(
      "The ultimate wizard in terms of attack and defense.",
    );
    expect(facts.fr.locale).toBe("fr");
    expect(facts.fr.count).toBe(1);
  });

  it("n'inclut pas une langue absente de la base", () => {
    const facts = buildNeuronFacts(dbPath, "2026-12-29", ["de"]);
    expect(facts.de.count).toBe(0);
  });
});
