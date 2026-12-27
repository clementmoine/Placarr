/**
 * Étape commune de la Sync : range les liens entre cartes que les modules du
 * pack déclarent (`ProviderModule.cardRelations`, ADR-060).
 */
import { createLog } from "@/lib/log";
import type { ProviderModule } from "@/types/providerModule";

import { writeCardRelations, type RelationsCounts } from "./relationsStore";

const relationsLog = createLog("cardRelations");

async function defaultModules(packId: string): Promise<ProviderModule[]> {
  const { providerModulesForPack } =
    await import("@/providers/shared/packOwner");
  return providerModulesForPack(packId);
}

const tally = (counts: Record<string, number>) =>
  Object.entries(counts)
    .map(([kind, count]) => `${count} ${kind}`)
    .join(", ");

/**
 * Rend les lignes de journal. Une Sync partielle (`only`) ne touche à rien ;
 * un module qui n'a rien relevé (`null`) laisse l'index en place. Un échec est
 * dit dans le journal sans faire échouer la Sync des cartes.
 */
export async function syncDeclaredCardRelations(
  packId: string,
  opts: { signal?: AbortSignal; only?: readonly string[] } = {},
  deps: {
    modules?: (packId: string) => readonly ProviderModule[];
    write?: typeof writeCardRelations;
  } = {},
): Promise<string[]> {
  if (opts.only?.length) return [];
  const modules = deps.modules
    ? deps.modules(packId)
    : await defaultModules(packId);
  const hooks = modules.flatMap((mdl) => mdl.cardRelations ?? []);
  if (!hooks.length) return [];

  const label = `── liens entre cartes (${packId})`;
  try {
    const declared = [];
    for (const hook of hooks) {
      const relations = await hook.build({ signal: opts.signal });
      opts.signal?.throwIfAborted();
      if (!relations) return [`${label} : source pas encore relevée`];
      declared.push(relations);
    }
    const counts: RelationsCounts = (deps.write ?? writeCardRelations)(
      packId,
      declared,
    );
    return [
      `${label} : ${counts.prints} tirages ; groupes ${tally(counts.groups)}` +
        ` ; liens ${tally(counts.links) || "aucun"} ; ${counts.decks} decks`,
    ];
  } catch (error) {
    if (opts.signal?.aborted) throw error;
    relationsLog.error(`${packId} :`, error);
    return [
      `${label} : ${error instanceof Error ? error.message : String(error)}`,
    ];
  }
}
