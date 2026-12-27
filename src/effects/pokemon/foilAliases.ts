import type { FoilSource } from "@/core/render/foil/types";

/**
 * Noms que les collectionneurs donnent aux motifs, quand le client en emploie
 * un autre. Chacun a été comparé à l'image, à la seconde indiquée de la vidéo
 * « All 39 Pokémon Card Holo Patterns Explained ». Un motif qui ne ressemble
 * qu'à moitié n'a pas d'alias : voir
 * `docs/backlog/2026-12-26-motifs-foil-pokemon.md`.
 */
const VIDEO_URL = "https://www.youtube.com/watch?v=wQ2TvnHVdys";

const COLLECTOR_NAMES: Readonly<Record<string, readonly [string, number]>> = {
  AceFoil: ["Ace Spec", 1172],
  AcidWash: ["Acid Wash", 1469],
  AngledPillars: ["Diagonal Sheen (right)", 912],
  BigGlitter: ["Big Glitter", 199],
  Celebrations: ["Confetti", 1439],
  ClassicFoil: ["TCG Classic", 1427],
  CrackedIce: ["Cracked Ice", 307],
  Disco: ["Disco", 1502],
  EnergyCosmos: ["Energy Symbols II", 294],
  EnergySymbols: ["Energy Symbols", 260],
  Galaxy: ["Starlight II", 1039],
  PokeBalls: ["EX Emerald", 370],
  PokeBallsDeep: ["Pokéball Hologram", 391],
  RadiantHolo: ["Radiant", 1108],
  Rainbow: ["Vertical Sheen", 500],
  Refractor: ["Rainbow Mirror", 173],
  Sequin: ["Sequin", 1368],
  Shining: ["Mirror", 143],
  SquareConfetti: ["Confetti", 1439],
  Squares: ["Prism", 988],
  SunBeam: ["Diagonal Sheen (left)", 934],
  SunLava: ["Water Web", 1093],
  SvHolo: ["Horizontal Sheen", 949],
  SvUltra: ["Rainbow Glitter Sheen", 1161],
  SwHolo: ["Striped Vertical Sheen", 961],
  SwSecret: ["Rainbow Glitter", 1135],
  Thatch: ["Crosshatch", 1388],
};

export const ALIASED_FOILS = Object.keys(COLLECTOR_NAMES);

export function foilAliases(name: string): readonly FoilSource[] {
  if (!Object.hasOwn(COLLECTOR_NAMES, name)) return [];
  const [alias, second] = COLLECTOR_NAMES[name]!;
  return [{ name: alias, url: `${VIDEO_URL}&t=${second}s` }];
}
