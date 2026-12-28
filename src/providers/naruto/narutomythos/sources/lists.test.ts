import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { writeJsonFile } from "@/lib/fs/jsonFile";
import { createLocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";

import { narutoMythosSyncedSourcePath, NARUTO_MYTHOS_PACK_ID } from "../pack";
import { buildMythosFromLedgers } from "../pipeline/ledgers";
import {
  parseLorenzoneKs1,
  parseLorenzoneSs2,
  refreshLorenzoneProducts,
} from "./lists";
import { LORENZONE_PRODUCTS } from "./lorenzoneProducts";
import { siteMythosChecklists } from "./siteChecklist";

const ks1Card = (title: string): string =>
  `<a class="nm-card" title="${title}"><img src="https://cdn.shopify.com/x/${title.slice(0, 3)}.webp?v=1&width=2"></a>`;

describe("articles LorenZone", () => {
  it("lit numéro, finition et rareté du Chapitre 1 d'après la section", () => {
    const html = `<h2>Précommandes</h2>${ks1Card("Display - Konoha Shidō")}
      <h2>Communes (C)</h2>${ks1Card("001/130 - HIRUZEN SARUTOBI – Le Professeur")}
      <h2>Rare Art (R-A)</h2>${ks1Card("107/130 A - SASUKE UCHIWA – Le dernier Uchiwa")}
      <h2>Mythos V à venir / Coming Soon</h2>${ks1Card("104/130 V - Bientôt disponible")}
      <h2>Secret Gold V</h2>${ks1Card("131/130 V - TSUNADE – Cinquième Hokage (numérotée)")}
      <h2>Missions</h2>${ks1Card("M7 - JE DOIS PARTIR")}
      <h2>Legendary</h2>${ks1Card("XXXX/1000 - NARUTO UZUMAKI")}`;
    expect(
      parseLorenzoneKs1(html).map((c) => [
        c.printed,
        c.number,
        c.grouping,
        c.rarity,
      ]),
    ).toEqual([
      ["1/130", "0001", null, "C"],
      ["107/130 A", "0107", "a", "R-A"],
      ["131/130 SG", "0131", "sg", "Secret Gold V"],
      ["M7", "m7", null, "Mission"],
      ["XXXX/1000", "lg01", null, "Legendary"],
    ]);
  });

  it("lit Shinobi Shiren, raretés composées et répliques comprises", () => {
    const card = (no: string, name: string, line: string) =>
      `<a class="lz-c"><img src="https://cdn.shopify.com/a.webp?v=2"><i class="lz-n">N°${no}</i><b class="lz-t">${name}</b><i class="lz-p">${line}</i></a>`;
    const cards = parseLorenzoneSs2(
      card("001/000 · Légendaire", "Jiraiya", "Pervy Sage") +
        card("111/140 · Rare + Chibi", "Hinata Hyuga", '"I can do this."') +
        card("MSS05/140 · Mission", "Team Training", "") +
        `<a class="lz-c"><b class="lz-t">Display</b></a>`,
    );
    expect(cards.map((c) => [c.number, c.grouping, c.name, c.rarity])).toEqual([
      ["lg01", null, "Jiraiya – Pervy Sage", "Legendary"],
      ["0111", "chibi", "Hinata Hyuga – I can do this.", "Rare"],
      ["mss05", null, "Team Training", "Mission"],
    ]);
    expect(cards[0]?.faceUrl).toBe("https://cdn.shopify.com/a.webp");
  });

  it("relit prix et packshot, garde les anciens si une fiche tombe", async () => {
    const page = (price: string) => ({
      product: {
        variants: [{ price }],
        images: [{ src: "https://cdn.shopify.com/p.png" }],
      },
    });
    const first = await refreshLorenzoneProducts(
      null,
      async () => page("139.90"),
      0,
    );
    expect(first?.products).toHaveLength(LORENZONE_PRODUCTS.length);
    expect(first?.products[0]?.priceCents).toBe(13990);
    const down = LORENZONE_PRODUCTS[0]!.path;
    const again = await refreshLorenzoneProducts(
      first,
      async (url) => {
        if (url.startsWith(`${down}.`)) throw new Error("404");
        return page("99.00");
      },
      0,
    );
    expect(again?.products[0]?.priceCents).toBe(13990);
    expect(again?.products[1]?.priceCents).toBe(9900);
  });
});

describe("checklist Mythos sans l'API officielle", () => {
  let root: string | null = null;
  afterEach(() => {
    vi.unstubAllEnvs();
    if (root) rmSync(root, { recursive: true, force: true });
    root = null;
  });

  const site = (id: string, set: string, rarity: string) => ({
    id,
    set,
    rarity,
    nameFr: `Carte ${id}`,
    faceEn: null,
    faceFr: null,
  });

  it("range chaque carte du site sous la clé de l'éditeur", () => {
    const keys = siteMythosChecklists([
      site("KS-005", "KS", "C"),
      site("KS-107-A", "KS", "AR"),
      site("KS-131", "KS", "S"),
      site("KS-131-SV", "KS", "S"),
      site("KS-146", "KS", "MYTHOS"),
      site("KS-113-V", "KS", "MYTHOS"),
      site("SS-M02", "SS", "C"),
      site("SS-031-CH", "SS", "CHIBI"),
      site("SS-078-GOLD", "SS", "L"),
      site("SS-126-V2", "SS", "MYTHOS"),
    ]).flatMap((l) =>
      l.cards.map((c) =>
        [l.set.code, c.number, c.grouping].filter(Boolean).join("-"),
      ),
    );
    expect(keys).toEqual([
      "ks1-0005",
      "ks1-0107-a",
      "ks1-0131-s",
      "ks1-0131-sv",
      "ks1e2-0146-v",
      "ks1promo-0113-v",
      "ss2-mss02",
      "ss2-0031-chibi",
      "ss2-0078-l",
    ]);
  });

  it("n'efface aucun tirage connu tant que la liste officielle manque", () => {
    root = mkdtempSync(path.join(os.tmpdir(), "mythos-lists-"));
    vi.stubEnv("PLACARR_DATA_DIR", root);
    vi.spyOn(process, "cwd").mockReturnValue(root);
    writeJsonFile(
      narutoMythosSyncedSourcePath("narutomythos-cards-ledger.json"),
      { cards: [site("KS-005", "KS", "C")] },
    );
    const index = createLocalPrintsIndex(NARUTO_MYTHOS_PACK_ID);
    index.writePrints([
      {
        printKey: "mythos:ss2-0147-vv2w",
        setCode: "ss2",
        number: "0147",
        cardType: "ss2",
        grouping: "vv2w",
        titles: [{ lang: "en", fullName: "Naruto Uzumaki" }],
      },
    ]);
    const report = buildMythosFromLedgers({ index });
    expect(report.prints).toBe(1);
    expect(index.lookupRow("mythos:ks1-0005")?.fullName).toBe("Carte KS-005");
    expect(index.lookupRow("mythos:ss2-0147-vv2w")).not.toBeNull();
    vi.restoreAllMocks();
  });
});
