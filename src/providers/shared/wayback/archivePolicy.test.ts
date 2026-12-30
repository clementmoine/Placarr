import { describe, expect, it } from "vitest";

import { createArchivePolicy, knownCopyOf, urlsInText } from "./archivePolicy";

const targetOf = createArchivePolicy([
  {
    first: ["annonces", "photos-annonces.example"],
    last: ["boutique.example"],
  },
  { later: ["editeur.example"], never: ["accord.example", "banni"] },
]);

describe("createArchivePolicy", () => {
  it("classe annonces, petits sites puis boutiques, images avant pages", () => {
    const order = [
      "https://i.photos-annonces.example/g/abc.jpg",
      "https://www.annonces.fr/itm/1234567890",
      "https://petit-site.example/cartes/12.jpg",
      "https://petit-site.example/liste.pdf",
      "https://petit-site.example/cartes/12",
      "https://www.boutique.example/fr/Naruto/Products/12",
    ].map((url) => targetOf(url)!.priority);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order).size).toBe(order.length);
  });

  it("n'envoie jamais une adresse privée", () => {
    for (const url of [
      "http://localhost:3000/uploads/photo.jpg",
      "http://192.168.1.20/photo.jpg",
      "http://nas.local/photo.jpg",
      "https://site.example:8443/photo.jpg",
      "https://moi:motdepasse@site.example/photo.jpg",
      "https://site.example/photo.jpg?token=abc",
      "https://site.example/photo.jpg?X-Amz-Signature=abc",
      "https://site.example/photo.jpg?api_key=abc",
      "/uploads/photo.jpg",
    ]) {
      expect(targetOf(url), url).toBeNull();
    }
  });

  it("laisse les sites stables, exclus, les API, recherches et accueils", () => {
    for (const url of [
      "https://cards.editeur.example/large/front/a.jpg",
      "https://media.accord.example/a.webp",
      "https://banni.it/a-123.html",
      "https://github.com/a/b",
      "https://api.annonces.com/buy/browse/v1/item/1",
      "https://www.annonces.fr/sch/i.html?_nkw=naruto",
      "https://www.annonces.jp/search?category=5",
      "https://petit-site.example/",
      "https://petit-site.example/cartes/{id}.jpg",
      "https://web.archive.org/web/20200101000000/https://a.example/b",
    ]) {
      expect(targetOf(url), url).toBeNull();
    }
  });

  it("ne confond pas un nom de site avec un morceau d'un autre", () => {
    expect(targetOf("https://mes-annonces-a-moi.example/a.jpg")!.priority).toBe(
      10,
    );
    expect(targetOf("https://netflix.com/a.jpg")!.priority).toBe(10);
  });
});

describe("knownCopyOf", () => {
  it("lit la date et l'adresse d'origine d'une copie citée", () => {
    expect(
      knownCopyOf(
        "https://web.archive.org/web/20071018170742id_/http://www.carddass.fr/a/1.jpg",
      ),
    ).toMatchObject({
      url: "http://www.carddass.fr/a/1.jpg",
      timestamp: "20071018170742",
      kind: "image",
    });
    expect(
      knownCopyOf("https://web.archive.org/web/*/http://www.carddass.fr/*"),
    ).toBeNull();
  });
});

describe("urlsInText", () => {
  it("retire la ponctuation mais garde les parenthèses de l'adresse", () => {
    expect(
      urlsInText(
        "Voir (https://a.example/x), [b](https://b.example/y_(z)) et https://c.example/w.",
      ),
    ).toEqual([
      "https://a.example/x",
      "https://b.example/y_(z)",
      "https://c.example/w",
    ]);
  });
});
