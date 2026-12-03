export function parseSeriesFilter(argv: readonly string[]): Set<string> | null {
  const raw = argv.find((a) => a.startsWith("--series="));
  if (!raw) return null;
  const parts = raw
    .slice("--series=".length)
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return parts.length ? new Set(parts) : null;
}

/** Sets du ledger retenus par `--series=a,b` (tous sans filtre). */
export function enabledDbzcSets<T extends { setCode: string }>(
  ledger: { sets: readonly T[] },
  argv: readonly string[] = [],
): T[] {
  const filter = parseSeriesFilter(argv);
  return ledger.sets.filter(
    (s) => !filter || filter.has(s.setCode.trim().toLowerCase()),
  );
}
