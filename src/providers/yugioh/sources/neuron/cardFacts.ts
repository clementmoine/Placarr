/**
 * Faits de cartes tirés de la base officielle Konami déchiffrée (`archives.ts`,
 * table `MstCardInfo` + `CardSet` + `MstRarity`). Un fichier par langue, rangé
 * sous `data/yugioh/sources/`, clé par le numéro imprimé en minuscules
 * (`25th-fr001` = notre `set_code-number`, et le `card_number` de Konami).
 *
 * Sert ensuite d'attestation par tirage (voir `printFacts.ts`) :
 *  - `text`   : le texte d'effet officiel, dans la langue du tirage ;
 *  - `rarity` : la rareté officielle de l'édition ;
 *  - `artId`  : quel dessin (`card_image_id`) porte l'édition.
 *
 * Aucune valeur n'écrase une face/rareté déjà posée ailleurs : ce sont des faits
 * annotés d'une provenance Neuron, lus à l'affichage.
 */
import { DatabaseSync } from "node:sqlite";

import { writeJsonFile } from "@/lib/fs/jsonFile";
import { packSyncedSourcePath } from "@/lib/packPaths";
import type { FactsPayload } from "@/providers/shared/cardCatalogue/factsStore";

import { YUGIOH_PACK_ID } from "../../pack";

/** Langues que le catalogue Yu-Gi-Oh! expose aujourd'hui. */
export const NEURON_FACT_LANGUAGES = ["en", "fr"] as const;
export type NeuronFactLanguage = (typeof NEURON_FACT_LANGUAGES)[number];

export type NeuronCardFact = {
  /** Texte d'effet officiel (ou de saveur pour un monstre normal). */
  text?: string;
  /** Rareté officielle de l'édition. */
  rarity?: string;
  /** Dessin porté par l'édition (`card_image_id`). */
  artId?: number;
};

/** Nom du fichier de faits d'une langue. */
export function neuronFactsFileName(lang: string): string {
  return `neuron-facts.${lang}.json`;
}

/** Chemin du fichier de faits d'une langue. */
export function neuronFactsPath(lang: string): string {
  return packSyncedSourcePath(YUGIOH_PACK_ID, neuronFactsFileName(lang));
}

type Row = {
  num: unknown;
  artId: unknown;
  rarity: unknown;
  text: unknown;
};

const str = (v: unknown): string | undefined => {
  const s = typeof v === "string" ? v.trim() : "";
  return s ? s : undefined;
};

/**
 * Construit les faits par langue depuis la base SQLite déchiffrée. Clé =
 * `card_number` en minuscules. Le texte prime quand plusieurs éditions portent
 * le même numéro ; rareté et dessin gardent la dernière vue.
 */
export function buildNeuronFacts(
  dbPath: string,
  observedAt: string,
  languages: readonly string[] = NEURON_FACT_LANGUAGES,
): Record<string, FactsPayload<NeuronCardFact>> {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const query = db.prepare(
      `SELECT cs.card_number AS num, cs.card_image_id AS artId,
              r.rarity_name AS rarity, ci.card_text AS text
         FROM CardSet cs
         LEFT JOIN MstCardInfo ci
           ON ci.language = cs.language AND ci.card_id = cs.card_id
         LEFT JOIN MstRarity r
           ON r.language = cs.language AND r.rarity_id = cs.rarity_id
        WHERE cs.language = ?`,
    );
    const out: Record<string, FactsPayload<NeuronCardFact>> = {};
    for (const lang of languages) {
      const cards: Record<string, NeuronCardFact> = {};
      for (const raw of query.all(lang) as Row[]) {
        const key = str(raw.num)?.toLowerCase();
        if (!key) continue;
        const text = str(raw.text);
        const rarity = str(raw.rarity);
        const artId = typeof raw.artId === "number" ? raw.artId : undefined;
        const prev = cards[key];
        cards[key] = {
          text: prev?.text ?? text,
          rarity: rarity ?? prev?.rarity,
          artId: artId ?? prev?.artId,
        };
      }
      out[lang] = {
        version: 1,
        locale: lang,
        count: Object.keys(cards).length,
        cards,
      };
    }
    return out;
  } finally {
    db.close();
  }
}

/** Écrit les fichiers de faits par langue, et rend le nombre de cartes par langue. */
export function writeNeuronFacts(
  payloads: Record<string, FactsPayload<NeuronCardFact>>,
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const [lang, payload] of Object.entries(payloads)) {
    writeJsonFile(neuronFactsPath(lang), payload);
    counts[lang] = payload.count ?? Object.keys(payload.cards).length;
  }
  return counts;
}
