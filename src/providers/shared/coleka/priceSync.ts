/**
 * Étape commune de la Sync : récolte les prix Coleka que les modules du pack
 * déclarent (`ProviderModule.colekaPrices`, ADR-056). Un registre partagé par
 * plusieurs modules (Leclerc) n'est récolté qu'une fois.
 */
import type { ProviderModule } from "@/types/providerModule";

import {
  harvestColekaDealsForPack,
  keepKnownColekaPrices,
  readColekaPriceLedger,
  writeColekaPriceLedger,
} from "./dealsHarvest";

type PriceSyncDeps = {
  modules: (packId: string) => readonly ProviderModule[];
  harvest: typeof harvestColekaDealsForPack;
  read: typeof readColekaPriceLedger;
  write: typeof writeColekaPriceLedger;
};

async function defaultModules(packId: string): Promise<ProviderModule[]> {
  const { providerModulesForPack } =
    await import("@/providers/shared/packOwner");
  return providerModulesForPack(packId);
}

/** Rend les lignes de journal ; une Sync partielle (`only`) ne récolte rien. */
export async function syncDeclaredColekaPrices(
  packId: string,
  opts: { signal?: AbortSignal; only?: readonly string[] } = {},
  deps?: Partial<PriceSyncDeps>,
): Promise<string[]> {
  if (opts.only?.length) return [];
  const modules = deps?.modules
    ? deps.modules(packId)
    : await defaultModules(packId);
  const harvest = deps?.harvest ?? harvestColekaDealsForPack;
  const read = deps?.read ?? readColekaPriceLedger;
  const write = deps?.write ?? writeColekaPriceLedger;

  const lines: string[] = [];
  const done = new Set<string>();
  for (const mdl of modules) {
    const declared = mdl.colekaPrices;
    if (!declared) continue;
    const file = declared.ledgerPath();
    if (done.has(file)) continue;
    done.add(file);
    const label = `── Coleka deals (${declared.ledgerPack})`;
    try {
      const ledger = await harvest(declared.ledgerPack, declared.targets(), {
        signal: opts.signal,
      });
      const { ledger: merged, kept } = keepKnownColekaPrices(
        ledger,
        read(file),
      );
      write(file, merged);
      lines.push(
        `${label} : ${ledger.withPrintKey} tirages reliés sur ${ledger.uniqueItems} objets, ${ledger.withQuotation} cotes` +
          (kept ? `, ${kept} prix connu(s) gardé(s)` : ""),
      );
    } catch (error) {
      lines.push(
        `${label} : ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  return lines;
}
