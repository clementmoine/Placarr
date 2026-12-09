import { createQuotaBlock } from "@/lib/http/quotaBlock";

const RATE_LIMIT_COOLDOWN_MS = 20 * 60 * 1000;
const AUTH_FAILURE_COOLDOWN_MS = 60 * 60 * 1000;

// Partagé entre Next et les workers : le quota de la clé est commun.
const quotaBlock = createQuotaBlock("rawg");

export function markRawgQuotaHit(options?: {
  rateLimited?: boolean;
  authFailure?: boolean;
}): void {
  if (options?.authFailure) {
    quotaBlock.mark(AUTH_FAILURE_COOLDOWN_MS, "clé refusée");
  } else {
    quotaBlock.mark(RATE_LIMIT_COOLDOWN_MS, "limite de débit");
  }
}

export function isRawgQuotaBlocked(): boolean {
  return quotaBlock.isBlocked();
}

export function resetRawgQuotaBlockForTests(): void {
  quotaBlock.resetForTests();
}
