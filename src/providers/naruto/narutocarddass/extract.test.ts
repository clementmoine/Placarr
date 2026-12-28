/**
 * Étapes en ligne de la Sync Carddass : les éditions japonaise et italienne et
 * les visuels de produits partent de l'admin, sans option de ligne de commande.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { runDueCrawl } from "@/providers/shared/crawlCadence";

import { runNarutoPackPipeline } from "./extract";
import {
  driveStagingHubPopulated,
  harvestNarutoProductPackshots,
} from "./harvest";
import * as faces from "./install/faces";
import { scrapeNarutoColekaS6ItCards } from "./scrape/coleka";
import { scrapeNarutoJpCards } from "./scrape/bandai";

vi.mock("@/providers/shared/crawlCadence");
vi.mock("@/providers/naruto/shared/gg/ggArchiveHarvest");
vi.mock("./harvest");
vi.mock("./harvest/surugaPrices");
vi.mock("./install/curated");
vi.mock("./install/faces");
vi.mock("./install/packshots");
vi.mock("./pipeline/coverage");
vi.mock("./pipeline/suruga");
vi.mock("./scrape/bandai");
vi.mock("./scrape/cardgameclub");
vi.mock("./scrape/coleka");
vi.mock("./scrape/collectorsComet");
vi.mock("./scrape/goat");
vi.mock("./scrape/hinokunian");
vi.mock("./scrape/marketplace");
vi.mock("./scrape/narutocardgameGg");
vi.mock("./scrape/narutocardsCa");
vi.mock("./scrape/narutocardsNet");
vi.mock("./scrape/nikita");
vi.mock("./scrape/nikitaNrt");
vi.mock("./scrape/primegame");
vi.mock("./scrape/scrapeCards");
vi.mock("./scrape/vintage");
vi.mock("./scrape/zabuza");
vi.mock("./sources/promos");

const sources = () =>
  vi.mocked(runDueCrawl).mock.calls.map(([, crawl]) => crawl.source);

describe("Sync Carddass en ligne", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(driveStagingHubPopulated).mockReturnValue(true);
    for (const install of Object.values(faces)) {
      if (vi.isMockFunction(install)) {
        install.mockResolvedValue({ written: [], skipped: [], failed: [] });
      }
    }
  });

  it("relève aussi le Japon et l'Italie, chacun à sa cadence", async () => {
    await runNarutoPackPipeline(["--only", "scrape"]);
    expect(sources()).toContain("Carddass JA (carddas.com)");
    expect(sources()).toContain("Carddass IT (série 6)");
    // La cadence décide : rien n'est lu hors d'elle.
    expect(scrapeNarutoJpCards).not.toHaveBeenCalled();
    expect(scrapeNarutoColekaS6ItCards).not.toHaveBeenCalled();
  });

  it("ne relève que la langue demandée quand il y en a une", async () => {
    await runNarutoPackPipeline([
      "--only",
      "scrape",
      "--locale",
      "jap",
      "--cdx-only",
    ]);
    expect(scrapeNarutoJpCards).toHaveBeenCalledTimes(1);
    expect(sources()).toEqual([]);
  });

  it("moissonne les visuels de produits en ligne seulement", async () => {
    vi.mocked(harvestNarutoProductPackshots).mockRejectedValue(
      new Error("visuels demandés"),
    );
    await expect(runNarutoPackPipeline(["--only", "products"])).rejects.toThrow(
      "visuels demandés",
    );
    vi.mocked(harvestNarutoProductPackshots).mockClear();
    await runNarutoPackPipeline(["--only", "products", "--offline"]).catch(
      () => undefined,
    );
    expect(harvestNarutoProductPackshots).not.toHaveBeenCalled();
  });
});
