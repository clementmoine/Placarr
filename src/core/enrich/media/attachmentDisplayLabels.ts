import {
  resolveLocaleRegion,
  type LocaleRegion,
} from "@/core/locale/preference";
import { coverSourceHintsIndicate2d } from "@/core/enrich/media/coverPerspective";
import { platformRetailMedia } from "@/core/identify/platforms/platformList";
import { FACE_SITE_DUMP_LABELS } from "@/providers/shared/faceDumpSiteLabels";
import { foldDiacritics } from "@/lib/text/fold";

export type AttachmentDisplayLocale = "fr" | "en";

export type AttachmentDisplayKind =
  | "cover"
  | "face"
  | "back"
  | "disc"
  /** Cartouche / carte de jeu. */
  | "cart"
  /** Étiquette de tranche d'une cartouche (le dessus, lisible rangée). */
  | "cartEnd"
  /** Support (disque ou cartouche) dont le média n'est pas connu. */
  | "media"
  | "spine"
  /** Notice, livret. */
  | "manual"
  /** Page intérieure (planche de BD, page de livre). */
  | "page"
  /** Affiche de l'œuvre (film, série), pas la jaquette de l'édition. */
  | "poster"
  | "cover3d"
  | "grid"
  | "grid3d"
  | "screenshot"
  | "background"
  | "logo"
  | "artwork"
  | "banner"
  | "flyer"
  | "image"
  | "barcode";

export type AttachmentLabelInput = {
  type: string;
  role?: string | null;
  title?: string | null;
  source?: string | null;
  /**
   * Asset URL — used when role is missing to recover a print language from
   * `/assets/…/prints/{stem}-{lang}/face` (TCG live face roles).
   */
  url?: string | null;
  /**
   * Provider display label (registry `info.label`) stamped onto the attachment
   * server-side (see `@/core/catalog/sourceTraits`). The chip label reads
   * this so this client-safe module carries no provider-id→label map. Absent for
   * non-provider tags (handled below) and for unknown sources (title-cased).
   */
  providerLabel?: string | null;
  /**
   * All contributor source ids/labels collected when the same image URL was
   * seen from several providers. Display-ready names preferred; raw ids are
   * title-cased as a fallback.
   */
  sourceNames?: string[] | null;
  gridStyleCoverLabelsSource?: boolean;
  /**
   * La source déclare ses jaquettes non-3D comme des scans à plat (trait
   * `flatCoverScans`, estampillé côté serveur). Voir `resolveCoverView`.
   */
  flatCoverScansSource?: boolean | null;
  /**
   * Plateforme de l'image (persistée à l'enrichissement) : départage un
   * « support » en disque ou cartouche via `platformRetailMedia`.
   */
  platformKey?: string | null;
  /** `listing_photo` / `user_photo` ⇒ c'est une photo (provenance déclarée). */
  coverProvenance?: string | null;
};

/** Vue d'une jaquette : à plat, packshot 3D, ou inconnue (`null`). */
export type CoverView = "2d" | "3d";

// Synthetic, non-provider attachment sources (not registry providers, so no
// `info.label`); these keep an explicit display label here — except `merged`,
// which must not appear as a fake "provider" in the sources tooltip.
const SOURCE_TAG_LABELS: Record<string, string> = {
  barcode: "Scan",
  metadata: "Metadata",
  user: "Perso",
};

const HIDDEN_PROVIDER_SOURCE_TAGS = new Set(["merged"]);

const KIND_LABELS: Record<
  AttachmentDisplayLocale,
  Record<AttachmentDisplayKind, string>
> = {
  fr: {
    cover: "Jaquette",
    face: "Face",
    back: "Dos",
    disc: "Disque",
    cart: "Cartouche",
    cartEnd: "Tranche de cartouche",
    media: "Support",
    spine: "Tranche",
    manual: "Notice",
    page: "Planche",
    poster: "Affiche de l'œuvre",
    cover3d: "Packshot",
    grid: "Grille",
    grid3d: "Grille 3D",
    screenshot: "Capture",
    background: "Fond",
    logo: "Logo",
    artwork: "Artwork",
    banner: "Bannière",
    flyer: "Flyer",
    image: "Image",
    barcode: "Scan",
  },
  en: {
    cover: "Cover",
    face: "Face",
    back: "Back",
    disc: "Disc",
    cart: "Cartridge",
    cartEnd: "Cartridge end",
    media: "Media",
    spine: "Spine",
    manual: "Manual",
    page: "Page",
    poster: "Poster",
    cover3d: "Packshot",
    grid: "Grid",
    grid3d: "3D grid",
    screenshot: "Screenshot",
    background: "Background",
    logo: "Logo",
    artwork: "Artwork",
    banner: "Banner",
    flyer: "Flyer",
    image: "Image",
    barcode: "Scan",
  },
};

/**
 * Une image de face de boîte dont la vue n'est pas connue : ni « jaquette »
 * (à plat) ni « packshot » (3D) tant que la source ne l'a pas dit.
 */
const UNKNOWN_VIEW_COVER_LABELS: Record<AttachmentDisplayLocale, string> = {
  fr: "Visuel",
  en: "Product image",
};

const PHOTO_LABELS: Record<AttachmentDisplayLocale, string> = {
  fr: "Photo",
  en: "Photo",
};

function isDeclaredPhoto(coverProvenance?: string | null): boolean {
  return (
    coverProvenance === "listing_photo" || coverProvenance === "user_photo"
  );
}

const REGION_LABELS: Record<
  AttachmentDisplayLocale,
  Record<LocaleRegion, string>
> = {
  fr: {
    fr: "France",
    eu: "Europe",
    wor: "Monde",
    uk: "Royaume-Uni",
    us: "États-Unis",
    jp: "Japon",
  },
  en: {
    fr: "France",
    eu: "Europe",
    wor: "World",
    uk: "United Kingdom",
    us: "United States",
    jp: "Japan",
  },
};

/**
 * ISO 639-1 print languages (TCG cards, multi-lang covers).
 *
 * Bare roles like `de` / `it` are also country codes that the region resolver
 * folds into "Europe" for game boxes — fine for ranking, wrong on the Affiche
 * chip when the attachment is a German or Italian *language* printing.
 */
const LANGUAGE_LABELS: Record<
  AttachmentDisplayLocale,
  Record<string, string>
> = {
  fr: {
    fr: "Français",
    en: "Anglais",
    de: "Allemand",
    it: "Italien",
    es: "Espagnol",
    pt: "Portugais",
    nl: "Néerlandais",
    ja: "Japonais",
    zh: "Chinois",
  },
  en: {
    fr: "French",
    en: "English",
    de: "German",
    it: "Italian",
    es: "Spanish",
    pt: "Portuguese",
    nl: "Dutch",
    ja: "Japanese",
    zh: "Chinese",
  },
};

const REGION_TOKEN_ALIASES: Record<string, LocaleRegion> = {
  europe: "eu",
  eur: "eu",
  france: "fr",
  world: "wor",
  global: "wor",
  usa: "us",
  "north america": "us",
  japan: "jp",
  jpn: "jp",
  "united kingdom": "uk",
  germany: "eu",
  spain: "eu",
  italy: "eu",
  australia: "eu",
  canada: "us",
  brazil: "us",
  korea: "jp",
};

function normalizeToken(value?: string | null): string {
  return foldDiacritics(value || "")
    .toLowerCase()
    .trim();
}

function isHiddenProviderSourceTag(source?: string | null): boolean {
  const normalized = normalizeToken(source);
  return Boolean(normalized && HIDDEN_PROVIDER_SOURCE_TAGS.has(normalized));
}

function titleCaseSourceToken(source: string): string {
  return source
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

/** Display-ready contributor labels for the sources tooltip (never "Fusion"). */
export function formatAttachmentSourceNames(
  input: AttachmentLabelInput,
): string[] {
  const names: string[] = [];
  const seen = new Set<string>();

  const push = (value: string | null | undefined) => {
    const trimmed = value?.trim();
    if (!trimmed) return;
    if (isHiddenProviderSourceTag(trimmed)) return;
    if (HIDDEN_PROVIDER_SOURCE_TAGS.has(normalizeToken(trimmed))) return;
    if (normalizeToken(trimmed) === "fusion") return;
    const key = normalizeToken(trimmed);
    if (!key || seen.has(key)) return;
    seen.add(key);
    names.push(trimmed);
  };

  for (const entry of input.sourceNames || []) {
    const normalized = normalizeToken(entry);
    if (SOURCE_TAG_LABELS[normalized]) {
      push(SOURCE_TAG_LABELS[normalized]);
      continue;
    }
    if (isHiddenProviderSourceTag(entry)) continue;
    if (
      normalizeToken(input.source) === normalized &&
      input.providerLabel?.trim()
    ) {
      push(input.providerLabel);
      continue;
    }
    // Raw provider ids → title-case; already-pretty labels pass through.
    push(
      entry.includes(" ") || /[A-Z]/.test(entry)
        ? entry.trim()
        : titleCaseSourceToken(entry),
    );
  }

  push(formatProviderDisplayName(input));

  // Synthetic honor pins should not hide the real catalog provider when both
  // contributed the same file ("Perso" + catalog label → catalog only).
  const withoutHonorPin =
    names.length > 1
      ? names.filter((name) => normalizeToken(name) !== "perso")
      : names;
  return withoutHonorPin.length > 0 ? withoutHonorPin : names;
}

function parseKindFromTitle(
  title?: string | null,
): AttachmentDisplayKind | null {
  const normalized = normalizeToken(title);
  if (!normalized) return null;

  if (
    /box\s*-\s*back|cart\s*-\s*back|flyer\s*-\s*back|^(?:vita card|game card|cartridge)\s*\(back\)$/.test(
      normalized,
    )
  ) {
    return "back";
  }
  if (/\bback\s+cover\b|\brear\s+cover\b|\bverso\b/.test(normalized)) {
    return "back";
  }
  if (/\bcover\s*\(\s*back\s*\)/.test(normalized)) {
    return "back";
  }
  if (/\bmain image 2\b/.test(normalized)) return "back";
  if (/\bmain image 3\b/.test(normalized)) return "disc";
  if (/\bmain image(?:\s*1)?\b/.test(normalized)) return "cover";
  if (/box\s*-\s*spine/.test(normalized)) return "spine";
  if (/\bspine\b|spine\s*\/\s*sides\b/.test(normalized)) return "spine";
  if (/\bdisc\b|fanart\s*-\s*disc/.test(normalized)) return "disc";
  if (/\bdisque\b/.test(normalized)) return "disc";
  // HDJV gallery label for optical disc / cartridge face art.
  // Disque ou cartouche selon la plateforme (voir `refineMediaKind`).
  if (/\bmedia\s+du\s+jeu\b/.test(normalized)) return "media";
  if (/box\s*-\s*3d|cart\s*-\s*3d/.test(normalized)) return "cover3d";
  if (/^top of cartridge artwork for\b/.test(normalized)) return "cartEnd";
  if (
    /cart\s*-\s*front|^cartridge artwork for\b|^(?:vita card|game card|cartridge)\s*\(front\)$/.test(
      normalized,
    )
  )
    return "cart";
  if (/box\s*-\s*front|fanart\s*-\s*box\s*-\s*front/.test(normalized)) {
    return "cover";
  }
  if (/\bbox\s+(?:view|art|front art|back art)\b/.test(normalized)) {
    return "cover";
  }
  // HDJV French gallery face labels (role is often `fr`, not a print language).
  if (/^recto(?:\s+de\s+la\s+pochette)?$/.test(normalized)) return "cover";
  if (/^verso(?:\s+de\s+la\s+pochette)?$/.test(normalized)) return "back";
  if (/fanart\s*-\s*background/.test(normalized)) return "background";
  if (/clear\s*logo/.test(normalized)) return "logo";
  if (/screenshot/.test(normalized)) return "screenshot";
  if (/\bbanner\b/.test(normalized)) return "banner";
  if (/\bflyer\b|\bannonce\b/.test(normalized)) return "flyer";
  if (/fanart/.test(normalized)) return "artwork";

  return null;
}

/**
 * True when `title` is only a gallery face label (LaunchBox "Box - Front",
 * PriceCharting "Main Image", HDJV "Recto de la pochette") — never a display
 * alias / "Aussi connu sous" name.
 */
export function isAttachmentFaceLabelTitle(title?: string | null): boolean {
  const normalized = normalizeToken(title);
  if (!normalized) return false;
  // Whole-string labels only — avoid rejecting real titles that merely contain
  // "disc" / "screenshot" as a word.
  if (
    /^(?:main image(?:\s+\d+)?|box view|box art|box front art|box back art|box\s*-\s*(?:front|back|spine|3d)(?:\s*-\s*reconstructed)?|cart\s*-\s*(?:front|back|3d)|(?:vita card|game card|cartridge)\s*\((?:front|back)\)|fanart\s*-\s*box\s*-\s*front|cover\s*\(\s*back\s*\)(?:\s*\[[^\]]+\])?|recto(?:\s+de\s+la\s+pochette)?|verso(?:\s+de\s+la\s+pochette)?|spine(?:\s*\/\s*sides)?|disc|disque(?:\s+du\s+jeu)?|media\s+du\s+jeu|clear logo|screenshot|banner|back(?:\s+cover)?|rear cover)$/.test(
      normalized,
    )
  ) {
    return true;
  }
  // Promo proof captions ("Annonce promo Mythos (flyer FR)") — gallery media,
  // never "Aussi connu sous".
  if (
    /^annonce\b/.test(normalized) ||
    /\(.*\bflyer\b.*\)$/.test(normalized) ||
    /(?:^|[\s\-–—])flyer(?:\s+(?:fr|en|de|it|es|ja|zh))?\s*$/.test(normalized)
  ) {
    return true;
  }
  // Compound product captions that end with a face label suffix.
  return (
    parseKindFromTitle(normalized) !== null &&
    /(?:^|[\s\-–—])(?:main image(?:\s+\d+)?|box\s*-\s*(?:front|back|spine|3d)|recto(?:\s+de\s+la\s+pochette)?|verso(?:\s+de\s+la\s+pochette)?)$/.test(
      normalized,
    )
  );
}

function parseRegionToken(token?: string | null): LocaleRegion | null {
  const normalized = normalizeToken(token);
  if (!normalized) return null;

  const canonical = resolveLocaleRegion(normalized);
  if (canonical) return canonical;

  const alias = REGION_TOKEN_ALIASES[normalized];
  return alias || null;
}

function parseRegionFromRole(role?: string | null): LocaleRegion | null {
  const normalized = normalizeToken(role);
  if (!normalized) return null;

  const compoundMatch =
    normalized.match(
      /^(?:back|disc|label|spine|3d|cart-end|cart|support|manual|page|poster)-(.+)$/,
    ) || normalized.match(/^(.+)-(?:back|support|3d)$/);
  if (compoundMatch?.[1]) {
    return parseRegionToken(compoundMatch[1]);
  }

  return parseRegionToken(normalized);
}

function parseKindFromRole(role?: string | null): AttachmentDisplayKind | null {
  const normalized = normalizeToken(role);
  if (!normalized) return null;

  if (
    normalized.startsWith("back-") ||
    normalized.endsWith("-back") ||
    normalized === "back"
  ) {
    return "back";
  }
  if (normalized.startsWith("disc-") || normalized.includes("disc")) {
    return "disc";
  }
  // Étiquette seule du support (impression à plat) : face du disque ou de la
  // cartouche selon la plateforme, comme `disc-…`.
  if (normalized.startsWith("label-") || normalized === "label") {
    return "disc";
  }
  // Photo de la cartouche (`cart-us`) et son étiquette de tranche
  // (`cart-end-us`), à plat ; la tranche n'est jamais la face.
  if (normalized === "cart-end" || normalized.startsWith("cart-end-")) {
    return "cartEnd";
  }
  if (
    normalized === "cart" ||
    (normalized.startsWith("cart-") && !normalized.includes("3d"))
  ) {
    return "cart";
  }
  // Notice et page intérieure (`imageRole("manual" | "page", région)`).
  if (normalized === "manual" || normalized.startsWith("manual-")) {
    return "manual";
  }
  if (normalized === "page" || normalized.startsWith("page-")) return "page";
  // Affiche de l'œuvre (`imageRole("poster", région)`).
  if (normalized === "poster" || normalized.startsWith("poster-")) {
    return "poster";
  }
  // ScreenScraper `support-2D` : disque ou cartouche selon la plateforme.
  if (
    normalized.endsWith("-support") ||
    normalized.startsWith("support-") ||
    normalized === "support"
  ) {
    return "media";
  }
  if (normalized.startsWith("spine-") || normalized === "spine") {
    return "spine";
  }
  if (
    normalized === "3d-grid-vertical" ||
    normalized === "3d-grid-horizontal"
  ) {
    return "grid3d";
  }
  if (
    normalized.startsWith("3d-") ||
    normalized.endsWith("-3d") ||
    normalized.includes("3d")
  ) {
    return "cover3d";
  }
  if (
    normalized === "grid-vertical" ||
    normalized === "grid-horizontal" ||
    normalized === "capsule"
  ) {
    return "grid";
  }
  if (normalized === "header") {
    return "artwork";
  }
  if (normalized === "front") return "cover";
  // TCG promo announcement / proof flyer (`mythos-proof-flyer-fr`, …).
  if (/(?:^|-)(?:proof-)?flyer(?:-|$)/.test(normalized)) return "flyer";
  // Catalogue card face (`mythos-face-fr`, `pokemon-face-live`, …).
  if (/(?:^|-)face(?:-|$)/.test(normalized)) return "face";

  return null;
}

/**
 * Catalogue face / back from pack asset URLs — works for absolute
 * (`https://localhost:3000/assets/…`) and site-root (`/assets/…`) forms.
 *
 * TCG providers store disk faces as `type: "cover"`; without this, Affiche
 * labels them « Jaquette » instead of « Face ».
 */
function parseKindFromUrl(url?: string | null): AttachmentDisplayKind | null {
  const path = (url || "").trim().split(/[?#]/, 1)[0] ?? "";
  if (/\/prints\/[^/]+\/(?:face|thumb|face-b)(?:\/|$)/i.test(path)) {
    return /\/face-b(?:\/|$)/i.test(path) ? "back" : "face";
  }
  // `/assets/<pack>/cards/{a}/{b}/{card}/back.*` or `art.*` / `face.*`
  // (lang/set/card or set/lang/card — both Ninja Ranks / Pokémon / Lorcana).
  if (/\/cards\/[^/]+\/[^/]+\/[^/]+\/back\./i.test(path)) return "back";
  if (/\/cards\/[^/]+\/[^/]+\/[^/]+\/(?:art|face)\./i.test(path)) return "face";
  if (/\bproof\.[^/]*\.(?:twitter|flyer)\./i.test(path)) return "flyer";
  if (/\/proof\./i.test(path) && /flyer|twitter/i.test(path)) return "flyer";
  return null;
}

function humanizeSteamGridDbStyleToken(value: string): string {
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function parseSteamGridDbStyleLabel(
  title?: string | null,
): string | null {
  const match = title?.match(/^SteamGridDB(?:\s+Hero|\s+Logo)?\s*-\s*(.+)$/i);
  if (!match?.[1]) return null;
  const style = match[1].trim();
  if (!style || /^steamgriddb$/i.test(style)) return null;
  return humanizeSteamGridDbStyleToken(style);
}

function parseKindFromType(type: string): AttachmentDisplayKind {
  switch (type) {
    case "cover":
      return "cover";
    case "screenshot":
      return "screenshot";
    case "background":
      return "background";
    case "logo":
      return "logo";
    case "artwork":
      return "artwork";
    case "image":
      return "image";
    default:
      return "image";
  }
}

export function resolveAttachmentDisplayKind(
  input: AttachmentLabelInput,
): AttachmentDisplayKind {
  if (input.source === "barcode") return "barcode";

  // Role + URL first: TCG catalogue faces are typed `cover` in metadata but
  // carry `*-face-*` roles / `/cards|prints/…` URLs. Title-first wrongly kept
  // them as « Jaquette » whenever a gallery caption looked cover-like, and
  // bare `type: cover` won when role was missing.
  const kind =
    parseKindFromRole(input.role) ||
    parseKindFromUrl(input.url) ||
    parseKindFromTitle(input.title) ||
    parseKindFromType(input.type);
  if (kind === "media") return refineMediaKind(input.platformKey);
  if (
    kind === "disc" &&
    platformRetailMedia(input.platformKey) === "cartridge"
  ) {
    return "cart";
  }
  return kind;
}

/** Un « support » est un disque ou une cartouche si la plateforme le déclare. */
function refineMediaKind(platformKey?: string | null): AttachmentDisplayKind {
  const media = platformRetailMedia(platformKey);
  if (media === "optical") return "disc";
  if (media === "cartridge") return "cart";
  return "media";
}

/**
 * 2D ou 3D **seulement d'après ce que la source déclare** — jamais des pixels
 * (voir `coverPerspective.ts`) :
 *
 * - rôle / titre / URL marqués 3D (`3d-eu`, « Box - 3D ») ⇒ `3d` ;
 * - indice explicite à plat (`box-2D`…) ou source `flatCoverScans` ⇒ `2d` ;
 * - sinon `null` : on ne sait pas, et on ne le prétend pas.
 *
 * Seules les faces de boîte (jaquette, dos, tranche) ont une vue ; grilles,
 * captures, disques… restent `null`.
 */
export function resolveCoverView(
  input: AttachmentLabelInput,
): CoverView | null {
  const kind = resolveAttachmentDisplayKind(input);
  if (kind === "cover3d") return "3d";
  if (kind !== "cover" && kind !== "back" && kind !== "spine") return null;
  if (coverSourceHintsIndicate2d(input.url, input.title)) return "2d";
  return input.flatCoverScansSource ? "2d" : null;
}

export function resolveAttachmentDisplayRegion(
  input: AttachmentLabelInput,
): LocaleRegion | null {
  return parseRegionFromRole(input.role);
}

export function resolveAttachmentSemantics(input: AttachmentLabelInput): {
  kind: AttachmentDisplayKind;
  region: LocaleRegion | null;
} {
  return {
    kind: resolveAttachmentDisplayKind(input),
    region: resolveAttachmentDisplayRegion(input),
  };
}

export function isCoverCandidateKind(kind: AttachmentDisplayKind): boolean {
  return (
    kind === "cover" ||
    kind === "face" ||
    kind === "poster" ||
    kind === "cover3d" ||
    kind === "grid" ||
    kind === "grid3d"
  );
}

/** Promo announcement / proof flyer — never the shelf default face. */
export function isPromoFlyerKind(kind: AttachmentDisplayKind): boolean {
  return kind === "flyer";
}

/** Rôle d'une image dans l'édition : Face, Dos, Tranche, Fond d'écran. */
export type ImageRole = "face" | "back" | "spine" | "background";

const IMAGE_ROLE_KINDS: Record<
  ImageRole,
  ReadonlySet<AttachmentDisplayKind>
> = {
  face: new Set([
    "cover",
    "cover3d",
    "face",
    "poster",
    "disc",
    "cart",
    "media",
  ]),
  back: new Set(["back"]),
  spine: new Set(["spine"]),
  background: new Set([
    "background",
    "artwork",
    "screenshot",
    "banner",
    "grid",
    "grid3d",
  ]),
};

/**
 * L'image a-t-elle la nature attendue pour ce rôle ? Les onglets d'image
 * n'affichent par défaut que celles-là (« Tout afficher » lève le filtre).
 */
export function kindFitsImageRole(
  kind: AttachmentDisplayKind,
  role: ImageRole,
): boolean {
  return IMAGE_ROLE_KINDS[role].has(kind);
}

/**
 * Le média du jeu lui-même : disque, cartouche, ou support de média inconnu.
 * C'est lui qu'on promeut en Affiche pour un objet sans boîte.
 */
export function isGameMediumKind(kind: AttachmentDisplayKind): boolean {
  return kind === "disc" || kind === "cart" || kind === "media";
}

export function isPhysicalNonCoverKind(kind: AttachmentDisplayKind): boolean {
  return (
    kind === "back" ||
    kind === "disc" ||
    kind === "cart" ||
    kind === "cartEnd" ||
    kind === "media" ||
    kind === "spine"
  );
}

export function formatProviderDisplayName(
  input: AttachmentLabelInput,
): string | null {
  const source = input.source;
  if (!source) return null;
  const normalized = normalizeToken(source);
  if (!normalized) return null;
  // Orphan / consensus placeholder — not a real provider for the tooltip.
  if (isHiddenProviderSourceTag(source)) return null;

  // Synthetic tag → its fixed label; otherwise the registry label stamped on the
  // attachment; otherwise a best-effort title-cased fallback for unknown sources.
  return (
    SOURCE_TAG_LABELS[normalized] ||
    input.providerLabel ||
    titleCaseSourceToken(source)
  );
}

export function formatAttachmentKindLabel(
  kind: AttachmentDisplayKind,
  locale: AttachmentDisplayLocale = "fr",
): string {
  return KIND_LABELS[locale][kind];
}

export function formatAttachmentRegionLabel(
  region: LocaleRegion | null,
  locale: AttachmentDisplayLocale = "fr",
): string | null {
  if (!region) return null;
  return REGION_LABELS[locale][region];
}

const PRINT_LANGUAGE_CODES = new Set(Object.keys(LANGUAGE_LABELS.fr));

/**
 * ISO print language embedded in a TCG face/flyer role
 * (`mythos-face-fr`, `mythos-proof-flyer-en`, `pokemon-face-fr-live`).
 * Leaves ScreenScraper region compounds (`back-eu`, `back-fr`) alone.
 */
export function parsePrintLanguageCodeFromRole(
  role?: string | null,
): string | null {
  const normalized = normalizeToken(role);
  if (!normalized) return null;
  if (!normalized.includes("-")) {
    return PRINT_LANGUAGE_CODES.has(normalized) ? normalized : null;
  }
  // …-face-fr / …-face-fr-kana / …-flyer-en / …-proof-flyer-fr
  const faceOrFlyer = normalized.match(
    /(?:^|-)(?:proof-)?(?:face|flyer)-([a-z]{2})(?:-|$)/,
  );
  if (faceOrFlyer?.[1] && PRINT_LANGUAGE_CODES.has(faceOrFlyer[1])) {
    return faceOrFlyer[1];
  }
  return null;
}

/**
 * Language from a catalogue face URL:
 * - live print role `/assets/…/prints/{stem}-{lang}/face`
 * - disk art `/assets/…/cards/{lang}/{set}/{card}/…` (`assetsCardUrl`)
 * - disk art `/assets/…/cards/{set}/{lang}/{card}/…` (Ninja Ranks AC dumps)
 */
export function parsePrintLanguageCodeFromUrl(
  url?: string | null,
): string | null {
  const path = (url || "").trim().split(/[?#]/, 1)[0] ?? "";
  const printMatch = path.match(
    /\/prints\/[^/]+-([a-z]{2})\/(?:face|thumb)(?:\/|$)/i,
  );
  const printCode = printMatch?.[1]?.toLowerCase() ?? "";
  if (PRINT_LANGUAGE_CODES.has(printCode)) return printCode;

  const cardsMatch = path.match(/\/cards\/([^/]+)\/([^/]+)\/([^/]+)\//i);
  if (!cardsMatch) return null;
  const first = cardsMatch[1]!.toLowerCase();
  const second = cardsMatch[2]!.toLowerCase();
  const firstIsLang = PRINT_LANGUAGE_CODES.has(first);
  const secondIsLang = PRINT_LANGUAGE_CODES.has(second);
  // Canonical `assetsCardUrl`: lang / set / card.
  if (firstIsLang && !secondIsLang) return first;
  // Ninja Ranks animecollection: set / lang / card (`ff/fr/0006`).
  if (secondIsLang && !firstIsLang) return second;
  if (firstIsLang) return first;
  if (secondIsLang) return second;
  return null;
}

/**
 * Label for a print language role. Bare ISO (`de`, `en`) or TCG face/flyer
 * compounds (`mythos-face-fr`). Returns null for region compounds (`back-eu`).
 */
export function formatAttachmentLanguageLabel(
  role?: string | null,
  locale: AttachmentDisplayLocale = "fr",
  url?: string | null,
): string | null {
  const code =
    parsePrintLanguageCodeFromRole(role) ?? parsePrintLanguageCodeFromUrl(url);
  if (!code) return null;
  return LANGUAGE_LABELS[locale][code] ?? null;
}

/**
 * In-pipeline dump channels under a real metadata provider (TCGdex Live,
 * Mythos Promo / Kana). Stay on the Face detail line, provider keeps the chip.
 */
const FACE_CHANNEL_DUMPS = new Set([
  "live",
  "promo",
  "kana",
  "reconstructed",
  "mcdn",
]);

/** Raw dump token from role (`…-face-fr-kana`) or disk basename (`art.coleka.webp`). */
function parseFaceDumpToken(
  role?: string | null,
  url?: string | null,
): string | null {
  const normalizedRole = normalizeToken(role);
  if (normalizedRole) {
    const match = normalizedRole.match(/(?:^|-)face-[a-z]{2}-([a-z0-9]+)$/);
    const fromRole = match?.[1]?.trim();
    if (fromRole && fromRole !== "art") return fromRole;
  }
  const path = (url || "").trim().split(/[?#]/, 1)[0] ?? "";
  // `art.animecollection.jpg` → animecollection; bare `art.webp` → no dump.
  const fromUrl = path.match(
    /\/(?:art|face|back)\.([a-z0-9]+)\.[a-z0-9]+$/i,
  )?.[1];
  const token = fromUrl?.trim().toLowerCase() ?? "";
  if (!token || token === "art" || token === "face" || token === "back") {
    return null;
  }
  return token;
}

/**
 * Dump channel label for the Face detail line (`Live` / `Promo` / `Kana`).
 * Site dumps are handled as the source chip instead.
 */
function parseFaceSourceDetail(
  role?: string | null,
  url?: string | null,
): string | null {
  const token = parseFaceDumpToken(role, url);
  if (!token || FACE_SITE_DUMP_LABELS[token]) return null;
  if (!FACE_CHANNEL_DUMPS.has(token)) return titleCaseSourceToken(token);
  return titleCaseSourceToken(token);
}

/** True when the role dump token is just echoing the attachment source chip. */
function faceSourceEchoesProvider(
  faceSource: string,
  sourceNames: string[],
  sourceTag?: string | null,
): boolean {
  const token = normalizeToken(faceSource);
  if (!token) return true;
  const tag = normalizeToken(sourceTag);
  if (tag && (tag === token || tag.includes(token) || token.includes(tag))) {
    return true;
  }
  return sourceNames.some((name) => {
    const label = normalizeToken(name);
    return (
      Boolean(label) &&
      (label === token || label.includes(token) || token.includes(label))
    );
  });
}

export function getAttachmentGalleryLabels(
  input: AttachmentLabelInput,
  locale: AttachmentDisplayLocale = "fr",
): {
  provider: string | null;
  sourceNames: string[];
  kind: string;
  region: string | null;
  detail: string | null;
  caption: string;
} {
  const kindKey = resolveAttachmentDisplayKind(input);
  const language = formatAttachmentLanguageLabel(input.role, locale, input.url);
  const regionKey = language ? null : resolveAttachmentDisplayRegion(input);
  const kind =
    kindKey !== "cover"
      ? formatAttachmentKindLabel(kindKey, locale)
      : isDeclaredPhoto(input.coverProvenance)
        ? PHOTO_LABELS[locale]
        : resolveCoverView(input) === "2d"
          ? formatAttachmentKindLabel(kindKey, locale)
          : UNKNOWN_VIEW_COVER_LABELS[locale];
  const region = language ?? formatAttachmentRegionLabel(regionKey, locale);
  const dumpToken = parseFaceDumpToken(input.role, input.url);
  const siteDumpLabel = dumpToken
    ? (FACE_SITE_DUMP_LABELS[normalizeToken(dumpToken)] ?? null)
    : null;
  // Catalogue line providers stamp `providerLabel` ("Naruto Ninja Ranks") while
  // the bytes come from AnimeCollection / Coleka / … — prefer the dump site.
  const sourceNames = siteDumpLabel
    ? [siteDumpLabel]
    : formatAttachmentSourceNames(input);
  const provider = sourceNames[0] ?? null;
  const styleLabel =
    input.gridStyleCoverLabelsSource &&
    (kindKey === "grid" || kindKey === "grid3d")
      ? parseSteamGridDbStyleLabel(input.title)
      : null;
  const rawFaceSource =
    kindKey === "face" || kindKey === "cover"
      ? parseFaceSourceDetail(input.role, input.url)
      : null;
  const faceSource =
    rawFaceSource &&
    !faceSourceEchoesProvider(rawFaceSource, sourceNames, input.source)
      ? rawFaceSource
      : null;
  const detail = [kind, region, styleLabel, faceSource]
    .filter(Boolean)
    .join(" · ");

  return {
    provider,
    sourceNames,
    kind,
    region,
    detail,
    caption: detail,
  };
}
