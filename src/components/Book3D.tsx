"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";

import {
  caseFaceSources,
  DEFAULT_FRONT_RATIO,
  fitBoxWidth,
  HERO_FIT,
  TABS_GAP_PX,
  usePhysicalRotation,
  VIEWER_FIT,
} from "@/components/CaseBox3D";
import { SideTab } from "@/components/FlippableCard";
import {
  bookCoverOpenAngle,
  bookDepthRatio,
  bookOpenShift,
  bookParts,
} from "@/core/render/bookGeometry";
import {
  PhysicalObjectStage,
  usePhysicalStageSize,
} from "./PhysicalObjectStage";
import { cn } from "@/lib/shared/utils";
import { FaceFinishLayer } from "@/components/FaceFinishLayer";
import type { FaceFinish } from "@/core/render/objectPresentation/finishes";
import { subscribeFoilFrame } from "@/core/render/foil";
import {
  IDLE_RESUME_MS,
  idleSway,
  swayAmplitudeStep,
  type TurnLimits,
} from "@/core/render/physicalMotion";

/** Teinte du papier (tranches, page de garde). */
const PAPER = "oklch(0.94 0.018 88)";
const PAPER_SHADE = "oklch(0.82 0.025 80)";
/** Revers des plats : carton couché, un peu plus froid que le papier. */
const BOARD_INSIDE = "oklch(0.9 0.012 85)";
/** Part du plat avant reprise sur le dos quand aucune source ne le donne. */
const SPINE_STRIP_OF_FRONT = 0.03;
/** Pas de l'ouverture du plat vers sa cible, par image. */
const COVER_EASE = 0.08;

export type Book3DProps = {
  front: string;
  /** Quatrième de couverture ; absente : le plat arrière reprend les teintes de l'avant. */
  back?: string | null;
  /** Scan du dos ; absent : le dos prolonge le bord du plat avant. */
  spine?: string | null;
  /** Tranche haute (tête du bloc de pages) ; absente : le papier dessiné. */
  top?: string | null;
  /** Nombre de pages (épaisseur sans scan du dos). */
  pageCount?: number | null;
  alt?: string;
  /** `hero` : fiche, balancement au repos, clic = plein écran. `viewer` : on le tourne. */
  mode?: "hero" | "viewer";
  onOpen?: () => void;
  actionLabel?: string;
  faceTabLabel?: string;
  backTabLabel?: string;
  /** Plein écran : onglet qui ouvre le plat avant (la souris y est toujours). */
  openTabLabel?: string;
  className?: string;
  /** Plat avant illisible : le parent revient à l'affiche plate. */
  onError?: () => void;
  /** Faces manquantes : rotation contrainte (E6). */
  turnLimits?: TurnLimits;
  /** Finition de la couverture (brillant maison…), étape 5. */
  frontFinish?: FaceFinish | null;
};

/**
 * Livre en CSS 3D : plats, dos, bloc de pages en retrait des plats, mors du
 * plat avant. Au repos le plat avant respire (il s'entrouvre sur la page de
 * garde), au survol il s'ouvre. Mêmes gestes et même balancement que le
 * boîtier (`CaseBox3D`) : deux couches 3D, la pose en React, le balancement
 * et l'ouverture écrits dans le DOM à chaque image.
 */
export function Book3D({
  front: frontUrl,
  back: backUrl,
  spine: spineUrl,
  top,
  pageCount,
  alt = "",
  mode = "hero",
  onOpen,
  actionLabel,
  faceTabLabel,
  backTabLabel,
  openTabLabel,
  className,
  onError,
  turnLimits = null,
  frontFinish = null,
}: Book3DProps) {
  const { front, back, spine } = caseFaceSources({
    front: frontUrl,
    back: backUrl ?? frontUrl,
    spine: spineUrl,
  });
  const hasBack = Boolean(backUrl);
  const viewer = mode === "viewer";
  const { stage, stageRef } = usePhysicalStageSize();
  const swayRef = useRef<HTMLDivElement>(null);
  const coverRef = useRef<HTMLDivElement>(null);
  /** Fiche : survol. Plein écran : onglet « Ouvert ». */
  const openRef = useRef(false);
  const [opened, setOpened] = useState(false);

  const rotation = usePhysicalRotation(viewer, onOpen, turnLimits);
  const {
    flipped,
    turnToward,
    canFlip,
    reducedMotion,
    dragPointerId,
    lastInteractAt,
  } = rotation;
  const [frontRatio, setFrontRatio] = useState(DEFAULT_FRONT_RATIO);
  const [spineSize, setSpineSize] = useState<{
    width: number;
    height: number;
  } | null>(null);

  const measureFront = useCallback((img: HTMLImageElement) => {
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      setFrontRatio(img.naturalWidth / img.naturalHeight);
    }
  }, []);

  const widthPx = fitBoxWidth(
    stage.width,
    stage.height,
    frontRatio,
    viewer ? VIEWER_FIT : HERO_FIT,
  );
  const heightPx = frontRatio > 0 ? widthPx / frontRatio : 0;
  const depthPx =
    heightPx * bookDepthRatio({ pageCount, spine: spine ? spineSize : null });
  const parts = bookParts({ width: widthPx, height: heightPx, depth: depthPx });
  const { board, hinge, pages } = parts;
  const pagesCenterX = pages.left + pages.width / 2;

  // Balancement et ouverture du plat : écrits dans le DOM, jamais un render.
  const heightRef = useRef(heightPx);
  const widthRef = useRef(widthPx);
  useEffect(() => {
    heightRef.current = heightPx;
    widthRef.current = widthPx;
  }, [heightPx, widthPx]);
  useEffect(() => {
    const sway = swayRef.current;
    const cover = coverRef.current;
    if (!sway || !cover) return;
    if (reducedMotion) {
      sway.style.transform = "";
      cover.style.setProperty("--book-open", "0deg");
      return;
    }
    let amp = 0;
    let angle = 0;
    // L'horloge commune des objets : un seul défilement d'images par page.
    return subscribeFoilFrame((t) => {
      const idle =
        dragPointerId.current === null &&
        performance.now() - lastInteractAt.current > IDLE_RESUME_MS;
      amp = swayAmplitudeStep(amp, idle);
      const s = idleSway(t);
      const lift = s.lift * heightRef.current * amp;
      const target = bookCoverOpenAngle({
        t,
        amplitude: amp,
        hover: openRef.current,
      });
      angle += (target - angle) * COVER_EASE;
      const shift = bookOpenShift(angle) * widthRef.current;
      sway.style.transform = `translateX(${shift}px) translateY(${lift}px) rotateX(${s.pitch * amp}deg) rotateY(${s.yaw * amp}deg)`;
      cover.style.setProperty("--book-open", `${-angle}deg`);
    });
  }, [reducedMotion, dragPointerId, lastInteractAt]);

  /** Face posée au centre de la scène puis placée par `transform`. */
  const face = (
    width: number,
    height: number,
    transform: string,
    extra?: CSSProperties,
  ): CSSProperties => ({
    position: "absolute",
    top: "50%",
    left: "50%",
    width,
    height,
    transform: `translate(-50%, -50%) ${transform}`,
    backfaceVisibility: "hidden",
    pointerEvents: "none",
    overflow: "hidden",
    ...extra,
  });

  /** Tranche des feuillets : fines lignes le long de l'épaisseur. */
  const pageEdges = (direction: "90deg" | "0deg"): CSSProperties => ({
    backgroundColor: PAPER,
    backgroundImage: `
      repeating-linear-gradient(${direction},
        transparent 0 1.2px,
        color-mix(in oklch, ${PAPER_SHADE} 55%, transparent) 1.2px 1.6px),
      linear-gradient(${direction},
        color-mix(in oklch, black 10%, transparent) 0%,
        transparent 18%, transparent 82%,
        color-mix(in oklch, black 12%, transparent) 100%)`,
  });

  const setOpen = (open: boolean) => {
    openRef.current = open;
    setOpened(open);
  };

  const artClass = "size-full select-none object-fill";
  const showTabs = viewer && Boolean(faceTabLabel && backTabLabel);
  const coverRadius = Math.max(1, widthPx * 0.006);

  return (
    <div
      role="group"
      aria-label={alt || undefined}
      className={cn("relative flex w-full flex-col select-none", className)}
      style={viewer ? undefined : { aspectRatio: String(frontRatio) }}
    >
      {showTabs && (
        <div
          className="absolute inset-x-0 z-20 flex justify-center gap-1"
          style={{
            top: Math.max(0, stage.height / 2 - heightPx / 2 - TABS_GAP_PX),
          }}
        >
          <SideTab
            label={faceTabLabel}
            active={!flipped && !opened}
            onSelect={() => {
              setOpen(false);
              turnToward("face");
            }}
          />
          {openTabLabel && (
            <SideTab
              label={openTabLabel}
              active={!flipped && opened}
              onSelect={() => {
                setOpen(true);
                turnToward("face");
              }}
            />
          )}
          {canFlip ? (
            <SideTab
              label={backTabLabel}
              active={flipped}
              onSelect={() => {
                setOpen(false);
                turnToward("back");
              }}
            />
          ) : null}
        </div>
      )}
      <PhysicalObjectStage
        stageRef={stageRef}
        swayRef={swayRef}
        viewer={viewer}
        width={widthPx}
        height={heightPx}
        actionLabel={actionLabel}
        rotation={rotation}
        onOpen={onOpen}
        onHoverChange={(hovered) => {
          openRef.current = hovered;
        }}
      >
        {/* Plat arrière : quatrième au dehors, revers au dedans. */}
        <div
          aria-hidden
          data-book-part="back"
          style={face(
            widthPx,
            heightPx,
            `rotateY(180deg) translateZ(${depthPx / 2}px)`,
            { borderRadius: coverRadius, backgroundColor: PAPER_SHADE },
          )}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- face of a 3D object, sized by its own frame */}
          <img
            src={back}
            alt=""
            draggable={false}
            className={artClass}
            // Sans quatrième : un aplat à la teinte moyenne de l'avant.
            style={
              hasBack
                ? undefined
                : {
                    filter: "blur(80px) saturate(0.85) brightness(0.8)",
                    transform: "scale(3)",
                  }
            }
          />
        </div>
        <div
          aria-hidden
          data-book-part="back-inside"
          style={face(
            widthPx,
            heightPx,
            `translateZ(${-depthPx / 2 + board}px)`,
            { borderRadius: coverRadius, backgroundColor: BOARD_INSIDE },
          )}
        />

        {/* Dos : le scan, sinon le bord du plat avant prolongé. */}
        <div
          aria-hidden
          data-book-part="spine"
          style={face(
            depthPx,
            heightPx,
            `rotateY(-90deg) translateZ(${widthPx / 2}px)`,
            { backgroundColor: PAPER_SHADE },
          )}
        >
          {spine ? (
            // eslint-disable-next-line @next/next/no-img-element -- face of a 3D object, sized by its own frame
            <img
              src={spine}
              alt=""
              draggable={false}
              className={artClass}
              onLoad={(e) =>
                setSpineSize({
                  width: e.currentTarget.naturalWidth,
                  height: e.currentTarget.naturalHeight,
                })
              }
            />
          ) : (
            // Bord gauche du plat avant, en miroir : la couleur continue
            // au pli entre le dos et le plat.
            // eslint-disable-next-line @next/next/no-img-element -- face of a 3D object, sized by its own frame
            <img
              src={front}
              alt=""
              draggable={false}
              className="absolute right-0 top-0 h-full max-w-none select-none object-fill"
              style={{
                width: depthPx / SPINE_STRIP_OF_FRONT,
                transform: "scaleX(-1)",
                transformOrigin: "right center",
                filter: "blur(1.5px) brightness(0.82)",
              }}
            />
          )}
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(90deg,
                color-mix(in oklch, black 22%, transparent) 0%,
                transparent 25%, transparent 70%,
                color-mix(in oklch, white 12%, transparent) 88%,
                color-mix(in oklch, black 18%, transparent) 100%)`,
            }}
          />
        </div>

        {/* Bloc de pages, en retrait des plats en tête, en pied et en gouttière. */}
        <div
          aria-hidden
          data-book-part="fore-edge"
          style={face(
            pages.depth,
            pages.height,
            `translateX(${pages.left + pages.width}px) rotateY(90deg)`,
            {
              ...pageEdges("90deg"),
              backgroundImage: `${pageEdges("90deg").backgroundImage},
                linear-gradient(0deg,
                  color-mix(in oklch, black 8%, transparent),
                  transparent 12%, transparent 88%,
                  color-mix(in oklch, black 8%, transparent))`,
            },
          )}
        />
        <div
          aria-hidden
          data-book-part="head"
          style={face(
            pages.width,
            pages.depth,
            `translateX(${pagesCenterX}px) rotateX(90deg) translateZ(${pages.height / 2}px)`,
            top
              ? {
                  backgroundColor: PAPER,
                  backgroundImage: `url(${JSON.stringify(top)})`,
                  backgroundSize: "100% 100%",
                }
              : pageEdges("0deg"),
          )}
        />
        <div
          aria-hidden
          data-book-part="tail"
          style={face(
            pages.width,
            pages.depth,
            `translateX(${pagesCenterX}px) rotateX(-90deg) translateZ(${pages.height / 2}px)`,
            pageEdges("0deg"),
          )}
        />
        <div
          aria-hidden
          data-book-part="endpaper"
          style={face(
            pages.width,
            pages.height,
            `translateX(${pagesCenterX}px) translateZ(${pages.depth / 2}px)`,
            {
              backgroundColor: PAPER,
              // Ombre du pli vers le dos.
              backgroundImage: `linear-gradient(90deg,
                color-mix(in oklch, black 22%, transparent) 0%,
                transparent 9%)`,
            },
          )}
        />

        {/* Plat avant, articulé sur le dos (ouverture : --book-open). */}
        <div
          ref={coverRef}
          aria-hidden
          data-book-part="cover"
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            width: widthPx,
            height: heightPx,
            transformStyle: "preserve-3d",
            transformOrigin: "0% 50%",
            transform: `translate(-50%, -50%) translateZ(${depthPx / 2 - board}px) rotateY(var(--book-open, 0deg))`,
            pointerEvents: "none",
          }}
        >
          <div
            style={face(widthPx, heightPx, `translateZ(${board}px)`, {
              borderRadius: coverRadius,
              backgroundColor: PAPER_SHADE,
            })}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- face of a 3D object, sized by its own frame */}
            <img
              src={front}
              alt=""
              draggable={false}
              className={artClass}
              onLoad={(e) => measureFront(e.currentTarget)}
              onError={() => onError?.()}
            />
            <FaceFinishLayer finish={frontFinish} />
            {/* Mors : le sillon où le plat se plie, près du dos. */}
            <div
              className="absolute inset-y-0"
              style={{
                left: hinge - Math.max(2, hinge * 0.35),
                width: Math.max(4, hinge * 0.7),
                background: `linear-gradient(90deg,
                  transparent 0%,
                  color-mix(in oklch, black 26%, transparent) 42%,
                  color-mix(in oklch, white 20%, transparent) 62%,
                  transparent 100%)`,
              }}
            />
            {/* Lumière rasante sur la couverture pelliculée. */}
            <div
              className="absolute inset-0"
              style={{
                background: `linear-gradient(115deg,
                  color-mix(in oklch, white 14%, transparent) 0%,
                  transparent 35%, transparent 70%,
                  color-mix(in oklch, black 12%, transparent) 100%)`,
              }}
            />
          </div>
          <div
            style={face(widthPx, heightPx, "rotateY(180deg)", {
              borderRadius: coverRadius,
              backgroundColor: BOARD_INSIDE,
              backgroundImage: `linear-gradient(270deg,
                color-mix(in oklch, black 18%, transparent) 0%,
                transparent 10%)`,
            })}
          />
          {/* Tranche du plat, côté gouttière. */}
          <div
            style={face(
              board,
              heightPx,
              `translateX(${widthPx / 2}px) translateZ(${board / 2}px) rotateY(90deg)`,
              {
                backgroundColor: PAPER_SHADE,
                backfaceVisibility: "visible",
              },
            )}
          />
        </div>
      </PhysicalObjectStage>
    </div>
  );
}
