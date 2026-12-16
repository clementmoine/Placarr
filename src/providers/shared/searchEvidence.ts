/**
 * Preuve de recherche durable (ProviderEvidence, kind `search`) : un résultat
 * de recherche typé, écrit par le scan Next et relu par le worker pour ne pas
 * refaire le même GET. Un seul aller-retour pour toutes les sources — chacune
 * déclare l'URL de recherche qu'elle accepte et la forme de ce qu'elle stocke.
 */
import {
  getFreshProviderEvidence,
  putProviderEvidence,
  PROVIDER_EVIDENCE_SEARCH_KIND,
  PROVIDER_EVIDENCE_SEARCH_TTL_MS,
} from "@/core/enrich/providerEvidenceStore";
import { createLog, type Log } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

export type SearchEvidenceSpec<T> = {
  /** L'URL est bien une recherche de cette source (sinon rien n'est lu ni écrit). */
  isSearchUrl: (url: string) => boolean;
  /** Le contenu stocké a la forme attendue (sinon la preuve est ignorée). */
  isYield: (value: unknown) => value is T;
  /**
   * Résultat vide pour une forme qui n'est pas un tableau (défaut : tableau
   * de longueur nulle).
   */
  isEmpty?: (value: T) => boolean;
};

export type SearchEvidencePromoteOptions = {
  /**
   * La source certifie que la recherche a vraiment répondu « rien » (page de
   * résultats reconnue, réponse d'API valide). Sans cela, un résultat vide
   * n'est pas gardé : une page de challenge, une analyse qui échoue ou une
   * requête en erreur donnent aussi une liste vide, et la garder ferait
   * croire au worker, pendant toute la durée de la preuve, qu'il n'y a rien.
   */
  answeredEmpty?: boolean;
};

function isEmptyYield<T>(spec: SearchEvidenceSpec<T>, value: T): boolean {
  if (spec.isEmpty) return spec.isEmpty(value);
  return Array.isArray(value) && value.length === 0;
}

export type SearchEvidenceStore<T> = {
  read(providerId: string, searchUrl: string): Promise<T | null>;
  promote(
    providerId: string,
    searchUrl: string,
    value: T,
    options?: SearchEvidencePromoteOptions,
  ): Promise<void>;
  /** Comme `SearchEvidence.readOrSearch`, pour la boutique donnée. */
  readOrSearch(
    providerId: string,
    searchUrl: string,
    log: Log,
    search: () => Promise<T>,
    label?: string,
  ): Promise<T>;
};

export type SearchEvidence<T> = {
  read(searchUrl: string): Promise<T | null>;
  promote(
    searchUrl: string,
    value: T,
    options?: SearchEvidencePromoteOptions,
  ): Promise<void>;
  /**
   * Preuve fraîche si elle existe, sinon `search` puis promotion de son
   * résultat. Un résultat vide est rendu sans être gardé : `search` rend donc
   * une liste vide quand la page manque ou est refusée. Une source qui
   * certifie ses réponses vides (`answeredEmpty`) enchaîne `read` et `promote`
   * elle-même. `label` nomme la recherche dans le journal (défaut : `Search`).
   */
  readOrSearch(
    searchUrl: string,
    log: Log,
    search: () => Promise<T>,
    label?: string,
  ): Promise<T>;
};

/** Lecture / écriture pour un connecteur partagé par plusieurs boutiques. */
export function createSearchEvidenceStore<T>(
  spec: SearchEvidenceSpec<T>,
): SearchEvidenceStore<T> {
  const store: SearchEvidenceStore<T> = {
    async read(providerId, searchUrl) {
      try {
        if (!providerId.trim() || !spec.isSearchUrl(searchUrl)) return null;
        const row = await getFreshProviderEvidence(providerId, searchUrl);
        if (!row || row.kind !== PROVIDER_EVIDENCE_SEARCH_KIND) return null;
        return spec.isYield(row.yieldJson) ? row.yieldJson : null;
      } catch (error) {
        rawLog.warn(
          `[${providerId}] Failed to read durable search evidence:`,
          error,
        );
        return null;
      }
    },
    async promote(providerId, searchUrl, value, options) {
      if (!providerId.trim() || !spec.isSearchUrl(searchUrl)) return;
      if (isEmptyYield(spec, value) && !options?.answeredEmpty) return;
      try {
        await putProviderEvidence({
          providerId,
          url: searchUrl,
          kind: PROVIDER_EVIDENCE_SEARCH_KIND,
          yieldJson: value,
          ttlMs: PROVIDER_EVIDENCE_SEARCH_TTL_MS,
        });
      } catch (error) {
        rawLog.warn(
          `[${providerId}] Failed to promote durable search evidence:`,
          error,
        );
      }
    },
    async readOrSearch(providerId, searchUrl, log, search, label = "Search") {
      const fromEvidence = await store.read(providerId, searchUrl);
      if (fromEvidence) {
        log.info(`${label} evidence hit for ${searchUrl}`);
        return fromEvidence;
      }
      const value = await search();
      await store.promote(providerId, searchUrl, value);
      return value;
    },
  };
  return store;
}

/** Lecture / écriture pour une source unique. */
export function defineSearchEvidence<T>(
  spec: SearchEvidenceSpec<T> & { providerId: string },
): SearchEvidence<T> {
  const store = createSearchEvidenceStore(spec);
  return {
    read: (searchUrl) => store.read(spec.providerId, searchUrl),
    promote: (searchUrl, value, options) =>
      store.promote(spec.providerId, searchUrl, value, options),
    readOrSearch: (searchUrl, log, search, label) =>
      store.readOrSearch(spec.providerId, searchUrl, log, search, label),
  };
}

export type SearchUrlSpec = {
  path: string;
  param: string | readonly string[];
  pathIsSuffix?: boolean;
  /** Domaine exigé, pour une clé d'URL fabriquée par la source. */
  host?: string;
  /**
   * Texte exigé quand l'URL n'est pas analysable (défaut : le domaine s'il est
   * déclaré, sinon le chemin).
   */
  fallbackText?: string;
};

/**
 * URL de recherche d'une boutique : chemin (contenu, ou en suffixe) + un des
 * paramètres de requête non vide. Une URL non analysable retombe sur un test
 * textuel.
 */
export function searchUrlMatcher(
  spec: SearchUrlSpec,
): (url: string) => boolean {
  const params = typeof spec.param === "string" ? [spec.param] : spec.param;
  const fallbackText =
    spec.fallbackText ??
    spec.host ??
    (spec.pathIsSuffix ? `${spec.path}?` : spec.path);
  return (url) => {
    try {
      const parsed = new URL(url);
      const pathOk = spec.pathIsSuffix
        ? parsed.pathname.endsWith(spec.path)
        : parsed.pathname.includes(spec.path);
      return (
        pathOk &&
        (!spec.host || parsed.hostname.includes(spec.host)) &&
        params.some((param) => Boolean(parsed.searchParams.get(param)?.trim()))
      );
    } catch {
      return (
        url.includes(fallbackText) &&
        params.some((param) => url.includes(`${param}=`))
      );
    }
  };
}

type SearchHitFieldKind =
  "string" | "nonEmptyString" | "number" | "finiteNumber" | "stringArray";

function hasFieldKind(value: unknown, kind: SearchHitFieldKind): boolean {
  if (kind === "number") return typeof value === "number";
  if (kind === "finiteNumber") return Number.isFinite(value);
  if (kind === "stringArray") {
    return Array.isArray(value) && value.every((v) => typeof v === "string");
  }
  if (typeof value !== "string") return false;
  return kind === "string" || value.trim().length > 0;
}

export type SearchHitsSpec = {
  required: Record<string, SearchHitFieldKind>;
  optional?: Record<string, SearchHitFieldKind>;
  /** La source écrit `null` pour un champ optionnel absent. */
  nullableOptional?: boolean;
};

/** Garde de forme pour un tableau de résultats de recherche stocké. */
export function searchHitsGuard<T>(
  spec: SearchHitsSpec,
): (value: unknown) => value is T[] {
  const required = Object.entries(spec.required);
  const optional = Object.entries(spec.optional ?? {});
  return (value): value is T[] =>
    Array.isArray(value) &&
    value.every((row) => {
      if (!row || typeof row !== "object") return false;
      const record = row as Record<string, unknown>;
      return (
        required.every(([key, kind]) => hasFieldKind(record[key], kind)) &&
        optional.every(([key, kind]) => {
          const field = record[key];
          if (field === undefined) return true;
          if (field === null) return spec.nullableOptional === true;
          return hasFieldKind(field, kind);
        })
      );
    });
}

/**
 * Preuve de recherche d'une source unique qui stocke une liste de résultats :
 * la source déclare son URL et les champs d'une ligne. Une fonction ne sert
 * qu'à ce qui ne se déclare pas (deux formes de recherche, champs imbriqués).
 */
export function defineSearchHitsEvidence<Hit>(spec: {
  providerId: string;
  searchUrl: SearchUrlSpec | ((url: string) => boolean);
  hits: SearchHitsSpec | ((value: unknown) => value is Hit[]);
}) {
  return defineSearchEvidence<Hit[]>({
    providerId: spec.providerId,
    isSearchUrl:
      typeof spec.searchUrl === "function"
        ? spec.searchUrl
        : searchUrlMatcher(spec.searchUrl),
    isYield:
      typeof spec.hits === "function"
        ? spec.hits
        : searchHitsGuard<Hit>(spec.hits),
  });
}
