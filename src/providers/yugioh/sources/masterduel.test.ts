import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  masterDuelAssetName,
  parseOverframeTable,
  readMasterDuelLists,
} from "./masterduel";

const sha256 = (text: string) =>
  createHash("sha256").update(text).digest("hex");

const LIST = JSON.stringify({
  informations: [
    { assetName: "4c/4cd1fc17", version: "20261105", bytes: 3, crc: "abc" },
  ],
});
const cdn = {
  observed: "2026-12-27",
  urls: [{ url: "https://cdn.test/a/", index: sha256(LIST) }],
};

describe("CDN de Master Duel", () => {
  it("nomme une ressource par le CRC32 de son chemin", () => {
    expect(masterDuelAssetName("Card/Images/Illust/tcg/22804")).toBe(
      "4cd1fc17",
    );
  });

  it("construit l'adresse d'un fichier depuis sa liste", async () => {
    const asked: string[] = [];
    const files = await readMasterDuelLists(cdn, async (url) => {
      asked.push(url);
      return Buffer.from(LIST);
    });
    expect(asked).toEqual([`https://cdn.test/a/${sha256(LIST)}`]);
    expect(files.get("4cd1fc17")).toEqual({
      url: "https://cdn.test/a/20261105/4c/4cd1fc17",
      version: "20261105",
      sha256: "abc",
    });
  });

  it("refuse une liste dont l'empreinte ne correspond pas", async () => {
    await expect(
      readMasterDuelLists(cdn, async () => Buffer.from("{}")),
    ).rejects.toThrow("Contenu inattendu");
  });

  it("lit les paires de la table et laisse celles sans carte", () => {
    const table = Buffer.alloc(8);
    table.writeUInt16LE(22804, 0);
    table.writeUInt16LE(14952, 2);
    table.writeUInt16LE(3105, 4);
    expect(parseOverframeTable(table)).toEqual([
      { illustId: 22804, konamiId: 14952 },
    ]);
  });
});
