import { describe, expect, it } from "vitest";
import { readdirSync } from "node:fs";
import path from "node:path";

import { CONSOLE_MODELS, consoleModel } from "@/core/render/consoleModels";

const DIR = path.join(process.cwd(), "public/models/consoles");

describe("modèles de consoles", () => {
  it("chaque plateforme déclarée a son fichier et sa miniature", () => {
    const files = new Set(readdirSync(DIR));
    const thumbnails = new Set(readdirSync(path.join(DIR, "thumbnails")));
    for (const [platformKey, file] of Object.entries(CONSOLE_MODELS)) {
      expect(files, platformKey).toContain(`${file}.glb`);
      expect(thumbnails, platformKey).toContain(`${file}.webp`);
    }
  });

  it("chaque fichier de modèle est crédité dans ATTRIBUTION.md", () => {
    const attribution = readdirSync(DIR).includes("ATTRIBUTION.md");
    expect(attribution).toBe(true);
  });

  it("rend le modèle par défaut de la plateforme, ou null", () => {
    expect(consoleModel("ps2")).toEqual({
      platformKey: "ps2",
      model: "/models/consoles/ps2-slim.glb",
      thumbnail: "/models/consoles/thumbnails/ps2-slim.webp",
    });
    expect(consoleModel("ps5")).toBeNull();
    expect(consoleModel(null)).toBeNull();
  });
});
