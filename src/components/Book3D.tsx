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
  caseTurnToward,
  DEFAULT_FRONT_RATIO,
  fitBoxWidth,
  HERO_FIT,
  IDLE_RESUME_MS,
  idleSway,
  swayAmplitudeStep,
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
import { physicalPerspective } from "@/core/render/physicalPerspective";
import { cn } from "@/lib/shared/utils";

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
}: Book3DProps) {
  const { front, back, spine } = caseFaceSources({
    front: frontUrl,
    back: backUrl ?? frontUrl,
    spine: spineUrl,
  });
  const hasBack = Boolean(backUrl);
  const viewer = mode === "viewer";
  const stageRef = useRef<HTMLDivElement>(null);
  const swayRef = useRef<HTMLDivElement>(null);
  const coverRef = useRef<HTMLDivElement>(null);
  /** Fiche : survol. Plein écran : onglet « Ouvert ». */
  const openRef = useRef(false);
  const [opened, setOpened] = useState(false);

  const {
    yaw,
    pitch,
    flipped,
    turnTo,
    onPointerDown,
    onPointerMove,
    endDrag,
    onKeyDown,
    boxTransition,
    reducedMotion,
    dragPointerId,
    lastInteractAt,
  } = usePhysicalRotation(viewer, onOpen);
  const [stage, setStage] = useState({ width: 0, height: 0 });
  const [frontRatio, setFrontRatio] = useState(DEFAULT_FRONT_RATIO);
  const [spineSize, setSpineSize] = useState<{
    width: number;
    height: number;
  } | null>(null);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setStage({ width: rect.width, height: rect.height });
      }
    });
    ro.observe(el);
    setStage({ width: el.clientWidth, height: el.clientHeight });
    return () => ro.disconnect();
  }, []);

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
    let frame = 0;
    let amp = 0;
    let angle = 0;
    const startedAt = performance.now();
    const tick = (now: number) => {
      const idle =
        dragPointerId.current === null &&
        now - lastInteractAt.current > IDLE_RESUME_MS;
      amp = swayAmplitudeStep(amp, idle);
      const t = (now - startedAt) / 1000;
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
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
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
              turnTo(caseTurnToward(yaw, "face"));
            }}
          />
          {openTabLabel && (
            <SideTab
              label={openTabLabel}
              active={!flipped && opened}
              onSelect={() => {
                setOpen(true);
                turnTo(caseTurnToward(yaw, "face"));
              }}
            />
          )}
          <SideTab
            label={backTabLabel}
            active={flipped}
            onSelect={() => {
              setOpen(false);
              turnTo(caseTurnToward(yaw, "back"));
            }}
          />
        </div>
      )}
      <div
        ref={stageRef}
        role="button"
        tabIndex={0}
        aria-label={actionLabel}
        aria-pressed={viewer ? flipped : undefined}
        onPointerEnter={() => {
          if (!viewer) openRef.current = true;
        }}
        onPointerLeave={() => {
          if (!viewer) openRef.current = false;
        }}
        {...(viewer
          ? {
              "data-no-item-swipe": "",
              onPointerDown,
              onPointerMove,
              onPointerUp: endDrag,
              onPointerCancel: endDrag,
              onTouchStart: (e: React.TouchEvent) => e.stopPropagation(),
              onTouchEnd: (e: React.TouchEvent) => e.stopPropagation(),
              onTouchCancel: (e: React.TouchEvent) => e.stopPropagation(),
            }
          : {})}
        onKeyDown={onKeyDown}
        onClick={(e) => {
          e.stopPropagation();
          if (!viewer) onOpen?.();
        }}
        className={cn(
          "relative min-h-0 flex-1 overflow-visible rounded-xl outline-none",
          "focus-visible:ring-2 focus-visible:ring-white/40",
          viewer
            ? "touch-none cursor-grab active:cursor-grabbing"
            : "cursor-zoom-in",
        )}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.38),transparent_70%)] blur-md"
          style={{
            width: widthPx * 0.8,
            height: heightPx * 0.1,
            marginTop: heightPx / 2,
          }}
        />
        <div
          className="pointer-events-none absolute inset-0 grid place-items-center"
          style={{ perspective: physicalPerspective(widthPx) }}
        >
          <div
            className="relative size-full"
            style={{
              transformStyle: "preserve-3d",
              transform: `rotateX(${pitch}deg) rotateY(${yaw}deg)`,
              transition: reducedMotion ? "none" : boxTransition,
              willChange: "transform",
            }}
          >
            <div
              ref={swayRef}
              className="relative size-full"
              style={{ transformStyle: "preserve-3d", willChange: "transform" }}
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
                  pageEdges("0deg"),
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
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
