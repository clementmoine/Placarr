import { Prisma } from "@/generated/prisma/client";

/** Ce qu'une sorte de job déclare pour être prise à son tour. */
export type ClaimRule = {
  /** Ordre de passage : le plus petit d'abord, puis le plus ancien. */
  rank: number;
  /** Jamais plus de N jobs de cette sorte en cours. */
  maxRunning?: number;
  /** N'est pas prise tant qu'un job dû d'une de ces sortes attend. */
  yieldsTo?: readonly string[];
  /**
   * Tant que moins de N jobs de cette sorte tournent, elle passe devant tout
   * le monde et ne cède à personne : c'est ce qui l'empêche d'être affamée.
   */
  reservedSlots?: number;
};

/** Sortes sans règle (ligne écrite par une version plus récente, par ex.). */
export const DEFAULT_CLAIM_RANK = 1;
const RESERVED_SLOT_RANK = -1;

function runningBelow(
  kind: string,
  limit: number,
  runningStatus: string,
): Prisma.Sql {
  return Prisma.sql`(
    SELECT COUNT(*)::int
    FROM "BackgroundWorkJob" AS running
    WHERE running."status" = ${runningStatus}
      AND running."kind" = ${kind}
  ) < ${limit}::int`;
}

/**
 * Traduit la table des règles en SQL pour la requête de prise, dont la ligne
 * examinée s'appelle `candidate`. Ajouter une sorte ne touche que la table.
 */
export function claimRulesSql(
  rules: Readonly<Record<string, ClaimRule>>,
  status: { pending: string; running: string },
): {
  /** Conditions à ajouter au `WHERE` (chacune commence par `AND`). */
  guards: Prisma.Sql;
  /** Rang de la ligne, à mettre en tête du `ORDER BY`. */
  rank: Prisma.Sql;
} {
  const guards: Prisma.Sql[] = [];
  const reserved: Prisma.Sql[] = [];
  const ranks: Prisma.Sql[] = [];

  for (const [kind, rule] of Object.entries(rules)) {
    if (rule.maxRunning !== undefined) {
      guards.push(Prisma.sql`AND (
        candidate."kind" <> ${kind}
        OR ${runningBelow(kind, rule.maxRunning, status.running)}
      )`);
    }
    const slotFree = rule.reservedSlots
      ? runningBelow(kind, rule.reservedSlots, status.running)
      : null;
    if (rule.yieldsTo?.length) {
      guards.push(Prisma.sql`AND (
        candidate."kind" <> ${kind}
        OR NOT EXISTS (
          SELECT 1
          FROM "BackgroundWorkJob" AS waiting
          WHERE waiting."status" = ${status.pending}
            AND waiting."kind" IN (${Prisma.join([...rule.yieldsTo])})
            AND waiting."runAfter" <= NOW()
        )
        ${slotFree ? Prisma.sql`OR ${slotFree}` : Prisma.empty}
      )`);
    }
    if (slotFree) {
      reserved.push(
        Prisma.sql`WHEN candidate."kind" = ${kind} AND ${slotFree} THEN ${RESERVED_SLOT_RANK}::int`,
      );
    }
    ranks.push(
      Prisma.sql`WHEN candidate."kind" = ${kind} THEN ${rule.rank}::int`,
    );
  }

  const cases = [...reserved, ...ranks];
  return {
    guards: guards.length ? Prisma.join(guards, "\n") : Prisma.empty,
    rank: cases.length
      ? Prisma.sql`CASE ${Prisma.join(cases, "\n")} ELSE ${DEFAULT_CLAIM_RANK}::int END`
      : Prisma.sql`${DEFAULT_CLAIM_RANK}::int`,
  };
}
