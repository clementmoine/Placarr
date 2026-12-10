import { describe, expect, it } from "vitest";

import {
  faceFinishFromBody,
  faceImageUrlsFromBody,
  itemFaceFinish,
  itemFaceFingerprint,
  itemFaceUrl,
  itemFacesClearedBy,
  readItemFaces,
  withItemFaceFingerprint,
  withItemFaceFinish,
  withItemFaceUrls,
} from "@/core/collect/itemFaces";

const H = "01".repeat(32);

describe("readItemFaces", () => {
  it("garde les faces connues et leurs URL, écarte le reste", () => {
    expect(
      readItemFaces({
        back: { url: " /uploads/dos.jpg " },
        spine: { url: "" },
        top: { url: "/uploads/tete.jpg" },
        side: { url: "/uploads/x.jpg" },
        end: "pas un objet",
      }),
    ).toEqual({
      back: { url: "/uploads/dos.jpg" },
      top: { url: "/uploads/tete.jpg" },
    });
  });

  it("lit l'empreinte d'une face seulement complète", () => {
    expect(
      readItemFaces({
        front: { fingerprint: { url: "/a.jpg", hash: H } },
        back: { fingerprint: { url: "/b.jpg" } },
        spine: { fingerprint: { url: "/c.jpg", hash: "0101" } },
      }),
    ).toEqual({ front: { fingerprint: { url: "/a.jpg", hash: H } } });
  });

  it("rend un objet vide pour une valeur absente ou malformée", () => {
    expect(readItemFaces(null)).toEqual({});
    expect(readItemFaces([1, 2])).toEqual({});
    expect(readItemFaces("x")).toEqual({});
  });
});

describe("itemFaceUrl", () => {
  it("rend l'image choisie pour la face, ou null", () => {
    const faces = { end: { url: "/uploads/dessus.png" } };
    expect(itemFaceUrl(faces, "end")).toBe("/uploads/dessus.png");
    expect(itemFaceUrl(faces, "back")).toBeNull();
    expect(itemFaceUrl(undefined, "back")).toBeNull();
  });
});

describe("withItemFaceUrls", () => {
  it("pose et retire des faces sans toucher aux autres ni aux empreintes", () => {
    const faces = {
      back: { url: "/old-back.jpg" },
      front: { fingerprint: { url: "/f.jpg", hash: H } },
    };
    expect(
      withItemFaceUrls(faces, { back: null, spine: "/tranche.jpg" }),
    ).toEqual({
      front: { fingerprint: { url: "/f.jpg", hash: H } },
      spine: { url: "/tranche.jpg" },
    });
  });

  it("ignore une face non fournie", () => {
    const faces = { back: { url: "/b.jpg" } };
    expect(withItemFaceUrls(faces, { spine: undefined })).toEqual(faces);
  });
});

describe("empreinte de face (E7)", () => {
  it("se lit seulement pour l'image qu'elle décrit", () => {
    const faces = withItemFaceFingerprint({}, "front", {
      url: "/f.jpg",
      hash: H,
    });
    expect(itemFaceFingerprint(faces, "front", "/f.jpg")).toEqual({
      url: "/f.jpg",
      hash: H,
    });
    expect(itemFaceFingerprint(faces, "front", "/autre.jpg")).toBeNull();
  });
});

describe("itemFacesClearedBy", () => {
  it("retire les faces qui désignent l'image supprimée", () => {
    const faces = {
      back: { url: "/uploads/a.jpg" },
      spine: { url: "/uploads/b.jpg" },
    };
    expect(
      itemFacesClearedBy(faces, (url) => url === "/uploads/a.jpg"),
    ).toEqual({ spine: { url: "/uploads/b.jpg" } });
  });

  it("rend null quand aucune face n'est touchée", () => {
    expect(
      itemFacesClearedBy({ back: { url: "/a.jpg" } }, () => false),
    ).toBeNull();
  });
});

describe("faceImageUrlsFromBody", () => {
  it("lit les champs de faces du formulaire", () => {
    expect(
      faceImageUrlsFromBody({
        backImageUrl: " /dos.jpg ",
        spineImageUrl: null,
        topImageUrl: "",
        name: "x",
        endImageUrl: 3,
      }),
    ).toEqual({ back: "/dos.jpg", spine: null, top: null });
  });
});

describe("édition brillante (finition de la face avant)", () => {
  it("se pose, se lit et se retire sans toucher au reste de la face", () => {
    const faces = withItemFaceFinish(
      { front: { fingerprint: { url: "/f.jpg", hash: H } } },
      "front",
      "shiny",
    );
    expect(itemFaceFinish(faces, "front")).toBe("shiny");
    expect(faces.front?.fingerprint?.hash).toBe(H);
    const cleared = withItemFaceFinish(faces, "front", null);
    expect(itemFaceFinish(cleared, "front")).toBeNull();
    expect(cleared.front?.fingerprint?.hash).toBe(H);
  });

  it("ignore une finition inconnue", () => {
    expect(readItemFaces({ front: { finish: "or" } })).toEqual({});
  });

  it("se lit dans le formulaire (`shinyEdition`)", () => {
    expect(faceFinishFromBody({ shinyEdition: true })).toBe("shiny");
    expect(faceFinishFromBody({ shinyEdition: false })).toBeNull();
    expect(faceFinishFromBody({ name: "x" })).toBeUndefined();
  });
});
