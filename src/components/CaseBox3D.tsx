"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";

import {
  keepCasePlasticRecipe,
  usesKeepCaseShell,
} from "@/core/enrich/media/keepCasePlastic";
import {
  SideTab,
  turnAfterPush,
  turnTowardBack,
  turnTowardFace,
} from "@/components/FlippableCard";
import { remoteImageDisplaySrc } from "@/core/enrich/media/remoteImageDisplay";
import { physicalPerspective } from "@/core/render/physicalPerspective";
import { cn } from "@/lib/shared/utils";

/**
 * Sources affichables des trois faces : une image d'un CDN protégé (Referer,
 * identifiants ajoutés côté serveur) passe par le proxy, comme partout
 * ailleurs ; liée en direct, elle renvoie une page d'erreur au lieu de l'image.
 */
export function caseFaceSources(faces: {
  front: string;
  back: string;
  spine?: string | null;
}): { front: string; back: string; spine: string | null } {
  return {
    front: remoteImageDisplaySrc(faces.front),
    back: remoteImageDisplaySrc(faces.back),
    spine: faces.spine ? remoteImageDisplaySrc(faces.spine) : null,
  };
}

/** Keep the box readable — never belly-up. */
export const BOX_PITCH_LIMIT = 32;
const DRAG_SENSITIVITY = 0.45;
const KEY_STEP = 14;
export const IDLE_RESUME_MS = 2000;
const FLICK_WINDOW_MS = 60;
const MOMENTUM_FRAMES = 12;
const MOMENTUM_MAX = 540;
/** Under this travel (px) a press is a tap — it turns the box over. */
const TAP_SLOP_PX = 6;
export const DEFAULT_FRONT_RATIO = 0.715;
const DEFAULT_SPINE_RATIO = 0.12;
const MAX_SPINE_RATIO = 0.3;
/**
 * Sans tranche, hors boîtier plastique de jeu (pochette de vinyle, CD…) : une
 * épaisseur fine, d'un ordre de grandeur plausible, plutôt que celle d'un
 * boîtier de jeu.
 */
const SPINELESS_DEPTH_RATIO = 0.025;
/**
 * Pose at rest on the detail page: face toward the viewer, a sliver of spine
 * on the left so it still reads as an object rather than a flat cover.
 */
export const HERO_REST_YAW = 14;
const HERO_REST_PITCH = -4;
/**
 * Share of the stage the box may use. The rest is headroom for the sway, the
 * spine coming round and perspective — the box must never leave its frame
 * (it used to lean over the title below it).
 */
export const HERO_FIT = 0.9;
export const VIEWER_FIT = 0.74;
/** Room between the Face / Dos tabs and the top of the box (tab + gap). */
export const TABS_GAP_PX = 48;

/** Sway amplitudes (°) and float (fraction of the box height). */
const SWAY_YAW = 7;
const SWAY_PITCH = 3;
const SWAY_LIFT = 0.012;
/** Per-frame easing of the sway amplitude — no jump when it starts or stops. */
const SWAY_EASE = 0.05;

/**
 * Amplitude du balancement à l'image suivante : elle tend vers 1 au repos,
 * vers 0 pendant qu'on manipule l'objet, sans à-coup. Partagée par tous les
 * objets 3D (boîtier, cartouche) pour qu'ils vivent pareil en vue agrandie.
 */
export function swayAmplitudeStep(amplitude: number, idle: boolean): number {
  return amplitude + ((idle ? 1 : 0) - amplitude) * SWAY_EASE;
}
/** Soft keep-case corner. */
const KEEP_CASE_RADIUS_PX = 6;
/** Cardboard retail boxes stay closer to square. */
const CARDBOARD_RADIUS_PX = 2;
/**
 * Cover insert is one wraparound sheet (front–spine–back). Keep-case trays
 * leave plastic lips at top/bottom + opening edge — never on the spine seam.
 */
const COVER_LIP_Y_FRAC = 0.018;
const COVER_LIP_OPENING_FRAC = 0.022;
/** Expand each face slightly so rounded corners overlap instead of showing through. */
const FACE_OVERLAP_PX = 1.5;
/**
 * Inset of the opaque square-cornered core. Outer faces keep their radius; the
 * core sits just inside so corner AA blends against shell plastic, not the page.
 */
const CORE_INSET_PX = 1;

/** Kraft cardboard for non-keep-case retail boxes (N64, Game Boy…). */
const CARDBOARD = {
  base: "oklch(0.78 0.03 85)",
  highlight: "oklch(0.88 0.025 85)",
  shade: "oklch(0.62 0.035 75)",
} as const;

export function clampBoxPitch(pitch: number, limit = BOX_PITCH_LIMIT): number {
  return Math.max(-limit, Math.min(limit, pitch));
}

/** Widest box that fits the stage (contain), less the {@link HERO_FIT} margin. */
export function fitBoxWidth(
  stageWidth: number,
  stageHeight: number,
  frontRatio: number,
  fit: number,
): number {
  if (stageWidth <= 0 || stageHeight <= 0 || frontRatio <= 0) return 0;
  return Math.min(stageWidth, stageHeight * frontRatio) * fit;
}

/**
 * Idle offsets at `t` seconds: a slow sway and float around the rest pose.
 * Small, unsynchronised sines — the face always stays the side we see, and
 * every term is zero at `t = 0` so the sway starts from rest.
 */
export function idleSway(t: number): {
  yaw: number;
  pitch: number;
  lift: number;
} {
  return {
    yaw: SWAY_YAW * Math.sin((t * 2 * Math.PI) / 6.5),
    pitch: SWAY_PITCH * Math.sin((t * 2 * Math.PI) / 9),
    lift: SWAY_LIFT * Math.sin((t * 2 * Math.PI) / 4.5),
  };
}

/** Whether the back is the side looking at the viewer. */
export function caseShowsBack(yaw: number): boolean {
  return Math.cos((yaw * Math.PI) / 180) < 0;
}

/** Nearest half-turn: the box squared up on its face or its back. */
function snapHalfTurn(yaw: number): number {
  return Math.round(yaw / 180) * 180;
}

/**
 * A tap turns the box over, pushed from the side that was tapped — same rule
 * as {@link turnAfterPush} for cards, from wherever the drag left it.
 */
export function caseTurnAfterTap(yaw: number, fromRightHalf: boolean): number {
  return turnAfterPush(snapHalfTurn(yaw), fromRightHalf);
}

/** Face / Dos tabs: square up on the requested side, the shortest way. */
export function caseTurnToward(yaw: number, side: "face" | "back"): number {
  const snapped = snapHalfTurn(yaw);
  return side === "face" ? turnTowardFace(snapped) : turnTowardBack(snapped);
}

/**
 * Depth as a fraction of the box edge the spine's long side maps onto.
 * Portrait spines (tall) → depth vs height; landscape (N64 strip) → vs width.
 */
export function spineDepthFraction(
  naturalWidth: number,
  naturalHeight: number,
): { landscape: boolean; ratio: number } {
  if (naturalWidth <= 0 || naturalHeight <= 0) {
    return { landscape: false, ratio: DEFAULT_SPINE_RATIO };
  }
  const landscape = naturalWidth > naturalHeight;
  const ratio = Math.min(
    Math.min(naturalWidth, naturalHeight) /
      Math.max(naturalWidth, naturalHeight),
    MAX_SPINE_RATIO,
  );
  return { landscape, ratio };
}

/** Épaisseur relative : lue sur la tranche, sinon selon le type de boîtier. */
export function caseDepthRatio(input: {
  hasSpine: boolean;
  keepCase: boolean;
  measured: number;
}): number {
  if (input.hasSpine) return input.measured;
  return input.keepCase ? DEFAULT_SPINE_RATIO : SPINELESS_DEPTH_RATIO;
}

export function boxDimensions(
  widthPx: number,
  frontRatio: number,
  spineRatio: number,
  spineLandscape: boolean,
): { heightPx: number; depthPx: number } {
  const heightPx = frontRatio > 0 ? widthPx / frontRatio : 0;
  const depthPx = (spineLandscape ? widthPx : heightPx) * spineRatio;
  return { heightPx, depthPx };
}

export type CaseBox3DProps = {
  front: string;
  back: string;
  /** Absente : tranche de plastique nue (aucune source ne la fournit). */
  spine?: string | null;
  alt?: string;
  /** Video-game platform key → keep-case plastic tint (PS2 blue, Switch red…). */
  platformKey?: string | null;
  /**
   * `hero`: on the detail page — sways at rest, face forward, and a click calls
   * {@link onOpen}. `viewer`: fullscreen — drag to turn it, tap to turn it over,
   * Face / Dos tabs on top.
   */
  mode?: "hero" | "viewer";
  /** Hero only: open the fullscreen viewer. */
  onOpen?: () => void;
  /** Hero: accessible name of the open action. Viewer: of the turn-over tap. */
  actionLabel?: string;
  /** Viewer: Face / Dos tab labels (tabs hidden without both). */
  faceTabLabel?: string;
  backTabLabel?: string;
  className?: string;
  /** Front failed to decode — parent should fall back to a flat cover. */
  onError?: () => void;
};

/**
 * Fake-but-believable 3D case from three flat scans (front, back, spine) —
 * game boxes, DVD / Blu-ray keep-cases, CD cases alike.
 *
 * Keep-case platforms: polycarbonate shell, printed insert with lips, opening
 * slit + finger notch. Cardboard-era platforms: spine art wraps all four edge
 * faces (ROMM-style), full-bleed covers, no plastic tray. Proportions come from
 * the artwork — chunky N64 and slim DS both look right without per-platform
 * tuning.
 *
 * The box is fitted (contain) inside its stage with a margin, so turning it
 * never spills over neighbouring content. Two nested 3D layers: the outer one
 * carries the pose (drag, taps, tabs — CSS transitions), the inner one the idle
 * sway written straight to the DOM every frame, so the sway never re-renders
 * React nor fights a transition.
 */
export function CaseBox3D({
  front: frontUrl,
  back: backUrl,
  spine: spineUrl,
  alt = "",
  platformKey = null,
  mode = "hero",
  onOpen,
  actionLabel,
  faceTabLabel,
  backTabLabel,
  className,
  onError,
}: CaseBox3DProps) {
  const { front, back, spine } = caseFaceSources({
    front: frontUrl,
    back: backUrl,
    spine: spineUrl,
  });
  const viewer = mode === "viewer";
  const keepCase = usesKeepCaseShell(platformKey);
  const shell = keepCase ? keepCasePlasticRecipe(platformKey) : CARDBOARD;
  const caseRadius = keepCase ? KEEP_CASE_RADIUS_PX : CARDBOARD_RADIUS_PX;
  const stageRef = useRef<HTMLDivElement>(null);
  const swayRef = useRef<HTMLDivElement>(null);
  const frontImgRef = useRef<HTMLImageElement>(null);
  const spineImgRef = useRef<HTMLImageElement>(null);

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
  const [spineRatio, setSpineRatio] = useState(DEFAULT_SPINE_RATIO);
  const [spineLandscape, setSpineLandscape] = useState(false);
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

  const measureFront = useCallback((img: HTMLImageElement | null) => {
    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      setFrontRatio(img.naturalWidth / img.naturalHeight);
    }
  }, []);

  const measureSpine = useCallback((img: HTMLImageElement | null) => {
    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const measured = spineDepthFraction(img.naturalWidth, img.naturalHeight);
      setSpineLandscape(measured.landscape);
      setSpineRatio(measured.ratio);
    }
  }, []);

  useEffect(() => {
    measureFront(frontImgRef.current);
    measureSpine(spineImgRef.current);
  }, [front, spine, measureFront, measureSpine]);

  const widthPx = fitBoxWidth(
    stage.width,
    stage.height,
    frontRatio,
    viewer ? VIEWER_FIT : HERO_FIT,
  );
  const { heightPx, depthPx } = boxDimensions(
    widthPx,
    frontRatio,
    caseDepthRatio({
      hasSpine: Boolean(spine),
      keepCase,
      measured: spineRatio,
    }),
    spine ? spineLandscape : false,
  );

  // Idle sway: amplitude eases toward 1 when nobody is touching the box and
  // toward 0 while they are, so it never jumps. Written to the DOM directly.
  const heightRef = useRef(heightPx);
  useEffect(() => {
    heightRef.current = heightPx;
  }, [heightPx]);
  useEffect(() => {
    const el = swayRef.current;
    if (!el) return;
    if (reducedMotion) {
      el.style.transform = "";
      return;
    }
    let frame = 0;
    let amp = 0;
    const startedAt = performance.now();
    const tick = (now: number) => {
      const idle =
        dragPointerId.current === null &&
        now - lastInteractAt.current > IDLE_RESUME_MS;
      amp = swayAmplitudeStep(amp, idle);
      const sway = idleSway((now - startedAt) / 1000);
      const lift = sway.lift * heightRef.current * amp;
      el.style.transform = `translateY(${lift}px) rotateX(${sway.pitch * amp}deg) rotateY(${sway.yaw * amp}deg)`;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [reducedMotion, dragPointerId, lastInteractAt]);

  // Overlap scales with radius so AA fringes still meet on soft keep-case corners.
  const faceOverlap = Math.max(FACE_OVERLAP_PX, caseRadius * 0.55);

  const faceBase: CSSProperties = {
    position: "absolute",
    top: "50%",
    left: "50%",
    backfaceVisibility: "hidden",
    overflow: "hidden",
    pointerEvents: "none",
    borderRadius: caseRadius,
    // Opaque fill — rounded 3D faces otherwise AA to black at seams.
    backgroundColor: shell.base,
  };

  const frontStyle: CSSProperties = {
    ...faceBase,
    width: widthPx + faceOverlap,
    height: heightPx + faceOverlap,
    transform: `translate(-50%, -50%) translateZ(${depthPx / 2}px)`,
  };
  const backStyle: CSSProperties = {
    ...faceBase,
    width: widthPx + faceOverlap,
    height: heightPx + faceOverlap,
    transform: `translate(-50%, -50%) rotateY(180deg) translateZ(${depthPx / 2}px)`,
  };

  const leftAlt = spineLandscape;
  const leftStyle: CSSProperties = {
    ...faceBase,
    width: (leftAlt ? heightPx : depthPx) + faceOverlap,
    height: (leftAlt ? depthPx : heightPx) + faceOverlap,
    transform: `translate(-50%, -50%) rotateY(-90deg) translateZ(${widthPx / 2}px)${leftAlt ? " rotate(90deg)" : ""}`,
  };
  const rightStyle: CSSProperties = {
    ...faceBase,
    width: (leftAlt ? heightPx : depthPx) + faceOverlap,
    height: (leftAlt ? depthPx : heightPx) + faceOverlap,
    transform: `translate(-50%, -50%) rotateY(90deg) translateZ(${widthPx / 2}px)${leftAlt ? " rotate(90deg)" : ""}`,
  };

  const topAlt = !spineLandscape;
  const topStyle: CSSProperties = {
    ...faceBase,
    width: (topAlt ? depthPx : widthPx) + faceOverlap,
    height: (topAlt ? widthPx : depthPx) + faceOverlap,
    transform: `translate(-50%, -50%) rotateX(90deg) translateZ(${heightPx / 2}px)${topAlt ? " rotate(90deg)" : ""}`,
  };
  const bottomStyle: CSSProperties = {
    ...faceBase,
    width: (topAlt ? depthPx : widthPx) + faceOverlap,
    height: (topAlt ? widthPx : depthPx) + faceOverlap,
    transform: `translate(-50%, -50%) rotateX(-90deg) translateZ(${heightPx / 2}px)${topAlt ? " rotate(90deg)" : ""}`,
  };

  /**
   * Square-cornered opaque core just inside the outer faces. Rounded-face AA
   * otherwise composites against the page (near-black) → dark corner fringes.
   * Radius on the outer faces is unchanged.
   */
  const coreW = Math.max(0, widthPx - CORE_INSET_PX * 2);
  const coreH = Math.max(0, heightPx - CORE_INSET_PX * 2);
  const coreD = Math.max(0, depthPx - CORE_INSET_PX * 2);
  const coreFace = (
    width: number,
    height: number,
    transform: string,
  ): CSSProperties => ({
    position: "absolute",
    top: "50%",
    left: "50%",
    width,
    height,
    transform: `translate(-50%, -50%) ${transform}`,
    backgroundColor: shell.base,
    backfaceVisibility: "hidden",
    pointerEvents: "none",
  });

  // Keep-case lips; cardboard prints go edge-to-edge.
  const lipY = keepCase ? Math.max(2, heightPx * COVER_LIP_Y_FRAC) : 0;
  const lipOpening = keepCase
    ? Math.max(2, widthPx * COVER_LIP_OPENING_FRAC)
    : 0;
  /** Hairline seam on top / bottom / opening (keep-case only). */
  const grooveW = Math.min(2.5, Math.max(1.25, depthPx * 0.035));
  /**
   * Finger recess on the opening edge — elongated stadium with rounded caps
   * (DVD keep-case thumb notch). Top/bottom keep a thin seam instead.
   */
  const fingerW = Math.min(depthPx * 0.72, Math.max(8, depthPx * 0.62));
  const fingerH = Math.max(grooveW * 4, heightPx * 0.78);
  /** Mid-depth details; slight outward nudge avoids z-fighting with plastic. */
  const grooveNudge = 0.4;

  /** Fill (not cover): cover crops spine/back scans and desyncs the wraparound. */
  const artClass = "size-full object-fill object-center";

  /**
   * Frame for the printed insert. Sized in px from box geometry so front, back
   * and spine share an identical height band (edge-to-edge wraparound).
   * `opening`: local edge at the case opening (front=right, back=left).
   */
  const insertFrame = (opening: "right" | "left" | "none"): CSSProperties => ({
    position: "absolute",
    top: lipY,
    bottom: lipY,
    left: opening === "left" ? lipOpening : 0,
    right: opening === "right" ? lipOpening : 0,
    overflow: "hidden",
    backgroundColor: shell.base,
    boxShadow: keepCase
      ? "inset 0 0 0 1px color-mix(in oklch, black 10%, transparent)"
      : undefined,
  });

  /** Landscape spine face is rotated 90° — lips on local X → box top/bottom. */
  const spineInsertFrame = (): CSSProperties =>
    leftAlt && keepCase
      ? {
          position: "absolute",
          top: 0,
          bottom: 0,
          left: lipY,
          right: lipY,
          overflow: "hidden",
          backgroundColor: shell.base,
          boxShadow:
            "inset 0 0 0 1px color-mix(in oklch, black 10%, transparent)",
        }
      : leftAlt
        ? {
            position: "absolute",
            inset: 0,
            overflow: "hidden",
            backgroundColor: shell.base,
          }
        : insertFrame("none");

  /** Face shell fill — polycarbonate keep-case or kraft cardboard. */
  const shellFace = (): CSSProperties => ({
    backgroundColor: shell.base,
    backgroundImage: `
      linear-gradient(
        160deg,
        ${shell.highlight} 0%,
        ${shell.base} 42%,
        ${shell.shade} 100%
      )`,
    boxShadow: keepCase
      ? `
      inset 0 0 0 1px color-mix(in oklch, ${shell.highlight} 35%, transparent),
      inset 0 0 10px color-mix(in oklch, ${shell.shade} 55%, transparent)`
      : `
      inset 0 0 0 1px color-mix(in oklch, ${shell.highlight} 25%, transparent),
      inset 0 0 6px color-mix(in oklch, ${shell.shade} 35%, transparent)`,
  });

  /** Hairline seam for top / bottom / opening edges (mid-depth). */
  const grooveEdge = (axis: "top" | "bottom" | "right"): CSSProperties => {
    const base: CSSProperties = {
      position: "absolute",
      top: "50%",
      left: "50%",
      pointerEvents: "none",
      background: `
        linear-gradient(
          180deg,
          transparent 0%,
          oklch(0.1 0 0 / 0.3) 28%,
          oklch(0.05 0 0 / 0.75) 48%,
          oklch(0.04 0 0 / 0.85) 52%,
          oklch(0.1 0 0 / 0.3) 72%,
          transparent 100%
        )`,
      boxShadow: `
        inset 0 0 0 1px oklch(0.02 0 0 / 0.45),
        inset 0 1px 1px color-mix(in oklch, black 40%, transparent)`,
    };
    if (axis === "right") {
      return {
        ...base,
        width: grooveW,
        height: heightPx,
        background: `
          linear-gradient(
            90deg,
            transparent 0%,
            oklch(0.1 0 0 / 0.3) 28%,
            oklch(0.05 0 0 / 0.75) 48%,
            oklch(0.04 0 0 / 0.85) 52%,
            oklch(0.1 0 0 / 0.3) 72%,
            transparent 100%
          )`,
        boxShadow: `
          inset 0 0 0 1px oklch(0.02 0 0 / 0.45),
          inset 1px 0 1px color-mix(in oklch, black 40%, transparent)`,
        transform: `translate(-50%, -50%) rotateY(90deg) translateZ(${widthPx / 2 + grooveNudge}px)`,
      };
    }
    return {
      ...base,
      width: widthPx,
      height: grooveW,
      transform: `translate(-50%, -50%) rotateX(${axis === "top" ? 90 : -90}deg) translateZ(${heightPx / 2 + grooveNudge}px)`,
    };
  };

  /** Opening-edge finger notch — recessed stadium, rounded caps. */
  const fingerRecess = (): CSSProperties => ({
    position: "absolute",
    top: "50%",
    left: "50%",
    width: fingerW,
    height: fingerH,
    borderRadius: 9999,
    pointerEvents: "none",
    background: `
      linear-gradient(
        90deg,
        color-mix(in oklch, ${shell.shade} 55%, ${shell.base}) 0%,
        color-mix(in oklch, ${shell.shade} 70%, black) 45%,
        color-mix(in oklch, ${shell.shade} 78%, black) 50%,
        color-mix(in oklch, ${shell.shade} 70%, black) 55%,
        color-mix(in oklch, ${shell.shade} 55%, ${shell.base}) 100%
      )`,
    boxShadow: `
      inset 0 0 0 1px color-mix(in oklch, black 28%, transparent),
      inset 1px 0 3px color-mix(in oklch, black 28%, transparent),
      inset -1px 0 2px color-mix(in oklch, ${shell.highlight} 22%, transparent),
      inset 0 2px 3px color-mix(in oklch, black 18%, transparent),
      inset 0 -2px 3px color-mix(in oklch, black 18%, transparent)`,
    transform: `translate(-50%, -50%) rotateY(90deg) translateZ(${widthPx / 2 + grooveNudge + 0.35}px)`,
  });

  const spineArt = (opts?: { measure?: boolean }) => (
    <div style={spineInsertFrame()}>
      {spine ? (
        // eslint-disable-next-line @next/next/no-img-element -- face of a 3D object, sized by its own frame
        <img
          ref={opts?.measure ? spineImgRef : undefined}
          src={spine}
          alt=""
          draggable={false}
          className={artClass}
          onLoad={
            opts?.measure ? (e) => measureSpine(e.currentTarget) : undefined
          }
        />
      ) : null}
    </div>
  );

  const showTabs = viewer && Boolean(faceTabLabel && backTabLabel);

  return (
    <div
      role="group"
      aria-label={alt || undefined}
      className={cn("relative flex w-full flex-col select-none", className)}
      // Hero: the frame takes the artwork's ratio, so the page lays out around
      // the box instead of the box spilling over the page. Viewer: fills.
      style={viewer ? undefined : { aspectRatio: String(frontRatio) }}
    >
      {showTabs && (
        <div
          className="absolute inset-x-0 z-20 flex justify-center gap-1"
          // Just above the squared-up box, wherever the stage centres it — a
          // landscape box in a tall phone frame otherwise left them stranded.
          style={{
            top: Math.max(0, stage.height / 2 - heightPx / 2 - TABS_GAP_PX),
          }}
        >
          <SideTab
            label={faceTabLabel}
            active={!flipped}
            onSelect={() => turnTo(caseTurnToward(yaw, "face"))}
          />
          <SideTab
            label={backTabLabel}
            active={flipped}
            onSelect={() => turnTo(caseTurnToward(yaw, "back"))}
          />
        </div>
      )}
      <div
        ref={stageRef}
        role="button"
        tabIndex={0}
        aria-label={actionLabel}
        aria-pressed={viewer ? flipped : undefined}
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
          // Perspective scales with the box: a fixed 1400px suits the hero
          // but made the fullscreen box's near edge balloon over the tabs.
          style={{
            perspective: physicalPerspective(widthPx),
          }}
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
              {/* Opaque square core — AA at outer rounded corners blends against
              shell plastic instead of the page (near-black). Radius unchanged. */}
              <div
                aria-hidden
                data-box-core="front"
                style={coreFace(coreW, coreH, `translateZ(${coreD / 2}px)`)}
              />
              <div
                aria-hidden
                data-box-core="back"
                style={coreFace(
                  coreW,
                  coreH,
                  `rotateY(180deg) translateZ(${coreD / 2}px)`,
                )}
              />
              <div
                aria-hidden
                data-box-core="left"
                style={coreFace(
                  coreD,
                  coreH,
                  `rotateY(-90deg) translateZ(${coreW / 2}px)`,
                )}
              />
              <div
                aria-hidden
                data-box-core="right"
                style={coreFace(
                  coreD,
                  coreH,
                  `rotateY(90deg) translateZ(${coreW / 2}px)`,
                )}
              />
              <div
                aria-hidden
                data-box-core="top"
                style={coreFace(
                  coreW,
                  coreD,
                  `rotateX(90deg) translateZ(${coreH / 2}px)`,
                )}
              />
              <div
                aria-hidden
                data-box-core="bottom"
                style={coreFace(
                  coreW,
                  coreD,
                  `rotateX(-90deg) translateZ(${coreH / 2}px)`,
                )}
              />

              {/* Front / back / spine — keep-case insert or full-bleed cardboard */}
              <div
                aria-hidden
                data-box-face="front"
                style={{ ...frontStyle, ...shellFace() }}
              >
                <div style={insertFrame(keepCase ? "right" : "none")}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- face of a 3D object, sized by its own frame */}
                  <img
                    ref={frontImgRef}
                    src={front}
                    alt=""
                    draggable={false}
                    className={artClass}
                    onLoad={(e) => measureFront(e.currentTarget)}
                    onError={() => onError?.()}
                  />
                </div>
              </div>
              <div
                aria-hidden
                data-box-face="back"
                style={{ ...backStyle, ...shellFace() }}
              >
                <div style={insertFrame(keepCase ? "left" : "none")}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- face of a 3D object, sized by its own frame */}
                  <img
                    src={back}
                    alt=""
                    draggable={false}
                    className={artClass}
                  />
                </div>
              </div>
              <div
                aria-hidden
                data-box-face="left"
                style={{ ...leftStyle, ...shellFace() }}
              >
                {spineArt({ measure: true })}
              </div>
              {keepCase ? (
                <>
                  {/* Opening edge + top/bottom: keep-case plastic, not spine art */}
                  <div
                    aria-hidden
                    data-box-face="right"
                    style={{ ...rightStyle, ...shellFace() }}
                  />
                  <div
                    aria-hidden
                    data-box-face="top"
                    style={{ ...topStyle, ...shellFace() }}
                  />
                  <div
                    aria-hidden
                    data-box-face="bottom"
                    style={{ ...bottomStyle, ...shellFace() }}
                  />
                  {/* Hairline U-seam + opening-edge finger notch */}
                  <div
                    aria-hidden
                    data-box-groove="right"
                    style={grooveEdge("right")}
                  />
                  <div
                    aria-hidden
                    data-box-groove="top"
                    style={grooveEdge("top")}
                  />
                  <div
                    aria-hidden
                    data-box-groove="bottom"
                    style={grooveEdge("bottom")}
                  />
                  <div aria-hidden data-box-finger style={fingerRecess()} />
                </>
              ) : (
                <>
                  {/* Cardboard: spine scan wraps all four edge faces */}
                  <div
                    aria-hidden
                    data-box-face="right"
                    style={{ ...rightStyle, ...shellFace() }}
                  >
                    {spineArt()}
                  </div>
                  <div
                    aria-hidden
                    data-box-face="top"
                    style={{ ...topStyle, ...shellFace() }}
                  >
                    {spineArt()}
                  </div>
                  <div
                    aria-hidden
                    data-box-face="bottom"
                    style={{ ...bottomStyle, ...shellFace() }}
                  >
                    {spineArt()}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Shared gestures and CSS easing for the box and WebGL cartridge viewers. */
export function usePhysicalRotation(viewer: boolean, onOpen?: () => void) {
  const [yaw, setYaw] = useState(HERO_REST_YAW);
  const [pitch, setPitch] = useState(HERO_REST_PITCH);
  const [dragging, setDragging] = useState(false);
  const [coasting, setCoasting] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  const lastInteractAt = useRef(0);
  const lastMoveAt = useRef(0);
  const dragPointerId = useRef<number | null>(null);
  const downX = useRef(0);
  const downY = useRef(0);
  const lastX = useRef(0);
  const lastY = useRef(0);
  const velX = useRef(0);
  const velY = useRef(0);

  const markInteract = useCallback(() => {
    lastInteractAt.current = performance.now();
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const flipped = caseShowsBack(yaw);
  /** Tourne vers `next` ; l'inclinaison revient au repos sauf si on en donne une. */
  const turnTo = (next: number, nextPitch: number = HERO_REST_PITCH) => {
    setCoasting(false);
    setYaw(next);
    setPitch(clampBoxPitch(nextPitch));
    markInteract();
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (dragPointerId.current !== null) return;
    // Keep page sibling-swipe from stealing this drag (mobile touch).
    e.stopPropagation();
    dragPointerId.current = e.pointerId;
    setDragging(true);
    setCoasting(false);
    velX.current = 0;
    velY.current = 0;
    downX.current = lastX.current = e.clientX;
    downY.current = lastY.current = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
    markInteract();
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerId !== dragPointerId.current) return;
    velX.current = e.clientX - lastX.current;
    velY.current = e.clientY - lastY.current;
    const dyaw = velX.current * DRAG_SENSITIVITY;
    const dpitch = -velY.current * DRAG_SENSITIVITY;
    setYaw((y) => y + dyaw);
    setPitch((p) => clampBoxPitch(p + dpitch));
    lastX.current = e.clientX;
    lastY.current = e.clientY;
    lastMoveAt.current = performance.now();
    markInteract();
  };

  const endDrag = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerId !== dragPointerId.current) return;
    dragPointerId.current = null;
    setDragging(false);
    const travel = Math.hypot(
      e.clientX - downX.current,
      e.clientY - downY.current,
    );
    if (e.type === "pointerup" && travel < TAP_SLOP_PX) {
      const rect = e.currentTarget.getBoundingClientRect();
      turnTo(caseTurnAfterTap(yaw, e.clientX >= rect.left + rect.width / 2));
    } else if (
      e.type === "pointerup" &&
      !reducedMotion &&
      performance.now() - lastMoveAt.current < FLICK_WINDOW_MS
    ) {
      const coast = (v: number) =>
        Math.max(
          -MOMENTUM_MAX,
          Math.min(MOMENTUM_MAX, v * DRAG_SENSITIVITY * MOMENTUM_FRAMES),
        );
      const dy = coast(velX.current);
      const dp = coast(-velY.current);
      if (Math.abs(dy) > 1 || Math.abs(dp) > 1) {
        setCoasting(true);
        setYaw((y) => y + dy);
        setPitch((p) => clampBoxPitch(p + dp));
      }
    }
    velX.current = 0;
    velY.current = 0;
    markInteract();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (!viewer) {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      onOpen?.();
      return;
    }
    switch (e.key) {
      case "ArrowLeft":
        setYaw((y) => y - KEY_STEP);
        break;
      case "ArrowRight":
        setYaw((y) => y + KEY_STEP);
        break;
      case "ArrowUp":
        setPitch((p) => clampBoxPitch(p - KEY_STEP));
        break;
      case "ArrowDown":
        setPitch((p) => clampBoxPitch(p + KEY_STEP));
        break;
      case "Enter":
      case " ":
        turnTo(caseTurnAfterTap(yaw, true));
        break;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
    setCoasting(false);
    markInteract();
  };

  const boxTransition = dragging
    ? "none"
    : coasting
      ? "transform 0.9s cubic-bezier(0.16, 1, 0.3, 1)"
      : "transform 0.6s cubic-bezier(0.22, 1, 0.36, 1)";

  return {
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
  };
}
