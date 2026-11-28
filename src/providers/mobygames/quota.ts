/**
 * Quota MobyPro non commercial : 720 requêtes / heure, 1 / seconde max
 * (doc API, Wayback 2025-01-01). Un 429 suspend les appels une heure, la
 * fenêtre du quota horaire.
 */
const QUOTA_COOLDOWN_MS = 60 * 60 * 1000;

let quotaBlockedUntil = 0;

export function markMobyGamesQuotaHit(): void {
  quotaBlockedUntil = Date.now() + QUOTA_COOLDOWN_MS;
}

export function isMobyGamesQuotaBlocked(): boolean {
  return Date.now() < quotaBlockedUntil;
}

export function resetMobyGamesQuotaBlockForTests(): void {
  quotaBlockedUntil = 0;
}
