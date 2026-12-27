import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CardRelations, RelationProof } from "@/types/cardRelations";
import type { ProviderModule } from "@/types/providerModule";

import { openCardRelations, writeCardRelations } from "./relationsStore";
import { syncDeclaredCardRelations } from "./relationsSync";

const proof: RelationProof = {
  provider: "src",
  basis: "source",
  observedAt: "2026-12-26T00:00:00.000Z",
  confidence: 0.9,
  url: "https://example.org/cards.json",
};
const deduced: RelationProof = { ...proof, basis: "deduced", confidence: 0.6 };

const relations: CardRelations = {
  facets: [{ kind: "ink", label: { fr: "Encre" } }],
  linkKinds: [
    { kind: "cites", label: { fr: "Cite" }, reverseLabel: { fr: "Citée par" } },
  ],
  groups: [
    // Déduit d'abord : l'appartenance attestée doit gagner quand même.
    {
      kind: "card",
      key: "by-name",
      label: { en: "A" },
      prints: ["g:1-1", "g:p-9"],
      proof: deduced,
    },
    {
      kind: "card",
      key: "a",
      label: { en: "A" },
      prints: ["g:1-1", "g:2-1"],
      proof,
    },
    {
      kind: "character",
      key: "anna",
      label: { en: "Anna" },
      prints: ["g:3-1"],
      proof,
    },
    {
      kind: "ink",
      key: "amber",
      label: { en: "Amber" },
      prints: ["g:1-1"],
      proof,
    },
  ],
  links: [
    {
      from: { kind: "card", key: "a" },
      to: { kind: "character", key: "anna" },
      kind: "cites",
      proof,
    },
  ],
  decks: [
    {
      key: "d1",
      name: { en: "Deck" },
      url: "https://example.org/decks/1",
      cards: [{ card: "a", quantity: 4 }],
      proof,
    },
  ],
};

let root: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "relations-"));
  vi.stubEnv("PLACARR_DATA_DIR", root);
});
afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, { recursive: true, force: true });
});

describe("relationsStore", () => {
  it("rend ce qui a été écrit, preuve comprise", () => {
    expect(writeCardRelations("demo", [relations])).toEqual({
      prints: 4,
      groups: { card: 2, character: 1, ink: 1 },
      links: { cites: 1 },
      decks: 1,
    });
    const reader = openCardRelations("demo")!;
    expect(reader.cardOf("g:1-1")).toBe("a");
    expect(reader.cardOf("g:p-9")).toBe("by-name");
    expect(
      reader.groupsOf("g:1-1").map((g) => [g.kind, g.key, g.proof.basis]),
    ).toEqual([
      ["card", "by-name", "deduced"],
      ["card", "a", "source"],
      ["ink", "amber", "source"],
    ]);
    const [link] = reader.links({ kind: "card", key: "a" }, "from");
    expect(link).toMatchObject({
      to: { kind: "character", key: "anna" },
      reverseLabel: { fr: "Citée par" },
      proof,
    });
    expect(reader.decksWith("a")).toMatchObject([
      { key: "d1", quantity: 4, url: "https://example.org/decks/1" },
    ]);
  });

  it("n'écrase jamais un index plein par un vide", () => {
    writeCardRelations("demo", [relations]);
    expect(() => writeCardRelations("demo", [{ groups: [] }])).toThrow(
      /Refusing/,
    );
  });

  it.each([
    ["page d'accueil", { url: "https://example.org/" }, /lien ouvrable/],
    ["confiance nulle", { confidence: 0 }, /confiance/],
    ["date absente", { observedAt: "" }, /date de relevé/],
  ])("refuse une preuve invalide : %s", (_name, patch, message) => {
    const group = { ...relations.groups[0]!, proof: { ...proof, ...patch } };
    expect(() => writeCardRelations("demo", [{ groups: [group] }])).toThrow(
      message,
    );
  });

  it("refuse une facette non déclarée et un lien vers un groupe absent", () => {
    expect(() =>
      writeCardRelations("demo", [{ ...relations, facets: [] }]),
    ).toThrow(/facette « ink » non déclarée/);
    expect(() =>
      writeCardRelations("demo", [
        {
          ...relations,
          groups: relations.groups.filter((g) => g.kind !== "character"),
        },
      ]),
    ).toThrow(/groupe character:anna absent/);
    const deck = {
      ...relations.decks![0]!,
      cards: [{ card: "z", quantity: 1 }],
    };
    expect(() =>
      writeCardRelations("demo", [{ ...relations, decks: [deck] }]),
    ).toThrow(/carte z absente/);
  });
});

describe("syncDeclaredCardRelations", () => {
  const mdl = (build: () => CardRelations | null) =>
    ({
      info: { id: "p" },
      cardRelations: { build },
    }) as unknown as ProviderModule;

  it("construit l'index déclaré et en dit les totaux", async () => {
    const [line] = await syncDeclaredCardRelations(
      "demo",
      {},
      { modules: () => [mdl(() => relations)] },
    );
    expect(line).toContain("4 tirages");
    expect(line).toContain("1 cites");
    expect(openCardRelations("demo")).not.toBeNull();
  });

  it("ne fait rien sur une Sync partielle ni sans déclaration", async () => {
    const build = vi.fn(() => relations);
    const modules = () => [mdl(build)];
    expect(
      await syncDeclaredCardRelations("demo", { only: ["x"] }, { modules }),
    ).toEqual([]);
    expect(build).not.toHaveBeenCalled();
    expect(
      await syncDeclaredCardRelations("demo", {}, { modules: () => [] }),
    ).toEqual([]);
  });

  it("laisse l'index en place quand la source manque ou échoue", async () => {
    writeCardRelations("demo", [relations]);
    const run = (build: () => CardRelations | null) =>
      syncDeclaredCardRelations("demo", {}, { modules: () => [mdl(build)] });
    expect((await run(() => null))[0]).toContain("pas encore relevée");
    expect(
      (
        await run(() => {
          throw new Error("illisible");
        })
      )[0],
    ).toContain("illisible");
    expect(openCardRelations("demo")!.cardOf("g:1-1")).toBe("a");
  });
});
