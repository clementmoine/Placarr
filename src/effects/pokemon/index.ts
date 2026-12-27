/**
 * Pokémon TCG **paper** foil pack — same `EffectPackModule` shape as Lorcana.
 *
 * Sources (fidélité) : WebGL = TCG Live HoloFoil ; CSS = feuilles de Simey,
 * servies telles quelles et choisies par rareté (`simeyStyle.ts`).
 * Backend auto = WebGL2 si matériau, sinon CSS. Voir `docs/foil_effects.md`.
 * Pack id `pokemon` (not a provider id). Catalogue art prefers Live dump front
 * when joined; TCGdex = attachment / fallback.
 * Pack back: `/assets/pokemon/cards/back.webp`.
 */

import { HOUSE_FOIL_SOURCE } from "@/core/render/foil/foilSource";
import type { EffectPackModule } from "@/core/render/foil/types";
import { registerEffectPack } from "@/core/render/foil/backend";

import { foilAliases } from "./foilAliases";
import { houseFoil } from "./houseFoils";
import { resolveCssRecipe } from "./cssRecipes";
import {
  isLiveFoilMaskOverride,
  resolveLiveFoilMaskOverride,
} from "./liveFoilMasks";
import { lookupByBundle } from "./liveCardsLookups";
import {
  paperMaterial,
  parsePaperMaterialName,
  listPokemonMaterialNames,
  type PaperMaterialOptions,
} from "./materials";
import { laminateAttested, laminateForPrint } from "./laminates";
import {
  playroomArtForMaterial,
  listPlayroomArtsForMaterial,
} from "./playroomArt";
import {
  resolveEffectForPaperCard,
  resolveEffectForPrintKey,
} from "./resolveEffect";

export const POKEMON_EFFECT_PACK_ID = "pokemon";
export const POKEMON_ASSET_BASE = "/assets/pokemon";
/** Pack default back — dump must extract `cards/back.webp` (APK / CDN / bundles). */
export const POKEMON_CARD_BACK_URL = `${POKEMON_ASSET_BASE}/backs/en`;
/** Opaque white when a HoloFoil material needs a mask and none is dumped yet. */
export const POKEMON_FULL_FOIL_MASK_URL = `${POKEMON_ASSET_BASE}/full_foil_mask.webp`;

function foilMaskForPrint(opts: {
  foilMask?: string | null;
  bundleId?: string | null;
  variant?: string | null;
  maskTex?: string | null;
}): string | null {
  const fromResolve = resolveLiveFoilMaskOverride(opts);
  if (fromResolve) return fromResolve;
  if (!opts.bundleId) return null;
  // Prefer the client-safe JSON slice; fall back to sqlite when installed.
  const row = lookupByBundle(opts.bundleId, {
    variant: opts.variant ?? undefined,
  });
  const mask = row?.foilMask ?? null;
  return isLiveFoilMaskOverride(mask) ? mask : null;
}

/**
 * Laminé du matériau WebGL : celui du manifeste de la carte, comme le client.
 * Un appelant qui impose un état (`None`, `CastAndCure`…) est suivi. Une série
 * dont les manifestes n'ont pas été relus garde l'état du catalogue Live, avec
 * la plaque que portent les autres cartes du même finish.
 */
function laminateOptions(
  foilMask: string | null | undefined,
  card: { bundle: string; variant: string; maskTex?: string | null },
): PaperMaterialOptions {
  if ((foilMask ?? "").trim()) return { foilMask };
  if (!laminateAttested(card.bundle)) {
    return {
      foilMask: foilMaskForPrint({
        bundleId: card.bundle,
        variant: card.variant,
        maskTex: card.maskTex,
      }),
    };
  }
  return {
    laminate: laminateForPrint({
      bundleId: card.bundle,
      variant: card.variant,
      maskTex: card.maskTex,
    }),
  };
}

function materialFromName(name: string, opts?: { foilMask?: string | null }) {
  const direct = paperMaterial(name, opts);
  if (direct) return direct;
  const resolved = resolveEffectForPaperCard({ bundleId: name });
  if (!resolved) return null;
  return paperMaterial(
    resolved.shader,
    laminateOptions(opts?.foilMask, resolved),
  );
}

const CLIENT_SOURCE = {
  name: "Pokémon TCG Live",
  url: "https://play.google.com/store/apps/details?id=com.pokemon.pokemontcgl",
};

/** Un dépôt par feuille de style (`docs/foil_css_sources.md`). */
const SHEET_SOURCE_URLS: Readonly<Record<string, string>> = {
  "sheet-poke-holo": "https://github.com/simeydotme/pokemon-cards-css",
  "sheet-poke-151": "https://github.com/simeydotme/pokemon-cards-151",
};

export const pokemonPaperEffectPack: EffectPackModule = {
  id: POKEMON_EFFECT_PACK_ID,
  label: "Pokémon",
  blurb: "CSS Simey + WebGL Live",
  assetBase: POKEMON_ASSET_BASE,
  cardBackUrl: POKEMON_CARD_BACK_URL,
  fallbackFoilMaskUrl: POKEMON_FULL_FOIL_MASK_URL,
  // Catalogue finishes ("holo") need printKey → Live bundle. Without it, only
  // exact dumped stems / MaterialManifest strings / bundle ids resolve.
  resolveMaterial: (finish) => materialFromName(finish),
  resolveMaterialForPrint: (finish, _varnish, opts) => {
    if (opts?.printKey) {
      const resolved = resolveEffectForPrintKey(
        opts.printKey,
        finish,
        "fr",
        opts.title,
      );
      if (resolved) {
        return paperMaterial(
          resolved.shader,
          laminateOptions(opts.foilMask, resolved),
        );
      }
    }
    return materialFromName(finish, { foilMask: opts?.foilMask });
  },
  // Le style de la rareté est joint par le catalogue (`finishSheets`).
  resolveCss: (finish, varnish) => resolveCssRecipe(finish, varnish),
  foilSource: (name, { backend, sheet }) => {
    if (backend === "webgl") {
      return houseFoil(name) ? HOUSE_FOIL_SOURCE : CLIENT_SOURCE;
    }
    return sheet
      ? { name: "Simey", url: SHEET_SOURCE_URLS[sheet.scope] ?? null }
      : HOUSE_FOIL_SOURCE;
  },
  foilAliases,
  listMaterials: () => listPokemonMaterialNames(),
  material: (name) => paperMaterial(name),
  materialForPrint: (name, opts) => {
    // Product passes materialName (Live leaf) without liveFoilMask — le laminé
    // vient alors du manifeste de la carte que le tirage désigne.
    if (!(opts?.foilMask ?? "").trim() && opts?.printKey) {
      const resolved = resolveEffectForPrintKey(
        opts.printKey,
        opts.finish,
        "fr",
        opts.title,
      );
      if (resolved) return paperMaterial(name, laminateOptions(null, resolved));
    }
    return paperMaterial(name, { foilMask: opts?.foilMask });
  },
  parseMaterialName: parsePaperMaterialName,
  playroomArtForMaterial,
  playroomArtsForMaterial: listPlayroomArtsForMaterial,
};

registerEffectPack(pokemonPaperEffectPack);
