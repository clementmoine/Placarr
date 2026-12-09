/**
 * Ce que la miniature d'étagère et la fiche décident aujourd'hui d'un objet,
 * sorties telles quelles de `ItemCard` et de `useItemObjectPresentation`
 * (étape 0 du moteur de présentation, ADR-048). Deux arbres séparés, gardés à
 * l'identique : la table de tests `currentDecisions.test.ts` fige leurs
 * réponses sur des objets réels et liste leurs écarts. L'étape 1 les remplace
 * par une seule description (`describeObject`).
 */
import { parseMetadataFactsJson } from "@/core/enrich/factsJson";
import { contentObjectForm } from "@/core/schemas/content-types";
import {
  resolveBoxFaces,
  resolveCartridgeEnd,
  cartridgeEndOverrideIsLabel,
  resolveDiscFace,
  resolveSpinelessCaseFaces,
  type BoxFaceAttachment,
  type CartridgeFaceFingerprint,
  type CartridgeFaceFit,
} from "@/core/enrich/media/resolveBoxFaces";
import {
  resolveOpticalDiscKind,
  isLooseDiscShelfPresentation,
  type OpticalDiscKind,
} from "@/core/enrich/media/opticalDisc";
import {
  detectVideoGamePlatformKey,
  platformDiscInShell,
  platformRetailMedia,
} from "@/core/identify/platforms/platformList";
import type { DetailFact } from "@/core/enrich/facts/playerFacts";
import type { LocaleRegion } from "@/core/locale/preference";

/** Support dessiné par un écran, dans l'ordre des branches de son rendu. */
export type ShownSupport =
  "cartridge" | "disc" | "case" | "book" | "flat" | "placeholder";

/** Ce qu'un écran montre : le support et l'image de chaque face (`null` = dessinée ou absente). */
export type ShownObject = {
  support: ShownSupport;
  front: string | null;
  back: string | null;
  spine: string | null;
  /** Tranche haute d'une cartouche (étiquette ou photo). */
  end: string | null;
};

// ---------------------------------------------------------------------------
// Miniature d'étagère (`ItemCard`)
// ---------------------------------------------------------------------------

export type TileDecisionInput = {
  /** Image principale de l'objet présenté (`presentItem`). */
  imageUrl: string | null;
  /** Face du tirage quand le catalogue en a une (`variantRendering`, vignette). */
  variantImageUrl?: string | null;
  condition?: string | null;
  shelfType?: string | null;
  shelfName?: string | null;
  platformKey?: string | null;
  /** Posés par `presentItem` sur la copie loose d'un jeu (grille). */
  coverFaceFit?: CartridgeFaceFit;
  coverCartridgeKey?: string | null;
  coverIsDisc?: boolean;
};

export type TileDecision = {
  shown: ShownObject;
  platformKey: string | null;
  /** Tuile carrée du disque nu (aussi quand l'image manque). */
  looseDisc: boolean;
  cartridgeFit?: CartridgeFaceFit;
  cartridgePlatformKey: string | null;
};

export function decideTileObject(input: TileDecisionInput): TileDecision {
  const platformKey =
    input.platformKey ?? detectVideoGamePlatformKey(input.shelfName) ?? null;
  const looseDisc =
    input.shelfType === "games"
      ? Boolean(input.coverIsDisc)
      : isLooseDiscShelfPresentation(
          input.condition,
          input.shelfType,
          platformKey,
        );
  const front = input.variantImageUrl ?? input.imageUrl ?? null;
  const support: ShownSupport = !front
    ? "placeholder"
    : input.coverFaceFit
      ? "cartridge"
      : looseDisc
        ? "disc"
        : "flat";
  return {
    shown: {
      support,
      front: support === "placeholder" ? null : front,
      back: null,
      spine: null,
      end: null,
    },
    platformKey,
    looseDisc,
    cartridgeFit: input.coverFaceFit,
    cartridgePlatformKey: input.coverCartridgeKey ?? platformKey,
  };
}

// ---------------------------------------------------------------------------
// Fiche (`useItemObjectPresentation` et la chaîne de rendu de la page)
// ---------------------------------------------------------------------------

export type FicheDecisionItem = {
  condition?: string | null;
  coverIsDisc?: boolean;
  coverFaceFit?: CartridgeFaceFit;
  coverCartridgeKey?: string | null;
  backImageUrl?: string | null;
  spineImageUrl?: string | null;
  cartTopImageUrl?: string | null;
  metadata?: {
    platformKey?: string | null;
    attachments?: BoxFaceAttachment[] | null;
    facts?: unknown;
  } | null;
};

export type FicheDecisionInput = {
  item: FicheDecisionItem | null | undefined;
  shelf: { type?: string | null; name?: string | null } | null | undefined;
  coverImage: string | null;
  /** Face du tirage pleine taille (`variantRendering`), pour la carte à plat. */
  variantImageUrl?: string | null;
  preferredRegion: LocaleRegion | null;
  /** Le tirage a un masque foil : la carte l'emporte sur tout support. */
  foilMasked: boolean;
  /** Rendus 3D tombés en erreur au chargement d'une image. */
  failed?: { disc?: boolean; box?: boolean; book?: boolean };
  /** Empreinte lue sur la face affichée (appariement de la tranche). */
  cartridgeFaceFingerprint?: CartridgeFaceFingerprint | null;
};

type CaseFaces = { front: string; back: string; spine: string | null };

export type FicheDecision = {
  shown: ShownObject;
  itemPlatformKey: string | null;
  isLooseGame: boolean;
  discFaceUrl: string | null;
  cartridgeFaceUrl: string | null;
  cartridgeEndUrl: string | null;
  cartridgeEndIsLabel: boolean;
  cartridgeFit?: CartridgeFaceFit;
  cartridgePlatformKey: string | null;
  opticalKind: OpticalDiscKind;
  showCartridge3d: boolean;
  showDisc3d: boolean;
  caseFaces: CaseFaces | null;
  showBook3d: boolean;
  showCaseBox: boolean;
};

export function decideFicheObject(input: FicheDecisionInput): FicheDecision {
  const { item, shelf, coverImage, preferredRegion, foilMasked } = input;
  const failed = input.failed ?? {};
  const attachments = item?.metadata?.attachments ?? [];
  const itemPlatformKey =
    item?.metadata?.platformKey ??
    detectVideoGamePlatformKey(shelf?.name ?? "") ??
    null;
  const isLooseGame = item?.condition === "loose" && shelf?.type === "games";
  const gameMedium = platformRetailMedia(itemPlatformKey);
  const discInShell = platformDiscInShell(itemPlatformKey);

  const discFaceUrl = (() => {
    if (!item || foilMasked || item.condition !== "loose") return null;
    if (isLooseGame) return item.coverIsDisc ? coverImage : null;
    return resolveDiscFace(attachments, {
      preferredRegion,
      preferredPlatformKey: itemPlatformKey,
      preferredUrl: coverImage,
    });
  })();
  const cartridgeFaceUrl =
    isLooseGame && item?.coverFaceFit ? coverImage : null;
  const cartridgeEndUrl =
    item?.cartTopImageUrl ||
    resolveCartridgeEnd(attachments, {
      faceUrl: cartridgeFaceUrl,
      faceFingerprint: input.cartridgeFaceFingerprint ?? null,
      preferredRegion,
      preferredPlatformKey: itemPlatformKey,
    }) ||
    null;
  const cartridgeEndIsLabel = cartridgeEndOverrideIsLabel(
    attachments,
    item?.cartTopImageUrl,
  );
  const showCartridge3d =
    isLooseGame &&
    (Boolean(cartridgeFaceUrl) ||
      (!coverImage && (gameMedium === "cartridge" || discInShell)));
  const facts = parseMetadataFactsJson<DetailFact>(item?.metadata?.facts);
  const opticalKind = resolveOpticalDiscKind({
    platformKey: itemPlatformKey,
    mediaFormatFact:
      facts.find((fact) => fact.kind === "media-format")?.value ?? null,
    shelfType: shelf?.type ?? null,
  });
  const showDisc3d =
    !foilMasked &&
    (isLooseGame
      ? !showCartridge3d &&
        (Boolean(discFaceUrl) || (!coverImage && gameMedium === "optical"))
      : Boolean(discFaceUrl) &&
        !failed.disc &&
        isLooseDiscShelfPresentation(
          item?.condition,
          shelf?.type,
          itemPlatformKey,
        ));

  const boxFaces =
    !item || foilMasked || isLooseGame || showDisc3d
      ? { complete: false as const }
      : resolveBoxFaces(attachments, {
          fallbackFrontUrl: coverImage,
          displayFrontUrl: shelf?.type === "games" ? coverImage : undefined,
          preferredRegion,
          preferredPlatformKey: itemPlatformKey,
          backOverrideUrl: item.backImageUrl,
          spineOverrideUrl: item.spineImageUrl,
        });
  const caseFaces: CaseFaces | null = (() => {
    if (boxFaces.complete) return boxFaces;
    if (!item || foilMasked || isLooseGame || showDisc3d) return null;
    const spineless = resolveSpinelessCaseFaces(boxFaces, {
      preferredFrontUrl: shelf?.type === "games" ? undefined : coverImage,
    });
    return spineless ? { ...spineless, spine: null } : null;
  })();
  const showBook3d =
    contentObjectForm(shelf?.type) === "book" &&
    Boolean(coverImage) &&
    !failed.book &&
    !foilMasked &&
    !isLooseGame &&
    !showDisc3d;
  const showCaseBox =
    Boolean(caseFaces) &&
    !failed.box &&
    !foilMasked &&
    !showDisc3d &&
    !showBook3d;

  // Même ordre que les branches du héros de la fiche.
  const shown: ShownObject = showCartridge3d
    ? {
        support: "cartridge",
        front: cartridgeFaceUrl,
        back: null,
        spine: null,
        end: cartridgeEndUrl,
      }
    : showDisc3d
      ? {
          support: "disc",
          front: failed.disc ? null : discFaceUrl,
          back: null,
          spine: null,
          end: null,
        }
      : showBook3d && coverImage
        ? {
            support: "book",
            front: coverImage,
            back: caseFaces?.back ?? null,
            spine: caseFaces?.spine ?? null,
            end: null,
          }
        : showCaseBox && caseFaces
          ? {
              support: "case",
              front: caseFaces.front,
              back: caseFaces.back,
              spine: caseFaces.spine,
              end: null,
            }
          : coverImage
            ? {
                support: "flat",
                front: input.variantImageUrl ?? coverImage,
                back: null,
                spine: null,
                end: null,
              }
            : {
                support: "placeholder",
                front: null,
                back: null,
                spine: null,
                end: null,
              };

  return {
    shown,
    itemPlatformKey,
    isLooseGame,
    discFaceUrl,
    cartridgeFaceUrl,
    cartridgeEndUrl,
    cartridgeEndIsLabel,
    cartridgeFit: item?.coverFaceFit,
    cartridgePlatformKey: item?.coverCartridgeKey ?? itemPlatformKey,
    opticalKind,
    showCartridge3d,
    showDisc3d,
    caseFaces,
    showBook3d,
    showCaseBox,
  };
}
