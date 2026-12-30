import { expect, it, vi } from "vitest";

import type { ProviderModule } from "@/types/providerModule";

const owner = {
  info: { id: "proprietaire", types: ["tcg"] },
  printGames: ["jeu"],
  catalog: { hubPacks: [{ id: "jeu", ownNumberingLocales: ["ja"] }] },
};
vi.mock("@/core/catalog/registry", () => ({ PROVIDER_MODULES: [owner] }));

const { copyLanguageGroup, quotesPrintLanguage } =
  await import("./printLanguagePricing");

const pricer = (pricedPrintLanguages?: string[]) =>
  ({ info: { id: "prix", pricedPrintLanguages } }) as unknown as ProviderModule;

it("réserve une langue à numérotation propre aux sources qui la cotent", () => {
  expect(quotesPrintLanguage(pricer(), "jeu:1-1", "ja")).toBe(false);
  expect(quotesPrintLanguage(pricer(["ja"]), "jeu:1-1", "JA")).toBe(true);
  expect(quotesPrintLanguage(pricer(["ja"]), "jeu:1-1", "fr")).toBe(false);
  expect(quotesPrintLanguage(pricer(["ja"]), "jeu:1-1", null)).toBe(false);
});

it("ne change rien ailleurs", () => {
  expect(quotesPrintLanguage(pricer(), "jeu:1-1", "fr")).toBe(true);
  expect(quotesPrintLanguage(pricer(), "jeu:1-1", null)).toBe(true);
  expect(quotesPrintLanguage(pricer(), "autre:1-1", "ja")).toBe(true);
  expect(quotesPrintLanguage(pricer(), null, "ja")).toBe(true);
});

it("range à part les exemplaires d'une langue à numérotation propre", () => {
  expect(copyLanguageGroup("jeu:1-1", "JA")).toBe("ja");
  expect(copyLanguageGroup("jeu:1-1", "fr")).toBeNull();
  expect(copyLanguageGroup("autre:1-1", "ja")).toBeNull();
});
