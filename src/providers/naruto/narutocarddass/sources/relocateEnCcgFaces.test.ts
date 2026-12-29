import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { relocateEnCcgFaces } from "./relocateEnCcgFaces";

let root: string;
const put = (rel: string, body: string) => {
  const file = path.join(root, rel);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, body);
};
const read = (rel: string) => {
  const file = path.join(root, rel);
  return existsSync(file) ? readFileSync(file, "utf8") : null;
};
const relocate = (places: Record<string, string | null>) =>
  relocateEnCcgFaces({
    cardsDir: path.join(root, "cards"),
    asideDir: path.join(root, "staging", "mis-de-cote"),
    source: "vintage",
    placeOf: (diskId) => {
      const place = places[diskId];
      if (typeof place !== "string") return place;
      const [setCode, number] = place.split("/");
      return { setCode: setCode!, diskId: number! };
    },
  });

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "relocate-en-ccg-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("relocateEnCcgFaces", () => {
  it("échange deux images rangées l'une à la place de l'autre", () => {
    put("cards/en/s24/n1373/art.vintage.jpg", "kidomaru");
    put("cards/en/s25/n1465/art.vintage.jpg", "sasuke");
    const done = relocate({ n1373: "s25/n1465", n1465: "s24/n1373" });
    expect(read("cards/en/s25/n1465/art.vintage.jpg")).toBe("kidomaru");
    expect(read("cards/en/s24/n1373/art.vintage.jpg")).toBe("sasuke");
    expect(done).toMatchObject({ moved: 2, duplicates: 0, aside: 0 });
  });

  it("sort une image de la série 1 et retire le dossier devenu vide", () => {
    put("cards/en/s1/n0883/art.vintage.jpg", "neji");
    put("cards/en/s1/n0883/face.json", "{}");
    relocate({ n0883: "s18/n0883" });
    expect(read("cards/en/s18/n0883/art.vintage.jpg")).toBe("neji");
    expect(existsSync(path.join(root, "cards/en/s1/n0883"))).toBe(false);
  });

  it("garde le dossier qui porte encore une autre image", () => {
    put("cards/en/s1/n0883/art.vintage.jpg", "neji");
    put("cards/en/s1/n0883/art.goat.jpg", "goat");
    relocate({ n0883: "s18/n0883" });
    expect(read("cards/en/s1/n0883/art.goat.jpg")).toBe("goat");
  });

  it("lit aussi l'ancien rangement par famille", () => {
    put("cards/ninja/n0883/en/art.vintage.jpg", "neji");
    put("cards/ninja/n0883/ja/art.vintage.jpg", "japonaise");
    relocate({ n0883: "s18/n0883" });
    expect(read("cards/en/s18/n0883/art.vintage.jpg")).toBe("neji");
    expect(read("cards/ninja/n0883/ja/art.vintage.jpg")).toBe("japonaise");
  });

  it("supprime un double identique, met de côté un double différent", () => {
    put("cards/en/s18/n0883/art.vintage.jpg", "neji");
    put("cards/en/s1/n0883/art.vintage.jpg", "neji");
    put("cards/en/s18/n0884/art.vintage.jpg", "a");
    put("cards/en/s1/n0884/art.vintage.jpg", "b");
    const done = relocate({ n0883: "s18/n0883", n0884: "s18/n0884" });
    expect(done).toMatchObject({ moved: 0, duplicates: 1, aside: 1 });
    expect(read("cards/en/s18/n0884/art.vintage.jpg")).toBe("a");
    expect(read("staging/mis-de-cote/s1/n0884/art.vintage.jpg")).toBe("b");
  });

  it("met de côté une image sans carte sûre, laisse une image inconnue", () => {
    put("cards/en/s22/n1200/art.vintage.jpg", "deux candidats");
    put("cards/en/s22/n1201/art.vintage.jpg", "inconnue");
    relocate({ n1200: null });
    expect(read("cards/en/s22/n1200/art.vintage.jpg")).toBeNull();
    expect(read("staging/mis-de-cote/s22/n1200/art.vintage.jpg")).toBe(
      "deux candidats",
    );
    expect(read("cards/en/s22/n1201/art.vintage.jpg")).toBe("inconnue");
  });

  it("ne change plus rien au second passage", () => {
    put("cards/en/s18/n0883/art.vintage.jpg", "neji");
    expect(relocate({ n0883: "s18/n0883" })).toEqual({
      moved: 0,
      duplicates: 0,
      aside: 0,
    });
  });
});
