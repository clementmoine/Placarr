import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { writeJapanesePrices } from "@/providers/pokemon/tcgdex/japanesePrices";
import { priceProbeContext } from "@/providers/shared/createPrintKeyPriceModule";

import { tcgplayerjaModule } from ".";

const at = "2026-12-30T10:00:00.000Z";
let root: string;

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), "ja-prices-"));
  vi.stubEnv("PLACARR_DATA_DIR", root);
  writeJapanesePrices({
    "pokemon:sv10-001": {
      title: "Pineco",
      sourceUrl: "https://www.tcgplayer.com/product/628642",
      prices: { normal: { cents: 13, observedAt: at } },
    },
    "pokemon:sv10-099": {
      title: "Ethan's Typhlosion",
      sourceUrl: "https://www.tcgplayer.com/product/628740",
      prices: {
        normal: { cents: 40, observedAt: at },
        holo: { cents: 900, observedAt: at },
      },
    },
  });
});
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

const offers = (printKey: string, language?: string) =>
  tcgplayerjaModule.refreshBarcodePriceOffers!({
    ...priceProbeContext({ printKey, name: "" }),
    evidenceOnly: true,
    ...(language ? { language } : {}),
  });

it("donne le prix par finition, en dollars, avec date et lien", async () => {
  expect(await offers("pokemon:sv10-001", "ja")).toMatchObject([
    {
      source: "TCGplayer",
      condition: "new",
      priceCents: 13,
      currency: "USD",
      productName: "Pineco",
      sourceUrl: "https://www.tcgplayer.com/product/628642",
      observedAt: new Date(at),
      metadataScoped: true,
    },
  ]);
  expect(
    (await offers("pokemon:sv10-099", "ja")).map((offer) => [
      offer.condition,
      offer.priceCents,
    ]),
  ).toEqual([
    ["new", 40],
    ["foil", 900],
  ]);
});

it("se tait hors du japonais : le même numéro y est une autre carte", async () => {
  expect(await offers("pokemon:sv10-001", "fr")).toEqual([]);
  expect(await offers("pokemon:sv10-001")).toEqual([]);
});

it("laisse vide une carte sans prix", async () => {
  expect(await offers("pokemon:sv10-002", "ja")).toEqual([]);
});
