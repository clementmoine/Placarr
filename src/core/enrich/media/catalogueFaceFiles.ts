import { existsSync, readdirSync } from "node:fs";
import { catalogueFaceRankScore } from "./catalogueFaceRank";

/** Rank the actual image files for one on-disk role, ignoring sidecars. */
export function listRankedCatalogueFaceFiles(
  dir: string,
  role: "art" | "back" | "logo",
): string[] {
  const imageExtension =
    role === "logo"
      ? /\.(webp|jpe?g|png|gif|avif|svg)$/i
      : /\.(webp|jpe?g|png|gif|avif)$/i;
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter(
      (entry) =>
        (entry.isFile() || entry.isSymbolicLink()) &&
        entry.name.toLowerCase().startsWith(`${role}.`) &&
        imageExtension.test(entry.name),
    )
    .map(({ name }) => ({
      name,
      score: catalogueFaceRankScore({ artFile: name }),
    }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .map(({ name }) => name);
}
