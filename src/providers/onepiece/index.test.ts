import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

import { onepieceEffectPack } from "@/effects/onepiece";
import { packCardsDir } from "@/lib/packPaths";
import { listCuratedBackSources } from "@/providers/shared/curatedCardsInstall";

import { onepieceModule } from "./index";
import { ONEPIECE_PACK_ID, onepieceCuratedDir } from "./pack";

describe("onepiece provider hooks", () => {
  it("declares an empty local catalogue surface", () => {
    expect(onepieceModule.info.id).toBe("onepiece");
    expect(onepieceModule.catalog?.dataPack).toBe("onepiece");
    expect(onepieceModule.searchPrints).toBeTypeOf("function");
    expect(onepieceModule.lookupPrint).toBeTypeOf("function");
    expect(onepieceModule.info.nameDatabase).toBe(true);
    expect(onepieceModule.printGames).toEqual(["onepiece"]);
  });

  it("does not claim foreign printKeys", async () => {
    await expect(
      onepieceModule.lookupPrint!({ printKey: "lorcana:6-48" }),
    ).resolves.toBeNull();
    await expect(
      onepieceModule.lookupPrint!({ printKey: "pokemon:sv1-001" }),
    ).resolves.toBeNull();
  });

  it("automatic catalogue refresh runs the full pipeline (no product skip)", async () => {
    const ran: string[][] = [];
    const { cardCatalogueHooks } =
      await import("@/providers/shared/cardCatalogue/pipeline");
    const hooks = cardCatalogueHooks({
      packId: "onepiece",
      dbPath: () => "/tmp/missing-onepiece.sqlite",
      runPipeline: async (argv) => {
        ran.push([...argv]);
      },
    });
    // `refresh` tamponne last-run.json : dans le vrai data/, le pack se
    // croirait synchronisé et la Sync automatique ne partirait plus.
    const root = mkdtempSync(path.join(tmpdir(), "onepiece-refresh-"));
    vi.stubEnv("PLACARR_DATA_DIR", root);
    try {
      await hooks.refresh({ auto: true });
      expect(ran[0]).toEqual([]);
      expect(
        existsSync(path.join(root, "onepiece", "logs", "last-run.json")),
      ).toBe(true);
    } finally {
      vi.unstubAllEnvs();
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("onepiece pack backs", () => {
  it("ships attested category backs under data/ (CDN-recoverable, not curated)", () => {
    const dir = packCardsDir(ONEPIECE_PACK_ID);
    for (const name of ["back.don.webp", "back.leader.webp", "back.webp"]) {
      expect(existsSync(path.join(dir, name)), path.join(dir, name)).toBe(true);
    }
    // Curated no longer mirrors URL-recoverable sleeves (ADR-006).
    expect(
      listCuratedBackSources(path.join(onepieceCuratedDir(), "cards")),
    ).toEqual([]);
  });

  it("registers a catalogue-only effect pack", () => {
    expect(onepieceEffectPack.id).toBe("onepiece");
    expect(onepieceEffectPack.listMaterials()).toEqual([]);
    expect(onepieceEffectPack.resolveMaterial("foil", null)).toBeNull();
  });
});
