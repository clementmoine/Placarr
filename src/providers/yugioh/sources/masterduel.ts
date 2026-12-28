/**
 * Illustrations débordantes de Master Duel : le dessin sort du cadre, et la
 * transparence de l'image en est le détourage officiel.
 *
 * Le CDN est public, mais ses adresses ne viennent que du jeu lancé (réponse
 * `Download.begin`) : elles sont relevées à la main dans
 * `curated/sources/masterduel-cdn.json`. Adresse d'une liste = `url` + `index`,
 * d'un fichier = `url` + `version` + `assetName` ; chaque empreinte est un
 * SHA-256. Le numéro Konami désigne la carte, pas un tirage imprimé.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { crc32 } from "node:zlib";

import sharp from "sharp";

import { runWithConcurrency } from "@/lib/async";
import {
  readJsonFile,
  readJsonFileIfExists,
  writeJsonFile,
} from "@/lib/fs/jsonFile";
import { httpGet } from "@/lib/http/httpClient";
import { foilPackDir, packSyncedSourcePath } from "@/lib/packPaths";
import { loadUnityFs, textAssetBytes } from "@/lib/unity/loadUnityFs";
import { decodeTexturesFromUnityFs } from "@/lib/unity/texture2d";

import { YUGIOH_PACK_ID, yugiohCuratedDir } from "../pack";

const OVERFRAME_TABLE = "Card/Data/52e6df8c24142856/MD/of_card_asset";
const illustration = (id: number) => `Card/Images/Illust/tcg/${id}`;

type MasterDuelCdn = {
  observed: string;
  urls: { index: string; url: string }[];
};
type CdnFile = { url: string; version: string; sha256: string };
type ListedFile = { assetName: string; version: string; crc: string };
type Overframe = CdnFile & {
  konamiId: number;
  passcode: string | null;
  /** Image et détourage (canal alpha), sous le dossier foil du pack. */
  art: string;
};
type OverframeIndex = {
  /** Date du relevé des liens ; un nouveau relevé fait tout relire. */
  capture: string;
  /** Numéro de l'illustration dans le jeu. */
  illustrations: Record<string, Overframe>;
};
type GetBytes = (url: string) => Promise<Buffer>;

const indexPath = () =>
  packSyncedSourcePath(YUGIOH_PACK_ID, "masterduel-overframes.json");
const artPath = (art: string) => path.join(foilPackDir(YUGIOH_PACK_ID), art);

/** Nom d'une ressource sur le CDN. */
export const masterDuelAssetName = (resource: string) =>
  crc32(resource).toString(16).padStart(8, "0");

/** Paires (illustration, carte de base) ; une base nulle n'a pas de carte. */
export function parseOverframeTable(
  bytes: Buffer,
): { illustId: number; konamiId: number }[] {
  const pairs = [];
  for (let i = 0; i + 4 <= bytes.length; i += 4) {
    const konamiId = bytes.readUInt16LE(i + 2);
    if (konamiId) pairs.push({ illustId: bytes.readUInt16LE(i), konamiId });
  }
  return pairs;
}

const download: GetBytes = async (url) => {
  const { data } = await httpGet<ArrayBuffer>(url, {
    responseType: "arraybuffer",
    noDedup: true,
  });
  return Buffer.from(data);
};

async function getVerified(
  get: GetBytes,
  url: string,
  sha256: string,
): Promise<Buffer> {
  const bytes = await get(url);
  if (createHash("sha256").update(bytes).digest("hex") !== sha256) {
    throw new Error(`Contenu inattendu : ${url}`);
  }
  return bytes;
}

/** Tous les fichiers annoncés par les listes du relevé, par nom. */
export async function readMasterDuelLists(
  cdn: MasterDuelCdn,
  get: GetBytes = download,
): Promise<Map<string, CdnFile>> {
  const files = new Map<string, CdnFile>();
  await runWithConcurrency(cdn.urls, 3, async ({ url, index }) => {
    const list = JSON.parse(
      (await getVerified(get, url + index, index)).toString("utf8"),
    ) as { informations: ListedFile[] };
    for (const { assetName, version, crc } of list.informations) {
      files.set(path.posix.basename(assetName), {
        url: `${url}${version}/${assetName}`,
        version,
        sha256: crc,
      });
    }
  });
  return files;
}

function isComplete(index: OverframeIndex | null, capture: string): boolean {
  return (
    index?.capture === capture &&
    Object.values(index.illustrations).every(({ art }) =>
      existsSync(artPath(art)),
    )
  );
}

/** Dernier relevé des illustrations débordantes, par numéro du jeu. */
export function readMasterDuelOverframes(): OverframeIndex["illustrations"] {
  return readJsonFileIfExists<OverframeIndex>(indexPath())?.illustrations ?? {};
}

export async function syncMasterDuelOverframes(
  passcodeOf: ReadonlyMap<number, string>,
): Promise<{
  illustrations: number;
  linked: number;
  written: number;
  missing: number;
}> {
  const cdn = readJsonFile<MasterDuelCdn>(
    path.join(yugiohCuratedDir(), "sources", "masterduel-cdn.json"),
  );
  const known = readJsonFileIfExists<OverframeIndex>(indexPath());
  const illustrations: OverframeIndex["illustrations"] = {};
  let written = 0;
  let missing = 0;

  if (known && isComplete(known, cdn.observed)) {
    for (const [id, row] of Object.entries(known.illustrations)) {
      const passcode = passcodeOf.get(row.konamiId) ?? row.passcode;
      illustrations[id] = { ...row, passcode };
    }
  } else {
    const files = await readMasterDuelLists(cdn);
    const fetchAsset = async (resource: string) => {
      const file = files.get(masterDuelAssetName(resource));
      if (!file) return null;
      return {
        file,
        bytes: await getVerified(download, file.url, file.sha256),
      };
    };
    const table = await fetchAsset(OVERFRAME_TABLE);
    const pairs = table && textAssetBytes(loadUnityFs(table.bytes));
    if (!pairs) throw new Error("Master Duel : table des cartes introuvable");
    await runWithConcurrency(
      parseOverframeTable(pairs),
      3,
      async ({ illustId, konamiId }) => {
        const asset = await fetchAsset(illustration(illustId));
        const texture = asset && decodeTexturesFromUnityFs(asset.bytes)[0];
        if (!asset || !texture) {
          missing += 1;
          return;
        }
        const art = path.posix.join("overframe", `${illustId}.png`);
        mkdirSync(path.dirname(artPath(art)), { recursive: true });
        // PNG : garde la couleur sous les zones transparentes.
        await sharp(texture.rgba, {
          raw: { width: texture.width, height: texture.height, channels: 4 },
        })
          .png()
          .toFile(artPath(art));
        written += 1;
        illustrations[illustId] = {
          konamiId,
          passcode: passcodeOf.get(konamiId) ?? null,
          art,
          ...asset.file,
        };
      },
    );
  }

  writeJsonFile(indexPath(), { capture: cdn.observed, illustrations });
  const rows = Object.values(illustrations);
  return {
    illustrations: rows.length,
    linked: rows.filter(({ passcode }) => passcode).length,
    written,
    missing,
  };
}
