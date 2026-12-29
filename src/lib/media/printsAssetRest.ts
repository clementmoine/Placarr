/**
 * Chemins `prints/…` des faces de tirage (`/assets/{pack}/prints/…`) :
 * lecture pure, sans registre, partagée par le résolveur commun et les
 * modules de pack qui la reprennent avec leurs options.
 *
 * Preferred: `prints / {set}-{id}-{lang} / role`
 * Legacy: lang/set/card, lang/slug, or encoded printKey shapes.
 */
export type PrintFaceRole = "face" | "thumb" | "face-b";

const PRINT_ROLE = /^(face|thumb|face-b)$/;
export const LANG_SEGMENT = /^[a-z]{2}([a-z]{2})?$/i;

/**
 * Un morceau fait seulement de points (`..`) remonterait d'un dossier. Des
 * points au milieu d'un numéro sont légitimes : `nr.slr..001`.
 */
function safeSegment(value: string): boolean {
  return (
    Boolean(value) &&
    !/[\\/]/.test(value) &&
    !value.split("-").some((part) => /^\.+$/.test(part))
  );
}

/** Options d'un jeu pour lire `prints/…` (déclarées par son module). */
export type PrintsAssetRestOptions = {
  game: string;
  /**
   * Tête du nom court (`s1-cl0001` dans `s1-cl0001-fr`) → clé de tirage,
   * quand le jeu ne l'écrit pas `{game}:{tête}`.
   */
  printKeyFromStemHead?: (head: string) => string | null;
  /** `prints/{lang}/{carte}/rôle` : refuser une carte qui porte un `:`. */
  bareCardInLangPath?: boolean;
};

function matchShelfStylePrintStem(
  stem: string,
  opts: PrintsAssetRestOptions,
): { printKey: string; lang: string } | null {
  const m = /^(.+)-([a-z]{2})$/i.exec(stem.trim());
  if (!m) return null;
  const head = m[1]!.trim().toLowerCase();
  const lang = m[2]!.toLowerCase();
  if (opts.printKeyFromStemHead) {
    const printKey = opts.printKeyFromStemHead(head);
    return printKey ? { printKey, lang } : null;
  }
  if (!safeSegment(head) || head.includes(":")) return null;
  return { printKey: `${opts.game}:${head}`, lang };
}

/**
 * Lecture de `prints/…` pour un jeu donné ; le module d'un pack la reprend
 * avec ses options (`matchPrintsAssetRest`).
 */
export function matchPrintsAssetRestFor(
  rest: readonly string[],
  opts: PrintsAssetRestOptions,
): { printKey: string; lang: string; role: PrintFaceRole } | null {
  const { game } = opts;
  if (rest[0] !== "prints") return null;

  if (rest.length === 3) {
    const stem = decodeURIComponent(rest[1] ?? "").trim();
    const roleRaw = (rest[2] ?? "").trim().toLowerCase();
    if (!PRINT_ROLE.test(roleRaw)) return null;
    const hit = matchShelfStylePrintStem(stem, opts);
    if (!hit) return null;
    return { ...hit, role: roleRaw as PrintFaceRole };
  }

  if (rest.length === 5) {
    const lang = decodeURIComponent(rest[1] ?? "")
      .trim()
      .toLowerCase();
    const set = decodeURIComponent(rest[2] ?? "")
      .trim()
      .toLowerCase();
    const card = decodeURIComponent(rest[3] ?? "")
      .trim()
      .toLowerCase();
    const roleRaw = (rest[4] ?? "").trim().toLowerCase();
    if (!LANG_SEGMENT.test(lang) || !PRINT_ROLE.test(roleRaw)) return null;
    if (
      !safeSegment(set) ||
      !safeSegment(card) ||
      set.includes(":") ||
      card.includes(":")
    ) {
      return null;
    }
    return {
      printKey: `${game}:${set}-${card}`,
      lang,
      role: roleRaw as PrintFaceRole,
    };
  }

  if (rest.length !== 4) return null;
  const a = decodeURIComponent(rest[1] ?? "").trim();
  const b = decodeURIComponent(rest[2] ?? "").trim();
  const roleRaw = (rest[3] ?? "").trim().toLowerCase();
  if (!a || !b || !PRINT_ROLE.test(roleRaw)) return null;
  const role = roleRaw as PrintFaceRole;

  if (LANG_SEGMENT.test(a) && !a.includes(":") && safeSegment(b)) {
    if (opts.bareCardInLangPath && b.includes(":")) return null;
    const printKey = b.includes(":") ? b : `${game}:${b}`;
    return { printKey, lang: a.toLowerCase(), role };
  }

  const prefix = `${game}:`;
  if (a.toLowerCase().startsWith(prefix) && LANG_SEGMENT.test(b)) {
    return { printKey: a, lang: b.toLowerCase(), role };
  }
  return null;
}
