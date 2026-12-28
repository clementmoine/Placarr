/**
 * Mémoire des sondes absentes d'une Sync (ADR-057, addendum du 21 décembre).
 *
 * Une sonde (`probe` de `httpGet` / `httpHead`) cherche une ressource qui peut
 * ne pas exister : face candidate, variante d'adresse. Une absence répondue
 * (404, 410, clé absente d'un stockage objet) est retenue avec sa date dans un
 * fichier du pack ; les Syncs suivantes ne la redemandent pas avant
 * {@link PROBE_ABSENCE_TTL_MS}, puis la revérifient. Une sonde qui répond
 * présente sort de la mémoire.
 *
 * Hors d'une Sync (serveur web, scan), rien n'est mémorisé ni sauté. Les packs
 * n'ont rien à écrire : il leur suffit de déclarer leurs sondes.
 */
import { AsyncLocalStorage } from "node:async_hooks";

import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";

/** Une absence est revérifiée après 30 jours : un site ajoute des faces. */
export const PROBE_ABSENCE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

type LedgerFile = { version: 1; absences: Record<string, string> };

type Ledger = {
  absences: Map<string, number>;
  ttlMs: number;
  now: () => number;
  dirty: boolean;
};

const activeLedger = new AsyncLocalStorage<Ledger>();

function loadLedger(file: string, ttlMs: number, now: () => number): Ledger {
  const absences = new Map<string, number>();
  const raw = readJsonFileIfExists<Partial<LedgerFile>>(file)?.absences;
  const at = now();
  for (const [url, iso] of Object.entries(raw ?? {})) {
    const seen = Date.parse(iso);
    // Les absences périmées tombent au chargement : le fichier ne grossit pas.
    if (Number.isFinite(seen) && at - seen <= ttlMs) absences.set(url, seen);
  }
  return {
    absences,
    ttlMs,
    now,
    dirty: absences.size !== Object.keys(raw ?? {}).length,
  };
}

function saveLedger(file: string, ledger: Ledger): void {
  if (!ledger.dirty) return;
  const absences: Record<string, string> = {};
  for (const url of [...ledger.absences.keys()].sort()) {
    absences[url] = new Date(ledger.absences.get(url)!).toISOString();
  }
  writeJsonFile(file, { version: 1, absences } satisfies LedgerFile);
}

/** Cette adresse a été sondée absente récemment, pendant la Sync en cours. */
export function knownProbeAbsence(url: string): boolean {
  const ledger = activeLedger.getStore();
  const seen = ledger?.absences.get(url);
  return seen != null && ledger!.now() - seen <= ledger!.ttlMs;
}

/**
 * Retient l'issue d'une sonde : absente, ou présente (sort de la mémoire).
 * Un fichier servi mais inutilisable (image illisible) compte comme absent :
 * c'est à celui qui le lit de le noter.
 */
export function noteProbeOutcome(url: string, absent: boolean): void {
  const ledger = activeLedger.getStore();
  if (!ledger) return;
  if (absent) {
    ledger.absences.set(url, ledger.now());
    ledger.dirty = true;
  } else if (ledger.absences.delete(url)) {
    ledger.dirty = true;
  }
}

/**
 * Lance `fn` avec la mémoire des sondes absentes de `file`, et l'enregistre
 * après, même si `fn` échoue : ce qu'une Sync interrompue a appris reste
 * vrai. Imbriqué dans une mémoire déjà active, réutilise celle-ci.
 */
export async function runWithProbeAbsences<T>(
  file: string,
  fn: () => Promise<T>,
  opts: { ttlMs?: number; now?: () => number } = {},
): Promise<T> {
  if (activeLedger.getStore()) return fn();
  const ledger = loadLedger(
    file,
    opts.ttlMs ?? PROBE_ABSENCE_TTL_MS,
    opts.now ?? Date.now,
  );
  try {
    return await activeLedger.run(ledger, fn);
  } finally {
    saveLedger(file, ledger);
  }
}
