import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { SIMEY_TREES, syncSimeyWebAssets } from "./simeyWeb";
import type { SimeySheetFile } from "@/effects/pokemon/simeyStyle";
import { readJsonFile } from "@/lib/fs/jsonFile";

const SHA = "a".repeat(40);

async function png(): Promise<Buffer> {
  return sharp({
    create: { width: 4, height: 4, channels: 4, background: "#f00" },
  })
    .png()
    .toBuffer();
}

function fakeNet(log: string[]) {
  return {
    fetchJson: async (url: string): Promise<unknown> => {
      log.push(url);
      if (url.includes("/commits/")) return { sha: SHA };
      if (url.includes("/repos/")) {
        return { license: { spdx_id: "GPL-3.0" } };
      }
      throw new Error(`json inattendu ${url}`);
    },
    fetchBytes: async (url: string): Promise<Buffer> => {
      log.push(url);
      if (url.endsWith("index.html")) {
        return Buffer.from('<link rel="stylesheet" href="css/cards/a.css">');
      }
      if (url.endsWith(".svelte")) {
        return Buffer.from('<div class="card__shine"></div>');
      }
      if (url.endsWith(".css")) {
        return Buffer.from(
          '.card[data-rarity="rare holo"] .card__shine { background: url("/img/glitter.png") }',
        );
      }
      if (/LICENSE|README/.test(url)) return Buffer.from("text");
      return png();
    },
  };
}

describe("syncSimeyWebAssets", () => {
  it("pose CSS + textures simey_*.webp au commit amont, trace chaque URL, puis saute", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "simey-"));
    const foilDir = path.join(root, "foil");
    const logsDir = path.join(root, "logs");
    const calls: string[] = [];
    const res = await syncSimeyWebAssets({
      foilDir,
      logsDir,
      ...fakeNet(calls),
      log: () => {},
    });

    expect(res.refreshed).toEqual(SIMEY_TREES.map((t) => t.id));
    const glitter = path.join(foilDir, "textures", "simey_glitter.webp");
    expect(existsSync(glitter)).toBe(true);
    expect((await sharp(glitter).metadata()).format).toBe("webp");
    expect(
      existsSync(
        path.join(
          foilDir,
          "simey",
          "poke-holo",
          "public",
          "css",
          "cards",
          "a.css",
        ),
      ),
    ).toBe(true);
    expect(
      readFileSync(
        path.join(foilDir, "simey", "poke-holo", "UPSTREAM_COMMIT"),
        "utf8",
      ).trim(),
    ).toBe(SHA);
    // Fichiers bruts lus au commit figé, jamais sur une branche mouvante.
    expect(
      calls
        .filter((u) => u.includes("raw.githubusercontent.com"))
        .every((u) => u.includes(`/${SHA}/`)),
    ).toBe(true);

    const sheet = readFileSync(
      path.join(foilDir, "web", "poke-holo.css"),
      "utf8",
    );
    expect(sheet).toContain(
      '.sheet-poke-holo.card[data-rarity="rare holo"] .card__shine',
    );
    expect(sheet).toContain("/assets/pokemon/textures/simey_glitter.webp");
    expect(
      readJsonFile<SimeySheetFile>(path.join(foilDir, "simey.json")).trees[
        "poke-holo"
      ],
    ).toMatchObject({
      href: expect.stringContaining(`poke-holo.css?v=${SHA.slice(0, 12)}`),
      layers: ["card__shine"],
      rarities: ["rare holo"],
      engraving: "lightOnDark",
    });

    const ledger = readJsonFile<{
      trees: Record<
        string,
        { commit: string; license: string; files: Record<string, string> }
      >;
    }>(path.join(logsDir, "simey-source.json"));
    expect(ledger.trees["poke-holo"].commit).toBe(SHA);
    expect(ledger.trees["poke-holo"].license).toBe("GPL-3.0");
    expect(ledger.trees["poke-holo"].files["simey_glitter.webp"]).toBe(
      `https://raw.githubusercontent.com/simeydotme/pokemon-cards-css/${SHA}/public/img/glitter.png`,
    );

    // Même commit, tout présent : aucun téléchargement.
    const again: string[] = [];
    const second = await syncSimeyWebAssets({
      foilDir,
      logsDir,
      ...fakeNet(again),
      log: () => {},
    });
    expect(second.refreshed).toEqual([]);
    expect(again.some((u) => u.includes("raw.githubusercontent.com"))).toBe(
      false,
    );
  });
});
