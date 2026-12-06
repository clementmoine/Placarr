import { describe, expect, it } from "vitest";

import { remoteImageRequestHeaders } from "./remoteProxy";

describe("remoteImageProxy", () => {
  it("adds provider referer headers for protected CDNs", () => {
    expect(
      remoteImageRequestHeaders(
        "https://cdn1.booknode.com/book_cover/5518/cover.webp",
      ).Referer,
    ).toBe("https://booknode.com/");
    expect(
      remoteImageRequestHeaders("https://img.chasse-aux-livres.fr/example.jpg")
        .Referer,
    ).toBe("https://www.chasse-aux-livres.fr/");
    // Anubis: bare GETs return HTML; Flare cookies need this referer.
    expect(
      remoteImageRequestHeaders(
        "https://www.lddb.com/cover/ld/07901-08000/07986.jpg",
      ).Referer,
    ).toBe("https://www.lddb.com/");
  });

  it("envoie le User-Agent descriptif que la source déclare pour son CDN", () => {
    // Wikimedia rejette (429) un faux navigateur : sa politique des robots
    // exige un User-Agent qui nomme le client.
    for (const host of ["thumb", "upload", "commons"]) {
      expect(
        remoteImageRequestHeaders(
          `https://${host}.wikimedia.org/wikipedia/commons/thumb/1/14/Logo.svg/1280px-Logo.svg.png`,
        )["User-Agent"],
      ).toMatch(/^Placarr\//);
    }
    expect(
      remoteImageRequestHeaders("https://img.chasse-aux-livres.fr/example.jpg")[
        "User-Agent"
      ],
    ).toMatch(/^Mozilla\//);
  });
});
