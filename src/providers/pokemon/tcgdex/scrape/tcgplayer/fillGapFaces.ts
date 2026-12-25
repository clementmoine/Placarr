/**
 * Scans TCGplayer → `art.tcgplayer.jpg` pour les tirages **anglais** encore
 * sans aucune face (kits de dresseur, My First Battle, promos…).
 *
 * L'identifiant produit vient de la fiche TCGdex du tirage : rien n'est
 * rapproché par le titre. TCGdex donne parfois le même identifiant à deux
 * cartes (`ecard2` 50a / 50b, les deux moitiés d'un kit) : l'image ne serait
 * juste que pour l'une des deux, donc aucune ne la reçoit.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { runWithConcurrency } from "@/lib/async";
import type { CrosswalkCatalogueSet } from "@/providers/shared/setCrosswalk/learnSetCrosswalk";
import { crosswalkTitleKey } from "@/providers/shared/setCrosswalk/learnSetCrosswalk";

import { discoveredTcgplayerId } from "../../discoveredSets";
import {
  pokemonFaceFilename,
  refreshPokemonFaceDecision,
} from "../../disk/faceChoice";
import { pokemonPaperCardDir } from "../../disk/paperCardDisk";
import {
  listPokemonFaceGapTargets,
  type PokemonFaceGapTarget,
} from "../faceGaps";
import {
  downloadPokemonFace,
  fetchTcgdexEnCard,
  tcgplayerApiCardId,
  tcgplayerIdFromCardPayload,
  tcgplayerProductImageUrl,
} from "../faces";
import { loadPokemonCatalogueSets } from "../setCrosswalks";

const LANG = "en";

export type TcgplayerGapFillReport = {
  prints: number;
  written: number;
  /** Fiche TCGdex absente ou sans identifiant TCGplayer. */
  unmapped: number;
  /** Identifiant réclamé par plusieurs tirages. */
  ambiguous: number;
  failed: number;
};

type Card = { setId: string; localId: string };

/** Même titre et même numéro, lettre de variante mise à part (`50a` / `50b`). */
function twinKey(localId: string, title: string): string {
  const digits = /\d+/.exec(localId)?.[0];
  return `${digits ? Number.parseInt(digits, 10) : localId}|${crosswalkTitleKey(title)}`;
}

/** Les trous, plus leurs jumelles : elles aussi peuvent réclamer le produit. */
function withTwins(
  gaps: readonly Card[],
  catalogueSets: readonly CrosswalkCatalogueSet[],
): Map<string, Card> {
  const id = (card: Card) => tcgplayerApiCardId(card.setId, card.localId);
  const cards = new Map(gaps.map((gap) => [id(gap), gap]));
  const wanted = new Set<string>();
  const all = catalogueSets.flatMap((set) =>
    set.cards.map((card) => ({
      card: { setId: set.setId, localId: card.localId },
      twin: twinKey(card.localId, card.title),
    })),
  );
  for (const { card, twin } of all) if (cards.has(id(card))) wanted.add(twin);
  for (const { card, twin } of all) {
    if (wanted.has(twin) && !cards.has(id(card))) cards.set(id(card), card);
  }
  return cards;
}

export async function fillTcgplayerGapFaces(
  opts: {
    cardsRoot?: string;
    onProgress?: (message: string) => void;
    /** Test seams. */
    prints?: readonly PokemonFaceGapTarget[];
    catalogueSets?: readonly CrosswalkCatalogueSet[];
    fetchCard?: (tcgdexId: string) => Promise<unknown>;
    downloadImage?: (url: string) => Promise<Buffer | null>;
  } = {},
): Promise<TcgplayerGapFillReport> {
  const prints = (
    opts.prints ??
    listPokemonFaceGapTargets({ languages: [LANG], withoutCatalogueArt: true })
  ).filter((print) => print.lang === LANG);
  const report: TcgplayerGapFillReport = {
    prints: prints.length,
    written: 0,
    unmapped: 0,
    ambiguous: 0,
    failed: 0,
  };
  if (prints.length === 0) return report;

  const fetchCard = opts.fetchCard ?? fetchTcgdexEnCard;
  const downloadImage = opts.downloadImage ?? downloadPokemonFace;

  const cards = withTwins(
    prints,
    opts.catalogueSets ?? loadPokemonCatalogueSets(LANG),
  );
  const productIds = new Map<string, number>();
  const claims = new Map<number, number>();
  await runWithConcurrency([...cards], 4, async ([id, card]) => {
    const known = discoveredTcgplayerId(card.setId, card.localId);
    const raw = known ? null : await fetchCard(id).catch(() => null);
    const productId = raw
      ? tcgplayerIdFromCardPayload(
          raw as Parameters<typeof tcgplayerIdFromCardPayload>[0],
        )
      : known;
    if (!productId) return;
    productIds.set(id, productId);
    claims.set(productId, (claims.get(productId) ?? 0) + 1);
  });

  let done = 0;
  await runWithConcurrency([...prints], 4, async (print) => {
    done += 1;
    if (done % 100 === 0) {
      opts.onProgress?.(`TCGplayer EN ${done}/${prints.length}`);
    }
    const productId = productIds.get(
      tcgplayerApiCardId(print.setId, print.localId),
    );
    if (!productId) {
      report.unmapped += 1;
      return;
    }
    if ((claims.get(productId) ?? 0) > 1) {
      report.ambiguous += 1;
      return;
    }
    const buf = await downloadImage(tcgplayerProductImageUrl(productId));
    if (!buf) {
      report.failed += 1;
      return;
    }
    const cardDir = pokemonPaperCardDir({
      setId: print.setId,
      lang: LANG,
      localId: print.localId,
      cardsRoot: opts.cardsRoot,
    });
    mkdirSync(cardDir, { recursive: true });
    writeFileSync(
      path.join(cardDir, pokemonFaceFilename("tcgplayer", "art", "jpg")),
      buf,
    );
    refreshPokemonFaceDecision(cardDir, LANG);
    report.written += 1;
  });
  return report;
}
