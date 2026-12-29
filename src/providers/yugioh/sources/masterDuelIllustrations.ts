/**
 * Dessins de cartes de Master Duel : le dessin seul, sans cadre ni texte, un
 * fichier par dessin partagé entre toutes les éditions d'une même carte.
 *
 * Le serveur du jeu est public ; ses adresses sont relevées dans
 * `curated/sources/masterduel-cdn.json` (voir `sources/masterduel.ts`). Chaque
 * dessin est `Card/Images/Illust/tcg/<id>`, où `<id>` est le numéro Konami de la
 * carte. On garde le dessin décodé une seule fois sous `foil/textures/illust/<id>.webp`
 * et on note sa provenance ; ce n'est jamais une face de carte, et rien n'est
 * déposé dans le dossier d'une carte (l'affichage par carte est une étape à
 * part). Les octets viennent d'une copie locale si elle existe, sinon du CDN ;
 * leur empreinte SHA-256 est vérifiée contre la liste du jeu.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import sharp from "sharp";

import { readJsonFile } from "@/lib/fs/jsonFile";
import { httpGet } from "@/lib/http/httpClient";
import { packStagingDir } from "@/lib/packPaths";
import { decodeTexturesFromUnityFs } from "@/lib/unity/texture2d";

import { YUGIOH_PACK_ID, yugiohCuratedDir } from "../pack";
import { masterDuelAssetName, readMasterDuelLists } from "./masterduel";
import {
  illustArt,
  masterDuelIllustFile,
  type MasterDuelIllustration,
  readMasterDuelIllustrations,
  writeMasterDuelIllustrations,
} from "./masterDuelIllustrationsStore";

// Réexports pour l'API et les tests ; la lecture d'index vit dans le store pur.
export { masterDuelIllustFile, readMasterDuelIllustrations };
export type { MasterDuelIllustration };

/** Plus grand numéro de dessin sondé (les illustrations tiennent sous 2^16). */
export const MASTERDUEL_ILLUST_MAX_ID = 65_535;

/** Taille minimale d'un vrai dessin : écarte les placeholders de service (16×16). */
export const MASTERDUEL_ILLUST_MIN_PX = 256;

/** Ressource du dessin d'une carte sur le serveur du jeu. */
export const illustrationResource = (id: number) =>
  `Card/Images/Illust/tcg/${id}`;

type Decoded = { width: number; height: number; rgba: Buffer };
/** Fichier annoncé par la liste du jeu (forme de `readMasterDuelLists`). */
type ListedFile = { url: string; version: string; sha256: string };

const sha256Of = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");

const defaultDecode = (bytes: Buffer): Decoded | null => {
  const tex = decodeTexturesFromUnityFs(bytes)[0];
  return tex ? { width: tex.width, height: tex.height, rgba: tex.rgba } : null;
};

export type MasterDuelIllustrationRun = {
  /** Dessins trouvés (octets disponibles). */
  listed: number;
  /** Dessins décodés et écrits à neuf. */
  written: number;
  /** Dessins déjà sur le disque, inchangés. */
  kept: number;
  /** Empreinte fausse ou décodage impossible. */
  missing: number;
  /** Parmi les dessins gardés, ceux reliés à une carte connue. */
  withPasscode: number;
};

/**
 * Lit chaque dessin présent, le décode une fois en webp et note sa provenance.
 * `bytesOf` rend les octets d'une ressource (copie locale d'abord, sinon CDN)
 * ou `null` si elle n'existe pas ; `files` donne l'empreinte à vérifier et la
 * version. Aucun réseau ni décodage réel dans les tests : tout est injecté.
 */
export async function syncMasterDuelIllustrations(opts: {
  files: ReadonlyMap<string, ListedFile>;
  bytesOf: (assetName: string) => Promise<Buffer | null>;
  passcodeOf: ReadonlyMap<number, string>;
  capture: string;
  ids?: Iterable<number>;
  decode?: (bytes: Buffer) => Decoded | null;
  now?: number;
}): Promise<MasterDuelIllustrationRun> {
  const decode = opts.decode ?? defaultDecode;
  const observed = new Date(opts.now ?? Date.now()).toISOString().slice(0, 10);
  const known = readMasterDuelIllustrations();
  const illustrations: Record<string, MasterDuelIllustration> = {};
  let written = 0;
  let kept = 0;
  let missing = 0;

  const ids =
    opts.ids ??
    (function* () {
      for (let id = 1; id <= MASTERDUEL_ILLUST_MAX_ID; id++) yield id;
    })();

  for (const id of ids) {
    const assetName = masterDuelAssetName(illustrationResource(id));
    const bytes = await opts.bytesOf(assetName);
    if (!bytes) continue;
    const sha256 = sha256Of(bytes);
    const file = opts.files.get(assetName);
    // Une liste présente fait foi ; une empreinte fausse est un fichier abîmé.
    if (file && file.sha256 !== sha256) {
      missing += 1;
      continue;
    }
    const target = masterDuelIllustFile(id);
    const fresh = existsSync(target) && known[id]?.sha256 === sha256;
    if (fresh) {
      kept += 1;
    } else {
      const image = decode(bytes);
      if (!image) {
        missing += 1;
        continue;
      }
      // Les placeholders de service (16×16 noirs) ne sont pas des dessins.
      if (
        image.width < MASTERDUEL_ILLUST_MIN_PX ||
        image.height < MASTERDUEL_ILLUST_MIN_PX
      ) {
        missing += 1;
        continue;
      }
      mkdirSync(path.dirname(target), { recursive: true });
      await sharp(image.rgba, {
        raw: { width: image.width, height: image.height, channels: 4 },
      })
        .webp({ quality: 90 })
        .toFile(target);
      written += 1;
    }
    illustrations[id] = {
      konamiId: id,
      passcode: opts.passcodeOf.get(id) ?? null,
      version: file?.version ?? null,
      sha256,
      observed,
      art: illustArt(id),
    };
  }

  writeMasterDuelIllustrations({ capture: opts.capture, illustrations });
  const rows = Object.values(illustrations);
  return {
    listed: rows.length,
    written,
    kept,
    missing,
    withPasscode: rows.filter((r) => r.passcode).length,
  };
}

type MasterDuelCdn = {
  observed: string;
  urls: { index: string; url: string }[];
};

/** Copie locale des assets du jeu, nommée par empreinte de ressource. */
const masterDuelCacheDir = () =>
  path.join(packStagingDir(YUGIOH_PACK_ID), "app-masterduel", "cdn");

async function downloadBytes(url: string): Promise<Buffer> {
  const { data } = await httpGet<ArrayBuffer>(url, {
    responseType: "arraybuffer",
    noDedup: true,
    minIntervalMs: 200,
  });
  return Buffer.from(data);
}

/**
 * Câblage pour la Sync : lit la liste du jeu (réseau, quelques petits fichiers),
 * prend les octets d'une copie locale si elle existe, sinon du CDN à faible
 * cadence. Les adresses du CDN viennent du relevé committé ; aucune capture.
 */
export async function runMasterDuelIllustrations(opts: {
  passcodeOf: ReadonlyMap<number, string>;
  localDir?: string;
}): Promise<MasterDuelIllustrationRun> {
  const cdn = readJsonFile<MasterDuelCdn>(
    path.join(yugiohCuratedDir(), "sources", "masterduel-cdn.json"),
  );
  const files = await readMasterDuelLists(cdn);
  const localDir = opts.localDir ?? masterDuelCacheDir();
  const localNames = existsSync(localDir)
    ? new Set(readdirSync(localDir))
    : new Set<string>();
  const bytesOf = async (assetName: string): Promise<Buffer | null> => {
    if (localNames.has(assetName)) {
      return readFileSync(path.join(localDir, assetName));
    }
    const file = files.get(assetName);
    return file ? downloadBytes(file.url) : null;
  };
  return syncMasterDuelIllustrations({
    files,
    bytesOf,
    passcodeOf: opts.passcodeOf,
    capture: cdn.observed,
  });
}
