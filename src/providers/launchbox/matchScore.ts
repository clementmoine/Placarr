import { metadataTitleSimilarity } from "@/core/enrich/titleMatching";
import { parseRomanToken } from "@/core/enrich/titles/romanNumeral";

import {
  platformMatchesLaunchBoxEntry,
  resolveLaunchBoxPlatformNames,
} from "./platformMap";
import { foldDiacritics } from "@/lib/text/fold";

const TOKEN_SYNONYMS: Record<string, string[]> = {
  football: ["soccer"],
  soccer: ["football"],
};

const FRANCHISE_CONFLICTS: Record<string, string[]> = {
  fifa: ["ncaa", "nhl", "madden"],
  ncaa: ["fifa"],
};

export function decodeLaunchBoxTitle(value: string): string {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

export function normalizeLaunchBoxTitle(value: string): string {
  return foldDiacritics(decodeLaunchBoxTitle(value))
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractTitleInstallments(title: string): Set<number> {
  const installments = new Set<number>();

  for (const token of normalizeLaunchBoxTitle(title).split(/\s+/)) {
    if (/^\d+$/.test(token)) {
      const value = Number.parseInt(token, 10);
      if (value >= 1900 && value <= 2099) continue;
      if (value >= 1 && value <= 99) installments.add(value);
      continue;
    }

    const roman = parseRomanToken(token);
    if (roman != null && roman >= 1 && roman <= 99) installments.add(roman);
  }

  return installments;
}

function coreTitleTokens(title: string): string[] {
  return normalizeLaunchBoxTitle(title)
    .split(/\s+/)
    .filter(
      (token) =>
        token.length >= 3 &&
        !/^\d+$/.test(token) &&
        !["and", "the", "for", "vs"].includes(token),
    );
}

function candidateContainsToken(candidateText: string, token: string): boolean {
  if (candidateText.includes(token)) return true;

  for (const synonym of TOKEN_SYNONYMS[token] || []) {
    if (candidateText.includes(synonym)) return true;
  }

  return false;
}

function franchiseConflictAdjustment(
  requestedName: string,
  candidateName: string,
): number {
  const requestedTokens = coreTitleTokens(requestedName);
  const candidateTokens = coreTitleTokens(candidateName);
  let adjustment = 0;

  for (const token of requestedTokens) {
    for (const conflict of FRANCHISE_CONFLICTS[token] || []) {
      if (candidateTokens.includes(conflict)) {
        adjustment -= 0.42;
      }
    }
  }

  return adjustment;
}

/** Le candidat est le titre demandé, numéro d'épisode retiré (le premier jeu). */
function candidateIsRequestedBaseTitle(
  requestedName: string,
  candidateName: string,
): boolean {
  const requestedWithoutInstallments = normalizeLaunchBoxTitle(requestedName)
    .replace(/\b\d+\b/g, " ")
    .replace(/\b(?:i{1,3}|iv|v|vi{0,3}|ix|x|xi|xii)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const candidateNormalized = normalizeLaunchBoxTitle(candidateName);
  // En mots entiers, où qu'il soit : une requête peut porter la plateforme en
  // préfixe (« Nintendo DS Alexandra Ledermann 2 »).
  return Boolean(
    candidateNormalized &&
    ` ${requestedWithoutInstallments} `.includes(` ${candidateNormalized} `),
  );
}

/**
 * Numéros d'épisode contradictoires : la suite demandée face au premier jeu du
 * même nom (« Alexandra Ledermann 2 » / « Alexandra Ledermann »), ou deux
 * numéros sans rien de commun (« Rayman 2 » / « Rayman 3 »). Ce n'est pas le
 * même jeu, quel que soit le reste du score : rejet, pas pénalité. Une demande
 * sans numéro face à une suite reste une simple pénalité (« Tekken »).
 */
export function installmentsContradict(
  requestedName: string,
  candidateName: string,
): boolean {
  const requested = extractTitleInstallments(requestedName);
  const candidate = extractTitleInstallments(candidateName);
  if (requested.size === 0) return false;
  if (candidate.size > 0) {
    return ![...requested].some((value) => candidate.has(value));
  }
  return candidateIsRequestedBaseTitle(requestedName, candidateName);
}

export function installmentAlignmentAdjustment(
  requestedName: string,
  candidateName: string,
): number {
  const requested = extractTitleInstallments(requestedName);
  const candidate = extractTitleInstallments(candidateName);

  if (requested.size === 0 && candidate.size > 0) return -0.38;

  if (requested.size > 0 && candidate.size === 0) {
    return candidateIsRequestedBaseTitle(requestedName, candidateName)
      ? -0.65
      : -0.28;
  }

  if (requested.size > 0 && candidate.size > 0) {
    const overlap = [...requested].some((value) => candidate.has(value));
    if (!overlap) return -0.42;
    return 0.2;
  }

  return 0;
}

function distinctiveTokenAdjustment(
  requestedName: string,
  candidateName: string,
): number {
  const requestedTokens = coreTitleTokens(requestedName);
  const candidateText = normalizeLaunchBoxTitle(candidateName);
  const candidateTokens = coreTitleTokens(candidateName);
  const requestedText = normalizeLaunchBoxTitle(requestedName);
  const candidateFullyCovered =
    candidateTokens.length > 0 &&
    candidateTokens.every((token) => requestedText.includes(token));
  // Shelf "James Bond 007 Nightfire" vs catalog "007: Nightfire": every catalog
  // token is in the request; extra franchise words must not tank the score.
  const requestMayCarryFranchisePrefix =
    candidateFullyCovered &&
    (candidateTokens.length >= 2 ||
      candidateTokens.some((token) => token.length >= 6));
  let adjustment = 0;

  for (const token of requestedTokens) {
    if (!candidateContainsToken(candidateText, token)) {
      if (requestMayCarryFranchisePrefix) continue;
      adjustment -= token.length >= 4 ? 0.24 : 0.14;
    }
  }

  for (const token of candidateTokens) {
    if (requestedText.includes(token)) continue;
    if (token.length >= 4) adjustment -= 0.18;
  }

  adjustment += franchiseConflictAdjustment(requestedName, candidateName);

  return adjustment;
}

function exactTitleAdjustment(
  requestedName: string,
  candidateName: string,
): number {
  const requested = normalizeLaunchBoxTitle(requestedName);
  const candidate = normalizeLaunchBoxTitle(candidateName);

  if (!requested || !candidate) return 0;
  if (requested === candidate) return 0.34;
  // Même titre à l'espacement près (« My Sims » / « MySims »).
  if (requested.replace(/ /g, "") === candidate.replace(/ /g, "")) return 0.34;

  if (
    installmentAlignmentAdjustment(requestedName, candidateName) === 0 &&
    (candidate.startsWith(`${requested} `) ||
      candidate.startsWith(`${requested}:`))
  ) {
    return 0.16;
  }

  return 0;
}

export function scoreLaunchBoxTitleMatch(
  requestedName: string,
  candidateName: string,
  platform?: string | null,
  candidatePlatform?: string,
): number {
  const decodedCandidate = decodeLaunchBoxTitle(candidateName);
  if (installmentsContradict(requestedName, decodedCandidate)) return 0;
  let score = metadataTitleSimilarity(requestedName, decodedCandidate);

  score += exactTitleAdjustment(requestedName, decodedCandidate);
  score += installmentAlignmentAdjustment(requestedName, decodedCandidate);
  score += distinctiveTokenAdjustment(requestedName, decodedCandidate);

  if (candidatePlatform) {
    if (platformMatchesLaunchBoxEntry(platform, candidatePlatform)) {
      score += 0.28;
    } else if (resolveLaunchBoxPlatformNames(platform).length > 0) {
      score -= 0.34;
    }
  }

  return score;
}

export function minimumLaunchBoxMatchScore(requestedName: string): number {
  const tokenCount = normalizeLaunchBoxTitle(requestedName)
    .split(/\s+/)
    .filter(Boolean).length;

  if (tokenCount <= 1) return 0.72;
  if (tokenCount === 2) return 0.64;
  return 0.58;
}

/** Relaxed floor when the shelf platform is known and a matching entry exists. */
export function minimumLaunchBoxPlatformMatchScore(
  requestedName: string,
): number {
  return Math.max(0.48, minimumLaunchBoxMatchScore(requestedName) - 0.12);
}
