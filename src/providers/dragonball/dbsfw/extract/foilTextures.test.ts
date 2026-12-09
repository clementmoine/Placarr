import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { DBS_FW_S3TC_BY_WEBP } from "@/effects/dbsfw/s3tcSidecars.generated";

import {
  clientFoilWebpName,
  generateSidecarModule,
  isSharedFoilPlateName,
} from "./foilTextures";

describe("clientFoilWebpName", () => {
  it("slugifies Unity names the way existing client-* files are named", () => {
    expect(clientFoilWebpName("HoloMap")).toBe("client-holomap.webp");
    expect(clientFoilWebpName("HoloMap_main2")).toBe(
      "client-holomap-main2.webp",
    );
    expect(clientFoilWebpName("uv_line_rainbow")).toBe(
      "client-uv-line-rainbow.webp",
    );
  });
});

describe("isSharedFoilPlateName", () => {
  it("keeps Frost plates and premiumtex VFX, drops unrelated names", () => {
    expect(isSharedFoilPlateName("Rainbow")).toBe(true);
    expect(isSharedFoilPlateName("ef_flash01")).toBe(true);
    expect(isSharedFoilPlateName("uv_shine")).toBe(true);
    expect(isSharedFoilPlateName("Tabac_Holo")).toBe(true);
    expect(isSharedFoilPlateName("SomeUIButton")).toBe(false);
  });
});

describe("generateSidecarModule", () => {
  it("régénère le module commité à l'identique (format Prettier)", () => {
    const committed = readFileSync(
      join(process.cwd(), "src/effects/dbsfw/s3tcSidecars.generated.ts"),
      "utf8",
    );
    expect(generateSidecarModule(DBS_FW_S3TC_BY_WEBP)).toBe(committed);
  });
});
