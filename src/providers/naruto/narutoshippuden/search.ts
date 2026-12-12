/**
 * Préfixe imprimé canonique (affichage + ledger Bandai / Suruga titre).
 * 忍者学校 : `忍伝-学007` — tiret avant 学, zéros, pas de tiret avant le n°.
 */
const PRINTED_PREFIX: Readonly<Record<string, string>> = {
  shi: "忍伝",
  mju: "術伝",
  msa: "作伝",
  gaku: "忍伝-学",
  prshi: "PR忍伝",
  prmsa: "PR作伝",
  prgaku: "PR学",
};

/**
 * Disk family (`gaku`, `shi`, …) → printed type label (`忍伝-学`, `忍伝`, …).
 * Display only — paths and printKeys keep the Latin folder ids.
 */
export function shippudenFamilyLabel(cardType: string): string {
  const family = cardType.trim().toLowerCase();
  return PRINTED_PREFIX[family] ?? cardType.trim();
}

/**
 * Variantes acceptées à la saisie (carddas20 `忍伝学-001`, recherche Suruga
 * `忍伝学`, tiret optionnel avant le n°). Plus long d'abord pour ne pas
 * laisser `忍伝` avaler `忍伝-学` / `忍伝学`, ni `作伝` avaler `PR作伝`.
 */
const PRINTED_PARSE_ORDER: ReadonlyArray<{
  family: keyof typeof PRINTED_PREFIX;
  prefixes: readonly string[];
}> = [
  { family: "prgaku", prefixes: ["PR学"] },
  { family: "prmsa", prefixes: ["PR作伝"] },
  { family: "prshi", prefixes: ["PR忍伝"] },
  { family: "gaku", prefixes: ["忍伝-学", "忍伝学"] },
  { family: "mju", prefixes: ["術伝"] },
  { family: "msa", prefixes: ["作伝"] },
  { family: "shi", prefixes: ["忍伝"] },
];

/** `shi0043` → `忍伝-43` ; `gaku0007` → `忍伝-学007` ; `prmsa0005` → `PR作伝-5`. */
export function formatShippudenReference(
  cardType: string,
  number: string,
): string {
  const family = cardType.toLowerCase();
  const rawDigits = number.replace(/^[a-z]+/i, "").replace(/^0+/, "");
  const digits = rawDigits || number.replace(/^[a-z]+/i, "") || number;
  if (family === "gaku") {
    return `忍伝-学${digits.padStart(3, "0")}`;
  }
  if (family === "prgaku") {
    return `PR学-${digits.padStart(3, "0")}`;
  }
  const prefix = PRINTED_PREFIX[family] ?? cardType.toUpperCase();
  return `${prefix}-${digits}`;
}

/**
 * `忍伝-43` / `忍伝学007` → `shi0043` / `gaku0007`.
 *
 * C'est ce qu'un joueur a sous les yeux, donc ce qu'il tape ; sans cette
 * traduction la recherche ne voyait que l'identifiant disque, et chercher sa
 * carte par son numéro ne rendait rien. Le tiret est facultatif et les zéros de
 * tête sont tolérés, parce que les deux s'écrivent.
 *
 * `null` si ce n'est pas une référence de ce jeu — le Carddass imprime `忍-43`,
 * sans le 伝, et les deux numérotations repartent de 1.
 */
export function diskIdFromPrintedReference(query: string): string | null {
  const text = query.trim();
  if (!text) return null;
  for (const { family, prefixes } of PRINTED_PARSE_ORDER) {
    for (const prefix of prefixes) {
      const m = new RegExp(`^${prefix}[\\s-]*(\\d{1,4})$`).exec(text);
      if (m) return `${family}${m[1]!.padStart(4, "0")}`;
    }
  }
  return null;
}
