import { catalogueArgList } from "@/providers/shared/cardCatalogue/catalogueSteps";

export function withTitlesOnlyAlias(
  argv: readonly string[],
): readonly string[] {
  if (!argv.includes("--titles-only")) return argv;
  const skip = catalogueArgList(argv, "--skip");
  if (skip.includes("faces")) return argv.filter((t) => t !== "--titles-only");
  const next = argv.filter((t) => t !== "--titles-only");
  const idx = next.indexOf("--skip");
  if (idx >= 0 && next[idx + 1] && !next[idx + 1]!.startsWith("--")) {
    next[idx + 1] = `${next[idx + 1]},faces`;
    return next;
  }
  return [...next, "--skip", "faces"];
}
