import { describe, expect, it } from "vitest";

import { aliasesExcludingTitle } from "@/core/enrich/aliases";
import { decodeMetadataResultEntities } from "@/core/enrich/metadataText";
import type { MetadataResult } from "@/types/metadataProvider";

describe("decodeMetadataResultEntities", () => {
  it("décode les entités HTML de chaque texte d'une source", () => {
    const result: MetadataResult = {
      title: "Enquêtes Express: Dans l&#039;ombre de Peter",
      aliases: ["Crime Zoom: Luxus &amp; Leidenschaft"],
      regionalTitles: [{ region: "fr", text: "La Quête de l&#039;Anneau" }],
      publishers: [{ name: "Board&amp;Dice" }],
      authors: [{ name: "Antoine Bauza" }],
      description: "Ratchet &amp; Clank",
      facts: [
        {
          kind: "tag",
          label: "Familles",
          value: "Folk Tales &amp; Fairy Tales",
        },
      ],
      observations: [
        {
          kind: "title",
          role: "catalog_title",
          value: "Ratchet &amp; Clank",
        } as never,
        {
          kind: "alias",
          role: "provider_grouped_alias",
          value: "l&#039;Extension",
        } as never,
      ],
      imageUrl: "https://cdn.example/x.jpg?a=1&amp;b=2",
    };

    const decoded = decodeMetadataResultEntities(result);

    expect(decoded.title).toBe("Enquêtes Express: Dans l'ombre de Peter");
    expect(decoded.aliases).toEqual(["Crime Zoom: Luxus & Leidenschaft"]);
    expect(decoded.regionalTitles?.[0].text).toBe("La Quête de l'Anneau");
    expect(decoded.publishers?.[0].name).toBe("Board&Dice");
    expect(decoded.description).toBe("Ratchet & Clank");
    expect(decoded.facts?.[0].value).toBe("Folk Tales & Fairy Tales");
    expect(
      decoded.observations?.map((o) => ("value" in o ? o.value : null)),
    ).toEqual(["Ratchet & Clank", "l'Extension"]);
    // Les URL ne sont pas du texte affiché : laissées telles quelles.
    expect(decoded.imageUrl).toBe(result.imageUrl);
  });

  it("decodes a standalone attachment title and keeps its URLs verbatim", () => {
    const attachment = {
      type: "cover" as const,
      title: "L&#x2019;Été &amp; le jour &copycat",
      url: "https://cdn.example/cover?a=1&amp;b=2",
      sourceUrl: "https://catalog.example/cover?a=1&amp;b=2",
    };
    expect(
      decodeMetadataResultEntities({ attachments: [attachment] }).attachments,
    ).toEqual([{ ...attachment, title: "L’Été & le jour &copycat" }]);
  });

  it("keeps literal entity syntax once provider aliases have been decoded", () => {
    const decoded = decodeMetadataResultEntities({
      aliases: ["Codes &amp;copy; et marques"],
    });
    expect(
      aliasesExcludingTitle("Symboles", ...(decoded.aliases ?? [])),
    ).toEqual(["Codes &copy; et marques"]);
  });

  it("rend le même objet quand aucun texte n'a d'entité", () => {
    const result: MetadataResult = {
      title: "Mysterium",
      aliases: ["Tajemnicze Domostwo"],
    };
    expect(decodeMetadataResultEntities(result)).toBe(result);
  });
});
