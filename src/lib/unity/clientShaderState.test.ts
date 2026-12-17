import { existsSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { packShadersDir, packStagingDir } from "@/lib/packPaths";

import { readClientShaderState } from "./clientShaderState";

describe("readClientShaderState", () => {
  it("rend null quand rien n'a pu être lu", async () => {
    expect(await readClientShaderState("/absent", "/absent")).toBeNull();
  });

  /** Valeurs attendues : désassemblage fait à la main le 2026-12-16. */
  const dataDir = path.join(packStagingDir("pokemon"), "desktop-client/Data");
  const shadersDir = packShadersDir("pokemon");
  it.skipIf(
    !existsSync(path.join(dataDir, "Managed")) || !existsSync(shadersDir),
  )(
    "lit le client posé sous data/, chaque valeur avec sa preuve",
    async () => {
      const state = await readClientShaderState(dataDir, shadersDir, {
        baseClass: "CardRectTransformMover",
        sizeType: "Card3D",
        width: "cardWidth",
        height: "cardHeight",
      });
      // 26 vues de carte ; la plus grande à l'écran a une caméra sans
      // rotation, comme 11 d'entre elles (les 15 autres plongent vers la table).
      const views = state!.cardViews;
      expect(views).toHaveLength(26);
      expect(views[0]).toMatchObject({
        file: "level4",
        canvas: "OverlayCanvas_BigCard",
        cameraRotation: [0, 0, 0, 1],
      });
      expect(views.filter((view) => view.cameraRotation[3] === 1)).toHaveLength(
        11,
      );
      expect(state!.cardHeight.value).toBeCloseTo(8.8, 5);
      expect(state!.cardHeight.source).toMatch(
        /^TPCI\.RainierClient\.dll, .*cardHeight/,
      );
      const block = state!.propertyBlock;
      expect(block._OverallBrightness?.value).toBe(1);
      expect(block._ShadowDarknessLimit?.value).toBeCloseTo(0.7, 6);
      expect(block._LightDirection?.value).toEqual([0, 0, -1, 0]);
      expect(block._CardLighting_On).toEqual({
        value: 0,
        source:
          "TPCI.RainierClient.dll, Card3DGraphicLoader._useCardEdgeShading, sérialisé (15 instances sur 16)",
      });
      expect(block._UseCCFoil).toEqual({ value: null, source: null });
      expect(state!.globals).toEqual({
        _GlobalHolofoilAnimTime: {
          value: { speed: 1, wrap: 800 },
          source: "TPCI.RainierClient.dll, HolofoilAnimManager::Update",
        },
      });
    },
    60_000,
  );
});
