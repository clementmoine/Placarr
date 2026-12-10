import {
  resolveAttachmentDisplayKind,
  resolveAttachmentDisplayRegion,
  resolveCoverView,
  type AttachmentDisplayKind,
} from "@/core/enrich/media/attachmentDisplayLabels";
import {
  isAttachmentCoverPlatformMismatch,
  platformMatchRank,
} from "@/core/enrich/media/attachmentPlatformGate";
import type { ScoredAttachmentInput } from "@/core/enrich/media/attachmentDisplayTypes";
import { hammingDistance } from "@/core/enrich/media/coverConsensus";
import { shortestImageEdge } from "@/core/enrich/media/coverResolution";
import {
  isEditDerivativeUrl,
  urlsReferToSameLocalizedImage,
} from "@/core/enrich/media/coverUrl";
import {
  platformDiscInShell,
  platformRetailMedia,
} from "@/core/identify/platforms/platformList";
import type { LocaleRegion } from "@/core/locale/preference";
import type { AttachmentType } from "@/generated/prisma/browser";

/**
 * Flat attachment-shaped input for assembling a CSS 3D game box.
 * Matches gallery / metadata attachment fields without pulling Prisma.
 */
export type BoxFaceAttachment = {
  url?: string | null;
  type?: string | null;
  role?: string | null;
  title?: string | null;
  source?: string | null;
  sourceUrl?: string | null;
  /** Persisted at enrichment — survives /uploads localization. */
  platformKey?: string | null;
  /** Trait provider estampillé : jaquettes non-3D = scans à plat. */
  flatCoverScansSource?: boolean | null;
  /** dHash persisté (ADR-042) : rapproche deux photos de la même étiquette. */
  perceptualHash?: string | null;
  /** Dimensions mesurées : départagent deux faces de même rang (la plus nette). */
  width?: number | null;
  height?: number | null;
};

function isKnownFlatFace(attachment: BoxFaceAttachment): boolean {
  return (
    resolveCoverView({
      type: attachment.type || "image",
      role: attachment.role,
      title: attachment.title,
      url: attachment.url,
      source: attachment.source,
      flatCoverScansSource: attachment.flatCoverScansSource,
    }) === "2d"
  );
}

export type ResolvedBoxFaces =
  | {
      complete: true;
      front: string;
      back: string;
      spine: string;
    }
  | {
      complete: false;
      front?: string;
      back?: string;
      spine?: string;
    };

const REGION_PREFERENCE: LocaleRegion[] = ["fr", "eu", "wor", "uk", "us", "jp"];

type RankedCandidate = {
  url: string;
  region: LocaleRegion | null;
  attachment: BoxFaceAttachment;
};

function regionRank(
  region: LocaleRegion | null,
  preferred?: LocaleRegion | null,
): number {
  if (preferred && region === preferred) return -1;
  if (!region) return REGION_PREFERENCE.length + 1;
  const index = REGION_PREFERENCE.indexOf(region);
  return index === -1 ? REGION_PREFERENCE.length : index;
}

function faceKind(
  attachment: BoxFaceAttachment,
): "front" | "back" | "spine" | null {
  if (
    /^cart\s*-\s*back\b|^(?:vita card|game card|cartridge)\s*\(back\)$/i.test(
      attachment.title?.trim() ?? "",
    )
  )
    return null;
  const kind: AttachmentDisplayKind = resolveAttachmentDisplayKind({
    type: attachment.type || "image",
    role: attachment.role,
    title: attachment.title,
    source: attachment.source,
  });
  // Pre-rendered packshots (cover3d / grids) are not unfoldable box faces.
  if (kind === "cover") return "front";
  if (kind === "back") return "back";
  if (kind === "spine") return "spine";
  return null;
}

/**
 * Prefer shelf-platform faces, then region. Explicit foreign platforms (PC spine
 * on a PS2 shelf) are dropped when a preferred platform is set — better an
 * incomplete box than a confidently wrong one.
 */
function scoredBoxFace(
  attachment: BoxFaceAttachment,
): ScoredAttachmentInput | null {
  const url = attachment.url?.trim();
  if (!url) return null;
  return {
    type: (attachment.type || "image") as AttachmentType,
    role: attachment.role,
    title: attachment.title,
    url,
    platformKey: attachment.platformKey,
  };
}

function pickBestUrl(
  candidates: RankedCandidate[],
  preferredRegion?: LocaleRegion | null,
  preferredPlatformKey?: string | null,
): string | undefined {
  const eligible = preferredPlatformKey
    ? candidates.filter((c) => {
        const scored = scoredBoxFace(c.attachment);
        return (
          scored != null &&
          !isAttachmentCoverPlatformMismatch(scored, preferredPlatformKey)
        );
      })
    : candidates;
  if (eligible.length === 0) return undefined;

  const sorted = [...eligible].sort((a, b) => {
    const aScored = scoredBoxFace(a.attachment);
    const bScored = scoredBoxFace(b.attachment);
    const platformDelta =
      platformMatchRank(aScored!, preferredPlatformKey) -
      platformMatchRank(bScored!, preferredPlatformKey);
    if (platformDelta !== 0) return platformDelta;
    return (
      regionRank(a.region, preferredRegion) -
        regionRank(b.region, preferredRegion) ||
      // À rang égal, la plus nette : jamais l'ordre de lecture (E3, ADR-048).
      shortestImageEdge(b.attachment) - shortestImageEdge(a.attachment)
    );
  });
  return sorted[0]?.url;
}

function toCandidate(attachment: BoxFaceAttachment): RankedCandidate | null {
  const url = attachment.url?.trim();
  if (!url) return null;
  return {
    url,
    region: resolveAttachmentDisplayRegion({
      type: attachment.type || "image",
      role: attachment.role,
      title: attachment.title,
    }),
    attachment,
  };
}

/**
 * Resolve front / back / spine URLs for a rotatable CSS game box.
 *
 * Completeness is honest: all three faces required. A lone cover stays a flat
 * cover — never invent depth from a single packshot.
 */
export function resolveBoxFaces(
  attachments: readonly BoxFaceAttachment[],
  options?: {
    /** Fallback when no typed cover attachment exists (item.imageUrl). */
    fallbackFrontUrl?: string | null;
    /** Face déjà choisie pour cet exemplaire. La boîte garde cette image. */
    displayFrontUrl?: string | null;
    preferredRegion?: LocaleRegion | null;
    /** Shelf / metadata platform — drop foreign PC spines on a PS2 item, etc. */
    preferredPlatformKey?: string | null;
    /** Dos / tranche choisis par l'utilisateur (`Item.faces`, `itemFaces.ts`). */
    backOverrideUrl?: string | null;
    spineOverrideUrl?: string | null;
  },
): ResolvedBoxFaces {
  const preferred = options?.preferredRegion ?? null;
  const platform = options?.preferredPlatformKey ?? null;
  const fallback = options?.fallbackFrontUrl?.trim() || undefined;
  // Le choix de l'utilisateur est une donnée : il passe avant l'automatique.
  const backOverride = options?.backOverrideUrl?.trim() || undefined;
  const spineOverride = options?.spineOverrideUrl?.trim() || undefined;

  const pick = (eligible: (a: BoxFaceAttachment) => boolean) => {
    const fronts: RankedCandidate[] = [];
    const backs: RankedCandidate[] = [];
    const spines: RankedCandidate[] = [];
    const seen = new Set<string>();
    for (const attachment of attachments) {
      const candidate = toCandidate(attachment);
      if (!candidate || seen.has(candidate.url)) continue;
      const slot = faceKind(attachment);
      if (!slot || !eligible(attachment)) continue;
      seen.add(candidate.url);
      if (slot === "front") fronts.push(candidate);
      else if (slot === "back") backs.push(candidate);
      else spines.push(candidate);
    }
    return {
      front: pickBestUrl(fronts, preferred, platform),
      back: backOverride ?? pickBestUrl(backs, preferred, platform),
      spine: spineOverride ?? pickBestUrl(spines, preferred, platform),
    };
  };

  /*
    Boîtier 3D : uniquement des faces que la source déclare à plat. Une vue
    inconnue peut être un packshot en perspective — le replier sur une boîte
    donnerait une perspective dans la perspective. Mieux vaut pas de boîte.
  */
  const flat = pick(isKnownFlatFace);
  let flatFront = flat.front;
  if (options?.displayFrontUrl !== undefined) {
    const display = options.displayFrontUrl?.trim();
    const matching = display
      ? findShownAttachment(attachments, display)
      : undefined;
    flatFront =
      display && (!matching || isKnownFlatFace(matching)) ? display : undefined;
  } else if (!flatFront && fallback && flat.back && flat.spine) {
    // L'Affiche classée ne sert de face que si elle n'est pas une image de
    // vue inconnue ou 3D de la galerie (une image propre à l'utilisateur, hors
    // galerie, reste son choix).
    const match = attachments.find(
      (attachment) =>
        attachment.url?.trim() &&
        urlsReferToSameLocalizedImage(attachment.url.trim(), fallback),
    );
    if (!match || isKnownFlatFace(match)) flatFront = fallback;
  }
  if (flatFront && flat.back && flat.spine) {
    return {
      complete: true,
      front: flatFront,
      back: flat.back,
      spine: flat.spine,
    };
  }

  // Pas de boîte complète : faces partielles (objet 3D sans tranche).
  const any = pick(() => true);
  const front = options?.displayFrontUrl !== undefined ? flatFront : any.front;
  return {
    complete: false,
    ...(front ? { front } : {}),
    ...(any.back ? { back: any.back } : {}),
    ...(any.spine ? { spine: any.spine } : {}),
  };
}

export type BoxFaceSlot = "back" | "spine";

/**
 * Faces d'emballage que l'édition propose toujours, qu'une source les ait
 * fournies ou non : un onglet vide est l'endroit où l'utilisateur dépose la
 * pièce manquante (une tranche, un dos). Selon le support et son état :
 * boîte de jeu ou de film → dos et tranche ; CD, vinyle → dos (pas de
 * tranche) ; objet loose (cartouche, disque nu) → aucune.
 */
export function editableBoxFaceSlots(input: {
  shelfType?: string | null;
  condition?: string | null;
}): BoxFaceSlot[] {
  if (input.condition === "loose") return [];
  switch (input.shelfType) {
    case "games":
    case "movies":
      return ["back", "spine"];
    case "musics":
      return ["back"];
    default:
      return [];
  }
}

/**
 * Recto + dos sans tranche connue (jeu dont aucune source ne donne la
 * tranche, pochette de vinyle, CD…) : un objet 3D avec son épaisseur et un
 * chant nu — rien n'est inventé. Plus de vue recto/verso à plat.
 */
export function resolveSpinelessCaseFaces(
  faces: ResolvedBoxFaces,
  options?: { preferredFrontUrl?: string | null },
): { front: string; back: string } | null {
  if (faces.complete) return null;
  if (!faces.back) return null;
  const preferred = options?.preferredFrontUrl?.trim() || undefined;
  const front = preferred || faces.front;
  if (!front) return null;
  if (urlsReferToSameLocalizedImage(front, faces.back)) return null;
  return { front, back: faces.back };
}

/**
 * Un vrai disque pour le Disc3D : déclaré disque, ou « support » sur une
 * plateforme à disque optique (l'image elle-même ne portait pas sa plateforme).
 * Une cartouche n'est jamais un disque.
 */
function isDiscKindFor(
  kind: AttachmentDisplayKind,
  platformKey?: string | null,
): boolean {
  if (kind === "disc") return true;
  return kind === "media" && platformRetailMedia(platformKey) === "optical";
}

/**
 * Best disc / support art URL for a loose Disc3D hero, or null when none.
 * When `preferredUrl` matches a disc attachment (user gallery pin), honor it
 * instead of re-ranking region/platform — same contract as getCoverImage pins.
 */
export function resolveDiscFace(
  attachments: readonly BoxFaceAttachment[],
  options?: {
    preferredRegion?: LocaleRegion | null;
    preferredPlatformKey?: string | null;
    preferredUrl?: string | null;
  },
): string | null {
  const candidates: RankedCandidate[] = [];
  const seen = new Set<string>();

  for (const attachment of attachments) {
    const candidate = toCandidate(attachment);
    if (!candidate || seen.has(candidate.url)) continue;
    const kind: AttachmentDisplayKind = resolveAttachmentDisplayKind({
      type: attachment.type || "image",
      role: attachment.role,
      title: attachment.title,
      source: attachment.source,
      platformKey: attachment.platformKey,
    });
    if (!isDiscKindFor(kind, options?.preferredPlatformKey)) continue;
    seen.add(candidate.url);
    candidates.push(candidate);
  }

  const preferred = options?.preferredUrl?.trim() || null;
  if (preferred) {
    const pinned = candidates.find((candidate) =>
      urlsReferToSameLocalizedImage(candidate.url, preferred),
    );
    if (pinned) return pinned.url;
    // Pin may be a localized /uploads copy not yet mirrored on the attachment
    // url field — still prefer it when it is the user's selected disc image.
    for (const attachment of attachments) {
      const url = attachment.url?.trim();
      if (!url || !urlsReferToSameLocalizedImage(url, preferred)) continue;
      const kind: AttachmentDisplayKind = resolveAttachmentDisplayKind({
        type: attachment.type || "image",
        role: attachment.role,
        title: attachment.title,
        source: attachment.source,
      });
      if (isDiscKindFor(kind, options?.preferredPlatformKey)) return preferred;
    }
  }

  return (
    pickBestUrl(
      candidates,
      options?.preferredRegion ?? null,
      options?.preferredPlatformKey ?? null,
    ) ?? null
  );
}

/** Select a cartridge front without treating a box or the cartridge's top as its face. */
export function resolveCartridgeFace(
  attachments: readonly BoxFaceAttachment[],
  options?: Parameters<typeof resolveDiscFace>[1],
): string | null {
  const platform = options?.preferredPlatformKey;
  const candidates = attachments.flatMap((attachment) => {
    const kind = resolveAttachmentDisplayKind({
      ...attachment,
      type: attachment.type || "image",
    });
    if (
      kind !== "cart" &&
      !(kind === "media" && platformRetailMedia(platform) === "cartridge")
    ) {
      return [];
    }
    const candidate = toCandidate(attachment);
    return candidate ? [candidate] : [];
  });
  const pinned = options?.preferredUrl;
  if (pinned) {
    const candidate = candidates.find(
      ({ url, attachment }) =>
        urlsReferToSameLocalizedImage(url, pinned) &&
        !isAttachmentCoverPlatformMismatch(
          scoredBoxFace(attachment)!,
          platform,
        ),
    );
    if (candidate) return candidate.url;
  }
  return pickBestUrl(candidates, options?.preferredRegion, platform) ?? null;
}

/** Use the displayed cover only when it represents the media in the shell. */
export function resolveDisplayedShellFace(
  attachments: readonly BoxFaceAttachment[],
  displayedUrl: string | null | undefined,
  platformKey: string | null | undefined,
): string | null {
  if (!displayedUrl) return null;
  const resolveFace = platformDiscInShell(platformKey)
    ? resolveDiscFace
    : resolveCartridgeFace;
  const face = resolveFace(attachments, {
    preferredPlatformKey: platformKey,
    preferredUrl: displayedUrl,
  });
  return face && urlsReferToSameLocalizedImage(face, displayedUrl)
    ? displayedUrl
    : null;
}

export type CartridgeFaceFingerprint = { url: string; hash: string };

function cartridgeKind(attachment: BoxFaceAttachment): AttachmentDisplayKind {
  return resolveAttachmentDisplayKind({
    ...attachment,
    type: attachment.type || "image",
  });
}

/** L'attachement affiché : l'URL exacte d'abord, puis la même image. */
function findShownAttachment(
  attachments: readonly BoxFaceAttachment[],
  url: string,
): BoxFaceAttachment | undefined {
  return (
    attachments.find((attachment) => attachment.url === url) ??
    attachments.find((attachment) =>
      urlsReferToSameLocalizedImage(attachment.url ?? "", url),
    )
  );
}

/** La coque régionale suit le scan affiché, quelle que soit la langue de l'interface. */
export function cartridgeRenderKey(
  platformKey: string | null,
  attachments: readonly BoxFaceAttachment[],
  faceUrl: string | null | undefined,
): string | null {
  if (!faceUrl || (platformKey !== "nes" && platformKey !== "snes")) {
    return platformKey;
  }
  const face = findShownAttachment(attachments, faceUrl);
  if (!face) return platformKey;
  const region = resolveAttachmentDisplayRegion({
    type: face.type || "image",
    role: face.role,
  });
  if (platformKey === "nes" && region === "jp") return "famicom";
  if (platformKey === "snes" && region === "us") return "snes-us";
  return platformKey;
}

/**
 * Étiquette de tranche (le dessus) d'une cartouche, ou `null`.
 *
 * Une source qui publie la face et la tranche de chaque variante d'étiquette
 * les range sur la même fiche : la tranche suit la face affichée quand elle
 * vient de cette variante ; sinon celle dont la face ressemble le plus à la
 * face affichée (empreintes perceptuelles) ; sinon la mieux classée par
 * région et plateforme.
 */
export function resolveCartridgeEnd(
  attachments: readonly BoxFaceAttachment[],
  options?: Parameters<typeof resolveDiscFace>[1] & {
    faceUrl?: string | null;
    /** Empreinte lue sur la face affichée quand son attachement n'en a pas. */
    faceFingerprint?: CartridgeFaceFingerprint | null;
  },
): string | null {
  const ends = attachments.flatMap((attachment) => {
    if (cartridgeKind(attachment) !== "cartEnd") return [];
    const candidate = toCandidate(attachment);
    return candidate ? [candidate] : [];
  });
  if (ends.length === 0) return null;
  const sibling = (front: BoxFaceAttachment) => {
    const sourceUrl = front.sourceUrl?.trim();
    if (sourceUrl) {
      const sameRecord = ends.find(
        ({ attachment }) =>
          attachment.source === front.source &&
          attachment.sourceUrl?.trim() === sourceUrl,
      );
      if (sameRecord) return sameRecord;
    }
    const title = front.title?.trim();
    if (!title) return undefined;
    return ends.find(
      ({ attachment }) =>
        attachment.source === front.source &&
        (!sourceUrl || !attachment.sourceUrl?.trim()) &&
        attachment.title?.trim() === title,
    );
  };
  const faceUrl = options?.faceUrl?.trim();
  const face = faceUrl ? findShownAttachment(attachments, faceUrl) : undefined;
  const own = face ? sibling(face) : undefined;
  if (own) return own.url;
  const fingerprint = options?.faceFingerprint;
  const hash =
    face?.perceptualHash ||
    (fingerprint && fingerprint.url === faceUrl ? fingerprint.hash : null);
  if (hash) {
    const nearest = attachments
      .flatMap((front) => {
        const end = front.perceptualHash ? sibling(front) : undefined;
        if (!end || cartridgeKind(front) !== "cart") return [];
        return [
          { end, distance: hammingDistance(hash, front.perceptualHash!) },
        ];
      })
      .sort((a, b) => a.distance - b.distance)[0];
    if (nearest) return nearest.end.url;
  }
  return (
    pickBestUrl(
      ends,
      options?.preferredRegion,
      options?.preferredPlatformKey,
    ) ?? null
  );
}

/** Un scan catalogue inclut la coque, un recadrage ou un import contient l’étiquette. */
export function cartridgeEndOverrideIsLabel(
  attachments: readonly BoxFaceAttachment[],
  url: string | null | undefined,
): boolean {
  if (!url) return false;
  if (isEditDerivativeUrl(url)) return true;
  const attachment = findShownAttachment(attachments, url);
  return !attachment || cartridgeKind(attachment) !== "cartEnd";
}

/** Le rendu 3D cadre une étiquette seule (`label-…`) sur tout l'autocollant ;
 * une photo du support entier est recadrée sur sa zone d'étiquette. */
export type CartridgeFaceFit = "label" | "photo";

export function cartridgeFaceFit(
  attachments: readonly BoxFaceAttachment[],
  url: string | null | undefined,
): CartridgeFaceFit {
  if (!url) return "photo";
  // L'URL exacte d'abord : la comparaison « même image » ignore la query, et
  // un script de médias (`…php?media=…`) y range l'étiquette et la photo.
  const face = findShownAttachment(attachments, url);
  const role = face?.role?.trim().toLowerCase() ?? "";
  return role === "label" || role.startsWith("label-") ? "label" : "photo";
}
