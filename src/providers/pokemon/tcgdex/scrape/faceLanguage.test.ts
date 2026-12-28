import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { writeJsonFile } from "@/lib/fs/jsonFile";

import type { TcgdexCardFact } from "../cardFacts";
import {
  listPokemonArtFiles,
  resolvePokemonArtFilename,
} from "../disk/faceChoice";
import {
  clearForeignFacesCache,
  foreignFacesPath,
  readForeignFaces,
} from "../disk/foreignFaces";
import { tcgdexScanIsForeign } from "../disk/paperCardDisk";
import { hasComparableText, syncForeignFaces } from "./faceLanguage";
import {
  comparePrintedText,
  readPrintedText,
  textVerdict,
} from "./printedText";

const WIDTH = 600;
const HEIGHT = 838;

function random(seed: string): () => number {
  let state = [...seed].reduce((n, c) => (n * 31 + c.charCodeAt(0)) | 0, 7);
  return () => {
    state = (Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0;
    return (state >>> 0) / 2 ** 32;
  };
}

/** Lignes de traits noirs : un texte qui dépend de `text`, sans police. */
function strokes(text: string, y0: number, y1: number, lines: number): string {
  const next = random(text);
  const out: string[] = [];
  const step = ((y1 - y0) * HEIGHT) / lines;
  for (let line = 0; line < lines; line += 1) {
    const y = y0 * HEIGHT + line * step;
    for (let x = 40; x < WIDTH - 60; x += 7 + next() * 9) {
      const top = y + next() * step * 0.4;
      out.push(
        `<rect x="${x}" y="${top}" width="${2 + next() * 4}" height="${4 + next() * step * 0.4}"/>`,
      );
    }
  }
  return out.join("");
}

/** Une carte : illustration `art`, texte `text`, et le grain propre au scan. */
async function writeCard(
  file: string,
  card: {
    art: string;
    text: string;
    scan?: string;
    shift?: number;
    blank?: boolean;
  },
): Promise<void> {
  mkdirSync(path.dirname(file), { recursive: true });
  const tone = random(card.art);
  const color = () => Math.round(tone() * 255);
  const grain = random(card.scan ?? "scan");
  const paper = 215 + Math.round(grain() * 25);
  const text = card.blank
    ? ""
    : strokes(`${card.text}-titre`, 0.02, 0.1, 2) +
      strokes(card.text, 0.54, 0.86, 12);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">
    <rect width="100%" height="100%" fill="rgb(${paper},${paper},${paper})"/>
    <g transform="translate(${card.shift ?? 0},${card.shift ?? 0})">
      <rect x="40" y="100" width="520" height="330" fill="rgb(${color()},${color()},${color()})"/>
      ${text}
    </g></svg>`;
  await sharp(Buffer.from(svg)).png().toFile(file);
}

const fact = (id: string, extra: Partial<TcgdexCardFact> = {}) => ({
  id,
  name: id,
  category: "Pokemon",
  ...extra,
});
const print = (setId: string, n: number, french = true) => ({
  french,
  setId,
  localId: String(n),
  providerId: `${setId}-${n}`,
});

let root: string;
let cards: string;
const face = (lang: string, set: string, n: number, source = "tcgdex") =>
  path.join(cards, lang, set, String(n).padStart(3, "0"), `art.${source}.png`);
const dirOf = (file: string) => path.dirname(file);

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "poke-lang-"));
  vi.stubEnv("PLACARR_DATA_DIR", root);
  cards = path.join(root, "pokemon", "cards");
  clearForeignFacesCache();
});
afterEach(() => {
  vi.unstubAllEnvs();
  clearForeignFacesCache();
  rmSync(root, { recursive: true, force: true });
});

describe("textVerdict", () => {
  const compare = async (
    a: Parameters<typeof writeCard>[1],
    b: Parameters<typeof writeCard>[1],
  ) => {
    await writeCard(path.join(root, "a.png"), a);
    await writeCard(path.join(root, "b.png"), b);
    return textVerdict(
      comparePrintedText(
        await readPrintedText(path.join(root, "a.png")),
        await readPrintedText(path.join(root, "b.png")),
      ),
    );
  };

  it("reconnaît le même texte sur deux scans décalés", async () => {
    expect(
      await compare(
        { art: "holo", text: "Once during your turn", scan: "1" },
        { art: "mat", text: "Once during your turn", scan: "2", shift: 6 },
      ),
    ).toBe("same");
  });

  it("une même illustration ne suffit pas", async () => {
    expect(
      await compare(
        { art: "togetic", text: "Prevent all effects" },
        { art: "togetic", text: "Prévient tous les effets" },
      ),
    ).toBe("different");
  });

  it("ne tranche pas sans texte", async () => {
    expect(
      await compare(
        { art: "energie", text: "", blank: true },
        { art: "energie", text: "", blank: true },
      ),
    ).toBe("unclear");
  });
});

describe("hasComparableText", () => {
  it("écarte les cartes dont le texte ne dit pas la langue", () => {
    expect(hasComparableText(fact("ex7-1"))).toBe(true);
    expect(hasComparableText(fact("e", { category: "Energy" }))).toBe(false);
    expect(hasComparableText(fact("b", { name: "Lugia BREAK" }))).toBe(false);
    expect(hasComparableText(fact("v", { name: "Morpeko V-UNION" }))).toBe(
      false,
    );
    expect(hasComparableText(fact("l", { name: "Ho-Oh LEGEND" }))).toBe(false);
  });
});

describe("syncForeignFaces", () => {
  it("écarte la face anglaise rangée en français, sans l'effacer", async () => {
    await writeCard(face("en", "pop4", 1), { art: "a", text: "english" });
    await writeCard(face("fr", "pop4", 1), {
      art: "a",
      text: "english",
      scan: "2",
    });
    await writeCard(face("fr", "pop4", 1, "pokecardex"), {
      art: "a",
      text: "français",
    });
    const dir = dirOf(face("fr", "pop4", 1));
    const report = await syncForeignFaces({
      prints: [print("pop4", 1)],
      facts: [fact("pop4-1")],
    });

    expect(report.foreign).toEqual({ pop4: 1 });
    expect(existsSync(face("fr", "pop4", 1))).toBe(true);
    expect(listPokemonArtFiles(dir)).toEqual(["art.pokecardex.png"]);
    expect(resolvePokemonArtFilename(dir, "fr")).toBe("art.pokecardex.png");
    expect(
      readForeignFaces()?.faces["fr/pop4/001/art.tcgdex.png"],
    ).toMatchObject({
      language: "en",
      by: "text",
      reference: "en/pop4/001/art.tcgdex.png",
    });
    expect(tcgdexScanIsForeign({ setId: "pop4", localId: "1" }, "fr")).toBe(
      true,
    );
    expect(tcgdexScanIsForeign({ setId: "pop4", localId: "1" }, "en")).toBe(
      false,
    );
  });

  it("une face remplacée redevient française aussitôt", async () => {
    const file = face("fr", "ex7", 1);
    await writeCard(face("en", "ex7", 1), { art: "a", text: "english" });
    await writeCard(file, { art: "a", text: "english", scan: "2" });
    const options = { prints: [print("ex7", 1)], facts: [fact("ex7-1")] };
    await syncForeignFaces(options);
    expect(resolvePokemonArtFilename(dirOf(file), "fr")).toBeNull();

    await writeCard(file, { art: "a", text: "un vrai texte français" });
    expect(resolvePokemonArtFilename(dirOf(file), "fr")).toBe("art.tcgdex.png");
    // Date nettement plus récente que le passage précédent.
    utimesSync(file, new Date(), new Date(Date.now() + 5_000));
    expect((await syncForeignFaces(options)).foreign).toEqual({});
  });

  it("ne relit pas une série inchangée", async () => {
    await writeCard(face("en", "ex7", 1), { art: "a", text: "english" });
    await writeCard(face("fr", "ex7", 1), { art: "a", text: "english" });
    const options = { prints: [print("ex7", 1)], facts: [fact("ex7-1")] };
    expect((await syncForeignFaces(options)).faces).toBe(1);
    const written = readFileSync(foreignFacesPath(), "utf8");
    const again = await syncForeignFaces(options);
    expect(again).toEqual({ sets: 0, faces: 0, foreign: { ex7: 1 } });
    expect(readFileSync(foreignFacesPath(), "utf8")).toBe(written);
  });

  it("étend à toute la série une source qui n'y sert que de l'anglais", async () => {
    const numbers = Array.from({ length: 12 }, (_, i) => i + 1);
    for (const n of numbers) {
      await writeCard(face("en", "ecard3", n), {
        art: `${n}`,
        text: `card ${n}`,
      });
      await writeCard(face("fr", "ecard3", n), {
        art: `${n}`,
        text: `card ${n}`,
        scan: "2",
      });
    }
    // Une énergie sans texte, et une vraie carte française d'une autre source.
    await writeCard(face("en", "ecard3", 13), {
      art: "e",
      text: "",
      blank: true,
    });
    await writeCard(face("fr", "ecard3", 13), {
      art: "e",
      text: "",
      blank: true,
    });
    await writeCard(face("fr", "ecard3", 1, "pokecardex"), {
      art: "1",
      text: "carte 1",
    });
    await syncForeignFaces({
      prints: [...numbers, 13].map((n) => print("ecard3", n)),
      facts: [
        ...numbers.map((n) => fact(`ecard3-${n}`)),
        fact("ecard3-13", { category: "Energy" }),
      ],
    });
    const faces = readForeignFaces()!.faces;
    expect(Object.keys(faces)).toHaveLength(13);
    expect(faces["fr/ecard3/013/art.tcgdex.png"]?.by).toBe("set");
    expect(faces["fr/ecard3/001/art.pokecardex.png"]).toBeUndefined();
  });

  it("une édition anglaise différente n'est pas française dans une série jamais publiée en français", async () => {
    const numbers = Array.from({ length: 11 }, (_, i) => i + 1);
    const facts = numbers.map((n) => fact(`base4-${n}`));
    for (const n of numbers) {
      const text = `card ${n}`;
      await writeCard(face("en", "base4", n), { art: `${n}`, text });
      await writeCard(face("fr", "base4", n), {
        art: `${n}`,
        text: n === 11 ? "older wording" : text,
      });
    }
    const other = "fr/base4/011/art.tcgdex.png";
    const run = async (french: boolean) => {
      rmSync(foreignFacesPath(), { force: true });
      clearForeignFacesCache();
      await syncForeignFaces({
        prints: numbers.map((n) => print("base4", n, french)),
        facts,
      });
      return readForeignFaces()!.faces[other]?.by;
    };
    expect(await run(true)).toBeUndefined();
    expect(await run(false)).toBe("set");
  });

  it("ne juge pas une série sans fiche anglaise : la référence serait française", async () => {
    await writeCard(face("en", "2018sm-fr", 1), { art: "a", text: "français" });
    await writeCard(face("fr", "2018sm-fr", 1), { art: "a", text: "français" });
    const report = await syncForeignFaces({
      prints: [print("2018sm-fr", 1)],
      facts: [fact("ex7-1")],
    });
    expect(report.foreign).toEqual({});
  });

  it("une face anglaise relue comme française est écartée de l'anglais, pas du français", async () => {
    const file = (lang: string) =>
      path.join(cards, lang, "dpp", "dp55", "art.tcgdex.png");
    await writeCard(file("en"), { art: "a", text: "français" });
    await writeCard(file("fr"), { art: "a", text: "français", scan: "2" });
    await syncForeignFaces({
      prints: [
        { setId: "dpp", localId: "DP55", providerId: "dpp-DP55", french: true },
      ],
      facts: [fact("dpp-DP55")],
    });
    expect(Object.keys(readForeignFaces()!.faces)).toEqual([
      "en/dpp/dp55/art.tcgdex.png",
    ]);
    expect(
      resolvePokemonArtFilename(path.dirname(file("en")), "en"),
    ).toBeNull();
    expect(resolvePokemonArtFilename(path.dirname(file("fr")), "fr")).toBe(
      "art.tcgdex.png",
    );
  });

  it("relit une série dont le relevé fait à l'œil a changé", async () => {
    const file = (lang: string) =>
      path.join(cards, lang, "dpp", "dp55", "art.pokecardex.png");
    const reference = path.join(cards, "en/dpp/dp55/art.pokemontcg.png");
    await writeCard(reference, { art: "a", text: "français" });
    await writeCard(file("fr"), { art: "a", text: "français", scan: "2" });
    const key = "fr/dpp/dp55/art.pokecardex.png";
    // Relevé d'avant : la référence, française elle aussi, condamnait la face.
    writeJsonFile(foreignFacesPath(), {
      version: 1,
      method: 1,
      observedAt: "2026-12-27T00:00:00.000Z",
      sets: {
        dpp: { checkedAt: "2099-01-01T00:00:00.000Z", faces: 1, foreign: 1 },
      },
      faces: {
        [key]: { language: "en", by: "text", size: statSync(file("fr")).size },
      },
    });
    clearForeignFacesCache();
    const run = () =>
      syncForeignFaces({
        prints: [
          {
            setId: "dpp",
            localId: "DP55",
            providerId: "dpp-DP55",
            french: true,
          },
        ],
        facts: [fact("dpp-DP55")],
      });
    expect((await run()).sets).toBe(1);
    expect(Object.keys(readForeignFaces()!.faces)).toEqual([
      "en/dpp/dp55/art.pokemontcg.png",
    ]);
    expect((await run()).sets).toBe(0);
  });

  it("écarte de l'anglais toute une série que la source n'a qu'en français", async () => {
    const file = (lang: string) =>
      path.join(cards, lang, "2018sm-fr", "007", "art.pokecardex.png");
    for (const lang of ["en", "fr"]) {
      await writeCard(file(lang), { art: "a", text: "français" });
    }
    await syncForeignFaces({
      prints: [
        {
          setId: "2018sm-fr",
          localId: "7",
          providerId: "2018sm-fr-7",
          french: true,
        },
      ],
      facts: [fact("ex7-1")],
    });
    expect(Object.keys(readForeignFaces()!.faces)).toEqual([
      "en/2018sm-fr/007/art.pokecardex.png",
    ]);
  });
});
