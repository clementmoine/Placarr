import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/runtimeData", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/runtimeData")>()),
  dataRoot: () => "/tmp/placarr-data",
}));

const ensurePackClient = vi.hoisted(() =>
  vi.fn(async () => ({ status: "skipped" as const })),
);
vi.mock("@/lib/admin/catalogueClient", () => ({
  ensurePackClient,
  reportClientGap: vi.fn(),
}));

import {
  CATALOGUE_EXTRACT_FULL_TIMEOUT_MS,
  CATALOGUE_EXTRACT_DBS_FACES_TIMEOUT_MS,
  catalogueExtractTargets,
  catalogueExtractLabel,
  catalogueExtractTimeoutMs,
  isCatalogueExtractTarget,
  autoExtractPolicy,
  maybeFetchStoreApkForExtract,
  normalizeCatalogueExtractTarget,
  resolveCatalogueExtractPlan,
} from "./catalogueExtractRunner";
import { cataloguePacks } from "./cataloguePacks";
import { lorcanaExtractProviders } from "@/providers/lorcana/lorcanatcg/extractPlan";
import { cataloguePackServerHooks } from "@/core/catalog/cataloguePackHooksStore";

describe("catalogueExtractRunner targets", () => {
  it("covers every catalogue pack extract target", () => {
    for (const pack of cataloguePacks()) {
      expect(isCatalogueExtractTarget(pack.extractTarget), pack.id).toBe(true);
    }
    expect(catalogueExtractTargets()).toEqual([
      ...new Set(cataloguePacks().map((pack) => pack.extractTarget)),
    ]);
  });

  it("exposes one target per pack", () => {
    expect(isCatalogueExtractTarget("lorcana")).toBe(true);
    expect(isCatalogueExtractTarget("pokemon")).toBe(true);
    expect(isCatalogueExtractTarget("naruto")).toBe(true);
    expect(isCatalogueExtractTarget("dbs-cg")).toBe(true);
    expect(isCatalogueExtractTarget("dbs-fw")).toBe(true);
    expect(isCatalogueExtractTarget("dbs-lamincards")).toBe(true);
    expect(isCatalogueExtractTarget("lorcana-web")).toBe(true); // legacy alias
    expect(normalizeCatalogueExtractTarget("lorcana-cards")).toBe("lorcana");
    expect(normalizeCatalogueExtractTarget("lorcana-mobile")).toBe("lorcana");
    expect(normalizeCatalogueExtractTarget("naruto-cacg")).toBe("naruto");
    expect(normalizeCatalogueExtractTarget("naruto/carddass")).toBe("naruto");
    expect(normalizeCatalogueExtractTarget("naruto/ccg")).toBe("naruto");
    expect(normalizeCatalogueExtractTarget("naruto/en-ccg")).toBe("naruto");
    expect(normalizeCatalogueExtractTarget("dragonball/cg")).toBe("dbs-cg");
    expect(normalizeCatalogueExtractTarget("fusionworld")).toBe("dbs-fw");
    expect(normalizeCatalogueExtractTarget("edibas")).toBe("dbs-lamincards");
    expect(normalizeCatalogueExtractTarget("dbzlamincards")).toBe(
      "dbs-lamincards",
    );
    expect(catalogueExtractLabel("lorcana")).toBe("Lorcana");
    expect(isCatalogueExtractTarget("naruto-shippuden")).toBe(true);
    expect(isCatalogueExtractTarget("naruto-ranks")).toBe(true);
    expect(isCatalogueExtractTarget("naruto-ultra")).toBe(true);
    expect(isCatalogueExtractTarget("naruto-mythos")).toBe(true);
    expect(isCatalogueExtractTarget("naruto-kayou")).toBe(true);
    expect(isCatalogueExtractTarget("naruto-data-carddass")).toBe(true);
    expect(normalizeCatalogueExtractTarget("naruto/shippuden")).toBe(
      "naruto-shippuden",
    );
    expect(normalizeCatalogueExtractTarget("ninjaranks")).toBe("naruto-ranks");
    expect(normalizeCatalogueExtractTarget("lamincards")).toBe("naruto-ultra");
    expect(normalizeCatalogueExtractTarget("mythos")).toBe("naruto-mythos");
    expect(normalizeCatalogueExtractTarget("kayou")).toBe("naruto-kayou");
    expect(normalizeCatalogueExtractTarget("narultimate")).toBe(
      "naruto-data-carddass",
    );
    expect(catalogueExtractLabel("naruto")).toBe("Naruto Carddass");
    expect(catalogueExtractLabel("naruto-ranks")).toBe("Naruto Ninja Ranks");
    expect(catalogueExtractLabel("naruto-ultra")).toBe(
      "Naruto Ultra Challenge",
    );
    expect(catalogueExtractLabel("naruto-mythos")).toBe("Naruto Mythos");
    expect(catalogueExtractLabel("naruto-kayou")).toBe("Naruto Kayou");
    expect(catalogueExtractLabel("naruto-data-carddass")).toBe(
      "Naruto Data Carddass",
    );
    expect(catalogueExtractLabel("dbs-cg")).toBe("Dragon Ball Masters");
  });

  it("builds DBS Masters and Fusion World in-process plans", async () => {
    const masters = await resolveCatalogueExtractPlan("dbs-cg");
    expect(masters.target).toBe("dbs-cg");
    expect(masters.prelude.some((line) => /TCG Arena/i.test(line))).toBe(true);
    expect(masters.prelude.some((line) => /--force/.test(line))).toBe(true);
    expect(masters.prelude.some((line) => /produit/i.test(line))).toBe(true);
    const fw = await resolveCatalogueExtractPlan("dbs-fw");
    expect(fw.target).toBe("dbs-fw");
    expect(fw.prelude.some((line) => /produit/i.test(line))).toBe(true);
    expect(fw.prelude.some((line) => /foil CDN/i.test(line))).toBe(true);
    expect(
      (await import("@/lib/admin/cataloguePacks")).cataloguePackInfo(
        "dragonball/fw",
      )?.extract.pipelineSteps,
    ).toContain("foil");
  });

  it("resumes stepped packs with --skip from completedSteps", async () => {
    const masters = await resolveCatalogueExtractPlan("dbs-cg", {
      completedSteps: ["scrape", "dbscards", "products", "arena"],
    });
    expect(masters.argv).toContain("--skip");
    expect(masters.argv).toContain("scrape,dbscards,products,arena");
    expect(masters.prelude.some((line) => /reprise: --skip/.test(line))).toBe(
      true,
    );

    const naruto = await resolveCatalogueExtractPlan("naruto", {
      completedSteps: ["scrape", "index"],
    });
    expect(naruto.argv).toContain("--skip");
    expect(naruto.argv).toContain("scrape,index");
  });

  it("builds Naruto Wayback catalogue sync plan", async () => {
    const cmd = await resolveCatalogueExtractPlan("naruto");
    expect(cmd.target).toBe("naruto");
    expect(cmd.prelude.some((l) => /Naruto/i.test(l))).toBe(true);
    expect(cmd.prelude.some((l) => /Storm 3/i.test(l))).toBe(true);
  });

  it("builds Naruto side-line catalogue plans", async () => {
    expect((await resolveCatalogueExtractPlan("naruto-shippuden")).target).toBe(
      "naruto-shippuden",
    );
    expect((await resolveCatalogueExtractPlan("naruto-ranks")).target).toBe(
      "naruto-ranks",
    );
    expect((await resolveCatalogueExtractPlan("naruto-ultra")).target).toBe(
      "naruto-ultra",
    );
  });

  it("builds a full Lorcana plan (web + cards; Unity when APK exists)", async () => {
    const cmd = await resolveCatalogueExtractPlan("lorcana");
    expect(cmd.target).toBe("lorcana");
    expect(cmd.argv).toEqual(
      expect.arrayContaining([
        "--providers",
        "lorcanaweb",
        "lorcanacards",
        "lorcanaproducts",
      ]),
    );
  });

  it("Lorcana without new APK skips Unity but still runs products", async () => {
    const cmd = await resolveCatalogueExtractPlan("lorcana", {
      skipUnity: true,
    });
    expect(cmd.argv).toContain("lorcanaweb");
    expect(cmd.argv).toContain("lorcanacards");
    expect(cmd.argv).toContain("lorcanaproducts");
    expect(cmd.argv).not.toContain("lorcanamobile");
    expect(cmd.prelude.some((line) => /skip Unity/i.test(line))).toBe(true);
    expect(cmd.prelude.some((line) => /lorcards/i.test(line))).toBe(true);
  });

  it("pokemon catalogue uses a longer worker timeout than inventory", () => {
    expect(catalogueExtractTimeoutMs("pokemon", "catalogue")).toBe(
      CATALOGUE_EXTRACT_FULL_TIMEOUT_MS,
    );
    expect(catalogueExtractTimeoutMs("pokemon", "inventory")).toBeLessThan(
      CATALOGUE_EXTRACT_FULL_TIMEOUT_MS,
    );
  });

  it("gives Masters faces timeout and Fusion World CDN full timeout", () => {
    expect(catalogueExtractTimeoutMs("dbs-cg", "catalogue")).toBe(
      CATALOGUE_EXTRACT_DBS_FACES_TIMEOUT_MS,
    );
    expect(catalogueExtractTimeoutMs("dbs-fw", "catalogue")).toBe(
      CATALOGUE_EXTRACT_FULL_TIMEOUT_MS,
    );
  });

  it("pokemon inventory scrape unions APK/Malie then CDN (catalogue langs)", async () => {
    const cmd = await resolveCatalogueExtractPlan("pokemon");
    expect(cmd.target).toBe("pokemon");
    expect(cmd.argv).toEqual(expect.arrayContaining(["--langs", "en,fr"]));
    expect(cmd.argv).not.toContain("--skip-products");
    expect(cmd.argv).not.toContain("--no-job");
    expect(cmd.prelude.some((l) => /inventory/i.test(l))).toBe(true);
    expect(cmd.prelude.some((l) => /Malie/i.test(l))).toBe(true);
    expect(cmd.prelude.some((l) => /pkmcards/i.test(l))).toBe(true);
  });

  it("pokemon extract passes --refresh-manifests for catalogue scope", async () => {
    const cmd = await resolveCatalogueExtractPlan("pokemon", {
      scope: "catalogue",
    });
    expect(cmd.argv).toContain("--refresh-manifests");
    expect(cmd.prelude.some((l) => /catalogue CDN/i.test(l))).toBe(true);
  });
});

describe("store APK prefix on extract", () => {
  it("passe par l'étape client commune avec le pack de la cible (ADR-026)", async () => {
    await expect(maybeFetchStoreApkForExtract("lorcana")).resolves.toEqual({
      status: "skipped",
    });
    expect(ensurePackClient).toHaveBeenCalledWith("lorcana", {});
  });

  it("auto-sync without a new APK still runs catalogue (Unity only skipped)", () => {
    expect(
      autoExtractPolicy(true, { status: "up-to-date", version: "1" }),
    ).toEqual({
      skipUnity: true,
      preferCatalogueScope: true,
    });
    expect(
      autoExtractPolicy(true, { status: "unavailable", reason: "403" }),
    ).toEqual({
      skipUnity: true,
      preferCatalogueScope: true,
    });
    expect(
      autoExtractPolicy(true, { status: "updated", version: "2" }),
    ).toEqual({
      skipUnity: false,
      preferCatalogueScope: false,
    });
    expect(
      autoExtractPolicy(false, { status: "up-to-date", version: "1" }),
    ).toEqual({
      skipUnity: false,
      preferCatalogueScope: false,
    });
  });

  it("Lorcana providers always include products; Unity only with APK", () => {
    expect(lorcanaExtractProviders({ hasApk: true, skipUnity: true })).toEqual([
      "lorcanaweb",
      "lorcanacards",
      "lorcanaproducts",
    ]);
    expect(lorcanaExtractProviders({ hasApk: true })).toEqual([
      "lorcanaweb",
      "lorcanacards",
      "lorcanaproducts",
      "lorcanamobile",
    ]);
  });

  it("pokemon catalogue plan always includes products and paper faces", async () => {
    const cmd = await resolveCatalogueExtractPlan("pokemon", {
      scope: "catalogue",
    });
    expect(cmd.argv).toContain("--refresh-manifests");
    expect(cmd.argv).not.toContain("--skip-products");
    expect(cmd.argv).not.toContain("--skip-paper-faces");
    expect(cmd.prelude.some((l) => /pkmcards/i.test(l))).toBe(true);
    expect(cmd.prelude.some((l) => /faces papier/i.test(l))).toBe(true);
  });
});

describe("withConsoleTee", () => {
  it("does not recurse when onLog calls console", async () => {
    const { withConsoleTee } = await import("./catalogueExtractRunner");
    const seen: string[] = [];
    await withConsoleTee(
      (line) => {
        seen.push(line);
        // Same pattern as workRunner heartbeat before the fix.
        console.info(`[FoilExtract test] ${line}`);
      },
      async () => {
        console.log("hello");
        console.log("world");
      },
    );
    expect(seen).toEqual(["hello", "world"]);
  });
});

describe("extraction déclarée par les packs (ADR-050)", () => {
  it("chaque pack du hub déclare comment s'extraire", () => {
    // Remplace l'exhaustivité du `switch` par cible : un pack annoncé sans
    // `runExtract` ferait échouer son bouton Extract au clic.
    const missing = cataloguePacks()
      .filter((pack) => !cataloguePackServerHooks(pack.id).runExtract)
      .map((pack) => pack.id);
    expect(missing).toEqual([]);
  });
});
