/**
 * Titres de tome incomplets.
 *
 * Toutes les sources répondent au même code-barres, donc au même objet. Quand
 * l'une donne un numéro de tome et qu'une référence n'en donne aucun (la série
 * seule, ou le seul sous-titre du tome), cette référence ne contredit pas le
 * tome : son titre est incomplet, et ne doit pas faire perdre le numéro.
 */
import { IDENTITY_VOLUME_STOP_WORDS } from "@/core/enrich/titles/identityNoise";
import {
  explicitVolumeNumbers,
  normalizeVolumeNumber,
} from "@/core/enrich/titles/volumeNumber";
import type { ProductEvidence } from "./types";

const isAnchor = (item: ProductEvidence) =>
  item.isCanonical || item.isTrustedRetailer || !!item.catalogTitleAnchor;

/** Mots du titre, sans les marqueurs de tome ni les nombres. */
function identityTokens(item: ProductEvidence): string[] {
  return [...item.parsed.tokens].filter(
    (token) =>
      token.length > 2 &&
      !/^\d+$/.test(token) &&
      !IDENTITY_VOLUME_STOP_WORDS.has(token),
  );
}

function contains(outer: ProductEvidence, tokens: string[]): boolean {
  return (
    tokens.length > 0 && tokens.every((token) => outer.parsed.tokens.has(token))
  );
}

/** Même numéro pour tous ces titres : sans accord, rien à conclure. */
function agreeOnVolume(items: ProductEvidence[]): boolean {
  const numbers = new Set(
    items.flatMap((item) => explicitVolumeNumbers(item.cleanName)),
  );
  return numbers.size === 1;
}

/** Numéro marqué (« tome 28 », « n° 28/72 »), sinon l'unique nombre nu. */
function volumeNumbers(item: ProductEvidence): string[] {
  const marked = explicitVolumeNumbers(item.cleanName);
  if (marked.length > 0) return marked;
  const bare = item.cleanName.match(/\d+/g) ?? [];
  return bare.length === 1 ? [normalizeVolumeNumber(bare[0])] : [];
}

/**
 * Le même tome, nommé avec ou sans son sous-titre ou son auteur (« Naruto
 * tome 28 », « Naruto - Tome 28 : Le retour au pays »). Un des deux numéros au
 * moins doit être marqué : deux nombres nus ne prouvent pas un tome.
 */
export function nameSameVolume(
  a: ProductEvidence,
  b: ProductEvidence,
): boolean {
  if (a.completedBy === b || b.completedBy === a) return true;
  const platforms = [a.parsed.platformKey, b.parsed.platformKey];
  if (platforms[0] && platforms[1] && platforms[0] !== platforms[1]) {
    return false;
  }
  if (![a, b].some((item) => explicitVolumeNumbers(item.cleanName).length)) {
    return false;
  }
  const numbers = volumeNumbers(a);
  const others = volumeNumbers(b);
  return (
    numbers.length === 1 &&
    others.length === 1 &&
    numbers[0] === others[0] &&
    (contains(a, identityTokens(b)) || contains(b, identityTokens(a)))
  );
}

/**
 * Repère les références dont le numéro de tome manque. Toutes perdent leur vote
 * pour le titre (`lacksVolume`) ; celle qu'un titre numéroté contient confirme
 * en plus ce tome (`completedBy`). Rend celles qui n'ont aucun mot en commun
 * avec les titres numérotés, à écarter. Une simple annonce peut compléter un
 * titre, jamais faire taire ou écarter une référence.
 */
export function resolveIncompleteVolumeTitles(
  evidence: ProductEvidence[],
): ProductEvidence[] {
  const numbered = evidence.filter(
    (item) => explicitVolumeNumbers(item.cleanName).length > 0,
  );
  if (numbered.length === 0) return [];
  const numberedAnchors = numbered.filter(isAnchor);
  const anchorsAgree = agreeOnVolume(numberedAnchors);

  const unrelated: ProductEvidence[] = [];
  for (const item of evidence) {
    // Un nombre, même nu ou en chiffres romains, peut déjà être le numéro.
    if (!isAnchor(item) || /\d/.test(item.cleanName)) continue;
    if (item.parsed.indicators.size > 0) continue;
    const tokens = identityTokens(item);
    if (tokens.length === 0) continue;
    const complete = numbered.filter((other) => contains(other, tokens));
    if (complete.length > 0) {
      if (!agreeOnVolume(complete)) continue;
      item.completedBy = complete.find(isAnchor) ?? complete[0];
      item.lacksVolume = true;
    } else if (anchorsAgree) {
      item.lacksVolume = true;
      const related = numbered.some((other) =>
        tokens.some((token) => other.parsed.tokens.has(token)),
      );
      if (!related) unrelated.push(item);
    }
  }
  return unrelated;
}
