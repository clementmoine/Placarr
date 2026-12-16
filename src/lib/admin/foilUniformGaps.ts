/**
 * Uniformes qu'un fragment dumpé lit et que rien ne pose, pour tous les packs
 * d'effets. Un seul contrôle pour tous : le contrat du pack (`listMaterials`,
 * `material`, `assetBase`) suffit, aucun jeu n'est nommé.
 */
import type { EffectPackModule } from "@/core/render/foil/types";
import { unsetFragmentUniforms } from "@/core/render/foil/unsetUniforms";
import type { FoilGapItem } from "@/types/cataloguePackHooks";

type AuditedPack = Pick<
  EffectPackModule,
  "id" | "assetBase" | "listMaterials" | "material"
>;

/** `/assets/<pack>` → `<pack>`, le dossier sous `data/`. */
export function effectPackDataId(pack: Pick<AuditedPack, "assetBase">): string {
  return pack.assetBase.replace(/^\/assets\//, "");
}

export function foilUniformGaps(
  packs: readonly AuditedPack[],
  /** Source d'un fragment du dump, `null` s'il n'est pas sur disque. */
  readFragment: (dataPack: string, fragment: string) => string | null,
): FoilGapItem[] {
  return packs.flatMap((pack) => {
    const readers = new Map<string, Set<string>>();
    for (const name of pack.listMaterials()) {
      const material = pack.material(name);
      if (!material) continue;
      for (const fragment of [material.fragment, material.fragmentTime]) {
        const source =
          fragment && readFragment(effectPackDataId(pack), fragment);
        if (!source) continue;
        for (const uniform of unsetFragmentUniforms(source, material)) {
          const names = readers.get(uniform) ?? new Set<string>();
          readers.set(uniform, names.add(name));
        }
      }
    }
    return [...readers].map(([uniform, names]) => ({
      id: `${pack.id}-uniform-${uniform}`,
      section: "webgl-unset-uniform",
      detail: `${pack.id}: ${uniform} is read by ${[...names].join(", ")} but nothing sets it (stays 0)`,
    }));
  });
}
