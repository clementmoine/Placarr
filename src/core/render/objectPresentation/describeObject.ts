/**
 * Description d'un objet (ADR-048, couche 1) : quel support il présente et
 * quelle image porte chacune de ses faces. Fonction pure, sans React, lue par
 * la miniature d'étagère comme par la fiche : aucun écran ne choisit lui-même
 * un support.
 *
 * Règles communes (ADR-033, écarts tranchés à l'étape 0) :
 * - une copie loose se montre en son support (cartouche, disque) ; sans image
 *   de ce support, le modèle garde un visuel « indisponible » à la place de
 *   l'étiquette ou de la face imprimée ;
 * - un disque loose de film ou d'album suit la règle des jeux disque ;
 * - le reste : livre, boîtier (avant et dos connus), sinon l'image à plat.
 */
import { parseMetadataFactsJson } from "@/core/enrich/factsJson";
import {
  itemFaceFingerprint,
  itemFaceFinish,
  itemFaceUrl,
} from "@/core/collect/itemFaces";
import { contentObjectForm } from "@/core/schemas/content-types";
import {
  resolveBoxFaces,
  resolveCartridgeEnd,
  cartridgeEndOverrideIsLabel,
  resolveSpinelessCaseFaces,
  type BoxFaceAttachment,
  type CartridgeFaceFit,
} from "@/core/enrich/media/resolveBoxFaces";
import {
  resolveOpticalDiscKind,
  isLooseDiscShelfPresentation,
  isLooseShellShelfPresentation,
  type OpticalDiscKind,
} from "@/core/enrich/media/opticalDisc";
import { detectVideoGamePlatformKey } from "@/core/identify/platforms/platformList";
import { mediaCaseShell } from "@/core/enrich/media/keepCasePlastic";
import { consoleModel, type ConsoleModel } from "@/core/render/consoleModels";
import type { DetailFact } from "@/core/enrich/facts/playerFacts";
import type { LocaleRegion } from "@/core/locale/preference";
import {
  faceFinish,
  objectWrapping,
  type FaceFinish,
  type ObjectWrapping,
} from "@/core/render/objectPresentation/finishes";
import {
  SUPPORTS,
  type FaceFallback,
  type FaceKind,
  type SupportKind,
} from "@/core/render/objectPresentation/supports";

export type ObjectInputItem = {
  /** Nom de l'objet : la plateforme d'une console quand la fiche n'en a pas. */
  name?: string | null;
  condition?: string | null;
  /** Posés par `presentItem` : l'image affichée est la face du support. */
  coverIsDisc?: boolean;
  coverFaceFit?: CartridgeFaceFit;
  coverCartridgeKey?: string | null;
  /** Faces posées par l'utilisateur et empreintes (`Item.faces`, `itemFaces.ts`). */
  faces?: unknown;
  metadata?: {
    platformKey?: string | null;
    attachments?: readonly BoxFaceAttachment[] | null;
    facts?: unknown;
  } | null;
};

export type ObjectInput = {
  item: ObjectInputItem | null | undefined;
  shelf: { type?: string | null; name?: string | null } | null | undefined;
  /** Image principale de l'objet (`presentItem`). */
  coverImage: string | null;
  /** Face du tirage quand le catalogue en a une (`variantRendering`). */
  variantImageUrl?: string | null;
  /** Le tirage a un masque foil : la carte à plat l'emporte sur tout support. */
  foilMasked?: boolean;
  preferredRegion?: LocaleRegion | null;
  /** Finition déclarée (tirage de carte, édition brillante…) : finitions et emballage. */
  finish?: string | null;
  /** Le tirage se présente dans son sachet scellé (catalogue). */
  sealedBag?: boolean | null;
};

export type ObjectFace = {
  url: string | null;
  fallback: FaceFallback;
  /** Couche posée sur la face par le moteur de finitions (étape 5). */
  finish: FaceFinish | null;
};

export type ObjectDescription = {
  support: SupportKind;
  /** Les faces que déclare le support (registre `SUPPORTS`), et seulement elles. */
  faces: { front: ObjectFace } & Partial<
    Record<Exclude<FaceKind, "front">, ObjectFace>
  >;
  /** Image de l'aplati : miniature, et repli d'un rendu qui échoue. */
  flat: string | null;
  platformKey: string | null;
  /** Copie loose d'un jeu (la fiche n'y pose pas de dos de carte). */
  isLooseGame: boolean;
  cartridge: {
    fit?: CartridgeFaceFit;
    platformKey: string | null;
    endIsLabel: boolean;
  };
  opticalKind: OpticalDiscKind;
  /**
   * Coque du boîtier : la plateforme d'un jeu, le format d'un film ou d'un
   * album (DVD, Blu-ray, CD) ; `null` = boîte en carton.
   */
  caseShell: string | null;
  /** Enveloppe autour de l'objet (sachet scellé), pas une finition. */
  wrapping: ObjectWrapping;
  /** Modèle de la console nue (support `console`), sinon `null`. */
  console: ConsoleModel | null;
};

type FaceUrls = Partial<Record<FaceKind, string | null>>;

function faces(
  support: SupportKind,
  urls: FaceUrls,
  finishOf: (face: FaceKind) => FaceFinish | null,
): ObjectDescription["faces"] {
  const declared = SUPPORTS[support].faces;
  return Object.fromEntries(
    Object.entries(declared).map(([face, fallback]) => [
      face,
      {
        url: urls[face as FaceKind] ?? null,
        fallback,
        finish: finishOf(face as FaceKind),
      },
    ]),
  ) as ObjectDescription["faces"];
}

export function describeObject(input: ObjectInput): ObjectDescription {
  const { item, shelf, coverImage, preferredRegion = null } = input;
  const foilMasked = Boolean(input.foilMasked);
  const attachments = item?.metadata?.attachments ?? [];
  const shelfType = shelf?.type ?? null;
  const condition = item?.condition ?? null;
  const platformKey =
    item?.metadata?.platformKey ??
    detectVideoGamePlatformKey(shelf?.name ?? "") ??
    null;
  const flat = input.variantImageUrl ?? coverImage ?? null;
  const facts = parseMetadataFactsJson<DetailFact>(item?.metadata?.facts);
  // Film ou album : le format que nomme l'étagère (ce que l'utilisateur
  // possède, comme la plateforme d'un jeu), sinon celui d'une source — une
  // source peut décrire une autre édition (LaserDisc sur une étagère DVD).
  const factFormat =
    facts.find((fact) => fact.kind === "media-format")?.value ?? null;
  const shelfFormat =
    (shelfType === "movies" || shelfType === "musics") &&
    mediaCaseShell(shelf?.name)
      ? (shelf?.name ?? null)
      : null;
  const declaredFormat = shelfFormat ?? factFormat;
  const common = {
    flat,
    platformKey,
    isLooseGame: condition === "loose" && shelfType === "games",
    cartridge: {
      fit: item?.coverFaceFit,
      platformKey: item?.coverCartridgeKey ?? platformKey,
      endIsLabel: cartridgeEndOverrideIsLabel(
        attachments,
        itemFaceUrl(item?.faces, "end"),
      ),
    },
    opticalKind: resolveOpticalDiscKind({
      platformKey,
      mediaFormatFact: declaredFormat,
      shelfType,
    }),
    caseShell:
      shelfType === "games" ? platformKey : mediaCaseShell(declaredFormat),
    console: null as ConsoleModel | null,
  };
  const wrapping = objectWrapping({
    finish: input.finish,
    sealedBag: input.sealedBag,
  });
  const described = (
    support: SupportKind,
    urls: FaceUrls,
  ): ObjectDescription => ({
    support,
    faces: faces(support, urls, (face) =>
      faceFinish({
        support,
        face,
        finish: input.finish,
        opticalKind: common.opticalKind,
        shinyEdition: itemFaceFinish(item?.faces, "front") === "shiny",
      }),
    ),
    ...common,
    wrapping,
  });

  // Console nue : rangée sur une étagère Matériel seulement (pas sur une
  // étagère de jeux, choix du propriétaire), loose, avec un modèle.
  const looseConsole =
    !foilMasked && condition === "loose" && shelfType === "hardware"
      ? consoleModel(
          platformKey ?? detectVideoGamePlatformKey(item?.name ?? ""),
        )
      : null;
  if (looseConsole)
    return { ...described("console", {}), console: looseConsole };

  if (!foilMasked) {
    if (isLooseShellShelfPresentation(condition, shelfType, platformKey)) {
      const front = item?.coverFaceFit ? coverImage : null;
      const end =
        itemFaceUrl(item?.faces, "end") ||
        resolveCartridgeEnd(attachments, {
          faceUrl: front,
          faceFingerprint: itemFaceFingerprint(item?.faces, "front", front),
          preferredRegion,
          preferredPlatformKey: platformKey,
        }) ||
        null;
      return described("cartridge", { front, end });
    }
    if (isLooseDiscShelfPresentation(condition, shelfType, platformKey))
      return described("disc", {
        front: item?.coverIsDisc ? coverImage : null,
      });
  }

  if (item && !foilMasked && !common.isLooseGame) {
    const boxFaces = resolveBoxFaces(attachments, {
      fallbackFrontUrl: coverImage,
      displayFrontUrl: shelfType === "games" ? coverImage : undefined,
      preferredRegion,
      preferredPlatformKey: platformKey,
      backOverrideUrl: itemFaceUrl(item.faces, "back"),
      spineOverrideUrl: itemFaceUrl(item.faces, "spine"),
    });
    const spineless = boxFaces.complete
      ? null
      : resolveSpinelessCaseFaces(boxFaces, {
          preferredFrontUrl: shelfType === "games" ? undefined : coverImage,
        });
    const caseFaces = boxFaces.complete
      ? boxFaces
      : spineless
        ? { ...spineless, spine: null }
        : null;
    if (contentObjectForm(shelfType) === "book" && coverImage)
      return described("book", {
        front: coverImage,
        back: caseFaces?.back,
        spine: caseFaces?.spine,
        top: itemFaceUrl(item.faces, "top"),
      });
    if (caseFaces) return described("case", caseFaces);
  }

  if (flat) return described("flat", { front: flat });
  return described("placeholder", {});
}

/** Rendus qui ont échoué au chargement d'une image (état de l'écran). */
export type FailedRenders = { disc?: boolean; box?: boolean; book?: boolean };

/**
 * Support réellement dessiné sur la fiche : un boîtier ou un livre dont une
 * image échoue retombe à plat ; un disque garde son modèle, face indisponible.
 */
export function presentedSupport(
  description: ObjectDescription,
  failed: FailedRenders = {},
): SupportKind {
  const { support } = description;
  if ((support === "case" && failed.box) || (support === "book" && failed.book))
    return description.flat ? "flat" : "placeholder";
  return support;
}

/**
 * La miniature : l'aplati de la description (ADR-033). Cartouche et disque
 * gardent leur modèle dessiné ; livre et boîtier se montrent par leur face.
 */
export type TileView =
  | { support: "cartridge"; front: string | null }
  | { support: "disc"; front: string | null }
  | { support: "console"; front: string }
  | { support: "flat"; front: string }
  | { support: "placeholder"; front: null };

export function tileView(description: ObjectDescription): TileView {
  const { support, flat } = description;
  const front = description.faces.front.url;
  if (support === "cartridge") return { support, front };
  if (support === "disc") return { support, front };
  if (support === "console" && description.console)
    return { support, front: description.console.thumbnail };
  if (support === "placeholder" || !flat)
    return { support: "placeholder", front: null };
  return {
    support: "flat",
    front: support === "flat" ? flat : (front ?? flat),
  };
}
