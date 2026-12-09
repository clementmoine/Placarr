/**
 * Limiteur sortant par host (intervalle minimum entre requêtes).
 *
 * Un host qui reçoit une rafale finit par répondre 403/429 — dbscards et le
 * CloudFront de Pokémon l'ont tous deux fait payer à une passe parallèle.
 * Chaque requête sortante prend donc un créneau : deux appels vers le même
 * `new URL(url).host` commencent à au moins `minIntervalMs` d'écart. Les hosts
 * différents restent indépendants — le limiteur ne sérialise que ce qui vise
 * la même cible.
 *
 * Mono-processus par construction : Placarr tourne dans un seul conteneur, un
 * état en mémoire est toute l'histoire — pas de Redis, pas de dépendance.
 *
 * Une source qui déclare un intervalle (`minRequestIntervalMs`) fait tourner
 * ses recherches dans {@link runWithRequestPacing} : chacune de ses requêtes
 * prend alors un créneau au moins aussi espacé, même quand plusieurs de ses
 * recherches se chevauchent (ADR-037).
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { abortableDelay } from "./abort";

/** Deux profils : l'API tolère la cadence, le scraping non. */
export const HOST_LIMITER_PROFILES = {
  /**
   * Appels API rapides. La dédup en vol et le cache TTL font déjà le gros du
   * travail ; ici on ne casse que les rafales les plus dures.
   */
  api: 120,
  /** Scraping : la cadence qu'un WAF laisse passer sans dresser le sourcil. */
  scrape: 1_000,
} as const;

export type HostLimiterProfile = keyof typeof HOST_LIMITER_PROFILES;

const requestPacing = new AsyncLocalStorage<number>();

/**
 * Exécute `fn` avec un intervalle plancher entre deux requêtes vers un même
 * host : celui qu'une source déclare pour elle-même.
 */
export function runWithRequestPacing<T>(
  minIntervalMs: number,
  fn: () => Promise<T>,
): Promise<T> {
  if (!(minIntervalMs > 0)) return fn();
  return requestPacing.run(minIntervalMs, fn);
}

export type HostSlotOptions = {
  profile?: HostLimiterProfile;
  /** Surcharge par appel. `0` court-circuite le limiteur (tests, urgences). */
  minIntervalMs?: number;
  signal?: AbortSignal;
};

type HostState = {
  /** Timestamp du prochain créneau disponible. */
  nextAt: number;
  /** Chaîne de sérialisation des créneaux de ce host. */
  tail: Promise<void>;
};

const hosts = new Map<string, HostState>();

/** Borne la map : un worker long ne doit pas la faire gonfler sans limite. */
const MAX_TRACKED_HOSTS = 500;

export function hostKeyOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function hostWaitAbortError(): Error {
  return new DOMException("Host limiter wait aborted", "AbortError");
}

/** Évince les hosts au repos quand la map est pleine. */
function evictIdleHosts(now: number): void {
  for (const [host, state] of hosts) {
    if (hosts.size <= MAX_TRACKED_HOSTS) break;
    if (state.nextAt <= now) hosts.delete(host);
  }
}

/**
 * Attend le prochain créneau de ce host. Les créneaux se chaînent par host :
 * chaque appel repart de la fin d'attente du précédent, donc la cadence tient
 * quelle que soit la concurrence. Un appel annulé libère son créneau sans
 * casser la chaîne des suivants.
 */
export async function waitForHostSlot(
  url: string,
  options: HostSlotOptions = {},
): Promise<void> {
  const minIntervalMs =
    options.minIntervalMs ??
    Math.max(
      HOST_LIMITER_PROFILES[options.profile ?? "api"],
      requestPacing.getStore() ?? 0,
    );
  if (minIntervalMs <= 0 || limiterOffForTests) return;

  const host = hostKeyOf(url);
  const existing = hosts.get(host);
  const state: HostState = existing ?? { nextAt: 0, tail: Promise.resolve() };
  if (!existing) {
    if (hosts.size >= MAX_TRACKED_HOSTS) evictIdleHosts(Date.now());
    hosts.set(host, state);
  }

  // Le préfixe synchrone garantit que l'appel suivant voit cette queue à jour.
  const current = state.tail.then(async () => {
    const wait = state.nextAt - Date.now();
    if (wait > 0)
      await abortableDelay(wait, options.signal, hostWaitAbortError);
    if (options.signal?.aborted) throw hostWaitAbortError();
    // Créneau pris maintenant : le prochain s'ouvre dans `minIntervalMs`.
    state.nextAt = Date.now() + minIntervalMs;
  });
  state.tail = current.then(noop, noop);
  await current;
}

const noop = () => {};

export function resetHostLimiterForTests(): void {
  hosts.clear();
}

/**
 * Tests : le réseau y est simulé, l'espacement par host n'y protège rien et
 * coûtait une seconde par requête de scraping. `tests/helpers/setup.ts` le
 * coupe ; un test qui vérifie la cadence le rallume (`true`).
 */
let limiterOffForTests = false;

export function setHostLimiterEnabledForTests(enabled: boolean): void {
  limiterOffForTests = !enabled;
}
