import { comparePrintKeys } from "@/core/identify/printKey";

/**
 * Un même numéro peut nommer deux cartes selon la langue : le japonais
 * `neo4-107` est un Dresseur, l'anglais `neo4-107` Dracaufeu brillant. Le pack
 * déclare les langues qui ont leur propre numérotation
 * (`CataloguePackInfo.ownNumberingLocales`) ; rien ne passe de l'une à l'autre.
 */
export function sharesCardNumbers(
  ownNumbering: readonly string[] | null | undefined,
  langA: string,
  langB: string,
): boolean {
  const a = langA.trim().toLowerCase();
  const b = langB.trim().toLowerCase();
  if (a === b || !ownNumbering?.length) return true;
  return !ownNumbering.includes(a) && !ownNumbering.includes(b);
}

/** La langue si elle a sa propre numérotation dans ce pack, sinon `null`. */
export function numberingLanguage(
  ownNumbering: readonly string[] | null | undefined,
  language: string | null | undefined,
): string | null {
  const lang = language?.trim().toLowerCase();
  return lang && ownNumbering?.includes(lang) ? lang : null;
}

/*
  Une clé que deux numérotations se partagent nomme deux cartes. Là où elles se
  côtoient (index des liens), celle de la langue à part s'écrit `jeu:set-1@ja` ;
  une clé qui n'est pas partagée reste telle quelle.
*/
const LANGUAGE_MARK = "@";

export function numberedPrintRef(printKey: string, language: string): string {
  return `${printKey}${LANGUAGE_MARK}${language}`;
}

export function parseNumberedPrintRef(ref: string): {
  printKey: string;
  language: string | null;
} {
  const [printKey = "", language] = ref.split(LANGUAGE_MARK);
  return { printKey, language: language || null };
}

export function compareNumberedPrints(left: string, right: string): number {
  const a = parseNumberedPrintRef(left);
  const b = parseNumberedPrintRef(right);
  return (
    comparePrintKeys(a.printKey, b.printKey) ||
    (a.language ?? "").localeCompare(b.language ?? "")
  );
}
