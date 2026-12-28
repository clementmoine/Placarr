/**
 * Faces de cartes rangées dans l'application Android d'un éditeur.
 *
 * L'application n'écrit qu'un numéro. Chaque image est donc comparée à la face
 * déjà tenue du tirage exact, et n'est posée que si c'est la même : une image
 * mal nommée, un autre cadrage ou une version dorée ne passent pas.
 *
 * L'APK arrive par `catalog.ensureClient` (`apkStoreClient`), repris seulement
 * quand sa version change. Il reste en place pour être relu une fois par mois :
 * un tirage dont la face Bandai est venue après reçoit alors la sienne. Sa
 * signature est contrôlée ici aussi, juste avant la lecture.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import sharp from "sharp";

import { verifyApkSignature } from "@/lib/admin/apkSignature";
import { throwIfJobAborted } from "@/lib/http/jobAbort";
import { toLosslessWebp } from "@/lib/media/losslessWebp";
import { packApksDir } from "@/lib/packPaths";
import { openApkUnityData } from "@/lib/unity/apkAssets";
import {
  decodeUnityResource,
  readUnityResources,
  type UnityPixels,
} from "@/lib/unity/resourcesTable";

import {
  cardArtLikeness,
  SURELY_SAME_PRINT,
} from "../cardCatalogue/cardArtLikeness";
import {
  catalogArtefactIsFreshWithin,
  hashCatalogArtefactBytes,
  packCatalogIngestLedgerPath,
  readCatalogIngestLedger,
  recordCatalogPromoteAndPurgeStaging,
} from "../catalogIngestLedger";

/**
 * Haut de carte resté sous la mention SAMPLE des images One Piece de Bandai.
 * Mesuré le 2026-12-27 sur 128 images : 0,965 et plus pour la bonne carte,
 * 0,64 au plus pour une autre ; sur la carte entière, la mention brouillait
 * tout (0,48 à 0,99).
 */
const ABOVE_STAMP = 0.38;
const SAME_ABOVE_STAMP = 0.9;

/** Carte imprimée : 63 × 88 mm. */
const CARD_ASPECT = 88 / 63;

const REREAD_AFTER_MS = 30 * 24 * 60 * 60 * 1_000;

export type AppCardTexture = {
  /** Numéro, langue comprise s'il le faut : la clé des tirages visés. */
  key: string;
  role: "art" | "back";
};

export type AppCardTarget = {
  cardDir: string;
  /** Face tenue du tirage exact, pour la preuve. */
  reference: string;
};

/** Ce que la face tenue permet de comparer. */
export type AppCardProof = "whole-card" | "above-stamp";

export type AppCardFacesInstall = {
  textures: number;
  written: number;
  /** Clés dont aucune image ne montre un tirage tenu. */
  unlinked: string[];
};

/** Rend sa forme de carte à une image écrasée en carré. */
export async function unsquashCard(pixels: UnityPixels): Promise<Buffer> {
  const { width, height, rgba } = pixels;
  const image = sharp(rgba, { raw: { width, height, channels: 4 } });
  if (width === height) {
    image.resize(width, Math.round(width * CARD_ASPECT), { fit: "fill" });
  }
  return toLosslessWebp(await image.png().toBuffer());
}

async function aboveStamp(image: Buffer): Promise<Buffer> {
  const { width, height } = await sharp(image).metadata();
  return sharp(image)
    .extract({
      left: 0,
      top: 0,
      width,
      height: Math.round(height * ABOVE_STAMP),
    })
    .png()
    .toBuffer();
}

export async function placeAppCardFaces(input: {
  source: string;
  proof: AppCardProof;
  images: readonly (AppCardTexture & { image: Buffer })[];
  targets: (texture: AppCardTexture) => readonly AppCardTarget[];
}): Promise<AppCardFacesInstall> {
  const out: AppCardFacesInstall = {
    textures: input.images.length,
    written: 0,
    unlinked: [],
  };
  const stamped = input.proof === "above-stamp";
  const seen = (image: Buffer) => (stamped ? aboveStamp(image) : image);
  const enough = stamped ? SAME_ABOVE_STAMP : SURELY_SAME_PRINT;
  const groups = Map.groupBy(input.images, (row) => `${row.key} ${row.role}`);
  for (const [name, rows] of groups) {
    let linked = false;
    for (const target of input.targets(rows[0]!)) {
      const reference = await seen(readFileSync(target.reference));
      let best: { image: Buffer; likeness: number } | null = null;
      for (const { image } of rows) {
        const likeness =
          (await cardArtLikeness(reference, await seen(image))) ?? 0;
        if (likeness < enough) continue;
        if (!best || likeness > best.likeness) best = { image, likeness };
      }
      if (!best) continue;
      linked = true;
      const file = `${rows[0]!.role}.${input.source}.webp`;
      writeFileSync(path.join(target.cardDir, file), best.image);
      out.written += 1;
    }
    if (!linked) out.unlinked.push(name);
  }
  return out;
}

/**
 * Refuse un APK dont le signataire n'est pas prouvé. Contrôle impossible
 * (`apksigner` absent) vaut refus : un miroir reste un tiers.
 */
export function assertSignedBy(apk: string, signer: string | undefined): void {
  if (!signer) throw new Error("signature refusée : signataire non déclaré");
  const { ok, actual, reason } = verifyApkSignature(apk, signer);
  if (!ok || !actual) throw new Error(`signature refusée : ${reason}`);
}

/** Lit l'APK du pack ; `null` quand il manque ou a déjà été lu. */
export async function installAppCardFaces(input: {
  packId: string;
  /** SHA-256 du certificat attendu (`androidSignerSha256` du pack). */
  signer: string | undefined;
  source: string;
  proof: AppCardProof;
  textureOf: (resourcePath: string) => AppCardTexture | null;
  targets: (texture: AppCardTexture) => readonly AppCardTarget[];
}): Promise<AppCardFacesInstall | null> {
  const apk = path.join(packApksDir(input.packId), "base.apk");
  if (!existsSync(apk)) return null;
  const ledgerPath = packCatalogIngestLedgerPath(input.packId);
  const artefactId = `${input.packId}:${input.source}`;
  const contentHash = hashCatalogArtefactBytes(readFileSync(apk));
  if (
    catalogArtefactIsFreshWithin(
      readCatalogIngestLedger(ledgerPath),
      artefactId,
      contentHash,
      REREAD_AFTER_MS,
    )
  ) {
    return null;
  }
  assertSignedBy(apk, input.signer);
  const data = openApkUnityData(apk);
  try {
    const images: (AppCardTexture & { image: Buffer })[] = [];
    for (const resource of await readUnityResources(data.dataDir)) {
      const texture = input.textureOf(resource.path);
      if (!texture) continue;
      throwIfJobAborted();
      // Chaque image est listée deux fois : la texture et son sprite.
      const pixels = await decodeUnityResource(data.dataDir, resource);
      if (pixels)
        images.push({ ...texture, image: await unsquashCard(pixels) });
    }
    if (images.length === 0) {
      throw new Error("aucune image de carte lue dans l'application");
    }
    const placed = await placeAppCardFaces({ ...input, images });
    recordCatalogPromoteAndPurgeStaging({
      ledgerPath,
      artefactId,
      contentHash,
      stagingPath: apk,
      purge: false,
    });
    return placed;
  } finally {
    data.cleanup();
  }
}

/** Face du dossier pour ce rôle, la source nommée d'abord. */
export function heldCardFace(
  cardDir: string,
  role: "art" | "back",
  preferred: readonly string[],
): string | null {
  if (!existsSync(cardDir)) return null;
  const files = readdirSync(cardDir);
  for (const source of preferred) {
    const file = files.find((name) => name.startsWith(`${role}.${source}.`));
    if (file) return path.join(cardDir, file);
  }
  return null;
}
