import { canonicalNarutoCardgameCollector } from "@/providers/naruto/narutocardgame/canonicalCollector";

export function normalizePrintedRef(raw: string): string | null {
  const m = raw
    .trim()
    .toUpperCase()
    .match(/^([A-Z]{1,3})-?(\d{1,4})$/);
  if (!m) return null;
  return canonicalNarutoCardgameCollector(
    `${m[1]!.toLowerCase()}${m[2]!.padStart(3, "0")}`,
  );
}
