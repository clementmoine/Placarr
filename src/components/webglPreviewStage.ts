"use client";

import { useEffect, useRef, type RefObject } from "react";

import { usePhysicalRotation } from "./physicalRotation";
import { chooseRender, needsWebglSlot } from "@/core/render/renderScheduler";
import { useWebglSlot } from "@/lib/client/hooks/useWebglSlot";

/**
 * Scène d'un objet dessiné en WebGL (cartouche, console ; ADR-048) : le même
 * bouton sert d'aperçu sur la fiche (`onOpen` l'agrandit) et de vue agrandie
 * qu'on tourne au doigt. Donne la pause lue à chaque image, la rotation, le
 * choix de l'ordonnanceur (modèle WebGL avec une place du pool et à l'écran,
 * sinon la vue fixe) et les gestionnaires du bouton.
 */
export function useWebglPreviewStage(
  frame: RefObject<HTMLElement | null>,
  onOpen: (() => void) | undefined,
  pausePreview: boolean,
) {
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

  const buttonProps = {
    type: "button" as const,
    "aria-haspopup": onOpen ? ("dialog" as const) : undefined,
    "data-no-item-swipe": "",
    onClick: (event: { stopPropagation(): void }) => {
      event.stopPropagation();
      onOpen?.();
    },
    onKeyDown: rotation.onKeyDown,
    onPointerDown: viewer ? rotation.onPointerDown : undefined,
    onPointerMove: viewer ? rotation.onPointerMove : undefined,
    onPointerUp: viewer ? rotation.endDrag : undefined,
    onPointerCancel: viewer ? rotation.endDrag : undefined,
  };

  return { paused, viewer, rotation, webglRender, buttonProps };
}
