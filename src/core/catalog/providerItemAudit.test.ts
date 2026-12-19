import { describe, expect, it } from "vitest";

import {
  pickProviderAuditItems,
  summarizeProviderItemAudit,
  type ProviderItemAuditRow,
} from "./providerItemAudit";

const item = (name: string, barcode: string | null) => ({
  name,
  barcode,
  printKey: null,
  setCode: null,
});

describe("pickProviderAuditItems", () => {
  it("prend deux objets par étagère, un avec code-barres et un sans", () => {
    const picked = pickProviderAuditItems([
      {
        name: "Mangas",
        type: "books",
        items: [item("A", "978"), item("B", null), item("C", "979")],
      },
      { name: "Vide", type: "books", items: [] },
    ]);
    expect(picked.map((p) => `${p.shelf}:${p.name}`)).toEqual([
      "Mangas:A",
      "Mangas:B",
    ]);
  });

  it("un seul objet par étagère de cartes, et à défaut l'autre sorte", () => {
    const picked = pickProviderAuditItems([
      {
        name: "Naruto",
        type: "tcg",
        items: [item("X", null), item("Y", null)],
      },
      { name: "DS", type: "games", items: [item("P", null), item("Q", null)] },
    ]);
    expect(picked.map((p) => p.name)).toEqual(["X", "P", "Q"]);
  });
});

describe("summarizeProviderItemAudit", () => {
  const row = (
    provider: string,
    outcome: ProviderItemAuditRow["outcome"],
    ms: number,
    aligned?: boolean,
  ): ProviderItemAuditRow => ({
    item: "i",
    shelf: "s",
    type: "books",
    barcode: null,
    provider,
    outcome,
    ms,
    aligned,
  });

  it("compte par source et donne la médiane des durées", () => {
    const summary = summarizeProviderItemAudit([
      row("bnf", "ok", 100, true),
      row("bnf", "ok", 300, false),
      row("bnf", "empty", 200),
      row("bnf", "timeout", 60_000),
      row("aaa", "error", 50),
    ]);
    expect(summary).toEqual([
      {
        provider: "aaa",
        calls: 1,
        ok: 0,
        aligned: 0,
        empty: 0,
        error: 1,
        timeout: 0,
        noAdapter: 0,
        medianMs: 50,
      },
      {
        provider: "bnf",
        calls: 4,
        ok: 2,
        aligned: 1,
        empty: 1,
        error: 0,
        timeout: 1,
        noAdapter: 0,
        medianMs: 250,
      },
    ]);
  });
});
