import { beforeEach, describe, expect, it, vi } from "vitest";

const faceDonor = vi.hoisted(() => vi.fn());
vi.mock("@/core/catalog/cataloguePackHooksStore", async (original) => ({
  ...(await original<object>()),
  cataloguePackServerHooks: () => ({ faceDonor }),
}));

import { catalogueFaceRow } from "./catalogueIdentityBrowse";

const row = (artUrl: string) =>
  catalogueFaceRow({
    pack: "yugioh",
    row: {
      printKey: "yugioh:op08-fr001",
      lang: "fr",
      sourceUrl: "https://source.test/mago-fr006",
    } as Parameters<typeof catalogueFaceRow>[0]["row"],
    set: "op08",
    diskCard: "fr001",
    artLang: "fr",
    artUrl,
    thumbFile: "",
    missingArt: !artUrl,
    languageSpecific: true,
  });

describe("catalogueFaceRow, scan d'un autre tirage", () => {
  beforeEach(() => faceDonor.mockReset());

  it("nomme le tirage que le pack reconnaît dans l'adresse du scan", () => {
    faceDonor.mockReturnValue("yugioh:mago-fr006");
    expect(row("/assets/a.webp").artFallbackFrom).toBe("yugioh:mago-fr006");
    expect(faceDonor).toHaveBeenCalledWith({
      printKey: "yugioh:op08-fr001",
      sourceUrl: "https://source.test/mago-fr006",
    });
  });

  it("ne signale rien pour la face du tirage, ni sans image", () => {
    faceDonor.mockReturnValue(null);
    expect(row("/assets/a.webp")).not.toHaveProperty("artFallbackFrom");
    faceDonor.mockReturnValue("yugioh:mago-fr006");
    expect(row("")).not.toHaveProperty("artFallbackFrom");
  });
});
