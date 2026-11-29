/**
 * Liaison a posteriori d'un item manuel au catalogue (backlog P0 §4/§5,
 * `docs/backlog/2026-11-21-reconstruction-etageres.md`).
 *
 * Un objet ajouté hors catalogue (saisie libre, enrichissement providers) doit
 * pouvoir être rattaché quand une Sync fait entrer l'objet au catalogue. Deux
 * régimes, la règle d'or du barcode s'applique :
 *
 * - identifiant fort **et unique** (GTIN → un seul scellé) ⇒ lien automatique,
 *   tracé et réversible depuis la fiche ;
 * - titre seul ⇒ **proposition** à confirmer, jamais de lien automatique.
 *
 * Fonctions pures ici ; la persistance et le job sont dans
 * `jobs/catalogAutoLink.ts`.
 */
import type { PrintCandidate } from "@/types/providerModule";
import type { SealedSkuResolve } from "@/core/identify/resolveSealedSkuByBarcode";

export type CatalogLinkStatus = "proposed" | "linked" | "rejected" | "reverted";
export type CatalogLinkMethod = "barcode" | "title";

export type CatalogLinkTarget =
  | {
      kind: "print";
      key: string;
      providerId: string | null;
      title: string;
      reference: string | null;
      imageUrl: string | null;
      setCode: string | null;
    }
  | {
      kind: "sealed";
      key: string;
      packId: string;
      title: string | null;
      imageUrl: string | null;
    };

export type CatalogLinkDecision =
  | { action: "link"; method: "barcode"; target: CatalogLinkTarget }
  | {
      action: "propose";
      method: CatalogLinkMethod;
      targets: CatalogLinkTarget[];
    }
  | { action: "none" };

/** Au-delà, un titre est trop ambigu pour qu'une liste aide à choisir. */
export const MAX_TITLE_PROPOSALS = 5;

/**
 * Forme comparable d'un titre : casse, diacritiques et ponctuation retirés.
 * Aucune liste de mots : on compare ce qui est écrit, rien d'autre.
 */
export function normalizeCatalogTitle(
  value: string | null | undefined,
): string {
  return (value ?? "")
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function languageCompatible(
  itemLanguage: string | null | undefined,
  candidateLanguage: string | null | undefined,
): boolean {
  const a = itemLanguage?.trim().toLowerCase();
  const b = candidateLanguage?.trim().toLowerCase();
  return !a || !b || a === b;
}

export function printCandidateTarget(
  candidate: PrintCandidate,
): CatalogLinkTarget {
  return {
    kind: "print",
    key: candidate.printKey,
    providerId: candidate.providerId ?? null,
    title: candidate.title,
    reference: candidate.reference || null,
    imageUrl: candidate.thumbnailUrl ?? candidate.imageUrl ?? null,
    setCode: candidate.setCode ?? null,
  };
}

/**
 * Que faire d'un item sans lien catalogue, au vu de ce que le catalogue répond.
 *
 * `blockedKeys` : cibles déjà refusées ou annulées par l'utilisateur — une Sync
 * suivante ne doit ni les reproposer ni les relier à nouveau.
 *
 * `sealedPackId` : pack dont la Sync vient de tourner. Un GTIN sûr d'un autre
 * pack attend la Sync de ce pack-là (elle saura le rafraîchir).
 */
export function decideCatalogLink(input: {
  itemName: string;
  itemLanguage?: string | null;
  sealedByBarcode: SealedSkuResolve | null;
  sealedPackId?: string | null;
  titleCandidates: readonly PrintCandidate[];
  blockedKeys?: ReadonlySet<string>;
  describeSealed?: (
    productKey: string,
    packId: string,
  ) => { title: string | null; imageUrl: string | null };
}): CatalogLinkDecision {
  const blocked = input.blockedKeys ?? new Set<string>();
  const describe =
    input.describeSealed ?? (() => ({ title: null, imageUrl: null }));
  const sealedTarget = (productKey: string, packId: string) =>
    ({
      kind: "sealed",
      key: productKey,
      packId,
      ...describe(productKey, packId),
    }) satisfies CatalogLinkTarget;

  const sealed = input.sealedByBarcode;
  if (sealed?.confidence === "sure") {
    const inScope = !input.sealedPackId || sealed.packId === input.sealedPackId;
    if (inScope && !blocked.has(sealed.productKey)) {
      return {
        action: "link",
        method: "barcode",
        target: sealedTarget(sealed.productKey, sealed.packId),
      };
    }
  } else if (sealed?.confidence === "doubt") {
    const targets = sealed.hits
      .filter((hit) => !blocked.has(hit.productKey))
      .map((hit) => sealedTarget(hit.productKey, hit.packId));
    if (targets.length > 0) {
      return { action: "propose", method: "barcode", targets };
    }
  }

  const wanted = normalizeCatalogTitle(input.itemName);
  if (!wanted) return { action: "none" };
  const seen = new Set<string>();
  const targets: CatalogLinkTarget[] = [];
  for (const candidate of input.titleCandidates) {
    if (candidate.printed === false) continue;
    if (!candidate.printKey || seen.has(candidate.printKey)) continue;
    if (blocked.has(candidate.printKey)) continue;
    if (normalizeCatalogTitle(candidate.title) !== wanted) continue;
    if (!languageCompatible(input.itemLanguage, candidate.language)) continue;
    seen.add(candidate.printKey);
    targets.push(printCandidateTarget(candidate));
  }
  if (targets.length === 0 || targets.length > MAX_TITLE_PROPOSALS) {
    return { action: "none" };
  }
  return { action: "propose", method: "title", targets };
}

/** Champs d'identité qu'un lien écrit sur l'item — et qu'une annulation restaure. */
export type CatalogIdentitySnapshot = {
  kind: string;
  printKey: string | null;
  skuKey: string | null;
  skuName: string | null;
  setCode: string | null;
};

/**
 * Ce que le lien écrit sur l'item. Le titre, la cover et les champs saisis
 * restent ceux de l'utilisateur : seule l'identité catalogue est ajoutée.
 */
export function catalogLinkItemPatch(
  current: CatalogIdentitySnapshot,
  target: CatalogLinkTarget,
): Partial<CatalogIdentitySnapshot> {
  if (target.kind === "sealed") {
    return {
      kind: "sealed",
      skuKey: target.key,
      skuName: current.skuName ?? target.title,
    };
  }
  return {
    kind: "card",
    printKey: target.key,
    setCode: current.setCode ?? target.setCode,
  };
}

export function parseCatalogIdentitySnapshot(
  raw: string | null | undefined,
): CatalogIdentitySnapshot | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<CatalogIdentitySnapshot>;
    if (typeof value?.kind !== "string") return null;
    const str = (v: unknown) => (typeof v === "string" ? v : null);
    return {
      kind: value.kind,
      printKey: str(value.printKey),
      skuKey: str(value.skuKey),
      skuName: str(value.skuName),
      setCode: str(value.setCode),
    };
  } catch {
    return null;
  }
}

export type CatalogLinkRow = {
  id: string;
  status: string;
  method: string;
  targetKey: string;
  createdAt: Date | string;
  decidedAt?: Date | string | null;
};

/** Origine affichée sur la fiche (§4). */
export type ItemCatalogOrigin =
  | { kind: "catalogue" }
  | {
      kind: "linked";
      linkId: string;
      method: string;
      linkedAt: Date | string;
    }
  | { kind: "manual"; enriched: boolean; pendingProposals: number };

export function deriveItemCatalogOrigin(
  item: {
    printKey?: string | null;
    skuKey?: string | null;
    metadataId?: string | null;
  },
  links: readonly CatalogLinkRow[],
): ItemCatalogOrigin {
  const anchor = item.printKey?.trim() || item.skuKey?.trim() || "";
  if (anchor) {
    const linked = links.find(
      (link) => link.status === "linked" && link.targetKey === anchor,
    );
    if (linked) {
      return {
        kind: "linked",
        linkId: linked.id,
        method: linked.method,
        linkedAt: linked.decidedAt ?? linked.createdAt,
      };
    }
    return { kind: "catalogue" };
  }
  return {
    kind: "manual",
    enriched: Boolean(item.metadataId),
    pendingProposals: links.filter((link) => link.status === "proposed").length,
  };
}
