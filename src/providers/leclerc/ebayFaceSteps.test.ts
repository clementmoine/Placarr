import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ root: "", fetchItem: vi.fn() }));

vi.mock("@/lib/packPaths", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/packPaths")>()),
  packCardDir: (
    _packId: string,
    card: { set: string; lang: string; card: string },
  ) => path.join(h.root, "cards", card.set, card.lang, card.card),
}));
vi.mock("@/providers/commerce/ebay/browseItem", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/providers/commerce/ebay/browseItem")
  >()),
  fetchEbayBrowseItem: h.fetchItem,
}));

import {
  harvestEbayLedgerFaces,
  installEbayCardFace,
  type EbayDisney25FacesLedger,
} from "./ebayDisney25Faces";

const IMAGE = "https://i.ebayimg.com/images/g/abc/s-l1600.jpg";

function ledger(
  variations: EbayDisney25FacesLedger["variations"],
): EbayDisney25FacesLedger {
  return {
    source: "test",
    sourceId: "ebay",
    lang: "fr",
    setCode: "disney25",
    legacyItemId: "1",
    marketplaceId: "EBAY_FR",
    listingUrl: "https://www.ebay.fr/itm/1",
    variations,
  };
}

beforeEach(() => {
  h.root = mkdtempSync(path.join(tmpdir(), "ebay-faces-"));
  mkdirSync(path.join(h.root, "staging"));
  h.fetchItem.mockReset();
});
afterEach(() => rmSync(h.root, { recursive: true, force: true }));

describe("harvestEbayLedgerFaces", () => {
  it("garde une face déjà en staging sans rien relire", async () => {
    writeFileSync(path.join(h.root, "staging", "f01.jpg"), "x");
    const run = await harvestEbayLedgerFaces(
      ledger([
        { number: "f01", name: "Stitch", variationId: "9", imageUrl: IMAGE },
      ]),
      { staging: path.join(h.root, "staging") },
    );
    expect(run).toMatchObject({ ok: 0, skip: 1, fail: 0 });
    expect(run.variations[0]?.imageUrl).toBe(IMAGE);
    expect(h.fetchItem).not.toHaveBeenCalled();
  });

  it("compte un échec quand eBay ne rend pas d'image", async () => {
    h.fetchItem.mockResolvedValue(null);
    const run = await harvestEbayLedgerFaces(
      ledger([{ number: "f02", name: "Lilo", variationId: "8" }]),
      { staging: path.join(h.root, "staging") },
    );
    expect(run).toMatchObject({ ok: 0, skip: 0, fail: 1 });
    expect(run.variations[0]?.imageUrl).toBeUndefined();
  });
});

describe("installEbayCardFace", () => {
  const base = {
    packId: "leclerc",
    set: "disney25",
    lang: "fr",
    sourceId: "ebay",
  };

  it("copie un Fixeez de staging vers le dossier de sa carte", async () => {
    writeFileSync(path.join(h.root, "staging", "f01.jpg"), "x");
    const face = await installEbayCardFace({
      ...base,
      staging: path.join(h.root, "staging"),
      row: { number: "f01", name: "Stitch", variationId: "9", imageUrl: IMAGE },
      card: "f01",
    });
    expect(face?.art).toBe("art.ebay.jpg");
    expect(face?.printKey).toBeTruthy();
    expect(existsSync(path.join(face!.destDir, "art.ebay.jpg"))).toBe(true);
  });

  it("rend null sans fichier de staging ou sans image", async () => {
    const staging = path.join(h.root, "staging");
    const row = { number: "f03", name: "Nani", variationId: "7" };
    await expect(
      installEbayCardFace({ ...base, staging, row, card: "f03" }),
    ).resolves.toBeNull();
    await expect(
      installEbayCardFace({
        ...base,
        staging,
        row: { ...row, imageUrl: IMAGE },
        card: "f03",
      }),
    ).resolves.toBeNull();
  });
});
