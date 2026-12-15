/**
 * Lecture du hub Catalogue : onglets **franchise → ligne de produit**, depuis
 * les packs que les providers ont annoncés (`catalog.hubPacks`, ADR-050).
 * Aucun pack n'est déclaré ici.
 *
 * Module sans dépendance serveur : le code navigateur l'importe directement.
 * Le code serveur passe par `@/lib/admin/cataloguePacks`, qui charge d'abord
 * le registre des providers — c'est lui qui annonce.
 */
import { announcedCataloguePacks } from "@/core/catalog/cataloguePackStore";
import {
  narutoCatalogueLineForCard as narutoLineForCard,
  narutoCatalogueLineForSealed as narutoLineForSealed,
  type NarutoCardLine,
} from "@/providers/naruto/narutocarddass/packs";
import type {
  CatalogueBrowseScope,
  CatalogueFranchise,
  CatalogueFranchiseId,
  CatalogueLineFamily,
  CataloguePackId,
  CataloguePackInfo,
} from "@/types/cataloguePack";

export {
  CATALOGUE_EXTRACT_DBS_FACES_TIMEOUT_MS,
  CATALOGUE_EXTRACT_FULL_TIMEOUT_MS,
  CATALOGUE_EXTRACT_SCOPES,
  CATALOGUE_EXTRACT_TIMEOUT_MS,
} from "@/types/cataloguePack";
export type {
  CatalogueBrowseScope,
  CatalogueExtractScope,
  CatalogueExtractTarget,
  CatalogueFranchise,
  CatalogueFranchiseId,
  CatalogueLineFamily,
  CataloguePackExtract,
  CataloguePackId,
  CataloguePackInfo,
  CataloguePackPostExtract,
} from "@/types/cataloguePack";

/** Naruto disk / verso line — same game, different back and sealed SKUs. */
export type CatalogueCardLine = NarutoCardLine;

const UNGROUPED_LINE_FAMILY_ID = "other";

/**
 * Regroupe les lignes d'une franchise par `lineFamily`. Les packs sans famille
 * tombent dans un groupe « Autres » en fin de liste.
 */
export function catalogueLineFamilies(
  lines: readonly CataloguePackInfo[],
): CatalogueLineFamily[] {
  const families: CatalogueLineFamily[] = [];
  const indexById = new Map<string, number>();
  const ungrouped: CataloguePackInfo[] = [];

  for (const line of lines) {
    const family = line.lineFamily;
    if (!family) {
      ungrouped.push(line);
      continue;
    }
    const existing = indexById.get(family.id);
    if (existing === undefined) {
      indexById.set(family.id, families.length);
      families.push({
        id: family.id,
        labelFr: family.labelFr,
        labelEn: family.labelEn,
        lines: [line],
      });
      continue;
    }
    const row = families[existing]!;
    families[existing] = { ...row, lines: [...row.lines, line] };
  }

  if (ungrouped.length > 0) {
    families.push({
      id: UNGROUPED_LINE_FAMILY_ID,
      labelFr: "Autres",
      labelEn: "Other",
      lines: ungrouped,
    });
  }
  return families;
}

/** Packs du hub, dans l'ordre annoncé (`hubOrder`). */
export function cataloguePacks(): readonly CataloguePackInfo[] {
  return announcedCataloguePacks();
}

export function cataloguePackIds(): readonly CataloguePackId[] {
  return cataloguePacks().map((pack) => pack.id);
}

export function isCataloguePackId(value: unknown): value is CataloguePackId {
  return typeof value === "string" && cataloguePackIds().includes(value);
}

export function cataloguePackInfo(
  id: string | null | undefined,
): CataloguePackInfo | null {
  if (!id) return null;
  return cataloguePacks().find((pack) => pack.id === id) ?? null;
}

export function catalogueFranchises(): CatalogueFranchise[] {
  const lines = new Map<CatalogueFranchiseId, CataloguePackInfo[]>();
  const labels = new Map<
    CatalogueFranchiseId,
    { labelFr: string; labelEn: string }
  >();
  for (const pack of cataloguePacks()) {
    const list = lines.get(pack.franchiseId);
    if (list) {
      list.push(pack);
      continue;
    }
    lines.set(pack.franchiseId, [pack]);
    labels.set(pack.franchiseId, {
      labelFr: pack.franchiseLabelFr,
      labelEn: pack.franchiseLabelEn,
    });
  }
  return [...lines.entries()].map(([id, packLines]) => {
    const label = labels.get(id)!;
    return {
      id,
      labelFr: label.labelFr,
      labelEn: label.labelEn,
      lines: packLines,
    };
  });
}

export function catalogueFranchiseForPack(
  packId: string | null | undefined,
): CatalogueFranchise | null {
  const pack = cataloguePackInfo(packId);
  if (!pack) return null;
  return (
    catalogueFranchises().find((row) => row.id === pack.franchiseId) ?? null
  );
}

/** Packs whose foil dump can come from an Android APK (store fetch). */
export function catalogueApkPacks(): CataloguePackInfo[] {
  return cataloguePacks().filter(
    (pack) => pack.hasFoilMeta && typeof pack.androidPackageId === "string",
  );
}

export function cataloguePackForExtractTarget(
  target: string | null | undefined,
): CataloguePackInfo | null {
  if (!target) return null;
  return cataloguePacks().find((pack) => pack.extractTarget === target) ?? null;
}

export function foilExtractNeedsApk(
  target: string | null | undefined,
): boolean {
  const pack = cataloguePackForExtractTarget(target);
  if (!pack) return true;
  return pack.catalogueOnly !== true;
}

export function resolveCataloguePackId(
  slug: string | null | undefined,
): CataloguePackId | null {
  const raw = (slug ?? "").trim().toLowerCase();
  if (!raw) return null;
  if (cataloguePackIds().includes(raw)) return raw;
  if (raw === "naruto/ccg" || raw === "naruto/en-ccg") return "naruto/carddass";
  const wanted = raw.replace(/[^a-z0-9]/g, "");
  if (!wanted) return null;
  const mapped = cataloguePacks().find((pack) =>
    pack.aliases?.includes(wanted),
  )?.id;
  if (mapped) return mapped;
  const prefixed = cataloguePackIds().filter((id) =>
    id.replace(/[^a-z0-9]/g, "").startsWith(wanted),
  );
  return prefixed.length === 1 ? prefixed[0]! : null;
}

export function resolveCatalogueScope(
  value: string | null | undefined,
  pack: CataloguePackInfo,
): CatalogueBrowseScope {
  const raw = (value ?? "").trim().toLowerCase();
  if (
    raw === "sealed" ||
    raw === "scelles" ||
    raw === "scellés" ||
    raw === "products"
  ) {
    // Arcade / sticker lines (Data Carddass, …) have no retail sealed SKUs.
    if (pack.hasSealedProducts === false) {
      return pack.hasFoilEffects ? pack.defaultScope : "all";
    }
    return "sealed";
  }
  if (
    raw === "documents" ||
    raw === "document" ||
    raw === "docs" ||
    raw === "pdf"
  ) {
    return "documents";
  }
  if (
    raw === "stories" ||
    raw === "story" ||
    raw === "storytelling" ||
    raw === "saviez" ||
    raw === "didyouknow"
  ) {
    return "stories";
  }
  if (!pack.hasFoilEffects) return "all";
  if (raw === "all" || raw === "toutes" || raw === "cards") return "all";
  /*
    Internal id stays `foils` (bookmarks). UI label is Rendu / Render — also
    sachets and future box / disc previews.
  */
  if (
    raw === "foils" ||
    raw === "foil" ||
    raw === "effects" ||
    raw === "effect" ||
    raw === "rendu" ||
    raw === "render" ||
    raw === "renders"
  ) {
    return "foils";
  }
  return pack.defaultScope;
}

/**
 * URL semantics of switching the active Catalogue tab. A pack change must drop
 * a material that does not exist in the next pack, and force `scope=all` on a
 * pack with no render playroom — otherwise the browser opens on an empty Rendu.
 */
export function applyCataloguePackParams(
  params: URLSearchParams,
  packId: string,
): void {
  params.set("pack", packId);
  params.delete("material");
  const next = cataloguePackInfo(packId);
  const scope = params.get("scope");
  if (next?.hasSealedProducts === false && scope === "sealed") {
    params.set("scope", next.hasFoilEffects ? next.defaultScope : "all");
    if (params.get("scope") === "foils") params.delete("scope");
  } else if (scope === "documents" || scope === "stories") {
    // Documents / storytelling desks exist for every pack line — keep.
  } else if (next && !next.hasFoilEffects) {
    if (scope !== "sealed") params.set("scope", "all");
  } else if (next?.defaultScope === "foils") {
    if (scope !== "sealed" && scope !== "all") {
      params.delete("scope");
    }
  }
}

/**
 * Deep-link into Admin → Catalogue on a pack or non-pack corpus id
 * (`?pack=` accepts both — see TcgEffectsPanel).
 */
export function adminCatalogueHref(packOrCorpusId: string): string {
  const params = new URLSearchParams();
  params.set("tab", "catalogue");
  applyCataloguePackParams(params, packOrCorpusId);
  return `/admin?${params.toString()}`;
}

/** Most-scoped Catalogue URL for a foil / extract worker target. */
export function adminCatalogueHrefForExtractTarget(
  target: string | null | undefined,
): string | null {
  const pack = cataloguePackForExtractTarget(target);
  return pack ? adminCatalogueHref(pack.id) : null;
}

/**
 * Catalogue pack behind a catalog corpus. `ProviderCatalogHooks.dataPack` is
 * the pack id, so core never has to know provider names — keeping this side
 * provider-blind (see `blindnessGuard`).
 */
export function cataloguePackForDataPack(
  dataPack: string | null | undefined,
): CataloguePackInfo | null {
  return cataloguePackInfo(dataPack);
}

/** Disk pack behind a Catalogue tab. */
export function catalogueCorpusPack(packId: string): string {
  if (packId === "naruto/en-ccg") return "naruto/carddass";
  return packId;
}

export function narutoCatalogueLineForCard(
  card: string,
  set?: string,
): CatalogueCardLine {
  return narutoLineForCard(card, set);
}

export function narutoCatalogueLineForSealed(entry: {
  lang?: string | null;
  setCode?: string | null;
  slug: string;
}): CatalogueCardLine {
  return narutoLineForSealed(entry);
}
