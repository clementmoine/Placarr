/**
 * Cache en mémoire borné et à durée de vie : le seul à utiliser pour garder
 * des réponses (recherches, pages HTML, vérifications) dans un processus qui
 * tourne des jours. Taille maximale (les plus anciennes sortent d'abord) et
 * durée de vie par entrée, sur `lru-cache`.
 *
 * L'horloge est `Date.now()` : les tests qui avancent l'heure avec
 * `vi.useFakeTimers()` voient les entrées expirer.
 */
import { LRUCache } from "lru-cache";

export type TtlCache<V> = {
  /** Valeur encore valide, `undefined` sinon (une valeur `null` est gardée). */
  get(key: string): V | undefined;
  set(key: string, value: V, ttlMs?: number): void;
  has(key: string): boolean;
  delete(key: string): void;
  clear(): void;
  readonly size: number;
};

export function createTtlCache<V>(options: {
  ttlMs: number;
  max: number;
}): TtlCache<V> {
  // lru-cache refuse `null` / `undefined` : chaque valeur est emballée.
  const lru = new LRUCache<string, { value: V }>({
    max: options.max,
    ttl: options.ttlMs,
    // Pas d'heure mémorisée : lru-cache la tient par un minuteur, qui reste
    // figé quand un test repasse des faux minuteurs aux vrais.
    ttlResolution: 0,
    perf: { now: () => Date.now() },
  });
  return {
    get: (key) => lru.get(key)?.value,
    set: (key, value, ttlMs) => {
      lru.set(key, { value }, ttlMs ? { ttl: ttlMs } : undefined);
    },
    has: (key) => lru.has(key),
    delete: (key) => {
      lru.delete(key);
    },
    clear: () => lru.clear(),
    get size() {
      return lru.size;
    },
  };
}
