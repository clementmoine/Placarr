/**
 * Print search — the entry point for shelves that cannot be scanned.
 *
 * Everywhere else identification starts from a barcode. Trading cards have
 * none, so the user searches by name and picks a *printing*: a title alone is
 * not an answer, since five Lorcana prints share the name "Chiot dalmatien".
 *
 * Core stays provider-blind: it asks every module registered for the media type
 * that implements `searchPrints`, and merges. A second game (Pokémon, Magic)
 * plugs in by declaring the capability, with nothing to change here.
 */
import { PROVIDER_MODULES } from "@/core/catalog/registry";
import { parsePrintKey } from "@/core/identify/printKey";
import { isAbortError } from "@/lib/http/abort";
import { normalizeApostrophes } from "@/lib/text/fold";

import type { PrintCandidate, PrintSetOption } from "@/types/providerModule";
import { createLog } from "@/lib/log";

const lookupPrintCandidateLog = createLog("lookupPrintCandidate");
const searchPrintCandidatesLog = createLog("searchPrintCandidates");

const DEFAULT_LIMIT = 24;

/** Per-provider ceiling, so one chatty source cannot crowd the others out. */
const PER_PROVIDER_LIMIT = 24;

/**
 * Plafond par provider quand l'appelant en demande davantage.
 *
 * Le plafond fixe ne tronquait pas au hasard : les providers rendent leurs
 * résultats classés, langue préférée d'abord, si bien qu'à vingt-quatre lignes
 * une recherche large ne montrait que du français — les tirages qui n'existent
 * qu'en japonais n'apparaissaient jamais, et filtrer par langue ne pouvait rien
 * y faire. Une demande explicite passe donc jusqu'au provider.
 */
const MAX_PER_PROVIDER_LIMIT = 200;

/**
 * Plafond quand on parcourt une extension entière (scroll infini du picker).
 *
 * Un set Masters / Pokémon dépasse largement 200 cartes ; le plafond générique
 * coupait la liste en plein milieu. La check-list côté providers utilise déjà
 * 5000 — même ordre de grandeur, sans importer leur constante (core reste
 * aveugle aux modules).
 */
const MAX_SET_FETCH_LIMIT = 5000;

export type PrintSearchOptions = {
  language?: string | null;
  limit?: number;
  /**
   * Saute les `offset` premiers tirages fusionnés. Sert au scroll infini du
   * picker : chaque page redemande `offset + limit` au provider, puis on tranche.
   */
  offset?: number;
  signal?: AbortSignal;
  /** Restreint à une extension — permet une requête vide. */
  setId?: string | null;
  /**
   * Restreint la recherche à un catalogue, par son id de provider.
   *
   * Core reste aveugle : il reçoit un identifiant, il n'en nomme aucun. Sans
   * cette restriction, le plafond de résultats se partage entre tous les jeux
   * de cartes — demander « les Naruto » ne donnait qu'une part des places, le
   * reste allant à des catalogues qu'on ne regardait pas.
   */
  providerId?: string | null;
};

function providersFor(type: string, providerId?: string | null) {
  const wanted = providerId?.trim().toLowerCase();
  return PROVIDER_MODULES.filter(
    (module) =>
      typeof module.searchPrints === "function" &&
      module.info.types.some((mediaType) => mediaType === type) &&
      (!wanted || module.info.id.toLowerCase() === wanted),
  );
}

export type PrintCatalogue = {
  id: string;
  label: string;
  /**
   * Autres libellés d'étagère pour ce catalogue (aliases provider), éventuellement
   * avec une langue d'impression préférée.
   */
  aliases: Array<{
    label: string;
    language?: "fr" | "en" | "ja" | "it" | "de";
  }>;
  /** Langue catalogue par défaut du provider (`unknown` omis). */
  defaultLanguage: "fr" | "en" | null;
  /** Vide quand le provider n'annonce pas encore ses extensions. */
  sets: PrintSetOption[];
  /**
   * Les langues de ce catalogue, si le pack les annonce.
   *
   * Sert à proposer la langue **avant** la première recherche : chez Naruto
   * elle change la découpe des extensions, pas seulement ce qu'on voit.
   */
  languages: string[];
};

/**
 * Les catalogues interrogeables pour ce type, avec leurs extensions.
 *
 * Rendus **sans requête** : c'est ce qui permet de choisir « la Série 1 » avant
 * de savoir quoi y chercher. Tant que la liste se dérivait des résultats, elle
 * était vide à l'ouverture et ne montrait ensuite que les extensions présentes
 * dans la page de résultats — jamais un set entier.
 */
export async function printSearchCatalogues(
  type: string,
  language?: string | null,
): Promise<PrintCatalogue[]> {
  const rows = await Promise.all(
    providersFor(type).map(async (module) => {
      const aliases = (module.info.catalogueAliases ?? []).map((entry) =>
        typeof entry === "string" ? { label: entry } : entry,
      );
      const defaultLanguage =
        module.info.defaultLanguage === "fr" ||
        module.info.defaultLanguage === "en"
          ? module.info.defaultLanguage
          : null;
      return {
        id: module.info.id,
        // Le nom du **jeu** quand le provider le donne : on choisit un catalogue,
        // pas un dépôt de données. `label` désigne la source, et « LorcanaJSON »
        // n'est pas ce qu'on cherche dans une liste de jeux.
        label: module.info.catalogueLabel ?? module.info.label,
        aliases,
        defaultLanguage,
        /*
          Un catalogue qui échoue à lister ses extensions n'en prive pas les
          autres : il apparaît sans set, ce qui reste vrai, plutôt que de vider
          tout le sélecteur.
        */
        sets: await Promise.resolve(
          module.listPrintSets?.(type, language) ?? [],
        ).catch(() => [] as PrintSetOption[]),
        languages: await Promise.resolve(
          module.listPrintLanguages?.(type) ?? [],
        ).catch(() => [] as string[]),
      };
    }),
  );
  return rows.sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * One printing by key, from whichever provider owns that game. Asked live
 * rather than read from storage: what a print exists as belongs to the
 * provider, and a persisted copy would drift as sets get corrected.
 */
export async function lookupPrintCandidate(
  printKey: string,
  type: string,
  options: PrintSearchOptions & { name?: string | null } = {},
): Promise<PrintCandidate | null> {
  const key = printKey?.trim();
  if (!key || !parsePrintKey(key)) return null;

  for (const provider of PROVIDER_MODULES) {
    if (typeof provider.lookupPrint !== "function") continue;
    if (!provider.info.types.some((mediaType) => mediaType === type)) continue;
    try {
      const found = await provider.lookupPrint({
        printKey: key,
        name: options.name,
        language: options.language,
        signal: options.signal,
      });
      if (found)
        return {
          ...found,
          title: normalizeApostrophes(found.title),
          providerId: provider.info.id,
        };
    } catch (error) {
      // Client navigated away / HMR killed the batch — not a provider fault.
      if (isAbortError(error) || options.signal?.aborted) throw error;
      // One provider failing must not hide a print another one could resolve.
      lookupPrintCandidateLog.warn(
        `${provider.info.id} failed for "${key}":`,
        error,
      );
    }
  }
  return null;
}

/** Whether any provider can answer a print search for this media type. */
export function supportsPrintSearch(type: string): boolean {
  return providersFor(type).length > 0;
}

/**
 * Merged, de-duplicated candidates. A malformed or missing print key drops the
 * row: a candidate the app could not re-resolve later is worse than one result
 * fewer.
 */
export async function searchPrintCandidates(
  query: string,
  type: string,
  options: PrintSearchOptions = {},
): Promise<PrintCandidate[]> {
  const trimmed = query?.trim();
  const setId = options.setId?.trim();
  const providerId = options.providerId?.trim();
  /*
    Une requête vide n'est plus forcément une non-question : accompagnée d'une
    extension, elle veut dire « montre-moi ce set ». Accompagnée d'un **catalogue**
    (jeu) sans extension : « montre-moi tout le jeu » en ordre collectionneur.
    Sans l'un ni l'autre, elle reste sans réponse.
  */
  const catalogueBrowse = Boolean(!trimmed && !setId && providerId);
  if (!trimmed && !setId && !catalogueBrowse) return [];

  const modules = providersFor(type, providerId);
  if (modules.length === 0) return [];

  const offset = Math.max(0, Math.floor(options.offset ?? 0));
  const pageSize = Math.max(1, options.limit ?? DEFAULT_LIMIT);
  /*
    On demande au provider assez de lignes pour couvrir la page courante
    (`offset + pageSize`). Avec `setId` ou parcours catalogue, le plafond monte :
    un jeu / set de plusieurs centaines de cartes doit pouvoir défiler jusqu'au
    bout.
  */
  const fetchCeiling =
    setId || catalogueBrowse ? MAX_SET_FETCH_LIMIT : MAX_PER_PROVIDER_LIMIT;
  const fetchLimit = Math.min(
    Math.max(offset + pageSize, PER_PROVIDER_LIMIT),
    fetchCeiling,
  );

  const settled = await Promise.allSettled(
    modules.map(async (module) => {
      const found = await module.searchPrints!({
        query: trimmed ?? "",
        setId,
        ...(catalogueBrowse ? { catalogueBrowse: true } : {}),
        language: options.language,
        limit: fetchLimit,
        signal: options.signal,
      });
      return found.map((candidate) => ({
        ...candidate,
        title: normalizeApostrophes(candidate.title),
        providerId: module.info.id,
      }));
    }),
  );

  const merged: PrintCandidate[] = [];
  const seen = new Set<string>();

  for (const [position, result] of settled.entries()) {
    if (result.status === "rejected") {
      // One provider failing must not empty the list the user is looking at.
      searchPrintCandidatesLog.warn(
        `${modules[position]?.info.id} failed for "${trimmed}":`,
        result.reason,
      );
      continue;
    }

    for (const candidate of result.value) {
      if (candidate.printed === false) continue;
      if (!parsePrintKey(candidate.printKey)) continue;
      /*
        Set-scoped reprints (Naruto TA-074 → s2 + s3) share printKey + langue.
        Sans `setCode` dans la clé, le merge n'en gardait qu'une et le sélecteur
        n'affichait jamais la seconde série.
      */
      const key = [
        candidate.printKey,
        candidate.language ?? "",
        (candidate.setCode ?? "").trim().toLowerCase(),
      ].join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(candidate);
    }
  }

  return merged.slice(offset, offset + pageSize);
}

/**
 * Reverse of `slugifyItemName("TFC#002")` → `tfc-2` (and `PR3#34` → `pr3-34`).
 * Used so bookmarks to the pre-enrichment URL still resolve after the catalog
 * title rewrites the slug.
 */
export function collectorQueryFromItemSlug(slug: string): string | null {
  const match = slug.trim().match(/^([a-z][a-z0-9]*)-(\d+[a-z]?)$/i);
  if (!match) return null;
  return `${match[1]!.toUpperCase()}#${match[2]}`;
}

/** Promo tokens collectors type (`P3`, `PR3`) — not a card title. */
function queryPromoGrouping(query: string): string | null {
  const match = query.match(/\bpr?(\d+)\b/i);
  return match ? `p${match[1]}` : null;
}

function printNumberIdentity(printKey: string): string | null {
  const identity = parsePrintKey(printKey);
  if (!identity) return null;
  return `${identity.game}|${identity.set}|${identity.number}`;
}

/**
 * Pure digit paste (`3`, `47`) vs padded collector number (`0003`).
 *
 * Substring search otherwise treats `3` as a hit for `0013` / `0030`. Only
 * purely numeric number segments count — `ni003` stays a typed code.
 */
export function printKeyMatchesDigitQuery(
  printKey: string,
  digitQuery: string,
): boolean {
  const wanted = digitQuery.trim();
  if (!/^\d+$/.test(wanted)) return false;
  const number = parsePrintKey(printKey)?.number?.trim() ?? "";
  if (!/^\d+$/.test(number)) return false;
  return Number.parseInt(number, 10) === Number.parseInt(wanted, 10);
}

function candidatesByPrintKey(
  found: readonly PrintCandidate[],
): Map<string, PrintCandidate> {
  const byKey = new Map<string, PrintCandidate>();
  for (const candidate of found) {
    if (!byKey.has(candidate.printKey)) {
      byKey.set(candidate.printKey, candidate);
    }
  }
  return byKey;
}

/**
 * Resolve a pasted line to a single printing when the query is unambiguous.
 *
 * Used by bulk add: `TFC#001` is a lookup code, not a display name. Ambiguous
 * names (`elsa`, `premier chapitre`, twin promos) stay unresolved so we never
 * invent a print the collector did not pick.
 *
 * Digit-only lines drop substring false friends (`3` ≠ `13`) before the
 * uniqueness check. Callers that know the shelf catalogue pass `providerId`
 * (same idea as the print picker defaults).
 */
export async function resolveUniquePrintCandidate(
  query: string,
  type: string,
  options: PrintSearchOptions = {},
): Promise<PrintCandidate | null> {
  const found = await searchPrintCandidates(query, type, {
    ...options,
    limit: options.limit ?? PER_PROVIDER_LIMIT,
  });
  if (found.length === 0) return null;

  let byKey = candidatesByPrintKey(found);
  const digitQuery = query.trim();
  if (/^\d+$/.test(digitQuery) && byKey.size > 1) {
    const exact = [...byKey.values()].filter((candidate) =>
      printKeyMatchesDigitQuery(candidate.printKey, digitQuery),
    );
    if (exact.length > 0) {
      byKey = candidatesByPrintKey(exact);
    }
  }

  if (byKey.size === 1) return byKey.values().next().value ?? null;

  const wantedPromo = queryPromoGrouping(query);
  if (wantedPromo) {
    const promoHits = [...byKey.values()].filter(
      (candidate) =>
        parsePrintKey(candidate.printKey)?.grouping === wantedPromo,
    );
    if (promoHits.length === 1) return promoHits[0]!;
    return null;
  }

  // `TFC#20` hits both the base print and `20/P1`. Prefer the base when the
  // query did not ask for a promo group and every hit shares set + number.
  const identities = [...byKey.keys()].map(printNumberIdentity);
  if (identities.some((id) => id == null)) return null;
  if (new Set(identities).size !== 1) return null;

  const base = [...byKey.values()].find(
    (candidate) => !parsePrintKey(candidate.printKey)?.grouping,
  );
  return base ?? null;
}
