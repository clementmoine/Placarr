/**
 * Plan d'extraction Lorcana pour l'admin : quels fournisseurs lancer selon
 * qu'un APK est posé ou non.
 */
import path from "node:path";

import { fileExists } from "@/lib/fs/fileExists";
import { packApksDir } from "@/lib/packPaths";
import type {
  CataloguePackExtractPlan,
  CataloguePackExtractPlanInput,
} from "@/types/cataloguePackHooks";

import { LORCANA_PACK_ID } from "./indexStore";

async function preferredLorcanaApk(): Promise<string | null> {
  const dir = packApksDir(LORCANA_PACK_ID);
  for (const name of ["base.apk", "split_UnityDataAssetPack.apk"]) {
    const full = path.join(dir, name);
    if (await fileExists(full)) return full;
  }
  return null;
}

export function lorcanaExtractProviders(opts: {
  hasApk: boolean;
  skipUnity?: boolean;
}): string[] {
  const providers = ["lorcanaweb", "lorcanacards", "lorcanaproducts"];
  if (opts.hasApk && !opts.skipUnity) providers.push("lorcanamobile");
  return providers;
}

export async function lorcanaExtractPlan(
  input: CataloguePackExtractPlanInput,
): Promise<CataloguePackExtractPlan> {
  const apk = await preferredLorcanaApk();
  const providers = lorcanaExtractProviders({
    hasApk: Boolean(apk),
    skipUnity: input.skipUnity,
  });
  const argv = ["--providers", ...providers, ...input.skipArgs];
  const prelude: string[] = [...input.resumePrelude];
  if (apk && !input.skipUnity) {
    argv.push("--apk", apk);
    prelude.push(`apk=${apk}`);
  } else if (!apk) {
    prelude.push(
      "skip Unity: no APK under data/lorcana/staging/apks/ (web + cards + products)",
    );
  } else {
    prelude.push("skip Unity: APK unchanged — web + cards + products");
  }
  prelude.push(
    "produits scellés lorcards.fr (famille TCG Cards) — HTML déjà là = reprise",
  );
  return { argv, prelude };
}
