"use client";

import { useEffect, useRef } from "react";

import { DiscOpticalBack } from "@/components/DiscOpticalBack";
import { opticalDiscBackRecipe } from "@/core/enrich/media/opticalDisc";
import { subscribeFoilFrame } from "@/core/render/foil";
import {
  houseShineSweep,
  type FaceFinish,
} from "@/core/render/objectPresentation/finishes";

/**
 * Couche de finition posée sur une face (ADR-048, étape 5) : le moteur unique
 * des finitions hors cartes. Le dessous optique d'un disque et le brillant
 * maison s'y dessinent ; le foil d'une carte reste dans son moteur
 * (`CardFace`), qui reçoit la même description de finition.
 */
export function FaceFinishLayer({ finish }: { finish: FaceFinish | null }) {
  if (!finish) return null;
  if (finish.kind === "optical")
    return <DiscOpticalBack recipe={opticalDiscBackRecipe(finish.disc)} />;
  if (finish.kind === "house") return <HouseShine />;
  return null;
}

/**
 * Brillant maison : le reflet blanc de `.holo-flare-shimmer` qui traverse la
 * face, mené par l'horloge commune des objets. Il dit seulement « cette
 * édition brille », sans inventer un motif qu'on ne connaît pas.
 */
function HouseShine() {
  const layer = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const element = layer.current;
    if (!element) return;
    return subscribeFoilFrame((seconds) => {
      element.style.setProperty("--combined", `${houseShineSweep(seconds)}%`);
    });
  }, []);
  return (
    <span
      ref={layer}
      aria-hidden
      className="holo-flare-shimmer pointer-events-none absolute inset-0 z-10"
    >
      <span className="holo-flare-shimmer__sweep" />
    </span>
  );
}
