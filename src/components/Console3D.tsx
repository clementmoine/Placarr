"use client";

import { useEffect, useRef, useState } from "react";

import { usePhysicalRotation } from "./CaseBox3D";
import { subscribeFoilFrame } from "@/core/render/foil";
import { chooseRender, needsWebglSlot } from "@/core/render/renderScheduler";
import {
  loseCanvasContext,
  useWebglSlot,
} from "@/lib/client/hooks/useWebglSlot";
import {
  IDLE_RESUME_MS,
  idleSway,
  swayAmplitudeStep,
} from "@/core/render/physicalMotion";
import type { ConsoleModel } from "@/core/render/consoleModels";

/**
 * Console nue (support `console`, ADR-048) : son modèle 3D au repos sur la
 * fiche (balancement de l'horloge commune), qu'on tourne librement en
 * plein écran. Sans place WebGL, sa vue fixe (la miniature, même modèle).
 */
export function Console3D({
  console: model,
  alt,
  actionLabel,
  onOpen,
  pausePreview = false,
}: {
  console: ConsoleModel;
  alt: string;
  actionLabel: string;
  onOpen?: () => void;
  pausePreview?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLButtonElement>(null);
  const pose = useRef<HTMLSpanElement>(null);
  const paused = useRef(pausePreview);
  useEffect(() => {
    paused.current = pausePreview;
  }, [pausePreview]);
  const viewer = !onOpen;
  // Un modèle complet : aucune limite de rotation (`describedTurnLimits`).
  const rotation = usePhysicalRotation(viewer, onOpen);
  const renderRequest = {
    mode: viewer ? ("zoom" as const) : ("repos" as const),
    best: "webgl" as const,
  };
  const { inView, hasSlot } = useWebglSlot(
    needsWebglSlot(renderRequest),
    frame,
  );
  const webglRender =
    chooseRender({
      ...renderRequest,
      webgl: { supported: true, slot: hasSlot, visible: inView },
    }) === "webgl";
  const { dragPointerId, lastInteractAt } = rotation;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const surface = canvas.current;
    const button = frame.current;
    if (!surface || !button || !webglRender) return;
    const controller = new AbortController();
    let renderer: Awaited<
      ReturnType<typeof import("@/core/render/consoleModel").createConsoleModel>
    > | null = null;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let previewTime = 0;
    let amplitude = viewer ? 0 : 1;
    let lastFrame = performance.now();
    const draw = () => {
      const now = performance.now();
      if (viewer) {
        const idle =
          dragPointerId.current === null &&
          now - lastInteractAt.current > IDLE_RESUME_MS;
        amplitude = swayAmplitudeStep(amplitude, idle);
      }
      if (!paused.current && !motion.matches) {
        previewTime += Math.min(now - lastFrame, 64) / 1000;
      }
      lastFrame = now;
      const sway = idleSway(motion.matches ? 0 : previewTime);
      button.style.setProperty("--idle-yaw", `${sway.yaw * amplitude}deg`);
      button.style.setProperty("--idle-pitch", `${sway.pitch * amplitude}deg`);
      if (renderer && pose.current) {
        // La pose interpolée par le navigateur (transition CSS de la rotation).
        const matrix = new DOMMatrixReadOnly(
          getComputedStyle(pose.current).transform,
        );
        const yaw = (Math.atan2(matrix.m31, matrix.m11) * 180) / Math.PI;
        const pitch = (Math.atan2(matrix.m23, matrix.m22) * 180) / Math.PI;
        renderer.draw(yaw, -pitch);
      }
    };
    const onLoss = () => {
      renderer?.dispose();
      renderer = null;
      setReady(false);
    };
    surface.addEventListener("webglcontextlost", onLoss);
    void import("@/core/render/consoleModel")
      .then(({ createConsoleModel }) =>
        createConsoleModel(surface, model.model, controller.signal),
      )
      .then((created) => {
        if (controller.signal.aborted) return created.dispose();
        renderer = created;
        setReady(true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setReady(false);
      });
    // L'horloge commune des objets : un seul défilement d'images par page.
    const unsubscribe = subscribeFoilFrame(draw);
    return () => {
      controller.abort();
      unsubscribe();
      surface.removeEventListener("webglcontextlost", onLoss);
      renderer?.dispose();
      loseCanvasContext(surface);
      setReady(false);
    };
  }, [webglRender, model.model, viewer, dragPointerId, lastInteractAt]);

  const showModel = webglRender && ready;
  return (
    <button
      ref={frame}
      type="button"
      aria-label={actionLabel}
      aria-haspopup={onOpen ? "dialog" : undefined}
      data-no-item-swipe=""
      onClick={(event) => {
        event.stopPropagation();
        onOpen?.();
      }}
      onKeyDown={rotation.onKeyDown}
      onPointerDown={viewer ? rotation.onPointerDown : undefined}
      onPointerMove={viewer ? rotation.onPointerMove : undefined}
      onPointerUp={viewer ? rotation.endDrag : undefined}
      onPointerCancel={viewer ? rotation.endDrag : undefined}
      className={`relative mx-auto block aspect-[4/3] select-none rounded-xl focus-visible:ring-2 focus-visible:ring-ring ${viewer ? "w-[min(86vw,640px)] touch-none cursor-grab active:cursor-grabbing" : "w-full max-w-[320px] cursor-zoom-in"}`}
    >
      <canvas
        // Une toile neuve à chaque passage en WebGL : l'ancienne a rendu son contexte.
        key={`${model.model}|${webglRender}`}
        ref={canvas}
        aria-hidden
        className={`pointer-events-none absolute inset-0 size-full ${showModel ? "" : "invisible"}`}
      />
      {/* Pose de la couche de mouvements, lue par le rendu WebGL. */}
      <span
        ref={pose}
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          transform: `rotateX(calc(${rotation.pitch}deg + var(--idle-pitch, 0deg))) rotateY(calc(${rotation.yaw}deg + var(--idle-yaw, 0deg)))`,
          transition:
            viewer && !rotation.reducedMotion ? rotation.boxTransition : "none",
        }}
      />
      {/* eslint-disable-next-line @next/next/no-img-element -- vue fixe servie telle quelle (WebP détouré) */}
      <img
        src={model.thumbnail}
        alt={alt}
        draggable={false}
        className={`pointer-events-none absolute inset-0 size-full object-contain ${showModel ? "opacity-0" : ""}`}
      />
    </button>
  );
}
