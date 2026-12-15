/**
 * Ce que ce provider annonce au hub Catalogue (ADR-050) : données seules,
 * lisibles côté client. Branché sur le module par `catalog.hubPacks`.
 */
import {
  CATALOGUE_EXTRACT_FULL_TIMEOUT_MS,
  CATALOGUE_EXTRACT_TIMEOUT_MS,
  type CataloguePackInfo,
} from "@/types/cataloguePack";

export const hubPack: CataloguePackInfo = {
  id: "pokemon",
  hubOrder: 0,
  aliases: ["pokemonpaper"],
  franchiseId: "pokemon",
  franchiseLabelFr: "Pokémon",
  franchiseLabelEn: "Pokémon",
  lineLabelFr: "Pokémon",
  lineLabelEn: "Pokémon",
  labelFr: "Pokémon",
  labelEn: "Pokémon",
  hasFoilEffects: true,
  hasFoilMeta: true,
  foilAwareBrowse: true,
  androidPackageId: "com.pokemon.pokemontcgl",
  defaultScope: "foils",
  /**
   * TCGdex corpus = JA original + FR + EN. Live may still dump de/it/es/ptbr
   * stems — restrictRowsToCatalogueLocales keeps « Toutes locales » honest.
   */
  expandLocales: true,
  catalogueLocales: ["ja", "fr", "en"],
  extractTarget: "pokemon",
  extractMarkers: [
    "foil/shaders",
    "foil/textures",
    "foil/materialSheets.json",
    "catalog.sqlite",
    "live.sqlite",
    "liveFoilMasks.json",
    "cards.json",
  ],
  emptyUnless: ["foil/shaders", "catalog.sqlite", "live.sqlite"],
  extract: {
    timeoutMs: CATALOGUE_EXTRACT_TIMEOUT_MS,
    timeoutMsByScope: { catalogue: CATALOGUE_EXTRACT_FULL_TIMEOUT_MS },
    postExtract: "invalidatePokemonFoilNamesCache",
    // Mirrors selectPokemonSteps defaults — SKUs/scellés/packshots included.
    pipelineSteps: [
      "malie",
      "scrape",
      "extract",
      "paper-faces",
      "products",
      "simey",
    ],
  },
};
