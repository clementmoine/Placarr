import { expect, it, vi } from "vitest";

vi.mock("@/core/catalog/printLanguagePricing", () => ({
  copyLanguageGroup: (
    printKey: string | null | undefined,
    language: string | null | undefined,
  ) => (printKey?.startsWith("jeu:") && language === "ja" ? "ja" : null),
}));

const { presentItemFromStorage } = await import("./present");
const { groupCopies } = await import("./groupCopies");

const presented = (over: {
  id: string;
  language: string | null;
  printKey?: string | null;
}) =>
  presentItemFromStorage({
    name: "Carte",
    printKey: "jeu:1-1",
    setCode: "1",
    metadata: null,
    shelf: { type: "tcg", name: "Jeu" },
    ...over,
  });

it("sépare sur l'étagère le même numéro dans une langue qui a le sien (ADR-062)", () => {
  const groups = groupCopies([
    presented({ id: "ja1", language: "ja" }),
    presented({ id: "fr", language: "fr" }),
    presented({ id: "en", language: "en" }),
    presented({ id: "ja2", language: "ja" }),
  ]);
  expect(groups.map((g) => g.copies.map((c) => c.id))).toEqual([
    ["ja1", "ja2"],
    ["fr", "en"],
  ]);
});

it("rend `null` plutôt que rien : le cache client fusionne, une langue corrigée doit s'effacer", () => {
  expect(presented({ id: "a", language: "ja" })).toHaveProperty(
    "numberingLanguage",
    "ja",
  );
  expect(presented({ id: "a", language: "fr" })).toHaveProperty(
    "numberingLanguage",
    null,
  );
});

it("n'ajoute rien à un objet sans tirage", () => {
  expect(
    presented({ id: "a", language: "ja", printKey: null }),
  ).not.toHaveProperty("numberingLanguage");
});
