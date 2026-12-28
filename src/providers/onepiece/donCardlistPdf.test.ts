import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { deflateSync } from "node:zlib";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { loadDonCardlistLedger } from "./donCardlist";
import {
  assertDonOrderKept,
  donCaption,
  installDonPdf,
  refreshDonCardlist,
} from "./donCardlistPdf";

type Drawn = { gray: number; x: number; y: number; caption: string };

/** PDF d'une page : faces 300×420 en aplat, légende sous chacune. */
function pdfWith(cards: readonly Drawn[]): Uint8Array {
  const chunks: Buffer[] = [Buffer.from("%PDF-1.4\n")];
  const offsets: number[] = [];
  const add = (head: string, stream?: Buffer) => {
    offsets.push(chunks.reduce((n, c) => n + c.length, 0));
    chunks.push(Buffer.from(`${offsets.length} 0 obj\n`));
    chunks.push(
      stream
        ? Buffer.concat([
            Buffer.from(`<<${head}/Length ${stream.length}>>\nstream\n`),
            stream,
            Buffer.from("\nendstream"),
          ])
        : Buffer.from(`<<${head}>>`),
      Buffer.from("\nendobj\n"),
    );
  };
  const content = cards
    .map(
      (card, i) =>
        `q 135 0 0 189 ${card.x} ${card.y} cm /I${i} Do Q ` +
        `BT /F1 8 Tf ${card.x} ${card.y - 14} Td (${card.caption}) Tj ET`,
    )
    .join("\n");
  add("/Type/Catalog/Pages 2 0 R");
  add("/Type/Pages/Kids[3 0 R]/Count 1");
  const images = cards.map((_, i) => `/I${i} ${6 + i} 0 R`).join(" ");
  add(
    `/Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R` +
      `/Resources<</Font<</F1 5 0 R>>/XObject<<${images}>>>>`,
  );
  add("", Buffer.from(content));
  add("/Type/Font/Subtype/Type1/BaseFont/Helvetica");
  for (const card of cards) {
    add(
      "/Type/XObject/Subtype/Image/Width 300/Height 420/BitsPerComponent 8" +
        "/ColorSpace/DeviceRGB/Filter/FlateDecode",
      deflateSync(Buffer.alloc(300 * 420 * 3, card.gray)),
    );
  }
  const xref = chunks.reduce((n, c) => n + c.length, 0);
  const table = offsets
    .map((at) => `${String(at).padStart(10, "0")} 00000 n \n`)
    .join("");
  chunks.push(
    Buffer.from(
      `xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${table}` +
        `trailer\n<</Size ${offsets.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`,
    ),
  );
  return new Uint8Array(Buffer.concat(chunks));
}

const PAGE: Drawn[] = [
  { gray: 90, x: 230, y: 500, caption: "Event" },
  { gray: 30, x: 60, y: 500, caption: "Standard" },
  { gray: 150, x: 60, y: 200, caption: "Booster" },
];

describe("PDF des DON!!", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), "don-pdf-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("numérote les faces de gauche à droite puis de haut en bas", async () => {
    // La même face répétée plus bas ne compte qu'une fois.
    const pdf = pdfWith([...PAGE, { ...PAGE[1]!, x: 230, y: 200 }]);
    expect(await installDonPdf(pdf, { extractDir: dir })).toBe(3);
    const cards = loadDonCardlistLedger(dir)!.cards;
    expect(cards.map((c) => [c.donIndex, c.labelJa, c.slot])).toEqual([
      [1, "Standard", 1],
      [2, "Event", 2],
      [3, "Booster", 3],
    ]);
    expect(cards.every((c) => existsSync(path.join(dir, c.file!)))).toBe(true);
  });

  it("joint les deux lignes d'une légende sans prendre la voisine", () => {
    const face = { x0: 60, x1: 195, y0: 150, y1: 340 };
    expect(
      donCaption(face, [
        { text: "THE BEST【PRB-01】", x0: 80, x1: 170, y0: 356, y1: 364 },
        { text: "プレミアムブースター", x0: 80, x1: 170, y0: 346, y1: 354 },
        { text: "イベント配布", x0: 260, x1: 340, y0: 346, y1: 354 },
        { text: "plus bas", x0: 80, x1: 170, y0: 520, y1: 528 },
      ]),
    ).toBe("プレミアムブースター THE BEST【PRB-01】");
  });

  it("garde la liste connue quand une édition déplace une carte", async () => {
    await installDonPdf(pdfWith(PAGE), { extractDir: dir });
    const before = readFileSync(path.join(dir, "ledger.json"), "utf8");
    const inserted = pdfWith([
      { gray: 200, x: 60, y: 500, caption: "New" },
      { ...PAGE[1]!, x: 230 },
    ]);
    await expect(installDonPdf(inserted, { extractDir: dir })).rejects.toThrow(
      /ordre connu/,
    );
    expect(readFileSync(path.join(dir, "ledger.json"), "utf8")).toBe(before);
  });

  it("compare les légendes sans tenir compte des espaces", () => {
    const row = {
      donIndex: 1,
      page: 1,
      slot: 1,
      productCode: null,
      file: null,
    };
    expect(() =>
      assertDonOrderKept(
        [{ ...row, labelJa: "パック Vol.1" }],
        [{ ...row, labelJa: "パックVol.1" }],
      ),
    ).not.toThrow();
    expect(() => assertDonOrderKept([], [])).toThrow(/aucune face/);
  });

  it("ne relit le PDF que si une face manque ou si le fichier a changé", async () => {
    const pdfFile = path.join(dir, "don.pdf");
    writeFileSync(pdfFile, pdfWith(PAGE));
    const read = () => refreshDonCardlist({ extractDir: dir, pdfFile });
    expect(await read()).toBe(3);
    expect(await read()).toBeNull();
    rmSync(path.join(dir, "cards", "002.png"));
    expect(await read()).toBe(3);
    writeFileSync(
      pdfFile,
      pdfWith([...PAGE, { gray: 220, x: 230, y: 200, caption: "New" }]),
    );
    expect(await read()).toBe(4);
  });

  it("sans PDF, garde la liste connue et signale une liste absente", async () => {
    const read = () => refreshDonCardlist({ extractDir: dir, pdfFile: null });
    await expect(read()).rejects.toThrow(/documents/);
    await installDonPdf(pdfWith(PAGE), { extractDir: dir });
    expect(await read()).toBeNull();
  });
});
