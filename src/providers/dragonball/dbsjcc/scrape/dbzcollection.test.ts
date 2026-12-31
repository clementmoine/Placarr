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

import { createLocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";

import {
  packCatalogIngestLedgerPath,
  recordCatalogPromoteAndPurgeStaging,
} from "@/providers/shared/catalogIngestLedger";

import {
  dbzcollectionStagingDir,
  dbzcStagingIsComplete,
  harvestDbzcollection,
  harvestDbzcollectionSuper,
  installDbzcollectionFaces,
  jccDbzcollectionContentHash,
  jccDbzcollectionSuperContentHash,
  jccDbzcStagingIsComplete,
  promoteJccDbzcStaging,
  readDbzcollectionLedger,
  readDbzcollectionSuperLedger,
} from "./dbzcollection";

const SET = readDbzcollectionLedger().sets[0]!;
const CARDS = ["D-1", "D-2"].map((printed, index) => ({
  cardId: String(index + 1),
  printed,
  normalizedNumber: printed.toLowerCase().replace("-", ""),
  grouping: null,
}));

let dir: string;
let staging: string;

const place = (name: string, manifest: object) => {
  writeFileSync(path.join(staging, `${name}.jpg`), "image");
  writeFileSync(path.join(staging, `${name}.json`), JSON.stringify(manifest));
};

const placeCard = (card: (typeof CARDS)[number], folder: string) =>
  place(folder, {
    ...card,
    setCode: SET.setCode,
    lang: "fr",
    rarity: null,
    name: `Carte ${card.printed}`,
    title: card.printed,
    faceUrl: "https://www.dbzcollection.fr/cartes/1/1/h400_1_carte.jpg",
    listingUrl: "https://www.dbzcollection.fr/catalogue/serie.php?id=1",
  });

function install() {
  const index = createLocalPrintsIndex("dragonball/jcc");
  vi.spyOn(index, "writePrints").mockReturnValue({ prints: 0, titles: 0 });
  vi.spyOn(index, "writeAssets").mockReturnValue({ assets: 0 });
  const prune = vi
    .spyOn(index, "prunePrintsExcept")
    .mockReturnValue({ removed: 0 });
  installDbzcollectionFaces(index, {
    stagingDir: dir,
    ledger: { ...readDbzcollectionLedger(), sets: [SET] },
  });
  return prune;
}

describe("moisson dbzcollection incomplète", () => {
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "dbzc-"));
    vi.stubEnv("PLACARR_DATA_DIR", path.join(dir, "data"));
    staging = path.join(dir, SET.setCode.toLowerCase());
    mkdirSync(path.join(staging, "packs"), { recursive: true });
    writeFileSync(
      path.join(staging, "cards.json"),
      JSON.stringify({ cards: CARDS, packs: [] }),
    );
    placeCard(CARDS[0]!, "d1");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });

  it("ne retire aucun tirage quand une carte de la page manque", () => {
    expect(dbzcStagingIsComplete([SET], dir)).toBe(false);
    expect(install()).not.toHaveBeenCalled();
  });

  it("retire les tirages disparus quand toute la page est là", () => {
    placeCard(CARDS[1]!, "d2");
    expect(dbzcStagingIsComplete([SET], dir)).toBe(true);
    expect(install()).toHaveBeenCalledOnce();
  });

  it("une série jamais lue, ou un scellé manqué, rend la moisson incomplète", () => {
    placeCard(CARDS[1]!, "d2");
    expect(
      dbzcStagingIsComplete([SET, { ...SET, setCode: "absent" }], dir),
    ).toBe(false);
    writeFileSync(
      path.join(staging, "cards.json"),
      JSON.stringify({
        cards: CARDS,
        packs: [{ label: "Booster", packId: "9" }],
      }),
    );
    expect(dbzcStagingIsComplete([SET], dir)).toBe(false);
  });
});

describe("moisson JCC : séries classiques et Super", () => {
  const CLASSIC = readDbzcollectionLedger().sets;
  const SUPER = readDbzcollectionSuperLedger().sets;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "dbzc-jcc-"));
    vi.stubEnv("PLACARR_DATA_DIR", dir);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  const stage = (sets: readonly { setCode: string }[]) => {
    for (const set of sets) {
      staging = path.join(dbzcollectionStagingDir(), set.setCode.toLowerCase());
      mkdirSync(staging, { recursive: true });
      writeFileSync(
        path.join(staging, "cards.json"),
        JSON.stringify({ cards: [CARDS[0]], packs: [] }),
      );
      place("d1", CARDS[0]!);
    }
  };
  const markRead = (artefactId: string, contentHash: string) =>
    recordCatalogPromoteAndPurgeStaging({
      ledgerPath: packCatalogIngestLedgerPath("dragonball/jcc"),
      artefactId,
      contentHash,
      stagingPath: dbzcollectionStagingDir(),
      purge: false,
    });

  it("n'attend pas les séries classiques déjà enregistrées comme lues", () => {
    markRead("jcc:dbzcollection", jccDbzcollectionContentHash());
    stage(SUPER.slice(1));
    expect(jccDbzcStagingIsComplete()).toBe(false);
    stage(SUPER);
    expect(jccDbzcStagingIsComplete()).toBe(true);
  });

  it("close la moisson des deux : rien n'est redemandé à la Sync suivante", async () => {
    stage([...CLASSIC, ...SUPER]);
    promoteJccDbzcStaging();
    expect(existsSync(dbzcollectionStagingDir())).toBe(false);
    expect((await harvestDbzcollection()).sets).toBe(0);
    expect((await harvestDbzcollectionSuper()).sets).toBe(0);
  });

  it("relit les Super avec les classiques, dont l'installation les retire", () => {
    markRead("jcc:dbzcollection-super", jccDbzcollectionSuperContentHash());
    stage(CLASSIC);
    expect(jccDbzcStagingIsComplete()).toBe(false);
    stage(SUPER);
    expect(jccDbzcStagingIsComplete()).toBe(true);
  });
});
