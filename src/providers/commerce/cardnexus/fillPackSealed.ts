/**
 * Densify pack sealed indexes from CardNexus sealed search (price + image).
 *
 * Prefer-primary union: *cards.fr / official rows keep ownership; CardNexus
 * only fills empty price/image or adds SKUs missing from the pack index.
 * Never projects marketplace `externalIds` onto `barcodes` (not GTINs).
 */
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { packCatalogDb } from "@/lib/packPaths";
import { slugify } from "@/lib/routing/slugs";
import { resolveContentLayers } from "@/providers/shared/sealedProducts/contentLayers";
import type { SealedProductEntry } from "@/providers/shared/sealedProducts/indexFormat";
import {
  refineSealedKind,
  sealedBehaviorForKind,
  sealedContentsKnown,
  type SealedKind,
} from "@/providers/shared/sealedProducts/kinds";
import {
  loadSealedProductsIndex,
  persistSealedProductsIndex,
  unionSealedProductsPreferPrimary,
} from "@/providers/shared/sealedProducts/persistProductsIndex";

import { cardnexusApiKey } from "./client";
import { announcesNoSealed } from "./expansions";
import { cardnexusGameIdForPrintGame } from "./games";
import { listSealedForSetCode, type CardnexusSealedProduct } from "./sealed";
import {
  readSealedStore,
  sealedSetsToAsk,
  storedSealedProducts,
  writeSealedStore,
} from "./sealedStore";

/** Une Sync interrompue garde ce qui a déjà été répondu. */
const STORE_EVERY_SETS = 50;

export type CardnexusPackSealedReport = {
  packId: string;
  printGame: string;
  setCodes: number;
  fetched: number;
  added: number;
  filled: number;
  /** Sets sans réponse cette fois : leurs produits connus sont gardés. */
  unanswered: number;
  /** Sets que la source annonce sans scellé : pas de requête. */
  announcedEmpty: number;
};

/** CardNexus `productCategory` → *cards.fr-ish category for kind refine. */
export function cardnexusCategoryToSealedCategory(
  productCategory: string | null | undefined,
): string | null {
  const raw = productCategory?.trim().toLowerCase() ?? "";
  if (!raw) return null;
  if (raw === "booster_box" || raw.includes("display")) return "displays";
  if (raw.includes("elite") || raw === "etb") return "elite-trainer";
  if (raw.includes("trove")) return "trove-packs";
  if (raw.includes("tin")) return "tins";
  if (raw.includes("deck")) return "decks";
  if (raw.includes("collector")) return "collector-boxes";
  if (raw.includes("blister")) return "boosters-blister";
  if (raw.includes("booster")) return "boosters";
  if (raw.includes("case")) return "displays";
  return null;
}

export function cardnexusSealedSlug(product: CardnexusSealedProduct): string {
  const fromName = product.nameSlug?.trim() || slugify(product.name);
  return fromName || `cn-${product.id}`;
}

export function mapCardnexusSealedToEntry(
  packId: string,
  product: CardnexusSealedProduct,
): SealedProductEntry | null {
  const slug = cardnexusSealedSlug(product);
  if (!slug) return null;

  const categoryHint = cardnexusCategoryToSealedCategory(
    product.productCategory,
  );
  const kind: SealedKind =
    refineSealedKind({
      category: categoryHint,
      slug,
      name: product.name,
    }) ?? "coffret";
  const behavior = sealedBehaviorForKind(kind);
  const contentsKnown = sealedContentsKnown({
    kind,
    containsPrintsIsPreview: true,
    printCount: 0,
  });
  const layers = resolveContentLayers({
    kind,
    behavior,
    prints: [],
    contentsKnown,
    containsPrintsIsPreview: true,
  });
  // Une seule langue déclarée = la langue du produit ; une liste (« de, en,
  // fr ») dit où il se vend, pas ce qui est imprimé : `null` honnête.
  const languages = product.languages
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  const lang = languages.length === 1 ? languages[0]! : null;
  const setCode = product.expansionCode?.trim() || null;

  return {
    slug,
    path: product.sourceUrl,
    kind,
    behavior,
    category: product.productCategory?.trim() || categoryHint || kind,
    name: product.name.trim() || null,
    image: product.imageUrl?.trim() || null,
    imageBack: null,
    setLogo: null,
    setCode,
    catalogueSetId: setCode,
    lang,
    releaseDate: null,
    priceCents: product.priceCents,
    cardsPerPack: null,
    packsContained: null,
    guaranteedPrints: layers.guaranteedPrints,
    randomPoolScope: layers.randomPoolScope,
    randomPoolPrints: layers.randomPoolPrints,
    declaredCardCount: null,
    setCardCount: null,
    contentsKnown,
    containsPrintsIsPreview: true,
    prints: [],
    // No barcodes — CardNexus externalIds are Cardmarket/TCGPlayer ids.
  };
}

/** La ligne d'index vient-elle du relevé CardNexus, et non d'une boutique ? */
function isStoredRow(
  entry: SealedProductEntry,
  stored: SealedProductEntry | undefined,
): boolean {
  return Boolean(stored?.path) && entry.path === stored?.path;
}

export function listPackPrintSetCodes(packId: string): string[] {
  const dbPath = packCatalogDb(packId);
  if (!existsSync(dbPath)) return [];
  const db = new DatabaseSync(dbPath);
  try {
    const rows = db
      .prepare(
        `SELECT DISTINCT trim(set_code) AS setCode
           FROM prints
          WHERE set_code IS NOT NULL AND trim(set_code) != ''
          ORDER BY 1`,
      )
      .all() as Array<{ setCode?: string }>;
    return rows.map((row) => String(row.setCode ?? "").trim()).filter(Boolean);
  } catch {
    return [];
  } finally {
    db.close();
  }
}

/**
 * Fetch CardNexus sealed SKUs for every set in the pack catalogue and coalesce
 * into the existing products index (prefer existing *cards.fr / official rows).
 * Un set sans réponse garde ses produits de la dernière réponse connue.
 */
export async function runCardnexusPackSealedStep(opts: {
  packId: string;
  printGame: string;
  onLog?: (line: string) => void;
  setCodes?: readonly string[];
}): Promise<CardnexusPackSealedReport | null> {
  const report: CardnexusPackSealedReport = {
    packId: opts.packId,
    printGame: opts.printGame,
    setCodes: 0,
    fetched: 0,
    added: 0,
    filled: 0,
    unanswered: 0,
    announcedEmpty: 0,
  };

  if (!cardnexusApiKey()) {
    opts.onLog?.(`   cardnexus-sealed ${opts.packId}: skip (API key missing)`);
    return null;
  }

  const gameId = cardnexusGameIdForPrintGame(opts.printGame);
  if (!gameId) {
    opts.onLog?.(
      `   cardnexus-sealed ${opts.packId}: skip (no CardNexus game for ${opts.printGame})`,
    );
    return null;
  }

  const setCodes = opts.setCodes?.length
    ? [...opts.setCodes]
    : listPackPrintSetCodes(opts.packId);
  report.setCodes = setCodes.length;
  if (setCodes.length === 0) {
    opts.onLog?.(
      `   cardnexus-sealed ${opts.packId}: skip (no set codes in catalog)`,
    );
    return report;
  }

  try {
    const store = readSealedStore(opts.packId);
    const previous = storedSealedProducts(opts.packId, store, setCodes);
    const announced = await announcesNoSealed(gameId);
    // Un zéro annoncé pour un set aux scellés connus : ces nombres sont faux.
    const trusted = !Object.entries(store).some(
      ([code, set]) => set.products.length > 0 && announced(code),
    );
    let answered = 0;
    for (const setCode of sealedSetsToAsk(setCodes, store, new Date())) {
      const empty = trusted && announced(setCode);
      if (empty) report.announcedEmpty += 1;
      const sealed = empty ? [] : await listSealedForSetCode(gameId, setCode);
      if (!sealed) {
        report.unanswered += 1;
        continue;
      }
      report.fetched += sealed.length;
      store[setCode] = {
        observedAt: new Date().toISOString(),
        products: sealed.flatMap(
          (product) => mapCardnexusSealedToEntry(opts.packId, product) ?? [],
        ),
      };
      answered += 1;
      if (answered % STORE_EVERY_SETS === 0) {
        writeSealedStore(opts.packId, store);
      }
    }
    if (answered > 0) writeSealedStore(opts.packId, store);

    const fill = storedSealedProducts(opts.packId, store, setCodes);
    const silent =
      (report.announcedEmpty
        ? `, ${report.announcedEmpty} sets annoncés sans scellé`
        : "") +
      (report.unanswered
        ? `, ${report.unanswered} sets sans réponse, produits connus gardés`
        : "");

    /*
      Les lignes venues du relevé précédent cèdent la place à la réponse du
      jour : sinon un prix resterait figé, et un produit retiré ne partirait plus.
    */
    const existing = loadSealedProductsIndex(opts.packId);
    const others = Object.fromEntries(
      Object.entries(existing.products).filter(
        ([key, entry]) => !isStoredRow(entry, previous[key]),
      ),
    );
    const replaced =
      Object.keys(others).length < Object.keys(existing.products).length;

    if (Object.keys(fill).length === 0 && !replaced) {
      opts.onLog?.(
        `   cardnexus-sealed ${opts.packId}: 0 sealed for ${setCodes.length} sets${silent}`,
      );
      return report;
    }

    const beforeKeys = new Set(Object.keys(existing.products));
    const merged = unionSealedProductsPreferPrimary(others, fill);
    for (const [key, entry] of Object.entries(merged)) {
      if (!beforeKeys.has(key)) {
        report.added += 1;
        continue;
      }
      const prev = existing.products[key];
      if (
        prev &&
        ((prev.priceCents == null && entry.priceCents != null) ||
          (!prev.image && entry.image))
      ) {
        report.filled += 1;
      }
    }

    persistSealedProductsIndex(opts.packId, merged);
    opts.onLog?.(
      `   cardnexus-sealed ${opts.packId}: +${report.added} SKU / ${report.filled} densifiés (${report.fetched} fetch, ${setCodes.length} sets${silent})`,
    );
    return report;
  } catch (err) {
    opts.onLog?.(
      `   cardnexus-sealed ${opts.packId}: ${err instanceof Error ? err.message : err}`,
    );
    return null;
  }
}
