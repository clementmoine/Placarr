/**
 * Index des liens entre cartes d'un pack — `data/<pack>/relations.sqlite`
 * (ADR-060). Écrit d'un bloc par la Sync, lu en lecture seule par le core.
 */
import type { DatabaseSync } from "node:sqlite";

import { compareNumberedPrints } from "@/core/identify/localeNumbering";
import { packRelationsDb } from "@/lib/packPaths";
import {
  createSqliteIndexHandle,
  type SqliteIndexHandle,
} from "@/providers/shared/sqliteIndexHandle";
import {
  CARD_GROUP,
  CHARACTER_GROUP,
  type CardRelations,
  type LocalizedText,
  type RelationProof,
  type RelationRef,
} from "@/types/cardRelations";

import { rebuildPrintCatalogueSqlite } from "./rebuildPrintCatalogueSqlite";

const SCHEMA_VERSION = "2";

const SCHEMA = `
  CREATE TABLE index_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  -- L'identifiant suit l'ordre du catalogue : trier un tirage, c'est trier un
  -- entier. Un terrain de base en compte plus de mille.
  CREATE TABLE prints (
    id INTEGER PRIMARY KEY,
    print_key TEXT NOT NULL UNIQUE,
    card_key TEXT
  );
  CREATE TABLE proofs (
    id INTEGER PRIMARY KEY,
    provider TEXT NOT NULL,
    basis TEXT NOT NULL,
    observed_at TEXT NOT NULL,
    confidence REAL NOT NULL,
    url TEXT NOT NULL
  );
  CREATE TABLE groups (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL,
    key TEXT NOT NULL,
    label_json TEXT NOT NULL,
    proof_id INTEGER NOT NULL,
    size INTEGER NOT NULL
  );
  CREATE INDEX idx_groups_ref ON groups(kind, key);
  CREATE TABLE group_prints (
    group_id INTEGER NOT NULL,
    print_id INTEGER NOT NULL,
    PRIMARY KEY (group_id, print_id)
  ) WITHOUT ROWID;
  CREATE TABLE kinds (
    role TEXT NOT NULL,
    kind TEXT NOT NULL,
    position INTEGER NOT NULL,
    label_json TEXT NOT NULL,
    reverse_json TEXT,
    PRIMARY KEY (role, kind)
  );
  CREATE TABLE links (
    from_kind TEXT NOT NULL,
    from_key TEXT NOT NULL,
    to_kind TEXT NOT NULL,
    to_key TEXT NOT NULL,
    kind TEXT NOT NULL,
    proof_id INTEGER NOT NULL
  );
  CREATE INDEX idx_links_from ON links(from_kind, from_key);
  CREATE INDEX idx_links_to ON links(to_kind, to_key);
  CREATE TABLE decks (
    key TEXT PRIMARY KEY,
    name_json TEXT NOT NULL,
    url TEXT NOT NULL,
    format_json TEXT,
    published_at TEXT,
    proof_id INTEGER NOT NULL
  );
  CREATE TABLE deck_cards (
    deck_key TEXT NOT NULL,
    card_key TEXT NOT NULL,
    quantity INTEGER,
    PRIMARY KEY (deck_key, card_key)
  ) WITHOUT ROWID;
  CREATE INDEX idx_deck_cards_card ON deck_cards(card_key);
`;

/** Posé après l'écriture : le tenir à jour ligne à ligne double le temps. */
const LATE_INDEX =
  "CREATE INDEX idx_group_prints_print ON group_prints(print_id)";

export type RelationsCounts = {
  prints: number;
  /** Nombre de groupes distincts (`kind` + `key`) par sorte. */
  groups: Record<string, number>;
  links: Record<string, number>;
  decks: number;
};

const refId = (ref: RelationRef) => `${ref.kind}\u0000${ref.key}`;

/**
 * Ce qui rend un index faux sans se voir : une preuve qu'on ne peut pas
 * ouvrir, une facette ou un lien sans nom, un lien vers un groupe absent.
 */
export function assertCardRelations(relations: CardRelations): void {
  const checkProof = (proof: RelationProof, what: string) => {
    if (!/^https?:\/\/[^/]+\/.+/.test(proof.url)) {
      throw new Error(`${what} : preuve sans lien ouvrable (${proof.url})`);
    }
    if (!(proof.confidence > 0 && proof.confidence <= 1)) {
      throw new Error(`${what} : confiance hors de ]0, 1]`);
    }
    if (!proof.provider || Number.isNaN(Date.parse(proof.observedAt))) {
      throw new Error(`${what} : provider ou date de relevé manquant`);
    }
  };
  const facets = new Set(relations.facets?.map((facet) => facet.kind));
  const linkKinds = new Set(relations.linkKinds?.map((entry) => entry.kind));
  const refs = new Set<string>();
  for (const group of relations.groups) {
    const what = `groupe ${group.kind}:${group.key}`;
    if (
      group.kind !== CARD_GROUP &&
      group.kind !== CHARACTER_GROUP &&
      !facets.has(group.kind)
    ) {
      throw new Error(`${what} : facette « ${group.kind} » non déclarée`);
    }
    if (!Object.values(group.label).some((text) => text.trim())) {
      throw new Error(`${what} : libellé vide`);
    }
    checkProof(group.proof, what);
    if (group.prints.length) refs.add(refId(group));
  }
  for (const link of relations.links ?? []) {
    const what = `lien ${link.from.key} → ${link.to.key}`;
    if (!linkKinds.has(link.kind)) {
      throw new Error(`${what} : sorte « ${link.kind} » non déclarée`);
    }
    for (const end of [link.from, link.to]) {
      if (!refs.has(refId(end))) {
        throw new Error(`${what} : groupe ${end.kind}:${end.key} absent`);
      }
    }
    checkProof(link.proof, what);
  }
  for (const deck of relations.decks ?? []) {
    checkProof(deck.proof, `deck ${deck.key}`);
    for (const { card } of deck.cards) {
      if (!refs.has(refId({ kind: CARD_GROUP, key: card }))) {
        throw new Error(`deck ${deck.key} : carte ${card} absente`);
      }
    }
  }
}

/** Remplace l'index du pack. Refuse d'écraser un index plein par un vide. */
export function writeCardRelations(
  pack: string,
  declared: readonly CardRelations[],
): RelationsCounts {
  for (const relations of declared) assertCardRelations(relations);

  /*
    La carte d'un tirage : un seul groupe, l'appartenance attestée d'abord.
    Sert à compter des cartes et non des tirages dans les rangées.
  */
  const cardOf = new Map<string, { key: string; attested: boolean }>();
  const counts: RelationsCounts = {
    prints: 0,
    groups: {},
    links: {},
    decks: 0,
  };
  const seenGroups = new Set<string>();
  const allPrints = new Set<string>();
  for (const { groups } of declared) {
    for (const group of groups) {
      if (!group.prints.length) continue;
      if (!seenGroups.has(refId(group))) {
        seenGroups.add(refId(group));
        counts.groups[group.kind] = (counts.groups[group.kind] ?? 0) + 1;
      }
      const attested = group.proof.basis === "source";
      for (const print of group.prints) {
        allPrints.add(print);
        if (group.kind !== CARD_GROUP) continue;
        const known = cardOf.get(print);
        if (!known || (attested && !known.attested)) {
          cardOf.set(print, { key: group.key, attested });
        }
      }
    }
  }
  counts.prints = allPrints.size;

  rebuildPrintCatalogueSqlite({
    dbPath: packRelationsDb(pack),
    label: `${pack} relations`,
    printCount: allPrints.size,
    createSchema: (db) => db.exec(SCHEMA),
    write: (db) => {
      db.prepare("INSERT INTO index_meta VALUES ('schema_version', ?)").run(
        SCHEMA_VERSION,
      );
      const insertPrint = db.prepare("INSERT INTO prints VALUES (?, ?, ?)");
      const printIds = new Map<string, number>();
      for (const print of [...allPrints].sort(compareNumberedPrints)) {
        printIds.set(print, printIds.size + 1);
        insertPrint.run(printIds.size, print, cardOf.get(print)?.key ?? null);
      }

      const proofIds = new Map<string, number>();
      const insertProof = db.prepare(
        "INSERT INTO proofs VALUES (?, ?, ?, ?, ?, ?)",
      );
      const proofId = (proof: RelationProof): number => {
        const id = JSON.stringify([
          proof.provider,
          proof.basis,
          proof.observedAt,
          proof.confidence,
          proof.url,
        ]);
        const known = proofIds.get(id);
        if (known) return known;
        const next = proofIds.size + 1;
        proofIds.set(id, next);
        insertProof.run(
          next,
          proof.provider,
          proof.basis,
          proof.observedAt,
          proof.confidence,
          proof.url,
        );
        return next;
      };

      const insertKind = db.prepare(
        "INSERT OR IGNORE INTO kinds VALUES (?, ?, ?, ?, ?)",
      );
      const insertGroup = db.prepare(
        "INSERT INTO groups VALUES (?, ?, ?, ?, ?, ?)",
      );
      const insertMember = db.prepare(
        "INSERT OR IGNORE INTO group_prints VALUES (?, ?)",
      );
      const insertLink = db.prepare(
        "INSERT INTO links VALUES (?, ?, ?, ?, ?, ?)",
      );
      const insertDeck = db.prepare(
        "INSERT OR IGNORE INTO decks VALUES (?, ?, ?, ?, ?, ?)",
      );
      const insertDeckCard = db.prepare(
        "INSERT OR IGNORE INTO deck_cards VALUES (?, ?, ?)",
      );
      let groupId = 0;
      for (const relations of declared) {
        relations.facets?.forEach((facet, position) =>
          insertKind.run(
            "facet",
            facet.kind,
            position,
            JSON.stringify(facet.label),
            null,
          ),
        );
        relations.linkKinds?.forEach((entry, position) =>
          insertKind.run(
            "link",
            entry.kind,
            position,
            JSON.stringify(entry.label),
            entry.reverseLabel ? JSON.stringify(entry.reverseLabel) : null,
          ),
        );
        for (const group of relations.groups) {
          if (!group.prints.length) continue;
          groupId += 1;
          insertGroup.run(
            groupId,
            group.kind,
            group.key,
            JSON.stringify(group.label),
            proofId(group.proof),
            group.prints.length,
          );
          for (const print of group.prints) {
            insertMember.run(groupId, printIds.get(print)!);
          }
        }
        for (const link of relations.links ?? []) {
          counts.links[link.kind] = (counts.links[link.kind] ?? 0) + 1;
          insertLink.run(
            link.from.kind,
            link.from.key,
            link.to.kind,
            link.to.key,
            link.kind,
            proofId(link.proof),
          );
        }
        for (const deck of relations.decks ?? []) {
          counts.decks += 1;
          insertDeck.run(
            deck.key,
            JSON.stringify(deck.name),
            deck.url,
            deck.format ? JSON.stringify(deck.format) : null,
            deck.publishedAt ?? null,
            proofId(deck.proof),
          );
          for (const card of deck.cards) {
            insertDeckCard.run(deck.key, card.card, card.quantity);
          }
        }
      }
      db.exec(LATE_INDEX);
    },
  });
  return counts;
}

/* ── Lecture ────────────────────────────────────────────────────────────── */

export type StoredGroup = RelationRef & {
  label: LocalizedText;
  proof: RelationProof;
};
export type StoredMember = {
  /** Tirage déclaré, voir {@link RelationGroup.prints}. */
  printKey: string;
  /** Rang du tirage dans l'ordre du catalogue de ce corpus. */
  position: number;
  /** Carte du tirage ; le tirage lui-même quand aucune carte n'est déclarée. */
  card: string;
  proof: RelationProof;
};
export type StoredLink = {
  kind: string;
  label: LocalizedText;
  /** `null` : lien sans sens. */
  reverseLabel: LocalizedText | null;
  from: RelationRef;
  to: RelationRef;
  proof: RelationProof;
};
export type StoredDeck = {
  key: string;
  name: LocalizedText;
  url: string;
  format: LocalizedText | null;
  publishedAt: string | null;
  quantity: number | null;
  proof: RelationProof;
};

export type RelationsReader = {
  has: (print: string) => boolean;
  cardOf: (printKey: string) => string | null;
  groupsOf: (printKey: string) => StoredGroup[];
  group: (ref: RelationRef) => StoredGroup | null;
  /** Tirages du groupe, ou de tous ces groupes à la fois. */
  members: (...refs: RelationRef[]) => StoredMember[];
  /** Liens qui partent de ce groupe, ou qui y arrivent. */
  links: (ref: RelationRef, end: "from" | "to") => StoredLink[];
  decksWith: (card: string) => StoredDeck[];
  /** Cartes d'un deck, dans l'ordre des clés. */
  deckCards: (deckKey: string) => { card: string; quantity: number | null }[];
  facetKinds: () => { kind: string; label: LocalizedText }[];
};

type ProofRow = {
  provider: string;
  basis: RelationProof["basis"];
  observedAt: string;
  confidence: number;
  url: string;
};
const PROOF_COLUMNS = `f.provider, f.basis, f.observed_at AS observedAt,
  f.confidence, f.url`;

const proofOf = (row: ProofRow): RelationProof => ({
  provider: row.provider,
  basis: row.basis,
  observedAt: row.observedAt,
  confidence: row.confidence,
  url: row.url,
});
const labelOf = (json: string) => JSON.parse(json) as LocalizedText;

export function relationsReader(db: DatabaseSync): RelationsReader {
  return {
    has: (print) =>
      db.prepare("SELECT 1 FROM prints WHERE print_key = ?").get(print) !==
      undefined,
    cardOf: (printKey) => {
      const row = db
        .prepare("SELECT card_key AS card FROM prints WHERE print_key = ?")
        .get(printKey) as { card: string | null } | undefined;
      return row?.card ?? null;
    },
    groupsOf: (printKey) =>
      (
        db
          .prepare(
            `SELECT g.kind, g.key, g.label_json AS label, ${PROOF_COLUMNS}
               FROM prints p
               JOIN group_prints m ON m.print_id = p.id
               JOIN groups g ON g.id = m.group_id
               JOIN proofs f ON f.id = g.proof_id
              WHERE p.print_key = ? ORDER BY g.id`,
          )
          .all(printKey) as (ProofRow & RelationRef & { label: string })[]
      ).map((row) => ({
        kind: row.kind,
        key: row.key,
        label: labelOf(row.label),
        proof: proofOf(row),
      })),
    group: (ref) => {
      const row = db
        .prepare(
          `SELECT g.label_json AS label, ${PROOF_COLUMNS}
             FROM groups g JOIN proofs f ON f.id = g.proof_id
            WHERE g.kind = ? AND g.key = ? ORDER BY g.id LIMIT 1`,
        )
        .get(ref.kind, ref.key) as (ProofRow & { label: string }) | undefined;
      return row
        ? {
            kind: ref.kind,
            key: ref.key,
            label: labelOf(row.label),
            proof: proofOf(row),
          }
        : null;
    },
    members: (...refs) => {
      const groups = refs.map(
        (ref) =>
          db
            .prepare(
              `SELECT g.id, g.size, ${PROOF_COLUMNS}
                 FROM groups g JOIN proofs f ON f.id = g.proof_id
                WHERE g.kind = ? AND g.key = ?`,
            )
            .all(ref.kind, ref.key) as (ProofRow & {
            id: number;
            size: number;
          })[],
      );
      // On parcourt le plus petit groupe et on cherche chacun dans les autres.
      const total = (rows: readonly { size: number }[]) =>
        rows.reduce((sum, row) => sum + row.size, 0);
      const [smallest, ...others] = groups.sort((a, b) => total(a) - total(b));
      if (!smallest) return [];
      const filters = others.map(
        (rows) =>
          `AND EXISTS (SELECT 1 FROM group_prints x WHERE x.print_id = m.print_id
             AND x.group_id IN (${rows.map((row) => row.id).join(",")}))`,
      );
      const read = db.prepare(
        `SELECT p.print_key AS printKey, p.id AS position,
                COALESCE(p.card_key, p.print_key) AS card
           FROM group_prints m JOIN prints p ON p.id = m.print_id
          WHERE m.group_id = ? ${filters.join(" ")}
          ORDER BY m.print_id`,
      );
      return smallest.flatMap((group) => {
        const proof = proofOf(group);
        return (read.all(group.id) as Omit<StoredMember, "proof">[]).map(
          ({ printKey, position, card }) => ({
            printKey,
            position,
            card,
            proof,
          }),
        );
      });
    },
    links: (ref, end) =>
      (
        db
          .prepare(
            `SELECT l.kind, k.label_json AS label, k.reverse_json AS reverse,
                    l.from_kind AS fromKind, l.from_key AS fromKey,
                    l.to_kind AS toKind, l.to_key AS toKey, ${PROOF_COLUMNS}
               FROM links l
               JOIN kinds k ON k.role = 'link' AND k.kind = l.kind
               JOIN proofs f ON f.id = l.proof_id
              WHERE l.${end}_kind = ? AND l.${end}_key = ?
              ORDER BY k.position, l.rowid`,
          )
          .all(ref.kind, ref.key) as (ProofRow & {
          kind: string;
          label: string;
          reverse: string | null;
          fromKind: string;
          fromKey: string;
          toKind: string;
          toKey: string;
        })[]
      ).map((row) => ({
        kind: row.kind,
        label: labelOf(row.label),
        reverseLabel: row.reverse ? labelOf(row.reverse) : null,
        from: { kind: row.fromKind, key: row.fromKey },
        to: { kind: row.toKind, key: row.toKey },
        proof: proofOf(row),
      })),
    decksWith: (card) =>
      (
        db
          .prepare(
            `SELECT d.key, d.name_json AS name, d.url AS deckUrl,
                    d.format_json AS format,
                    d.published_at AS publishedAt, c.quantity, ${PROOF_COLUMNS}
               FROM deck_cards c
               JOIN decks d ON d.key = c.deck_key
               JOIN proofs f ON f.id = d.proof_id
              WHERE c.card_key = ?
              ORDER BY d.published_at DESC, d.rowid DESC`,
          )
          .all(card) as (ProofRow & {
          key: string;
          name: string;
          deckUrl: string;
          format: string | null;
          publishedAt: string | null;
          quantity: number | null;
        })[]
      ).map((row) => ({
        key: row.key,
        name: labelOf(row.name),
        url: row.deckUrl,
        format: row.format ? labelOf(row.format) : null,
        publishedAt: row.publishedAt,
        quantity: row.quantity,
        proof: proofOf(row),
      })),
    deckCards: (deckKey) =>
      db
        .prepare(
          "SELECT card_key AS card, quantity FROM deck_cards WHERE deck_key = ? ORDER BY card_key",
        )
        .all(deckKey) as { card: string; quantity: number | null }[],
    facetKinds: () =>
      (
        db
          .prepare(
            "SELECT kind, label_json AS label FROM kinds WHERE role = 'facet' ORDER BY position",
          )
          .all() as { kind: string; label: string }[]
      ).map((row) => ({ kind: row.kind, label: labelOf(row.label) })),
  };
}

/** Une connexion par pack, rouverte quand la Sync remplace le fichier. */
const handles = new Map<string, SqliteIndexHandle>();

/** `null` tant que la Sync du pack n'a pas construit l'index. */
export function openCardRelations(pack: string): RelationsReader | null {
  let handle = handles.get(pack);
  if (!handle) {
    handle = createSqliteIndexHandle({
      file: () => packRelationsDb(pack),
      label: `${pack} relations`,
      schemaVersion: SCHEMA_VERSION,
      readOnly: true,
      reopen: "mtime",
    });
    handles.set(pack, handle);
  }
  const db = handle.open();
  return db ? relationsReader(db) : null;
}
