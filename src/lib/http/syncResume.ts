/**
 * Reprise d'une Sync coupée par un hôte — portée par la couche réseau.
 *
 * Quand le circuit d'un hôte s'ouvre (ou refuse une requête) pendant une Sync,
 * la couche HTTP le note ici, avec le temps qu'il reste avant réouverture. Le
 * worker relit la note à la fin du job et remet la Sync dans la file pour
 * cette heure-là (`core/collect/jobs/syncResume.ts`). Aucun provider n'a rien
 * à appeler : tout ce qui passe par `@/lib/http` en profite.
 *
 * Une étape peut se déclarer (`withSyncStep`) : la reprise ne rejoue alors que
 * les étapes dont un hôte a été coupé, au lieu de la Sync entière.
 * Hors d'une Sync (script, route API, test), rien n'est noté.
 */
import { AsyncLocalStorage } from "node:async_hooks";

export type SyncResumeRequest = {
  /** Délai avant que l'hôte coupé ne laisse repasser (cooldown du circuit). */
  afterMs: number;
  /** Étapes à rejouer ; absent = la Sync entière. */
  only?: readonly string[];
  /** Ligne lisible pour le journal admin. */
  reason: string;
};

export type SyncResume = {
  afterMs: number;
  only?: string[];
  reasons: string[];
};

type Scope = {
  /** Un hôte coupé n'est noté qu'une fois par étape (plus long délai gardé). */
  cuts: Map<string, SyncResumeRequest>;
};

const scopeStorage = new AsyncLocalStorage<Scope>();
const stepStorage = new AsyncLocalStorage<string>();

/**
 * Exécute une Sync en recueillant les reprises demandées pendant qu'elle tourne.
 *
 * @param onFailure Reçoit les hôtes coupés quand `fn` échoue : l'erreur
 *   remonte telle quelle, et la note serait perdue avec elle.
 */
export async function runWithSyncResumeScope<T>(
  fn: () => Promise<T>,
  onFailure?: (resume: SyncResume | null) => void,
): Promise<{ result: T; resume: SyncResume | null }> {
  const scope: Scope = { cuts: new Map() };
  const noted = () => mergeRequests([...scope.cuts.values()]);
  try {
    const result = await scopeStorage.run(scope, fn);
    return { result, resume: noted() };
  } catch (error) {
    onFailure?.(noted());
    throw error;
  }
}

/** Marque l'étape en cours, pour que la reprise ne rejoue qu'elle. */
export function withSyncStep<T>(
  step: string,
  fn: () => Promise<T>,
): Promise<T> {
  return stepStorage.run(step, fn);
}

/** Une Sync tourne-t-elle autour de cet appel ? (pour le libellé des journaux) */
export function syncResumeActive(): boolean {
  return scopeStorage.getStore() != null;
}

/**
 * La couche réseau signale un hôte coupé (circuit ouvert pour `afterMs`).
 * Appelé par `httpClient` et `scrapeFetch`, jamais par un provider.
 */
export function noteHostCut(host: string, afterMs: number): void {
  const scope = scopeStorage.getStore();
  if (!scope) return;
  const step = stepStorage.getStore();
  const id = `${step ?? "*"}::${host}`;
  const previous = scope.cuts.get(id);
  if (previous && previous.afterMs >= afterMs) return;
  scope.cuts.set(id, {
    afterMs: Math.max(0, afterMs),
    ...(step ? { only: [step] } : {}),
    reason: `${host} coupé${step ? ` (${step})` : ""}`,
  });
}

function mergeRequests(
  requests: readonly SyncResumeRequest[],
): SyncResume | null {
  if (requests.length === 0) return null;
  const afterMs = Math.max(0, ...requests.map((r) => r.afterMs));
  const whole = requests.some((r) => !r.only?.length);
  const only = whole
    ? undefined
    : [...new Set(requests.flatMap((r) => [...(r.only ?? [])]))];
  return {
    afterMs,
    ...(only ? { only } : {}),
    reasons: requests.map((r) => r.reason),
  };
}
