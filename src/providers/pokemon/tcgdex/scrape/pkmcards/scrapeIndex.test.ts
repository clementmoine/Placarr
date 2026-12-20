import { beforeEach, describe, expect, it, vi } from "vitest";

const scrapeDbscardsIndex = vi.fn();

vi.mock("@/providers/shared/tcgcards/scrapeList", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  scrapeDbscardsIndex: (...args: unknown[]) => scrapeDbscardsIndex(...args),
}));

import { scrapePkmcardsCardIndex } from "../faces";

describe("scrapePkmcardsCardIndex", () => {
  beforeEach(() => {
    scrapeDbscardsIndex.mockReset();
    scrapeDbscardsIndex.mockResolvedValue({
      lang: "fr",
      cards: 3,
      pages: 0,
      priced: 0,
      withBack: 0,
      file: "/tmp/pkmcards-fr.json",
    });
  });

  // 2026-12-21 : la liste (cotes comprises) était figée au 22 novembre — un
  // fichier présent, quel que soit son âge, coupait court au crawl. L'âge
  // maximal est la règle de la liste partagée : c'est elle qui décide.
  it("laisse la liste partagée juger de la fraîcheur du fichier", async () => {
    await scrapePkmcardsCardIndex({ lang: "fr" });
    expect(scrapeDbscardsIndex).toHaveBeenCalledTimes(1);
    expect(scrapeDbscardsIndex.mock.calls[0]?.[0]).toMatchObject({
      packId: "pokemon",
      lang: "fr",
      force: false,
    });
  });

  it("transmet force pour relire la liste", async () => {
    await scrapePkmcardsCardIndex({ lang: "fr", force: true });
    expect(scrapeDbscardsIndex.mock.calls[0]?.[0]).toMatchObject({
      force: true,
    });
  });
});
