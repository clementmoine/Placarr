/**
 * Registre des copies Wayback : une ligne par adresse, avec la date et le lien
 * de la copie, ou le motif du refus. Fichier à part (`data/wayback/`), refait
 * depuis Archive.org s'il disparaît : une adresse déjà archivée est reconnue
 * sans nouvelle capture.
 */
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { waybackPublicCitationUrl } from "@/core/enrich/citations/publicCitationUrl";
import { packDataDir } from "@/lib/packPaths";
import { openSqliteReadOnly } from "@/providers/shared/sqliteIndexHandle";

import type { ArchiveKind, ArchiveTarget, KnownCopy } from "./archivePolicy";

/**
 * `pending` à envoyer · `sent` capture en cours · `saved` capture annoncée,
 * à relire · `archived` copie relue · `refused` motif dans `reason`.
 */
export type ArchiveStatus =
  "pending" | "sent" | "saved" | "archived" | "refused";

export type ArchiveRow = {
  url: string;
  host: string;
  kind: ArchiveKind;
  status: ArchiveStatus;
  jobId: string | null;
  timestamp: string | null;
  copyUrl: string | null;
  reason: string | null;
  attempts: number;
};

export type ArchiveSummary = {
  counts: Record<ArchiveStatus, number>;
  lastArchivedAt: string | null;
  refusals: { host: string; reason: string; count: number }[];
};

export type ArchiveStore = ReturnType<typeof createArchiveStore>;

const DAY_MS = 86_400_000;
/** Archive.org oublie l'état d'une capture après environ une heure. */
const SENT_EXPIRES_MS = 50 * 60_000;
/** Attente avant de réessayer, selon le nombre d'essais déjà faits. */
const RETRY_DELAYS_MS = [60 * 60_000, DAY_MS] as const;
/**
 * Une copie annoncée n'est parfois publiée que des heures plus tard (relevé le
 * 30 décembre 2026 : absente après une heure, servie le soir même).
 */
const REREAD_DELAYS_MS = [
  5 * 60_000,
  60 * 60_000,
  6 * 60 * 60_000,
  DAY_MS,
  3 * DAY_MS,
] as const;
export const NOT_YET_READABLE = "copie pas encore lisible";
const NEVER_PUBLISHED = "copie jamais publiée par Archive.org";
/** Tant de refus du site sans une seule copie : on n'insiste pas. */
const HOST_REFUSALS_LIMIT = 5;
const HOST_REFUSAL_MEMORY_MS = 30 * DAY_MS;
const HOST_REFUSAL_REASONS = [
  "error:blocked",
  "error:no-access",
  // Hors documentation : « The target server blocks access » (HTTP 403).
  "error:no-request",
] as const;

const COLUMNS = `url, host, kind, status, job_id AS jobId, timestamp,
  copy_url AS copyUrl, reason, attempts`;

export function archiveStorePath(): string {
  return path.join(packDataDir("wayback"), "archive.sqlite");
}

function createTables(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS copies (
      url TEXT PRIMARY KEY,
      host TEXT NOT NULL,
      kind TEXT NOT NULL,
      priority INTEGER NOT NULL,
      status TEXT NOT NULL,
      job_id TEXT,
      timestamp TEXT,
      copy_url TEXT,
      reason TEXT,
      attempts INTEGER NOT NULL DEFAULT 0,
      next_at INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS copies_queue ON copies (status, priority, next_at);
    CREATE INDEX IF NOT EXISTS copies_host ON copies (host, status);
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
}

export function createArchiveStore(
  db: DatabaseSync,
  now: () => number = Date.now,
) {
  createTables(db);
  // Refus prononcés trop tôt, avant les délais ci-dessus : à redemander.
  // Archive.org rend la copie existante si elle a paru entre-temps.
  db.prepare(
    `UPDATE copies SET status = 'pending', attempts = 0, next_at = updated_at + ?
     WHERE status = 'refused' AND reason = ?`,
  ).run(DAY_MS, NOT_YET_READABLE);
  const addTarget = db.prepare(`
    INSERT INTO copies (url, host, kind, priority, status, updated_at)
    VALUES (?, ?, ?, ?, 'pending', ?) ON CONFLICT (url) DO NOTHING`);
  const addKnown = db.prepare(`
    INSERT INTO copies (url, host, kind, priority, status, timestamp, copy_url, updated_at)
    VALUES (?, ?, ?, ?, 'archived', ?, ?, ?)
    ON CONFLICT (url) DO UPDATE SET status = 'archived', reason = NULL,
      timestamp = excluded.timestamp, copy_url = excluded.copy_url,
      updated_at = excluded.updated_at
    WHERE copies.status IN ('pending', 'refused')`);
  const set = db.prepare(`
    UPDATE copies SET status = ?, job_id = ?, timestamp = ?, copy_url = ?,
      reason = ?, attempts = ?, next_at = ?, updated_at = ? WHERE url = ?`);

  function update(
    row: ArchiveRow,
    patch: Partial<ArchiveRow>,
    nextAt = 0,
  ): void {
    const next = { ...row, ...patch };
    set.run(
      next.status,
      next.jobId,
      next.timestamp,
      next.copyUrl,
      next.reason,
      next.attempts,
      nextAt,
      now(),
      row.url,
    );
  }

  function refusingHosts(): string[] {
    const marks = HOST_REFUSAL_REASONS.map(() => "?").join(", ");
    return db
      .prepare(
        `SELECT host FROM copies
         WHERE status = 'refused' AND reason IN (${marks}) AND updated_at > ?
           AND host NOT IN (SELECT host FROM copies WHERE status = 'archived')
         GROUP BY host HAVING COUNT(*) >= ?`,
      )
      .all(
        ...HOST_REFUSAL_REASONS,
        now() - HOST_REFUSAL_MEMORY_MS,
        HOST_REFUSALS_LIMIT,
      )
      .map((row) => String((row as { host: string }).host));
  }

  /** Condition « le site accepte le robot » et ses valeurs. */
  function acceptingHosts(): { sql: string; hosts: string[] } {
    const hosts = refusingHosts();
    return {
      sql: hosts.length
        ? `AND host NOT IN (${hosts.map(() => "?").join(", ")})`
        : "",
      hosts,
    };
  }

  return {
    /** Ajoute les adresses inconnues ; rend le nombre d'ajouts. */
    addTargets(targets: Iterable<ArchiveTarget>): number {
      let added = 0;
      db.exec("BEGIN");
      try {
        for (const t of targets) {
          added += Number(
            addTarget.run(t.url, t.host, t.kind, t.priority, now()).changes,
          );
        }
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      return added;
    },
    addKnownCopies(copies: Iterable<KnownCopy>): void {
      for (const c of copies) {
        addKnown.run(
          c.url,
          c.host,
          c.kind,
          c.priority,
          c.timestamp,
          waybackPublicCitationUrl(c.timestamp, c.url),
          now(),
        );
      }
    },
    /** Prochaine adresse à envoyer, sites qui refusent le robot exclus. */
    next(): ArchiveRow | null {
      const { sql, hosts } = acceptingHosts();
      const row = db
        .prepare(
          `SELECT ${COLUMNS} FROM copies
           WHERE status = 'pending' AND next_at <= ? ${sql}
           ORDER BY priority, next_at LIMIT 1`,
        )
        .get(now(), ...hosts);
      return (row as ArchiveRow | undefined) ?? null;
    },
    /** Captures en cours, celles qu'Archive.org a oubliées remises en file. */
    inFlight(): ArchiveRow[] {
      db.prepare(
        `UPDATE copies SET status = 'pending', job_id = NULL
         WHERE status = 'sent' AND updated_at < ?`,
      ).run(now() - SENT_EXPIRES_MS);
      return db
        .prepare(`SELECT ${COLUMNS} FROM copies WHERE status = 'sent'`)
        .all() as unknown as ArchiveRow[];
    },
    /** Copies annoncées dont la relecture est due. */
    toReread(limit = 5): ArchiveRow[] {
      return db
        .prepare(
          `SELECT ${COLUMNS} FROM copies
           WHERE status = 'saved' AND next_at <= ? LIMIT ?`,
        )
        .all(now(), limit) as unknown as ArchiveRow[];
    },
    markSent(row: ArchiveRow, jobId: string): void {
      update(row, { status: "sent", jobId, reason: null });
    },
    /** Quota atteint pendant la capture : à refaire, sans compter d'essai. */
    requeue(row: ArchiveRow): void {
      update(row, { status: "pending", jobId: null });
    },
    markSaved(row: ArchiveRow, timestamp: string, originalUrl: string): void {
      update(row, {
        status: "saved",
        jobId: null,
        timestamp,
        copyUrl: waybackPublicCitationUrl(timestamp, originalUrl),
        attempts: 0,
      });
    },
    markArchived(row: ArchiveRow): void {
      update(row, { status: "archived", reason: null, attempts: 0 });
    },
    markRefused(row: ArchiveRow, reason: string): void {
      update(row, {
        status: "refused",
        jobId: null,
        timestamp: null,
        copyUrl: null,
        reason,
      });
    },
    /** Échec passager : réessayé plus tard, refusé au bout des délais. */
    markFailed(row: ArchiveRow, reason: string): void {
      const attempts = row.attempts + 1;
      const rereading = row.status === "saved";
      const delays = rereading ? REREAD_DELAYS_MS : RETRY_DELAYS_MS;
      if (attempts > delays.length) {
        this.markRefused(
          row,
          reason === NOT_YET_READABLE ? NEVER_PUBLISHED : reason,
        );
        return;
      }
      update(
        row,
        {
          status: rereading ? "saved" : "pending",
          jobId: null,
          reason,
          attempts,
        },
        now() + delays[attempts - 1]!,
      );
    },
    /** Attente avant le prochain travail, ou `null` s'il n'en reste pas. */
    msUntilNextWork(): number | null {
      const { sql, hosts } = acceptingHosts();
      const row = db
        .prepare(
          `SELECT MIN(next_at) AS at FROM copies
           WHERE status = 'saved' OR (status = 'pending' ${sql})`,
        )
        .get(...hosts) as { at: number | null };
      return row.at == null ? null : Math.max(0, row.at - now());
    },
    find(url: string): ArchiveRow | null {
      const row = db
        .prepare(`SELECT ${COLUMNS} FROM copies WHERE url = ?`)
        .get(url);
      return (row as ArchiveRow | undefined) ?? null;
    },
    harvestedAt(): number {
      const row = db
        .prepare("SELECT value FROM meta WHERE key = 'harvested_at'")
        .get() as { value: string } | undefined;
      return Number(row?.value ?? 0);
    },
    markHarvested(): void {
      db.prepare(
        `INSERT INTO meta (key, value) VALUES ('harvested_at', ?)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
      ).run(String(now()));
    },
    close(): void {
      db.close();
    },
  };
}

export function openArchiveStore(file = archiveStorePath()): ArchiveStore {
  mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file, { timeout: 5_000 });
  db.exec("PRAGMA journal_mode = WAL");
  return createArchiveStore(db);
}

function readRegister<T>(
  read: (db: DatabaseSync) => T,
  file: string,
): T | null {
  if (!existsSync(file)) return null;
  const db = openSqliteReadOnly(file);
  try {
    return read(db);
  } finally {
    db.close();
  }
}

/** Date et lien de la copie relue d'une adresse, ou `null`. */
export function readArchivedCopy(
  url: string,
  file = archiveStorePath(),
): { timestamp: string; copyUrl: string } | null {
  return readRegister((db) => {
    const row = db
      .prepare(
        `SELECT timestamp, copy_url AS copyUrl FROM copies
         WHERE url = ? AND status = 'archived'`,
      )
      .get(url) as { timestamp: string; copyUrl: string } | undefined;
    return row ?? null;
  }, file);
}

/** État pour l'admin : comptes par état et principaux motifs de refus. */
export function readArchiveSummary(
  file = archiveStorePath(),
): ArchiveSummary | null {
  return readRegister((db) => {
    const counts: Record<ArchiveStatus, number> = {
      pending: 0,
      sent: 0,
      saved: 0,
      archived: 0,
      refused: 0,
    };
    for (const row of db
      .prepare("SELECT status, COUNT(*) AS n FROM copies GROUP BY status")
      .all() as { status: ArchiveStatus; n: number }[]) {
      counts[row.status] = row.n;
    }
    const last = db
      .prepare(
        "SELECT MAX(updated_at) AS at FROM copies WHERE status = 'archived'",
      )
      .get() as { at: number | null };
    const refusals = db
      .prepare(
        `SELECT host, COALESCE(reason, '') AS reason, COUNT(*) AS count
         FROM copies WHERE status = 'refused'
         GROUP BY host, reason ORDER BY count DESC, host LIMIT 20`,
      )
      .all() as ArchiveSummary["refusals"];
    return {
      counts,
      lastArchivedAt: last.at ? new Date(last.at).toISOString() : null,
      refusals: refusals.map((row) => ({ ...row })),
    };
  }, file);
}
