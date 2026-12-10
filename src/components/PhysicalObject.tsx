"use client";

import nextDynamic from "next/dynamic";
import { useState } from "react";
import type {
  ComponentProps,
  CSSProperties,
  ReactNode,
  SyntheticEvent,
} from "react";

import { Book3D } from "@/components/Book3D";
import { Console3D } from "@/components/Console3D";
import { CardFace } from "@/components/CardFace";
import { Cartridge3D } from "@/components/Cartridge3D";
import { CartridgeFace } from "@/components/CartridgeFace";
import { CaseBox3D } from "@/components/CaseBox3D";
import { Disc3D } from "@/components/Disc3D";
import { DiscFaceArt } from "@/components/DiscFaceArt";
import { FlippableCard, IdleCardLean } from "@/components/FlippableCard";
import { OrientedMediaRotator } from "@/components/OrientedMediaFrame";
import {
  presentedSupport,
  tileView,
  type FailedRenders,
  type ObjectDescription,
} from "@/core/render/objectPresentation/describeObject";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { describedTurnLimits } from "@/core/render/physicalMotion";
import { chooseRender } from "@/core/render/renderScheduler";

const FoilCardImage = nextDynamic(
  () => import("@/components/FoilCardImage").then((m) => m.FoilCardImage),
  { ssr: false },
);

/** Écran où l'objet est montré (ADR-048, couche 4). */
export type PhysicalObjectMode = "miniature" | "repos" | "zoom";

/** Carte, affiche ou jaquette à plat en plein écran : retournable, en foil. */
export type FlatZoom = {
  frame: CSSProperties;
  flippable: Omit<ComponentProps<typeof FlippableCard>, "children">;
  rotator: Omit<ComponentProps<typeof OrientedMediaRotator>, "children">;
  foil: ComponentProps<typeof FoilCardImage>;
};

export type PhysicalObjectProps = {
  description: ObjectDescription;
  mode: PhysicalObjectMode;
  alt: string;
  /** Rendus tombés en erreur au chargement d'une image (fiche). */
  failed?: FailedRenders;
  onFailed?: (render: keyof FailedRenders) => void;
  /** Au repos : ouvre le plein écran. */
  onOpen?: () => void;
  /** Au repos : suspend le balancement (plein écran ouvert par-dessus). */
  pausePreview?: boolean;
  /** Livre : épaisseur de la tranche. */
  pageCount?: number | null;
  /** Cartouche : face décodée, pour apparier sa tranche haute. */
  onCartridgeFaceLoad?: (image: HTMLImageElement) => void;
  /** Miniature : image chargée (cadrage, couleurs de bord). */
  onImageLoad?: (event: SyntheticEvent<HTMLImageElement>) => void;
  priority?: boolean;
  /**
   * Face à plat (carte, affiche, jaquette) en miniature et au repos ; ses
   * finitions passent encore par `CardFace` (moteur de finitions : étape 5).
   */
  flat?: Omit<ComponentProps<typeof CardFace>, "alt" | "imageUrl">;
  /** Au repos : posé sur la face à plat (invite au zoom). */
  flatOverlay?: ReactNode;
  /** En plein écran, la face à plat retournable. */
  flatZoom?: FlatZoom;
  /** Aucun support à dessiner : le repli de l'écran (icône du type). */
  placeholder?: ReactNode;
};

/**
 * Un objet de la collection tel qu'un écran le montre (ADR-048) : la seule
 * porte vers les rendus des supports (cartouche, disque, livre, boîtier,
 * face à plat). L'écran donne la description et le mode ; le support et ses
 * faces viennent de la description, jamais d'une condition de l'écran.
 */
export function PhysicalObject(props: PhysicalObjectProps) {
  if (props.mode === "miniature") return <Miniature {...props} />;
  if (props.mode === "zoom") return <Zoom {...props} />;
  return <Rest {...props} />;
}

function Miniature({
  description,
  alt,
  priority,
  onImageLoad,
  flat,
  placeholder,
}: PhysicalObjectProps) {
  const tile = tileView(description);
  const touch = useCoarsePointer();
  if (tile.support === "cartridge")
    return (
      <div className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-[inherit] bg-zinc-200 p-[12%] dark:bg-zinc-950">
        <CartridgeFace
          src={tile.front}
          alt={alt}
          fit={description.cartridge.fit}
          platformKey={description.cartridge.platformKey}
          priority={priority}
          sizes="(max-width: 640px) 50vw, 256px"
          onLoad={onImageLoad}
          className="max-h-full max-w-full"
        />
      </div>
    );
  if (tile.support === "console")
    return (
      <div className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-[inherit] bg-zinc-200 p-[8%] dark:bg-zinc-950">
        {/* eslint-disable-next-line @next/next/no-img-element -- vue fixe du modèle, WebP détouré servi tel quel */}
        <img
          src={tile.front}
          alt={alt}
          loading={priority ? "eager" : "lazy"}
          onLoad={onImageLoad}
          className="max-h-full max-w-full object-contain"
        />
      </div>
    );
  if (tile.support === "disc")
    return (
      <div className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-[inherit]">
        <div className="relative aspect-square w-full max-h-full">
          <DiscFaceArt
            src={tile.front}
            alt={alt}
            priority={priority}
            onLoad={onImageLoad}
          />
        </div>
      </div>
    );
  if (tile.support === "flat" && flat) {
    // Ordonnanceur (E8) : finitions d'une miniature en CSS, à plat au tactile.
    const finish = chooseRender({ mode: "miniature", best: "css", touch });
    return (
      <CardFace
        {...flat}
        imageUrl={tile.front}
        alt={alt}
        foilEnabled={finish !== "flat"}
        foil={{ ...flat.foil, backend: "css" }}
      />
    );
  }
  return <>{placeholder ?? null}</>;
}

function Rest({
  description,
  alt,
  failed,
  onFailed,
  onOpen,
  pausePreview,
  pageCount,
  onCartridgeFaceLoad,
  flat,
  flatOverlay,
  placeholder,
}: PhysicalObjectProps) {
  const { t } = useLocale();
  const { faces } = description;
  const support = presentedSupport(description, failed);
  if (support === "cartridge")
    return (
      <Cartridge3D
        key={`${description.cartridge.platformKey}|${faces.front.url}`}
        frontUrl={faces.front.url}
        frontFit={description.cartridge.fit}
        endUrl={faces.end?.url ?? null}
        endIsLabel={description.cartridge.endIsLabel}
        onFaceLoad={onCartridgeFaceLoad}
        platformKey={description.cartridge.platformKey}
        frontFinish={faces.front.finish}
        alt={alt}
        actionLabel={t("items.openCartridge3d")}
        pausePreview={pausePreview}
        onOpen={onOpen}
      />
    );
  if (support === "console" && description.console)
    return (
      <Console3D
        console={description.console}
        alt={alt}
        actionLabel={t("items.openConsole3d")}
        pausePreview={pausePreview}
        onOpen={onOpen}
      />
    );
  if (support === "disc")
    return (
      <Disc3D
        mode="hero"
        frontUrl={failed?.disc ? null : faces.front.url}
        kind={description.opticalKind}
        frontFinish={faces.front.finish}
        backFinish={faces.back?.finish}
        alt={alt}
        flipLabel={t("items.flipCard")}
        actionLabel={t("items.openDisc3d")}
        onOpen={onOpen}
        onError={() => onFailed?.("disc")}
        className="w-full"
      />
    );
  if (support === "book" && faces.front.url)
    return (
      <Book3D
        key={faces.front.url}
        front={faces.front.url}
        back={faces.back?.url ?? null}
        spine={faces.spine?.url ?? null}
        top={faces.top?.url ?? null}
        pageCount={pageCount ?? null}
        alt={alt}
        actionLabel={t("items.openBook3d")}
        turnLimits={describedTurnLimits(description)}
        frontFinish={faces.front.finish}
        onOpen={onOpen}
        onError={() => onFailed?.("book")}
        className="max-h-[340px] md:max-h-[400px]"
      />
    );
  if (support === "case" && faces.front.url && faces.back?.url)
    return (
      <CaseBox3D
        front={faces.front.url}
        back={faces.back.url}
        spine={faces.spine?.url ?? null}
        platformKey={description.caseShell}
        alt={alt}
        actionLabel={t("items.openCase3d")}
        turnLimits={describedTurnLimits(description)}
        frontFinish={faces.front.finish}
        onOpen={onOpen}
        onError={() => onFailed?.("box")}
        className="max-h-[340px] md:max-h-[400px]"
      />
    );
  if (support !== "placeholder" && description.flat && flat)
    return (
      <IdleCardLean>
        <CardFace {...flat} imageUrl={description.flat} alt={alt} />
        {flatOverlay}
      </IdleCardLean>
    );
  return <>{placeholder ?? null}</>;
}

/** Écran tactile (pointeur grossier), lu une fois au montage. */
function useCoarsePointer(): boolean {
  const [coarse] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia?.("(pointer: coarse)").matches === true,
  );
  return coarse;
}

/** Arrête le clic dans l'objet : le fond du plein écran, lui, le ferme. */
const stop = (event: { stopPropagation: () => void }) =>
  event.stopPropagation();

function Zoom({
  description,
  alt,
  failed,
  pageCount,
  flatZoom,
}: PhysicalObjectProps) {
  const { t } = useLocale();
  const { faces } = description;
  const support = presentedSupport(description, failed);
  // La face à plat ouverte en grand (carte, affiche) : l'écran l'a demandée.
  if (flatZoom)
    return (
      <div className="animate-zoom-in" style={flatZoom.frame} onClick={stop}>
        <FlippableCard {...flatZoom.flippable}>
          <OrientedMediaRotator {...flatZoom.rotator}>
            <FoilCardImage {...flatZoom.foil} />
          </OrientedMediaRotator>
        </FlippableCard>
      </div>
    );
  if (support === "cartridge")
    return (
      <Cartridge3D
        key={`${description.cartridge.platformKey}|${faces.front.url}`}
        frontUrl={faces.front.url}
        frontFit={description.cartridge.fit}
        endUrl={faces.end?.url ?? null}
        endIsLabel={description.cartridge.endIsLabel}
        platformKey={description.cartridge.platformKey}
        frontFinish={faces.front.finish}
        alt={alt}
        actionLabel={t("items.inspectCartridge")}
        faceLabel={t("items.cardFace")}
        backLabel={t("items.cardBack")}
        topLabel={t("items.cartTop")}
      />
    );
  if (support === "console" && description.console)
    return (
      <div className="animate-zoom-in" onClick={stop}>
        <Console3D
          console={description.console}
          alt={alt}
          actionLabel={t("items.inspectConsole")}
        />
      </div>
    );
  if (support === "disc")
    return (
      <div
        className="animate-zoom-in w-[min(calc(100vw-2rem),560px)]"
        onClick={stop}
      >
        <Disc3D
          mode="viewer"
          frontUrl={failed?.disc ? null : faces.front.url}
          kind={description.opticalKind}
          frontFinish={faces.front.finish}
          backFinish={faces.back?.finish}
          alt={alt}
          flipLabel={t("items.flipCard")}
          faceTabLabel={t("items.cardFace")}
          backTabLabel={t("items.cardBack")}
        />
      </div>
    );
  if (support === "book" && faces.front.url)
    return (
      <div
        className="animate-zoom-in h-[min(80dvh,720px)] w-[min(calc(100vw-2rem),640px)]"
        onClick={stop}
      >
        <Book3D
          mode="viewer"
          front={faces.front.url}
          back={faces.back?.url ?? null}
          spine={faces.spine?.url ?? null}
          top={faces.top?.url ?? null}
          pageCount={pageCount ?? null}
          alt={alt}
          actionLabel={t("items.flipCard")}
          faceTabLabel={t("items.cardFace")}
          backTabLabel={t("items.cardBack")}
          openTabLabel={t("items.bookOpen")}
          turnLimits={describedTurnLimits(description)}
          frontFinish={faces.front.finish}
          className="h-full"
        />
      </div>
    );
  if (support === "case" && faces.front.url && faces.back?.url)
    /*
      Boîtier en plein écran : on le tourne au glissé, un appui le retourne,
      Face / Dos au-dessus. La scène se mesure sur la fenêtre ; le boîtier y
      tient avec la marge de sa rotation.
    */
    return (
      <div
        className="animate-zoom-in h-[min(80dvh,720px)] w-[min(calc(100vw-2rem),640px)]"
        onClick={stop}
      >
        <CaseBox3D
          mode="viewer"
          front={faces.front.url}
          back={faces.back.url}
          spine={faces.spine?.url ?? null}
          platformKey={description.caseShell}
          alt={alt}
          actionLabel={t("items.flipCard")}
          turnLimits={describedTurnLimits(description)}
          frontFinish={faces.front.finish}
          faceTabLabel={t("items.cardFace")}
          backTabLabel={t("items.cardBack")}
          className="h-full"
        />
      </div>
    );
  return null;
}

/** Le plein écran a-t-il un modèle 3D à montrer pour cette description ? */
export function hasZoomModel(
  description: ObjectDescription,
  failed?: FailedRenders,
): boolean {
  const support = presentedSupport(description, failed);
  return (
    support === "cartridge" ||
    support === "console" ||
    support === "disc" ||
    support === "book" ||
    support === "case"
  );
}
