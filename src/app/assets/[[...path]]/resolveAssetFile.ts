import { isPokemonAssetPack } from "@/lib/packAssetUrls";
import { resolveAssetsDiskRoot, splitAssetsPackPath } from "@/lib/packPaths";
import {
  matchPrintsAssetRest,
  resolvePrintFace,
} from "@/lib/media/resolvePrintFace";
import {
  legacyLangFirstCardsRest,
  legacySetFirstCardsRest,
  pokemonCardsRestFallbacks,
} from "@/lib/media/legacySetFirstCardsRest";
import { resolveUnderRoot } from "@/lib/media/streamDataFile";
import {
  narutoLangFirstAssetsRest,
  narutoRetailAssetsRest,
} from "@/providers/naruto/narutocarddass/diskArtAttachments";

function tryResolveRest(pack: string, rest: string[]): string | null {
  const mapped = resolveAssetsDiskRoot(pack, rest);
  if (!mapped) return null;
  return resolveUnderRoot(mapped.root, mapped.relative);
}

/** Fichier du disque que sert `/assets/<pack>/<rest>`, anciens chemins compris. */
export function resolveAssetFile(pack: string, rest: string[]): string | null {
  const hit = tryResolveRest(pack, rest);
  if (hit) return hit;

  /*
    Stale Item URLs: cards/{set}/{lang}/{card}/… while disk is lang-first
    (Dragon Ball Masters/JCC, etc.). Try the swapped path before pack-specific
    remaps.
  */
  const langFirstRest = legacySetFirstCardsRest(rest);
  if (langFirstRest) {
    const lfHit = tryResolveRest(pack, langFirstRest);
    if (lfHit) return lfHit;
  }

  /*
    Pokémon Live (and any pack still on set-first disk): client URLs are
    lang-first (`cards/fr/xy12/011/art.webp`) while bytes sit at
    `cards/xy12/en/011/…`.
  */
  const setFirstRest = legacyLangFirstCardsRest(rest);
  if (setFirstRest) {
    const sfHit = tryResolveRest(pack, setFirstRest);
    if (sfHit) return sfHit;
  }

  if (isPokemonAssetPack(pack)) {
    for (const candidate of pokemonCardsRestFallbacks(rest)) {
      const alt = tryResolveRest(pack, candidate);
      if (alt) return alt;
    }
  }

  if (pack === "naruto/carddass" || pack.startsWith("naruto/")) {
    // Pre–lang-first Item URLs: cards/ninja/ni0001/fr/… → cards/fr/s1/ni0001/…
    const narutoLangFirst = narutoLangFirstAssetsRest(rest);
    if (narutoLangFirst) {
      const lfHit = tryResolveRest(pack, narutoLangFirst);
      if (lfHit) return lfHit;
    }
    // Stale Metadata still points at `…/ta0081-promo/…` while bytes are retail.
    const retailRest = narutoRetailAssetsRest(rest);
    if (retailRest) {
      const retailHit = tryResolveRest(pack, retailRest);
      if (retailHit) return retailHit;
    }
  }
  return null;
}

/** Le même fichier, depuis l'adresse que reçoit le navigateur. */
export function resolveAssetUrlFile(url: string): string | null {
  const [pathname] = url.split("?");
  const segments = pathname!.split("/").filter(Boolean).map(decodeURIComponent);
  if (segments.shift() !== "assets") return null;
  const split = splitAssetsPackPath(segments);
  if (!split) return null;
  const print =
    split.rest[0] === "prints"
      ? matchPrintsAssetRest(split.pack, split.rest)
      : null;
  return print
    ? (resolvePrintFace({ pack: split.pack, ...print })?.filePath ?? null)
    : resolveAssetFile(split.pack, split.rest);
}
