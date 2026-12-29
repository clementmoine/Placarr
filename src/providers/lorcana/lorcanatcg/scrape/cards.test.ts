import { describe, expect, it, afterEach, vi } from "vitest";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  existsSync,
  rmSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  cleanupLegacyPrintRootAssets,
  downloadRaw,
  stripLegacyFlatIndexKeys,
} from "./cards";

const httpGet = vi.hoisted(() => vi.fn());
vi.mock("@/lib/http/httpClient", () => ({ httpGet }));

describe("downloadRaw", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lorcana-raw-"));
  const file = path.join(dir, "mask.jpg");
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    httpGet.mockReset();
  });

  it("reprend l'image d'une autre carte, reconnue à l'empreinte de l'adresse", async () => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, "Moana");
    const sha1 = createHash("sha1").update("Vaiana").digest("hex");
    const url = `https://a.test/26vaiana_${sha1}.jpg`;
    httpGet.mockResolvedValueOnce({ status: 200, data: Buffer.from("Vaiana") });
    expect(await downloadRaw(url, file, true)).toBe("ok");
    expect(readFileSync(file, "utf8")).toBe("Vaiana");
    expect(await downloadRaw(url, file, true)).toBe("skip");
    expect(httpGet).toHaveBeenCalledTimes(1);
  });

  it("refait un fichier vide, garde un fichier plein, refuse une réponse vide", async () => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, "");
    httpGet.mockResolvedValueOnce({ status: 200, data: Buffer.from("masque") });
    expect(await downloadRaw("https://a.test/m.jpg", file, true)).toBe("ok");
    expect(readFileSync(file, "utf8")).toBe("masque");
    expect(await downloadRaw("https://a.test/m.jpg", file, true)).toBe("skip");
    expect(httpGet).toHaveBeenCalledTimes(1);

    httpGet.mockResolvedValueOnce({ status: 200, data: Buffer.alloc(0) });
    await expect(
      downloadRaw("https://a.test/m.jpg", path.join(dir, "autre.jpg"), true),
    ).rejects.toThrow("vide");
  });
});

describe("lorcana legacy root cleanup", () => {
  const dirs: string[] = [];

  afterEach(() => {
    while (dirs.length) {
      rmSync(dirs.pop()!, { recursive: true, force: true });
    }
  });

  it("removes flat root assets when lang folders exist", () => {
    const root = mkdtempSync(path.join(os.tmpdir(), "lorcana-clean-"));
    dirs.push(root);
    const printDir = path.join(root, "lorcana:1-1");
    mkdirSync(path.join(printDir, "fr"), { recursive: true });
    mkdirSync(path.join(printDir, "de"), { recursive: true });
    writeFileSync(path.join(printDir, "art.jpg"), "root");
    writeFileSync(path.join(printDir, "fr", "art.jpg"), "fr");
    writeFileSync(path.join(printDir, "de", "art.jpg"), "de");

    const result = cleanupLegacyPrintRootAssets(root);
    expect(result.removed).toBe(1);
    expect(existsSync(path.join(printDir, "art.jpg"))).toBe(false);
    expect(existsSync(path.join(printDir, "fr", "art.jpg"))).toBe(true);
    expect(existsSync(path.join(printDir, "de", "art.jpg"))).toBe(true);
  });

  it("keeps root assets when no lang folder exists", () => {
    const root = mkdtempSync(path.join(os.tmpdir(), "lorcana-clean-"));
    dirs.push(root);
    const printDir = path.join(root, "lorcana:legacy");
    mkdirSync(printDir, { recursive: true });
    writeFileSync(path.join(printDir, "art.jpg"), "only-root");

    const result = cleanupLegacyPrintRootAssets(root);
    expect(result.removed).toBe(0);
    expect(existsSync(path.join(printDir, "art.jpg"))).toBe(true);
  });

  it("strips flat index keys when lang entries exist", () => {
    const cards = {
      "lorcana:1-1": {
        art: "art.jpg",
        foilMask: "foil_mask.jpg",
        fr: { art: "art.jpg" },
        en: { art: "art.jpg" },
      },
    };
    expect(stripLegacyFlatIndexKeys(cards)).toBe(2);
    expect(cards["lorcana:1-1"]).toEqual({
      fr: { art: "art.jpg" },
      en: { art: "art.jpg" },
    });
  });
});
