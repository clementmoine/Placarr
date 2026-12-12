/**
 * Catalogue du 「NARUTO-ナルト- 疾風伝 カードゲーム」 (Bandai, 2007-2009).
 *
 * **Un autre jeu que le Carddass**, pas une extension. Mesuré le 2026-08-20 :
 * maquette différente (sous-titre latin 忍 SHINOBI / 術 JUTSU / 作 SAKUSEN,
 * gemmes rondes au lieu du losange élémentaire), pied « BANDAI 2007 »,
 * référence en 忍伝-N, et une numérotation qui **repart de 1** — `ni0001` et
 * `shi0001` sont tous deux うずまきナルト. Aucun set commun avec le Carddass,
 * dans les deux sens.
 *
 * Il vivait dans le pack `naruto/carddass` faute d'un endroit à lui, ce qui lui
 * faisait hériter du dos Carddass sur ses 313 cartes.
 *
 * **À ne pas confondre** avec le « Naruto Shippuden Collectible Card Game »
 * anglais : celui-là est la suite de la localisation américaine du Carddass, il
 * partage sa numérotation et reste dans l'autre pack. Les deux disent
 * « Shippuden » et n'ont pas une carte en commun.
 *
 * Japonais : 425 titres sur ces familles (maku1–6 + gaku), tous en `ja`.
 *
 * **Ce n'est pas le jeu entier.** Ses produits scellés attestent huit actes ;
 * les listes officielles moissonnées s'arrêtent au 第四幕. La moitié des cartes
 * manque donc encore, et c'est le scellé qui l'a révélé — pas le catalogue.
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { dataRoot } from "@/lib/runtimeData";
import { ensureSqliteFold } from "@/providers/shared/sqliteFold";
import { createSqliteIndexHandle } from "@/providers/shared/sqliteIndexHandle";

export const NARUTO_SHIPPUDEN_PACK_ID = "naruto/shippuden";

/**
 * Les quatre familles du jeu, telles que le disque les range.
 *
 * `gaku` est une **sous-série** du 忍伝 — `忍伝-学-N`, la ligne « école » — et
 * non une famille à part : sa maquette est celle du 忍伝.
 */
export const SHIPPUDEN_FAMILIES = [
  "shi",
  "mju",
  "msa",
  "gaku",
  "prshi",
  "prmsa",
  "prgaku",
] as const;

export function narutoShippudenDbPath(): string {
  return path.join(dataRoot(), "naruto", "shippuden", "catalog.sqlite");
}

const index = createSqliteIndexHandle({
  file: narutoShippudenDbPath,
  label: "Naruto Shippuden",
  readOnly: true,
  reopen: "mtime",
  configure: ensureSqliteFold,
});

export function resetNarutoShippudenIndexCache(): void {
  index.close();
}

export function createNarutoShippudenSchema(db: DatabaseSync): void {
  /*
    Même forme que les autres packs de cartes — `prints` / `print_titles` /
    `print_assets` — pour que tout ce qui est commun le reste. Rien ici ne
    justifiait un schéma à soi.
  */
  db.exec(`
    CREATE TABLE IF NOT EXISTS prints (
      print_key TEXT PRIMARY KEY,
      set_code TEXT NOT NULL,
      number TEXT NOT NULL,
      card_type TEXT NOT NULL,
      grouping TEXT,
      source_url TEXT
    );

    CREATE TABLE IF NOT EXISTS print_titles (
      print_key TEXT NOT NULL,
      lang TEXT NOT NULL,
      full_name TEXT NOT NULL,
      rarity TEXT,
      PRIMARY KEY (print_key, lang),
      FOREIGN KEY (print_key) REFERENCES prints(print_key) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS print_assets (
      print_key TEXT NOT NULL,
      lang TEXT NOT NULL,
      art TEXT,
      thumb TEXT,
      back TEXT,
      source_url TEXT,
      printed INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (print_key, lang),
      FOREIGN KEY (print_key) REFERENCES prints(print_key) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_prints_set ON prints(set_code);
  `);
}

export function ensureNarutoShippudenIndex(): DatabaseSync | null {
  return index.open();
}

export function openNarutoShippudenDbForWrite(): DatabaseSync {
  const dbPath = narutoShippudenDbPath();
  mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  createNarutoShippudenSchema(db);
  return db;
}

/**
 * Le libellé d'un acte, tel qu'un joueur le lit.
 *
 * `maku3` → « 疾風伝 第三幕 ». Le mot **幕** (acte) est celui que Bandai emploie
 * pour cette ligne, quand le Carddass compte en **巻** (volumes) — deux jeux,
 * deux mots, et c'est ce qui les distingue à l'œil.
 */
const ACT_KANJI = ["一", "二", "三", "四", "五", "六", "七", "八", "九"];

/** `maku3` → 3. Rend `null` pour ce qui ne compte pas en actes. */
export function shippudenActNumber(setCode: string): number | null {
  const act = /^maku(\d+)$/i.exec(setCode.trim());
  return act ? Number(act[1]) : null;
}

export function shippudenSetLabel(setCode: string): string {
  const act = /^maku(\d+)$/i.exec(setCode.trim());
  if (act) {
    const n = Number(act[1]);
    const kanji = ACT_KANJI[n - 1];
    return kanji ? `疾風伝 第${kanji}幕` : `疾風伝 第${n}幕`;
  }
  // La sous-série « école » du 忍伝, qui ne compte pas en actes.
  if (setCode.trim().toLowerCase() === "gaku") return "忍伝-学 (série école)";
  /*
    Le Coin＋ n'est pas un acte : un distributeur qui rendait une carte et un
    jeton, entre le deuxième et le troisième. Ses huit numéros lui sont propres.
  */
  if (setCode.trim().toLowerCase() === "coin") return "Coin＋ (2007)";
  if (setCode.trim().toLowerCase() === "promo") return "プロモーション";
  return setCode.trim().toUpperCase();
}

/**
 * Legacy CardsIndex projection — no longer written to disk.
 * Catalogue browse uses catalog.sqlite via identity browse.
 */
export function exportNarutoShippudenCardsIndex(): {
  path: string;
  cards: number;
} | null {
  const db = ensureNarutoShippudenIndex();
  if (!db) return null;
  const row = db.prepare(`SELECT COUNT(*) AS n FROM prints`).get() as
    { n?: number } | undefined;
  return {
    path: path.join(
      dataRoot(),
      ...NARUTO_SHIPPUDEN_PACK_ID.split("/"),
      "catalog.sqlite",
    ),
    cards: row?.n ?? 0,
  };
}
