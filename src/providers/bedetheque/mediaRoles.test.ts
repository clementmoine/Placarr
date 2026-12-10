import { describe, expect, it } from "vitest";
import { bedethequeMediaImage } from "@/providers/bedetheque/mediaRoles";
import { resolveAttachmentDisplayKind } from "@/core/enrich/media/attachmentDisplayLabels";

describe("bedethequeMediaImage", () => {
  it("range chaque dossier media de Bédéthèque sous sa face", () => {
    const kind = (folder: string) =>
      resolveAttachmentDisplayKind(bedethequeMediaImage(folder));
    expect(kind("Couvertures")).toBe("cover");
    expect(kind("Versos")).toBe("back");
    expect(kind("Planches")).toBe("page");
  });

  it("laisse un dossier non décrit en nature inconnue, région française", () => {
    expect(bedethequeMediaImage("Autres")).toEqual({
      type: "image",
      role: "fr",
    });
  });
});
