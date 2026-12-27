/**
 * Textures des foils unis (`src/effects/pokemon/houseFoils.ts`). Le shader lit
 * la première pour deux choses : le rouge décale l'arc-en-ciel (nul ici), le bleu
 * règle l'éclat des fines lignes verticales. La seconde remplace l'arc-en-ciel.
 * Tirage fixe : mêmes images à chaque Sync.
 */
import { mkdirSync } from "node:fs";
import path from "node:path";

import sharp from "sharp";

import {
  MOTIF_IDS,
  type MotifId,
  motifSide,
  motifSvg,
} from "@/core/render/motifTile";
import {
  motifTexture,
  PLAIN_LINES_TEXTURE,
  RAINBOW_TEXTURE,
  SILVER_TEXTURE,
  SMOOTH_TEXTURE,
} from "@/effects/pokemon/houseFoils";
import { foilPackDir } from "@/lib/packPaths";
import { seededRandom } from "@/lib/shared/seededRandom";
import { POKEMON_PACK_ID } from "@/providers/pokemon/paths";

const SIZE = 128;
/** Éclat des lignes : du plus sombre au plus clair. */
const LINE = [195, 255] as const;
/** Miroir : gris de face, blanc quand la lumière passe. */
const SILVER = [45, 165] as const;

/**
 * Couleurs d'un motif : chaque canal est une phase de lumière du shader, donc
 * chaque teinte s'allume à son moment. Le fond garde un reflet faible.
 */
const PHASES = ["#0ff", "#ff0", "#f0f", "#40f", "#0f6", "#f60", "#aaf"];
const BETWEEN = "#747474";
/** Moulin : les cinq pales éteintes restent sombres, sinon les dix s'allument. */
const PINWHEEL_PHASES = ["#0ff", "#2a2a2a"];
/** Acid wash : les phases se suivent, pour que la lumière glisse d'un carré au voisin. */
const ACID_WASH_PHASES = [
  "#f00",
  "#f80",
  "#ff0",
  "#4f0",
  "#0f8",
  "#0ff",
  "#08f",
  "#00f",
  "#202020",
  "#181818",
  "#202020",
];
const PHASES_OF: Partial<Record<MotifId, readonly string[]>> = {
  pinwheels: PINWHEEL_PHASES,
  acidWash: ACID_WASH_PHASES,
};
/** Balles en relief : l'ombre se fond dans le fond, qui doit donc être sombre. */
const DEEP_BETWEEN = "#404040";
const MOTIF_SIZE = 1024;

/** Une image `SIZE` × `SIZE` dont chaque colonne a sa couleur. */
function columns(color: (x: number) => readonly number[]): Uint8Array {
  const row = Array.from({ length: SIZE }, (_, x) => color(x)).flat();
  return Uint8Array.from(
    { length: SIZE * row.length },
    (_, i) => row[i % row.length]!,
  );
}

export function plainLines(): Uint8Array {
  const random = seededRandom(20261226);
  return columns(() => [
    0,
    0,
    Math.round(LINE[0] + random() * (LINE[1] - LINE[0])),
  ]);
}

export const smooth = (): Uint8Array => columns(() => [0, 0, LINE[1]]);

/**
 * Reflets par image. Le shader n'en montre qu'une partie à la fois : avec un
 * seul, la carte s'éteint à certaines inclinaisons.
 */
const GLINTS = 3;
/** Part de la phase dans un cycle, de 0 à 1. */
const cycle = (x: number) => ((x / SIZE) * GLINTS) % 1;

/** Des reflets réguliers, sans couture d'un bord à l'autre. */
export function silver(): Uint8Array {
  return columns((x) => {
    const light = ((1 + Math.cos(2 * Math.PI * (cycle(x) - 0.5))) / 2) ** 2;
    const grey = Math.round(SILVER[0] + light * (SILVER[1] - SILVER[0]));
    return [grey, grey, grey];
  });
}

/**
 * Arc-en-ciel clair : toutes les teintes se suivent à chaque inclinaison. Le
 * shader tire la carte vers ces couleurs, donc un arc-en-ciel moyen l'assombrit.
 */
export function rainbow(): Uint8Array {
  return columns((x) =>
    [0, 1 / 3, 2 / 3].map((shift) =>
      Math.round(190 + 65 * Math.cos(2 * Math.PI * (cycle(x) - shift))),
    ),
  );
}

export async function writeHouseTextures(): Promise<void> {
  const dir = path.join(foilPackDir(POKEMON_PACK_ID), "textures");
  mkdirSync(dir, { recursive: true });
  for (const [file, pixels] of [
    [PLAIN_LINES_TEXTURE, plainLines()],
    [SMOOTH_TEXTURE, smooth()],
    [SILVER_TEXTURE, silver()],
    [RAINBOW_TEXTURE, rainbow()],
  ] as const) {
    await sharp(pixels, { raw: { width: SIZE, height: SIZE, channels: 3 } })
      .webp({ lossless: true })
      .toFile(path.join(dir, file));
  }
  for (const id of MOTIF_IDS) {
    // La texture couvre la largeur d'une carte : la taille du rendu CSS.
    const side = (MOTIF_SIZE * motifSide(id)) / 500;
    const between = id === "ballsDeep" ? DEEP_BETWEEN : BETWEEN;
    const tile = await sharp(
      Buffer.from(motifSvg(id, PHASES_OF[id] ?? PHASES, between)),
      {
        density: 144,
      },
    )
      .resize(side, side)
      .png()
      .toBuffer();
    await sharp({
      create: {
        width: MOTIF_SIZE,
        height: MOTIF_SIZE,
        channels: 3,
        background: between,
      },
    })
      .composite([{ input: tile, tile: true, gravity: "northwest" }])
      .webp({ quality: 92 })
      .toFile(path.join(dir, motifTexture(id)));
  }
}
