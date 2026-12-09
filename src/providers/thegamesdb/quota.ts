import { createQuotaBlock } from "@/lib/http/quotaBlock";

const MONTHLY_EXHAUSTED_COOLDOWN_MS = 12 * 60 * 60 * 1000;
const TRANSIENT_COOLDOWN_MS = 20 * 60 * 1000;

// Partagé entre Next et les workers : le quota mensuel est commun.
const quotaBlock = createQuotaBlock("thegamesdb");

export function markTheGamesDbQuotaHit(options?: {
  monthlyExhausted?: boolean;
}): void {
  if (options?.monthlyExhausted) {
    quotaBlock.mark(MONTHLY_EXHAUSTED_COOLDOWN_MS, "quota mensuel épuisé");
  } else {
    quotaBlock.mark(TRANSIENT_COOLDOWN_MS, "limite de débit");
  }
}

export function isTheGamesDbQuotaBlocked(): boolean {
  return quotaBlock.isBlocked();
}

export function resetTheGamesDbQuotaBlockForTests(): void {
  quotaBlock.resetForTests();
}
