/**
 * Scène d'un client foil (ADR-053) : ce qu'un fragment extrait attend autour
 * de lui (mesh, pose, caméra, lumière, globaux), lu dans le client par
 * l'extraction du pack et rangé dans `data/<pack>/foil/scene.json`.
 *
 * Le pack attache la scène à ses matériaux (`FoilMaterial.scene`) ; le
 * renderer l'applique sans savoir de quel jeu elle vient. Seule la notion
 * `mesh.uvRect` est branchée ; les autres arrivent tranche par tranche.
 */

import type { UvRect } from "@/core/render/unity/cardCrop";

/**
 * Une valeur de scène et sa preuve (fichier et symbole du client).
 * `value: null` : non trouvée, le moteur garde son comportement neutre.
 * `source: null` avec une valeur : déclaration manuelle d'un pack, non
 * attestée. L'extraction n'écrit jamais ce cas.
 */
export type FoilAttested<T> = { value: T | null; source: string | null };

export type FoilScene = {
  mesh: {
    /**
     * Rectangle des UV du mesh de carte sur sa texture. Les fragments
     * calculent leurs motifs dans ces UV, pas dans 0..1.
     */
    uvRect: FoilAttested<UvRect>;
  };
};

/** Forme de `scene.json`. */
export type FoilSceneFile = FoilScene & { version: number };

export const FOIL_SCENE_VERSION = 1;

const UNKNOWN = { value: null, source: null } as const;

function record(raw: unknown): Record<string, unknown> | null {
  return raw && typeof raw === "object"
    ? (raw as Record<string, unknown>)
    : null;
}

function uvRect(raw: unknown): UvRect | null {
  const r = record(raw);
  if (!r) return null;
  const { u0, v0, u1, v1 } = r;
  if (
    ![u0, v0, u1, v1].every((n) => typeof n === "number" && Number.isFinite(n))
  ) {
    return null;
  }
  const rect = { u0, v0, u1, v1 } as UvRect;
  return rect.u1 > rect.u0 && rect.v1 > rect.v0 ? rect : null;
}

/** `scene.json` relu ; `null` quand le fichier est absent ou illisible. */
export function parseFoilScene(raw: unknown): FoilScene | null {
  const file = record(raw);
  if (!file) return null;
  const entry = record(record(file.mesh)?.uvRect);
  const value = uvRect(entry?.value);
  if (!value) return { mesh: { uvRect: UNKNOWN } };
  const source = typeof entry?.source === "string" ? entry.source : null;
  return { mesh: { uvRect: { value, source } } };
}

/**
 * Du quad unité aux UV du mesh : `(décalage u, décalage v, étendue u,
 * étendue v)`. L'identité quand la scène ne donne pas de rectangle.
 */
export function meshUvTransform(
  scene: FoilScene | null | undefined,
): [number, number, number, number] {
  const rect = scene?.mesh.uvRect.value;
  if (!rect) return [0, 0, 1, 1];
  return [rect.u0, rect.v0, rect.u1 - rect.u0, rect.v1 - rect.v0];
}
