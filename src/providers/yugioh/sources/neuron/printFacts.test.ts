import { describe, expect, it } from "vitest";

import { neuronFactsToMetadata } from "@/providers/yugioh/sources/neuron/printFacts";

describe("faits Neuron affichés", () => {
  it("émet le texte d'effet comme fait de provenance Neuron", () => {
    const facts = neuronFactsToMetadata({
      text: "Mage suprême en termes d'attaque et de défense.",
      rarity: "Ultra Rare",
      artId: 9,
    });
    expect(facts).toHaveLength(1);
    expect(facts[0]).toMatchObject({
      kind: "card-text",
      label: "Texte",
      value: "Mage suprême en termes d'attaque et de défense.",
      source: "neuron",
    });
  });

  it("n'émet rien sans texte", () => {
    expect(neuronFactsToMetadata({ rarity: "Rare" })).toEqual([]);
    expect(neuronFactsToMetadata(null)).toEqual([]);
  });
});
