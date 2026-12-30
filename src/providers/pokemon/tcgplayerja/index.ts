/**
 * Prix seulement : cartes Pokémon japonaises chez TCGplayer (catégorie Japon),
 * lues dans le relevé que la Sync écrit (`tcgdex/japanesePrices.ts`). Aucune
 * requête ici.
 */
import {
  japanesePriceFor,
  type JapanesePrintPrice,
} from "@/providers/pokemon/tcgdex/japanesePrices";
import {
  createPrintKeyPriceModule,
  type PrintKeyPriceRow,
} from "@/providers/shared/createPrintKeyPriceModule";

/** Finition du catalogue → seau de prix de l'app. */
const CONDITION_OF_FINISH = { normal: "new", holo: "foil" } as const;

function priceRows(card: JapanesePrintPrice): PrintKeyPriceRow[] {
  return Object.entries(CONDITION_OF_FINISH).flatMap(([finish, condition]) => {
    const price = card.prices[finish];
    if (!price) return [];
    return [
      {
        condition,
        priceCents: price.cents,
        productName: card.title,
        sourceUrl: card.sourceUrl,
        observedAt: price.observedAt,
      },
    ];
  });
}

export const tcgplayerjaModule = createPrintKeyPriceModule<JapanesePrintPrice>({
  providerId: "tcgplayerja",
  label: "TCGplayer Japon",
  priceSource: "TCGplayer",
  currency: "USD",
  websiteUrl: "https://www.tcgplayer.com/",
  notes:
    "Prix de marché TCGplayer (USD) des cartes Pokémon japonaises, par finition. Relevé local écrit par la Sync Pokémon, une fois par jour au plus ; pas de HTTP au refresh. Ne cote que le japonais : le même numéro désigne une autre carte ailleurs (ADR-062).",
  referencePriceSource: true,
  evidenceOnlyPriceRefresh: true,
  supplyMode: "scrape_cache",
  printGame: "pokemon",
  pricedPrintLanguages: ["ja"],
  mappingProbe: {
    sampleInput: "pokemon:sv10-001",
    context: { name: "Pineco", printKey: "pokemon:sv10-001" },
  },
  fetchCard: async (printKey) => japanesePriceFor(printKey),
  priceRows,
});
