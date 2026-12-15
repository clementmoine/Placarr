/**
 * Crochets serveur que ce pack déclare à l'admin Catalogue (ADR-050),
 * branchés sur le module par `catalog.hubHooks`. Ici l'extraction du client
 * Live ; la navigation est déclarée par le module du catalogue papier.
 */
import type { CataloguePackServerHooks } from "@/types/cataloguePackHooks";

import { POKEMON_CATALOGUE_LANGS_CSV } from "./cdn/languages";
import { pokemonFoilGapAudit } from "./foilGapAudit";

export const hubHooks: CataloguePackServerHooks = {
  foilGapAudit: pokemonFoilGapAudit,
  runExtract: async (argv, ctx) => {
    const { runPokemonFoilExtract } = await import("./extract");
    await runPokemonFoilExtract(argv, {
      repo: ctx.repoRoot,
      signal: ctx.signal,
    });
  },
  extractPlan: ({ scope, skipArgs, resumePrelude }) => {
    const argv = ["--langs", POKEMON_CATALOGUE_LANGS_CSV, ...skipArgs];
    const prelude =
      scope === "catalogue"
        ? [
            ...resumePrelude,
            "Pokémon: catalogue CDN (AssetManifests, 14 buckets) → tous les bundles listés",
            "chaque bundle porte son bucket : aucune sonde de dossiers",
            "langs catalogue = en,fr (Live original + FR ; DE/IT/ES/ptbr hors dump)",
          ]
        : [
            ...resumePrelude,
            "Pokémon: inventory APK/config ∪ Malie → CDN sequential (workers=1, delay=0; misses logged)",
          ];
    prelude.push(
      "produits papier scellés pkmcards.fr (famille dbscards) — HTML déjà là = reprise",
      "faces papier : Coleka FR + TCGPlayer EN + pokemontcg.io + pkmcards.fr (toutes sources)",
    );
    if (scope === "catalogue") argv.push("--refresh-manifests");
    prelude.push(`langs=${POKEMON_CATALOGUE_LANGS_CSV}`, `scope=${scope}`);
    return { argv, prelude };
  },
  afterExtract: async () => {
    const { invalidatePokemonFoilNamesCache } =
      await import("@/effects/pokemon/foilNames");
    invalidatePokemonFoilNamesCache();
  },
};
