import { applyCataloguePackParams } from "@/lib/admin/cataloguePackQueries";

export type CatalogueKind = "tcg" | "games" | "logos";

/** Ce que montre le Catalogue : une ligne de cartes, un index de jeux, les logos. */
export type CatalogueTarget = { kind: CatalogueKind; id: string };

/** `view` sert aussi à la disposition des foils : toute autre valeur = cartes. */
export function catalogueKindFromView(view: string | null): CatalogueKind {
  return view === "games" || view === "logos" ? view : "tcg";
}

export function catalogueTargetValue(target: CatalogueTarget): string {
  return `${target.kind}:${target.id}`;
}

export function catalogueTargetFromValue(value: string): CatalogueTarget {
  const split = value.indexOf(":");
  return {
    kind: catalogueKindFromView(value.slice(0, split)),
    id: value.slice(split + 1),
  };
}

/** Porte la cible dans l'adresse, sans les réglages propres à la précédente. */
export function applyCatalogueTarget(
  params: URLSearchParams,
  target: CatalogueTarget,
): void {
  params.set("tab", "catalogue");
  if (target.kind === "tcg") {
    if (catalogueKindFromView(params.get("view")) !== "tcg") {
      params.delete("view");
    }
    applyCataloguePackParams(params, target.id);
    return;
  }
  for (const key of ["pack", "scope", "material", "pair"]) params.delete(key);
  params.set("view", target.kind);
  if (target.id) params.set("pack", target.id);
}
