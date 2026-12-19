"use client";

/**
 * Gestes des objets 3D (ADR-048, couche 5) : rotation au doigt, au clavier
 * et par tape, élan, demi-tours et pose de repos. Partagés par le boîtier,
 * le livre, la cartouche et la console ; le balancement au repos est dans
 * `core/render/physicalMotion.ts`.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";

import {
  turnAfterPush,
  turnTowardBack,
  turnTowardFace,
} from "@/components/FlippableCard";
import {
  constrainYaw,
  limitedTurn,
  restYaw,
  type TurnLimits,
} from "@/core/render/physicalMotion";

/** Keep the box readable — never belly-up. */
export const BOX_PITCH_LIMIT = 32;
const DRAG_SENSITIVITY = 0.45;
const KEY_STEP = 14;
const FLICK_WINDOW_MS = 60;
const MOMENTUM_FRAMES = 12;
const MOMENTUM_MAX = 540;
/** Under this travel (px) a press is a tap — it turns the box over. */
const TAP_SLOP_PX = 6;

const HERO_REST_PITCH = -4;

export function clampBoxPitch(pitch: number, limit = BOX_PITCH_LIMIT): number {
  return Math.max(-limit, Math.min(limit, pitch));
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

/** Shared gestures and CSS easing for the box and WebGL cartridge viewers. */
export function usePhysicalRotation(
  viewer: boolean,
  onOpen?: () => void,
  /** Faces manquantes : rotation contrainte (E6, `describedTurnLimits`). */
  limits: TurnLimits = null,
) {
  const [yaw, setYawRaw] = useState(() => restYaw(limits));
  const limitsRef = useRef(limits);
  useEffect(() => {
    limitsRef.current = limits;
  }, [limits]);
  /** Tout angle passe par les limites : on ne tourne pas vers une face inconnue. */
  const setYaw = useCallback(
    (next: number | ((previous: number) => number)) => {
      setYawRaw((previous) =>
        constrainYaw(
          typeof next === "function" ? next(previous) : next,
          limitsRef.current,
        ),
      );
    },
    [],
  );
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

  /** Un appui retourne l'objet, dans les limites de ses faces connues. */
  const tapTurn = (from: number, fromRightHalf: boolean) =>
    limits
      ? limitedTurn(from, caseShowsBack(from) ? "face" : "back", limits)
      : caseTurnAfterTap(from, fromRightHalf);
  /** Onglets Face / Dos : vers le côté demandé, dans les limites. */
  const turnToward = (side: "face" | "back", nextPitch?: number) =>
    turnTo(
      limits ? limitedTurn(yaw, side, limits) : caseTurnToward(yaw, side),
      nextPitch,
    );
  /** Le dos se montre-t-il ? Sans dos connu, ni onglet ni retournement. */
  const canFlip = !limits || limits.flip;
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
      turnTo(tapTurn(yaw, e.clientX >= rect.left + rect.width / 2));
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
        turnTo(tapTurn(yaw, true));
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
    turnToward,
    canFlip,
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
