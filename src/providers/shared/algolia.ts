/**
 * Recherche Algolia d'un site, avec la clé de recherche qu'il publie.
 *
 * Un site qui cherche avec Algolia envoie à chaque navigateur son
 * identifiant d'application et une clé de recherche en lecture seule : dans un
 * littéral d'objet de son JavaScript (`algolia:{appID:…,apiKey:…,
 * albumsIndex:…}`) ou dans des variables de sa page (`const algolia_id = …`).
 * Ces valeurs changent quand le site les renouvelle : on les relit donc chez
 * lui (`discover`) au lieu de les figer dans le code, on les garde en mémoire,
 * et une requête refusée les fait relire une fois. Les hits peuvent aussi
 * passer par l'evidence durable du provider (`evidence`) : un worker rejoue
 * alors la même recherche sans POST.
 */
import { fetchPostTextWithFlareFallback } from "@/lib/http/scrapeFetch";
import type { SearchEvidencePromoteOptions } from "@/providers/shared/searchEvidence";
import { createLog } from "@/lib/log";

const algoliaLog = createLog("algolia");

export type AlgoliaClientConfig = {
  appId: string;
  apiKey: string;
  /** Index nommés par le site (`albumsIndex` → `Albums`). */
  indexes: Record<string, string>;
};

/** `clé: "valeur"` (objet) ou `clé = "valeur"` (variable). */
const PAIR_RE = /([A-Za-z_$][\w$]*)\s*[:=]\s*(["'`])([^"'`]*)\2/g;
const APP_ID_KEY_RE = /^(?:app(?:lication)?_?)?id$/i;
const API_KEY_KEY_RE =
  /(?:^|_)(?:(?:search_?)?(?:api_?)?key|secret(?:_public)?)$/i;
const ALGOLIA_PREFIX_RE = /^algolia_?/i;

function configFromPairs(
  text: string,
  keyFilter: (key: string) => boolean,
): AlgoliaClientConfig | null {
  let appId: string | undefined;
  let apiKey: string | undefined;
  const indexes: Record<string, string> = {};
  for (const [, key, , value] of text.matchAll(PAIR_RE)) {
    if (!value || !keyFilter(key)) continue;
    const role = key.replace(ALGOLIA_PREFIX_RE, "");
    if (APP_ID_KEY_RE.test(role)) {
      if (/^[A-Z0-9]{6,16}$/i.test(value)) appId ??= value;
    } else if (API_KEY_KEY_RE.test(role)) {
      if (/^[A-Za-z0-9=]{16,}$/.test(value)) apiKey ??= value;
    } else if (/index$/i.test(role)) {
      indexes[key] = value;
    }
  }
  return appId && apiKey ? { appId, apiKey, indexes } : null;
}

/**
 * Identifiants Algolia d'un script ou d'une page publiés : le premier bloc
 * `algolia…:{…}` complet, sinon les variables préfixées `algolia`. Les autres
 * `appId` du script (applis mobiles, analytics) ne sont jamais lus.
 */
export function parseAlgoliaClientConfig(
  text: string,
): AlgoliaClientConfig | null {
  for (const block of text.matchAll(/algolia\w*\s*:\s*\{([^{}]*)\}/gi)) {
    const config = configFromPairs(block[1], () => true);
    if (config) return config;
  }
  return configFromPairs(text, (key) => ALGOLIA_PREFIX_RE.test(key));
}

/** Premier index publié dont le nom de clé passe `test` (ou le seul publié). */
export function algoliaIndexNamed(
  config: AlgoliaClientConfig,
  test: RegExp,
): string | undefined {
  const entries = Object.entries(config.indexes);
  return (
    entries.find(([key]) => test.test(key))?.[1] ??
    (entries.length === 1 ? entries[0][1] : undefined)
  );
}

export type AlgoliaConfigSource = {
  get: (opts?: { signal?: AbortSignal }) => Promise<AlgoliaClientConfig | null>;
  invalidate: () => void;
};

/**
 * Configuration relue chez le site au plus une fois par `ttlMs` ; un échec de
 * lecture n'est pas mis en cache.
 */
export function createAlgoliaConfigSource(
  discover: (opts: { signal?: AbortSignal }) => Promise<string | null>,
  ttlMs = 6 * 60 * 60 * 1000,
): AlgoliaConfigSource {
  let cached: { at: number; config: AlgoliaClientConfig } | null = null;
  let pending: Promise<AlgoliaClientConfig | null> | null = null;

  return {
    async get(opts = {}) {
      if (cached && Date.now() - cached.at < ttlMs) return cached.config;
      pending ??= (async () => {
        try {
          const text = await discover(opts);
          const config = text ? parseAlgoliaClientConfig(text) : null;
          if (config) cached = { at: Date.now(), config };
          return config;
        } finally {
          pending = null;
        }
      })();
      return pending;
    },
    invalidate() {
      cached = null;
    },
  };
}

export type AlgoliaQueryOptions = {
  signal?: AbortSignal;
  minIntervalMs?: number;
  timeout?: number;
};

function parseHits(text: string | null): unknown[] | null {
  if (!text) return null;
  try {
    const hits = (JSON.parse(text) as { hits?: unknown }).hits;
    return Array.isArray(hits) ? hits : null;
  } catch {
    return null;
  }
}

async function queryIndex(
  config: AlgoliaClientConfig,
  index: string,
  params: Record<string, unknown>,
  opts: AlgoliaQueryOptions,
): Promise<unknown[] | null> {
  const text = await fetchPostTextWithFlareFallback(
    `https://${config.appId}-dsn.algolia.net/1/indexes/${encodeURIComponent(index)}/query`,
    JSON.stringify(params),
    {
      headers: {
        "content-type": "application/json",
        "x-algolia-application-id": config.appId,
        "x-algolia-api-key": config.apiKey,
      },
      minIntervalMs: opts.minIntervalMs,
      timeout: opts.timeout ?? 12_000,
      flareMaxTimeoutMs: 20_000,
      signal: opts.signal,
    },
  );
  return parseHits(text);
}

/** Evidence durable d'un provider (`defineSearchEvidence`) pour une recherche. */
export type AlgoliaSearchEvidence<T> = {
  /** Clé de l'evidence (URL synthétique propre au provider). */
  key: string;
  read: (key: string) => Promise<T[] | null>;
  promote: (
    key: string,
    hits: T[],
    options?: SearchEvidencePromoteOptions,
  ) => Promise<void>;
};

export type AlgoliaSearch<T> = AlgoliaQueryOptions & {
  /** Index à interroger, choisi dans la config publiée par le site. */
  pickIndex: (config: AlgoliaClientConfig) => string | undefined;
  /** Corps de la requête (`query`, `hitsPerPage`, filtres…). */
  params: Record<string, unknown>;
  /** Hits typés et utiles au provider (les autres sont écartés). */
  select: (hits: unknown[]) => T[];
  evidence?: AlgoliaSearchEvidence<T>;
};

/**
 * Hits d'une requête (lecture seule) sur l'index choisi dans la config du
 * site. Evidence fraîche d'abord ; sinon POST, et une réponse refusée ou
 * illisible relit la config une fois (la clé a pu être renouvelée). Les hits
 * obtenus en ligne sont promus dans l'evidence.
 */
export async function searchAlgoliaIndex<T>(
  source: AlgoliaConfigSource,
  search: AlgoliaSearch<T>,
): Promise<T[]> {
  const { evidence } = search;
  if (evidence) {
    const stored = await evidence.read(evidence.key);
    if (stored) return stored;
  }

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const config = await source.get(search);
    const index = config && search.pickIndex(config);
    if (!config || !index) return [];
    const raw = await queryIndex(config, index, search.params, search);
    if (raw) {
      const hits = search.select(raw);
      // Réponse de l'index Algolia : une liste vide est une vraie réponse.
      if (evidence) {
        await evidence.promote(evidence.key, hits, { answeredEmpty: true });
      }
      return hits;
    }
    source.invalidate();
  }
  algoliaLog.warn(`recherche refusée ou illisible`);
  return [];
}
