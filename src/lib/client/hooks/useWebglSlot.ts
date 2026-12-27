"use client";

import { useEffect, useId, useState, type RefObject } from "react";

import {
  acquireFoilSlot,
  hasFoilSlot,
  releaseFoilSlot,
  subscribeFoilPool,
} from "@/core/render/foil";

/**
 * Place d'un objet dans le pool de contextes WebGL (ADR-048, couche 4),
 * partagé par tous les supports — carte foil, cartouche… — pour que le nombre
 * de contextes reste borné sur toute la page. L'objet ne la demande que s'il
 * en a l'usage (`wanted`) et qu'il est près de l'écran ; il la rend dès qu'il
 * en sort. Un échec réessaie quand une place se libère : sinon les premiers
 * venus garderaient le pool et les suivants resteraient en CSS.
 */
export function useWebglSlot(
  wanted: boolean,
  frameRef: RefObject<Element | null>,
  /** Marge autour de l'écran : un défilement d'un pixel ne libère rien. */
  rootMargin = "40px",
): { inView: boolean; hasSlot: boolean } {
  const slotId = useId();
  const [observedInView, setObservedInView] = useState(false);
  const [acquired, setAcquired] = useState(false);

  useEffect(() => {
    if (!wanted) return;
    const frame = frameRef.current;
    if (!frame) return;
    const observer = new IntersectionObserver(
      ([entry]) => setObservedInView(entry.isIntersecting),
      { rootMargin },
    );
    observer.observe(frame);
    return () => observer.disconnect();
  }, [wanted, frameRef, rootMargin]);
  const inView = wanted && observedInView;

  useEffect(() => {
    if (!inView) {
      releaseFoilSlot(slotId);
      return;
    }
    const tryAcquire = () => {
      setAcquired(acquireFoilSlot(slotId));
    };
    tryAcquire();
    const unsubscribe = subscribeFoilPool(() => {
      // Le passage de relais FIFO a pu déjà donner la place : on se resynchronise.
      if (hasFoilSlot(slotId)) {
        setAcquired(true);
        return;
      }
      tryAcquire();
    });
    return () => {
      unsubscribe();
      releaseFoilSlot(slotId);
      // Sinon, au retour à l'écran, reprendre une place ne changerait pas
      // l'état : aucun rendu, et l'objet resterait en CSS.
      setAcquired(false);
    };
  }, [inView, slotId]);

  return { inView, hasSlot: inView && acquired && hasFoilSlot(slotId) };
}

/**
 * Perd le contexte WebGL d'une toile (sans en créer un si elle n'en a pas) :
 * le pool compte les contextes vivants, un démontage doit vraiment le rendre.
 */
export function loseCanvasContext(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
}

/**
 * Même chose au nettoyage d'un effet, quand la toile peut resservir : React la
 * laisse en place en mode strict ou au changement de moteur, et un contexte
 * perdu ne se rouvre pas. Sans cela, les tuiles sorties de l'écran gardaient
 * leur contexte et le navigateur détruisait ceux des tuiles visibles.
 */
export function releaseDetachedCanvas(canvas: HTMLCanvasElement) {
  queueMicrotask(() => {
    if (!canvas.isConnected) loseCanvasContext(canvas);
  });
}
