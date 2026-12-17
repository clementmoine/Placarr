import { prisma } from "@/lib/db/prisma";
import { textMatchKey } from "@/lib/text/fold";

/**
 * Noms des étagères de la collection, sans doublon d'écriture : ce qu'une source
 * cherche quand elle prépare ses visuels d'étagère.
 */
export async function listShelfNames(): Promise<string[]> {
  const shelves = await prisma.shelf.findMany({
    select: { name: true },
    orderBy: { name: "asc" },
  });
  const byKey = new Map<string, string>();
  for (const { name } of shelves) {
    const key = textMatchKey(name);
    if (key && !byKey.has(key)) byKey.set(key, name.trim());
  }
  return [...byKey.values()];
}
