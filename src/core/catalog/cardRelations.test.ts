import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  relationsReader,
  writeCardRelations,
  type RelationsReader,
} from "@/providers/shared/cardCatalogue/relationsStore";
import type {
  CardRelations,
  RelationGroup,
  RelationProof,
} from "@/types/cardRelations";

import {
  readCardsWithFacets,
  readDeckCards,
  readPrintRelations,
  relationPrintRef,
} from "./cardRelations";

const proof: RelationProof = {
  provider: "src",
  basis: "source",
  observedAt: "2026-12-26T00:00:00.000Z",
  confidence: 0.9,
  url: "https://example.org/cards.json",
};
const deduced: RelationProof = { ...proof, basis: "deduced", confidence: 0.6 };

const group = (
  kind: string,
  key: string,
  prints: string[],
  by = proof,
): RelationGroup => ({ kind, key, label: { en: key }, prints, proof: by });

const relations: CardRelations = {
  facets: [
    { kind: "ink", label: { en: "Ink" } },
    { kind: "trait", label: { en: "Trait" } },
  ],
  linkKinds: [
    { kind: "cites", label: { en: "Cites" }, reverseLabel: { en: "Cited by" } },
    { kind: "goes-with", label: { en: "Goes with" } },
  ],
  groups: [
    group("card", "elsa-snow", ["g:s1-1", "g:s1-201", "g:s9-4"]),
    group("card", "elsa-snow", ["g:p2-7"], deduced),
    group("card", "elsa-ice", ["g:s2-5", "g:s2-205"]),
    group("card", "anna-heir", ["g:s1-2"]),
    group("character", "elsa", [
      "g:s1-1",
      "g:s1-201",
      "g:s9-4",
      "g:p2-7",
      "g:s2-5",
      "g:s2-205",
    ]),
    group("character", "anna", ["g:s1-2"]),
    group("trait", "queen", ["g:s1-1", "g:s2-5"]),
    group("ink", "amber", ["g:s1-1", "g:s1-2"]),
  ],
  links: [
    {
      from: { kind: "card", key: "anna-heir" },
      to: { kind: "character", key: "elsa" },
      kind: "cites",
      proof,
    },
    {
      from: { kind: "card", key: "anna-heir" },
      to: { kind: "card", key: "elsa-ice" },
      kind: "goes-with",
      proof,
    },
  ],
  decks: [
    {
      key: "d",
      name: { en: "Deck" },
      url: "https://example.org/decks/1",
      cards: [{ card: "elsa-snow", quantity: 3 }],
      proof,
    },
  ],
};

let root: string;
let db: DatabaseSync;
let readers: RelationsReader[];
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "relations-core-"));
  vi.stubEnv("PLACARR_DATA_DIR", root);
  writeCardRelations("demo", [relations]);
  db = new DatabaseSync(path.join(root, "demo", "relations.sqlite"), {
    readOnly: true,
  });
  readers = [relationsReader(db)];
});
afterEach(() => {
  db.close();
  vi.unstubAllEnvs();
  fs.rmSync(root, { recursive: true, force: true });
});

const shape = (printKey: string) =>
  Object.fromEntries(
    readPrintRelations(printKey, readers).rows.map((row) => [
      row.id,
      row.cards.map((card) => card.prints),
    ]),
  );

describe("readPrintRelations", () => {
  it("sépare variantes de la série et rééditions, et compte des cartes", () => {
    expect(shape("g:s1-1")).toEqual({
      variants: [["g:s1-201"]],
      reprints: [["g:s9-4"], ["g:p2-7"]],
      // Une carte par entrée, toutes ses versions dedans ; pas la carte lue.
      "character:elsa": [["g:s2-5", "g:s2-205"]],
      "cites<": [["g:s1-2"]],
    });
  });

  it("dit déduit un lien dont une seule des deux moitiés l'est", () => {
    const bases = (printKey: string) =>
      readPrintRelations(printKey, readers)
        .rows.filter((row) => row.kind === "reprints")
        .flatMap((row) => row.cards.map((c) => [c.prints[0], c.proof.basis]));
    expect(bases("g:s1-1")).toEqual([
      ["g:s9-4", "source"],
      ["g:p2-7", "deduced"],
    ]);
    expect(bases("g:p2-7").every(([, basis]) => basis === "deduced")).toBe(
      true,
    );
  });

  it("réunit un lien sans sens dans une rangée, lue des deux bouts", () => {
    expect(shape("g:s1-2")["goes-with"]).toEqual([["g:s2-5", "g:s2-205"]]);
    expect(shape("g:s2-5")["goes-with"]).toEqual([["g:s1-2"]]);
  });

  it("suit un lien vers toutes les cartes du groupe visé", () => {
    const row = readPrintRelations("g:s1-2", readers).rows.find(
      (entry) => entry.id === "cites>character:elsa",
    );
    expect(row).toMatchObject({
      label: { en: "elsa" },
      linkLabel: { en: "Cites" },
    });
    expect(row!.cards).toHaveLength(2);
  });

  it("rend les facettes dans l'ordre déclaré, et les decks", () => {
    const { facets, decks } = readPrintRelations("g:s1-1", readers);
    expect(facets.map((facet) => [facet.kind, facet.key])).toEqual([
      ["ink", "amber"],
      ["trait", "queen"],
    ]);
    expect(decks).toMatchObject([{ key: "d", quantity: 3 }]);
  });

  it("ne dit rien d'un tirage inconnu", () => {
    expect(readPrintRelations("g:s1-999", readers)).toEqual({
      rows: [],
      facets: [],
      decks: [],
    });
  });
});

describe("readDeckCards", () => {
  it("rend chaque carte avec toutes ses versions et sa quantité", () => {
    expect(readDeckCards("g:s1-1", "d", readers)?.cards).toMatchObject([
      { prints: ["g:s1-1", "g:s1-201", "g:s9-4", "g:p2-7"], quantity: 3 },
    ]);
    expect(readDeckCards("g:s1-1", "inconnu", readers)).toBeNull();
  });
});

describe("readCardsWithFacets", () => {
  it("garde les cartes qui ont toutes les facettes", () => {
    const keys = (...facets: { kind: string; key: string }[]) =>
      readCardsWithFacets("g:s1-1", facets, readers)?.cards.flatMap(
        (card) => card.prints,
      );
    const amber = { kind: "ink", key: "amber" };
    expect(keys(amber)).toEqual(["g:s1-1", "g:s1-2"]);
    expect(keys(amber, { kind: "trait", key: "queen" })).toEqual(["g:s1-1"]);
    expect(keys()).toBeUndefined();
  });
});

describe("un numéro qui nomme deux cartes selon la langue (ADR-062)", () => {
  beforeEach(() => {
    writeCardRelations("double", [
      {
        groups: [
          group("card", "anna", ["g:s1-1"]),
          group("card", "olaf", ["g:s1-1@ja", "g:s1-3@ja", "g:s2-3"]),
          group("card", "sven", ["g:s1-9"]),
          group("character", "anna", ["g:s1-1", "g:s1-9"]),
        ],
      },
    ]);
    db.close();
    db = new DatabaseSync(path.join(root, "double", "relations.sqlite"), {
      readOnly: true,
    });
    readers = [relationsReader(db)];
  });

  it("lit la carte de la langue demandée", () => {
    expect(relationPrintRef("g:s1-1", "ja", readers)).toBe("g:s1-1@ja");
    expect(relationPrintRef("g:s1-1", null, readers)).toBe("g:s1-1");
    // Clé que seule cette langue porte : rien à distinguer.
    expect(relationPrintRef("g:s1-9", "ja", readers)).toBe("g:s1-9");
  });

  it("ne mêle pas les liens des deux cartes", () => {
    expect(shape("g:s1-1")).toEqual({ "character:anna": [["g:s1-9"]] });
    expect(shape("g:s1-1@ja")).toEqual({
      variants: [["g:s1-3@ja"]],
      reprints: [["g:s2-3"]],
    });
  });
});
