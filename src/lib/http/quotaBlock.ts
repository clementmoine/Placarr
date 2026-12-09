/**
 * Blocage de quota d'une API, partagé entre processus. Next, le worker
 * interactif et le worker catalogue appellent les mêmes API : quand l'un
 * apprend que le quota est épuisé, les autres doivent s'arrêter aussi, et un
 * redémarrage ne doit pas repartir « innocent ». L'échéance vit en mémoire et
 * sur disque, au même endroit que les circuits HTTP (`circuitPersistence`).
 */
import {
  clearCircuitPersistedState,
  readCircuitPersistedState,
  writeCircuitPersistedState,
} from "@/lib/http/circuitPersistence";

/** Relecture disque au plus toutes les… (un autre processus a pu bloquer). */
const DISK_RECHECK_MS = 30_000;

export type QuotaBlock = {
  /** Bloque les appels pendant `cooldownMs`, pour tous les processus. */
  mark(cooldownMs: number, reason: string): void;
  isBlocked(): boolean;
  resetForTests(): void;
};

export function createQuotaBlock(apiId: string): QuotaBlock {
  const key = `quota-${apiId}`;
  let blockedUntil = 0;
  let lastDiskCheckAt = 0;

  function refreshFromDisk(now: number): void {
    if (now - lastDiskCheckAt < DISK_RECHECK_MS) return;
    lastDiskCheckAt = now;
    const persisted = readCircuitPersistedState(key);
    const until = persisted ? Date.parse(persisted.until) : Number.NaN;
    if (Number.isFinite(until)) blockedUntil = Math.max(blockedUntil, until);
  }

  return {
    mark(cooldownMs, reason) {
      const until = Date.now() + cooldownMs;
      blockedUntil = Math.max(blockedUntil, until);
      try {
        writeCircuitPersistedState(key, {
          until: new Date(blockedUntil),
          reason,
          openings: 1,
        });
      } catch {
        // Disque indisponible : le blocage reste valable pour ce processus.
      }
    },
    isBlocked() {
      const now = Date.now();
      if (now < blockedUntil) return true;
      refreshFromDisk(now);
      return now < blockedUntil;
    },
    resetForTests() {
      blockedUntil = 0;
      lastDiskCheckAt = 0;
      try {
        clearCircuitPersistedState(key);
      } catch {
        // Rien à effacer.
      }
    },
  };
}
