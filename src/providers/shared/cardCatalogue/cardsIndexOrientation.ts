import {
  isCardsIndexV1,
  type CardsIndexEntry,
  type CardsIndexV1,
} from "@/effects/cardsIndex";
import {
  artSlotIsLandscape,
  printIsLandscapeCard,
  resolveArtFaceOrientation,
  type ArtFaceOrientation,
} from "@/lib/text/artFaceOrientation";
import { orientationFromIndexSlot } from "@/lib/text/artFaceOrientationLenticular";
import { loadCardsIndexDoc } from "@/providers/shared/cardCatalogue/cardsIndexDoc";
import { createTtlCache } from "@/lib/cache";

const cache = new Map<string, CardsIndexV1>();

/**
 * Packs sans index de cartes : sans cette mémoire, chaque tirage rouvrait la
 * base du pack pour constater la même absence. Courte, pour qu'un index
 * écrit par une Sync soit vu peu après.
 */
const missingIndex = createTtlCache<true>({ ttlMs: 30_000, max: 64 });

function loadPackIndex(packId: string): CardsIndexV1 | null {
  const cached = cache.get(packId);
  if (cached) return cached;
  if (missingIndex.has(packId)) return null;
  const raw = loadCardsIndexDoc(packId);
  if (!raw || !isCardsIndexV1(raw)) {
    missingIndex.set(packId, true);
    return null;
  }
  cache.set(packId, raw);
  return raw;
}

/** Fiche d'un tirage dans l'index gardé en mémoire : relire la base à chaque carte prendrait des minutes. */
export function packCardsIndexEntry(
  packId: string,
  printKey: string,
): CardsIndexEntry | null {
  const key = printKey.trim().toLowerCase();
  return loadPackIndex(packId)?.cards[key] ?? null;
}

export function artOrientationForPackPrint(
  packId: string,
  printKey: string,
  lang: string | null | undefined,
): (ArtFaceOrientation & { landscapePrint?: boolean }) | null {
  const index = loadPackIndex(packId);
  if (!index) return null;
  const key = printKey?.trim().toLowerCase();
  if (!key) return null;
  const entry = index.cards[key];
  if (!entry) return null;
  const landscapePrint = printIsLandscapeCard(entry);
  /*
    `lang` may be null when the catalogue row comes from a LEFT JOIN with no
    title yet — checklist / search must still resolve landscapePrint without
    throwing on `.trim()`.
  */
  const langKey = lang?.trim().toLowerCase();
  const slot = langKey ? entry.langs[langKey] : undefined;

  if (slot) {
    const orient = orientationFromIndexSlot(entry, slot);
    if (orient.landscapeFace || orient.faceQuarterTurns) {
      return { ...orient, ...(landscapePrint ? { landscapePrint: true } : {}) };
    }
    if (
      landscapePrint &&
      typeof slot.artW === "number" &&
      typeof slot.artH === "number"
    ) {
      return {
        ...resolveArtFaceOrientation(slot.artW, slot.artH, {
          printIsLandscape: true,
        }),
        landscapePrint: true,
      };
    }
  }

  if (!landscapePrint) return null;

  /*
    Consensus paysage : si d'autres langues ont un scan large (ou le flag
    `landscapePrint`), cette locale — même sans dims, même fichier portrait —
    est traitée comme un scan à tourner (Imadoki IT / BREAK), pas comme une
    face déjà paysage (`landscapeFace` bloquerait la rotation côté client).
  */
  if (langKey) {
    return { faceQuarterTurns: 1, landscapePrint: true };
  }

  if (Object.values(entry.langs).some(artSlotIsLandscape)) {
    return { landscapeFace: true, landscapePrint: true };
  }

  return { faceQuarterTurns: 1, landscapePrint: true };
}

/** @internal test hook */
export function resetCardsIndexOrientationCache(): void {
  cache.clear();
  missingIndex.clear();
}
