/**
 * Faces du client qui ne montrent pas la carte entière.
 *
 * L'aplat du client est la plus grande image que l'on tienne, et sans
 * « SAMPLE ». Mais certaines dorures et le cadre des marqueurs d'énergie ne
 * sont pas dans les calques composés : l'aplat les perd. L'image de l'éditeur,
 * adressée par l'identifiant exact du tirage, sert de témoin ; une face trop
 * éloignée s'efface tant qu'une autre source tient la carte.
 *
 * Mesuré le 2026-12-28 sur 2 453 faces anglaises : écart médian 29, et 531
 * au-dessus du seuil. À l'œil, il manque à celles-là une dorure, un cadre ou le
 * chiffre du coût ; celles d'en dessous sont entières.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { runWithConcurrency } from "@/lib/async";
import { fileMtimeMs, listSubdirectories } from "@/lib/fs/dirs";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { widestLocalGap } from "@/providers/shared/cardCatalogue/cardArtLikeness";

import { dbsFwFaceFileOf, type DbsFwFaceSource } from "./faceChoice";

/** À partir de cet écart, il manque un morceau de la carte. */
export const CLIENT_FACE_GAP = 60;

type ClientFaceGaps = Record<string, { sizes: string; gap: number }>;

function gapsPath(packDir: string): string {
  return path.join(packDir, "client-face-gaps.json");
}

function artFile(cardDir: string, source: DbsFwFaceSource): string | null {
  const name = readdirSync(cardDir).find((file) => {
    const parsed = dbsFwFaceFileOf(file);
    return parsed?.role === "art" && parsed.source === source;
  });
  return name ? path.join(cardDir, name) : null;
}

/**
 * Compare chaque face du client à celle de l'éditeur. Une paire déjà mesurée
 * n'est relue que si l'un des deux fichiers a changé de taille.
 */
export async function measureClientFaces(
  packDir: string,
): Promise<{ measured: number; incomplete: number; total: number }> {
  const known = readJsonFileIfExists<ClientFaceGaps>(gapsPath(packDir)) ?? {};
  const cardsDir = path.join(packDir, "cards");
  const cardDirs = listSubdirectories(cardsDir).flatMap((lang) =>
    listSubdirectories(path.join(cardsDir, lang)).flatMap((set) =>
      listSubdirectories(path.join(cardsDir, lang, set)).map(
        (card) => `${lang}/${set}/${card}`,
      ),
    ),
  );
  const next: ClientFaceGaps = {};
  let measured = 0;
  await runWithConcurrency(cardDirs, 4, async (id) => {
    const cardDir = path.join(cardsDir, id);
    const client = artFile(cardDir, "client");
    const publisher = artFile(cardDir, "bandai");
    if (!client || !publisher) return;
    const sizes = `${statSync(client).size}:${statSync(publisher).size}`;
    if (known[id]?.sizes === sizes) {
      next[id] = known[id];
      return;
    }
    try {
      const gap = await widestLocalGap(
        readFileSync(publisher),
        readFileSync(client),
      );
      next[id] = { sizes, gap: Math.round(gap) };
      measured += 1;
    } catch {
      /* image illisible : rien n'est prouvé contre la face du client */
    }
  });
  const sorted = Object.fromEntries(
    Object.entries(next).sort(([a], [b]) => a.localeCompare(b)),
  );
  if (JSON.stringify(sorted) !== JSON.stringify(known)) {
    writeJsonFile(gapsPath(packDir), sorted);
  }
  return {
    measured,
    incomplete: Object.values(sorted).filter(isIncomplete).length,
    total: Object.keys(sorted).length,
  };
}

function isIncomplete(face: { gap: number }): boolean {
  return face.gap >= CLIENT_FACE_GAP;
}

let loaded: { file: string; mtimeMs: number; gaps: ClientFaceGaps } | null =
  null;

/** `id` : `<langue>/<extension>/<carte>`, le chemin du dossier de la carte. */
export function isClientFaceIncomplete(packDir: string, id: string): boolean {
  const file = gapsPath(packDir);
  const mtimeMs = fileMtimeMs(file);
  if (loaded?.file !== file || loaded.mtimeMs !== mtimeMs) {
    const gaps = readJsonFileIfExists<ClientFaceGaps>(file) ?? {};
    loaded = { file, mtimeMs, gaps };
  }
  const face = loaded.gaps[id];
  return face != null && isIncomplete(face);
}
