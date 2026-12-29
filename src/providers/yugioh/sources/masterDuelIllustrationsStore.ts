/**
 * Lecture de l'index des dessins Master Duel et chemins des fichiers — **sans**
 * décodeur ni réseau. Séparé de `masterDuelIllustrations.ts` (qui tire le
 * décodeur WASM `unity/texture2d`) pour que l'affichage par carte puisse lire
 * l'index dans le contexte Next sans charger le WASM.
 */
import path from "node:path";

import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { foilPackDir, packSyncedSourcePath } from "@/lib/packPaths";

import { YUGIOH_PACK_ID } from "../pack";

export type MasterDuelIllustration = {
  /** Numéro Konami de la carte (= numéro du dessin). */
  konamiId: number;
  passcode: string | null;
  /** Version du paquet qui livre ce dessin, ou `null` hors liste. */
  version: string | null;
  /** Empreinte SHA-256 du fichier source, vérifiée. */
  sha256: string;
  /** Date de lecture, `YYYY-MM-DD`. */
  observed: string;
  /** Chemin du webp partagé, sous le dossier foil du pack. */
  art: string;
};
export type MasterDuelIllustrationIndex = {
  /** Date du relevé des liens du jeu. */
  capture: string;
  illustrations: Record<string, MasterDuelIllustration>;
};

/**
 * Sous `textures/` : c'est là que le serveur d'assets sert les images
 * d'affichage foil (comme `textures/overframe/`), joignables par
 * `/assets/<pack>/textures/illust/<id>.webp`.
 */
export const illustArt = (id: number) =>
  path.posix.join("textures", "illust", `${id}.webp`);
export const masterDuelIllustFile = (id: number) =>
  path.join(foilPackDir(YUGIOH_PACK_ID), illustArt(id));
const indexPath = () =>
  packSyncedSourcePath(YUGIOH_PACK_ID, "masterduel-illustrations.json");

/** Dernier relevé des dessins, par numéro Konami. */
export function readMasterDuelIllustrations(): MasterDuelIllustrationIndex["illustrations"] {
  return (
    readJsonFileIfExists<MasterDuelIllustrationIndex>(indexPath())
      ?.illustrations ?? {}
  );
}

export function writeMasterDuelIllustrations(
  index: MasterDuelIllustrationIndex,
): void {
  writeJsonFile(indexPath(), index);
}
