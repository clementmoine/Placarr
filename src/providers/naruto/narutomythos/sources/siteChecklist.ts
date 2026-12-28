/**
 * Secours de la checklist officielle : quand l'API de l'éditeur n'a jamais
 * répondu, la base de cartes narutomythos.com (déjà lue par l'étape `faces`)
 * donne les tirages. Elle ne connaît ni la 2e édition ni les finitions
 * d'événement : ces tirages attendent la liste officielle.
 */
import { parsePrintKey } from "@/core/identify/printKey";

import type { MythosChecklist, MythosChecklistCard } from "../pipeline/ledgers";
import {
  mythosPrintKey,
  NARUTO_MYTHOS_KS1_SET_CODE,
  NARUTO_MYTHOS_KS1E2_SET_CODE,
  NARUTO_MYTHOS_KS1PROMO_SET_CODE,
  NARUTO_MYTHOS_SS2_SET_CODE,
} from "../printKey";
import {
  NARUTOMYTHOS_CARDS_PAGE,
  printKeysForNarutomythosSiteCardId,
  type NarutomythosSiteLedgerCard,
} from "./faces";

/** Rareté du site → finition et rareté écrites par l'éditeur. */
const SITE_RARITY: Readonly<Record<string, [string | null, string]>> = {
  C: [null, "C"],
  UC: [null, "UC"],
  R: [null, "R"],
  AR: ["a", "RA"],
  S: ["s", "S"],
  SV: ["sv", "SV"],
  L: ["l", "L"],
  CHIBI: ["chibi", "CHIBI"],
  SHINOBI: ["shinobi", "Shinobi"],
  SP: ["sp", "SP"],
  POP: ["pop", "POP"],
  MYTHOS: ["v", "M"],
};

/** Suffixes d'identifiant dont la rareté dit déjà la finition. */
const PLAIN_ID = /^[A-Z]+-0*(\d+)(?:-(?:A|V|SV|CH|SH|SP|POP|GOLD|ES))?$/;

function printOf(card: NarutomythosSiteLedgerCard): {
  setCode: string;
  number: string;
  grouping: string | null;
  rarity: string;
} | null {
  const id = card.id.trim().toUpperCase();
  const mission = /^[A-Z]+-M\d+$/.test(id);
  // `KS-131-SV` est rangée en « S » par le site : le suffixe l'emporte.
  const code = id.endsWith("-SV") ? "SV" : (card.rarity ?? "").trim();
  const known = SITE_RARITY[code.toUpperCase()];
  // Missions, Legendary et promos V ont déjà leur correspondance.
  const mappedKey = printKeysForNarutomythosSiteCardId(id)[0];
  const mapped = mappedKey ? parsePrintKey(mappedKey) : null;
  if (
    mapped &&
    (mission ||
      mapped.number === "lg01" ||
      mapped.set === NARUTO_MYTHOS_KS1PROMO_SET_CODE) &&
    code !== "SV"
  ) {
    return {
      setCode: mapped.set,
      number: mapped.number,
      grouping: mapped.grouping ?? null,
      rarity: mission ? "Mission" : (known?.[1] ?? code),
    };
  }
  const digits = PLAIN_ID.exec(id)?.[1];
  const setCode = SITE_SET[card.set ?? ""];
  if (!digits || !setCode || !known) return null;
  return {
    // « Équipe 7 originelle » (145 à 148) n'existe qu'en 2e édition.
    setCode:
      setCode === NARUTO_MYTHOS_KS1_SET_CODE && Number(digits) >= 145
        ? NARUTO_MYTHOS_KS1E2_SET_CODE
        : setCode,
    number: digits.padStart(4, "0"),
    grouping: known[0],
    rarity: known[1],
  };
}

const SITE_SET: Readonly<Record<string, string>> = {
  KS: NARUTO_MYTHOS_KS1_SET_CODE,
  SS: NARUTO_MYTHOS_SS2_SET_CODE,
};

const LABELS: Readonly<Record<string, string>> = {
  ks1: "Set 1: Konoha Shidō",
  ks1e2: "Set 1: Konoha Shidō (2nd edition)",
  ks1promo: "Promo",
  ss2: "Set 2: Shinobi Shiren",
};

export function siteMythosChecklists(
  cards: readonly NarutomythosSiteLedgerCard[],
): MythosChecklist[] {
  const sets = new Map<string, Map<string, MythosChecklistCard>>();
  for (const card of cards) {
    const print = printOf(card);
    if (!print) continue;
    const printKey = mythosPrintKey(
      print.setCode,
      print.number,
      print.grouping,
    );
    const titles = [
      { lang: "fr", fullName: card.nameFr?.trim() ?? "" },
      { lang: "en", fullName: card.nameEn?.trim() ?? "" },
    ].filter((title) => title.fullName);
    if (!printKey || !titles[0]) continue;
    const rows = sets.get(print.setCode) ?? new Map();
    sets.set(print.setCode, rows);
    if (rows.has(printKey)) continue;
    rows.set(printKey, {
      printed: card.id,
      number: print.number,
      grouping: print.grouping,
      name: titles[0].fullName,
      titles,
      rarity: print.rarity,
      faceUrl: card.faceFr ?? card.faceEn,
    });
  }
  return [...sets].map(([code, rows]) => ({
    source: "narutomythos.com",
    url: NARUTOMYTHOS_CARDS_PAGE,
    set: { code, label: LABELS[code] ?? code },
    cards: [...rows.values()],
  }));
}
