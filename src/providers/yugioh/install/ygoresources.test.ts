import { describe, expect, it } from "vitest";

import { resolveYgoresourcesFrUrl } from "./ygoresources";

describe("resolveYgoresourcesFrUrl", () => {
  it("prefers FR database path and expands protocol-relative URLs", () => {
    const url = resolveYgoresourcesFrUrl(
      {
        cards: {
          "10000": {
            "1": {
              idx: {
                en: [
                  {
                    path: "//artworks-en-n.ygoresources.com/1/0/0_1.png",
                    source: "neuron_high",
                  },
                ],
                fr: [
                  {
                    path: "//artworks-fr-db.ygoresources.com/1/0/0_1.png",
                    source: "database",
                  },
                ],
              },
            },
          },
        },
      },
      10000,
    );
    expect(url).toBe("https://artworks-fr-db.ygoresources.com/1/0/0_1.png");
  });

  it("cherche par numéro Konami, pas par numéro imprimé", () => {
    // Magicien Sombre : 46986414 sur la carte, 4041 chez Konami.
    const fr = [{ path: "//fr.test/4041.png", source: "database" }];
    const manifest = { cards: { "4041": { "1": { idx: { fr } } } } };
    expect(resolveYgoresourcesFrUrl(manifest, 4041)).toBe(
      "https://fr.test/4041.png",
    );
    expect(resolveYgoresourcesFrUrl(manifest, 46986414)).toBeNull();
  });

  it("returns null when FR slot is absent", () => {
    expect(
      resolveYgoresourcesFrUrl(
        {
          cards: {
            "1": {
              "1": {
                idx: {
                  en: [{ path: "//artworks-en-n.ygoresources.com/x.png" }],
                },
              },
            },
          },
        },
        1,
      ),
    ).toBeNull();
  });
});
