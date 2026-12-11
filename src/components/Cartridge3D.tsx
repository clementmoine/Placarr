"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

import { SideTab } from "./FlippableCard";

import { BOX_PITCH_LIMIT, usePhysicalRotation } from "./CaseBox3D";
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
import {
  cartridgeCanvasBox,
  physicalPerspective,
} from "@/core/render/physicalPerspective";
import { createCartridgeRenderer } from "@/core/render/cartridgeWebGL";
import { cartridgeShape } from "@/core/render/cartridgeGeometry";
import { cartridgeModelSpec } from "@/core/render/cartridgeModels";
import { CartridgeLabel } from "./CartridgeFace";
import { FaceFinishLayer } from "@/components/FaceFinishLayer";
import {
  houseShineSweep,
  type FaceFinish,
} from "@/core/render/objectPresentation/finishes";
import { unavailableVisualImageUrl } from "@/core/render/unavailableVisual";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { RemoteImage } from "./RemoteImage";
import type { CartridgeFaceFit } from "@/core/enrich/media/resolveBoxFaces";

const face = "absolute inset-0 overflow-hidden [backface-visibility:hidden]";
const edge =
  "pointer-events-none absolute bg-gradient-to-b from-zinc-600 via-zinc-800 to-zinc-950";

export function Cartridge3D({
  frontUrl,
  frontFit = "photo",
  endUrl,
  endIsLabel = false,
  onFaceLoad,
  platformKey,
  alt,
  actionLabel,
  onOpen,
  faceLabel,
  backLabel,
  topLabel,
  pausePreview = false,
  frontFinish = null,
}: {
  frontUrl?: string | null;
  /** `label` : étiquette seule, posée sur tout l'autocollant (`cartridgeFaceFit`). */
  frontFit?: CartridgeFaceFit;
  /** Étiquette de tranche, posée sur le dessus quand le modèle en déclare une. */
  endUrl?: string | null;
  endIsLabel?: boolean;
  /** Face décodée (pour l'apparier à sa tranche quand rien ne l'a mesurée). */
  onFaceLoad?: (image: HTMLImageElement) => void;
  platformKey?: string | null;
  alt: string;
  actionLabel: string;
  onOpen?: () => void;
  faceLabel?: string;
  backLabel?: string;
  /** Onglet « Dessus » de la vue agrandie (présent avec une tranche). */
  topLabel?: string;
  pausePreview?: boolean;
  /** Finition de l'étiquette (brillant maison…), étape 5. */
  frontFinish?: FaceFinish | null;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLButtonElement>(null);
  const surfacePose = useRef<HTMLSpanElement>(null);
  const paused = useRef(pausePreview);
  useEffect(() => {
    paused.current = pausePreview;
  }, [pausePreview]);
  const fit = useRef(frontFit);
  useEffect(() => {
    fit.current = frontFit;
  }, [frontFit]);
  const viewer = !onOpen;
  const rotation = usePhysicalRotation(viewer, onOpen);
  /** Ordonnanceur : modèle WebGL avec une place du pool, à l'écran ; sinon CSS. */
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
  const [webgl, setWebgl] = useState(false);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [failedEndUrl, setFailedEndUrl] = useState<string | null>(null);
  const modelEnd = Boolean(cartridgeModelSpec(platformKey)?.endLabel);
  const showEnd = Boolean(modelEnd && endUrl && endUrl !== failedEndUrl);
  const { t } = useLocale();
  const shape = cartridgeShape(platformKey);
  const { radius, backRadius, isCard } = shape;
  /** Proportions de l'autocollant (largeur / hauteur), pour son visuel de repli. */
  const labelAspect =
    (shape.labelWindow.width * parseFloat(shape.aspect)) /
    shape.labelWindow.height;
  const canvasBox = cartridgeCanvasBox(parseFloat(shape.aspect));
  const faceX = canvasBox.face.x;
  const faceY = canvasBox.face.y;
  /** Brillant maison : le modèle WebGL dessine le reflet de la face CSS. */
  const shiny = frontFinish?.kind === "house";

  useEffect(() => {
    const surface = canvas.current;
    const button = frame.current;
    if (!surface || !button) return;
    const controller = new AbortController();
    let renderer: ReturnType<typeof createCartridgeRenderer> = null;
    /** Pose de l'étiquette de tranche : seulement sur un modèle qui en a une. */
    let endTexture:
      ((image: HTMLImageElement | null, isLabel: boolean) => boolean) | null =
      null;
    const modelSpec = cartridgeModelSpec(platformKey);
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let previewTime = 0;
    // Sur la fiche, le balancement est plein ; en vue agrandie il s'efface
    // pendant qu'on tourne la cartouche et revient au repos, comme le boîtier.
    let amplitude = viewer ? 0 : 1;
    let lastFrame = performance.now();
    let uploaded = "";
    let uploadedEnd = "";
    const draw = (seconds?: number) => {
      const now = performance.now();
      button.style.perspective = physicalPerspective(button.clientWidth) + "px";
      const image = [...button.querySelectorAll("img")].find(
        (img) => !img.closest("[data-cart-end]"),
      );
      const end = button.querySelector<HTMLImageElement>("[data-cart-end] img");
      const endSrc = end?.complete && end.naturalWidth ? end.currentSrc : "";
      if (renderer && endTexture && endSrc !== uploadedEnd) {
        if (endTexture(endSrc ? end : null, endIsLabel)) uploadedEnd = endSrc;
      }
      if (
        renderer &&
        image?.complete &&
        image.naturalWidth &&
        image.currentSrc !== uploaded
      ) {
        // Le visuel « indisponible » est dessiné aux proportions de l'étiquette.
        const imageFit = image.dataset.cartUnavailable ? "label" : fit.current;
        if (renderer.texture(image, imageFit)) uploaded = image.currentSrc;
      }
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
      button.style.setProperty(
        "--cart-lift",
        `${sway.lift * amplitude * button.clientHeight}px`,
      );
      if (renderer && surfacePose.current) {
        // Sample the same browser-interpolated Rx * Ry transform as the CSS box.
        const matrix = new DOMMatrixReadOnly(
          getComputedStyle(surfacePose.current).transform,
        );
        const yaw = (Math.atan2(matrix.m31, matrix.m11) * 180) / Math.PI;
        const pitch = (Math.atan2(matrix.m23, matrix.m22) * 180) / Math.PI;
        // Même horloge que la face CSS ; éteint quand les animations le sont.
        renderer.shine(
          shiny && seconds !== undefined && !motion.matches
            ? houseShineSweep(seconds)
            : null,
        );
        renderer.draw(yaw, -pitch);
      }
      setWebgl(Boolean(renderer && (modelSpec || !frontUrl || uploaded)));
    };
    const onLoss = () => {
      renderer?.dispose();
      renderer = null;
      endTexture = null;
      setWebgl(false);
    };
    surface.addEventListener("webglcontextlost", onLoss);
    if (!webglRender) {
      // Rendu léger : les faces CSS ; aucune place prise dans le pool.
    } else if (modelSpec) {
      void import("@/core/render/cartridgeModel")
        .then(({ createCartridgeModel }) =>
          createCartridgeModel(
            surface,
            modelSpec,
            controller.signal,
            { x: faceX, y: faceY },
            platformKey,
          ),
        )
        .then((model) => {
          if (controller.signal.aborted) return model.dispose();
          renderer = model;
          endTexture = model.endTexture;
        })
        .catch(() => {
          if (!controller.signal.aborted) setWebgl(false);
        });
    } else {
      renderer = createCartridgeRenderer(
        surface,
        parseFloat(shape.depth),
        isCard,
        { x: faceX, y: faceY },
      );
    }
    draw();
    // L'horloge commune des objets : un seul défilement d'images par page.
    const unsubscribe = subscribeFoilFrame(draw);
    return () => {
      controller.abort();
      unsubscribe();
      surface.removeEventListener("webglcontextlost", onLoss);
      renderer?.dispose();
      // Rendre vraiment le contexte : le pool compte les contextes vivants.
      if (webglRender) loseCanvasContext(surface);
      setWebgl(false);
    };
  }, [
    webglRender,
    frontUrl,
    endIsLabel,
    shape.depth,
    isCard,
    faceX,
    faceY,
    platformKey,
    viewer,
    dragPointerId,
    lastInteractAt,
    shiny,
  ]);

  const cartridge = (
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
      className={`relative mx-auto block select-none rounded-xl focus-visible:ring-2 focus-visible:ring-ring ${viewer ? "touch-none cursor-grab active:cursor-grabbing" : "w-full max-w-[220px] cursor-zoom-in"}`}
      style={
        {
          aspectRatio: shape.aspect,
          width: viewer
            ? `min(70vw, 480px, calc(58dvh * ${shape.aspect}))`
            : undefined,
          "--cart-depth": shape.depth,
        } as CSSProperties
      }
    >
      <canvas
        // Une toile neuve à chaque passage en WebGL : l'ancienne a rendu son contexte.
        key={`${platformKey}|${webglRender}`}
        ref={canvas}
        aria-hidden
        style={{
          translate: "0 var(--cart-lift, 0px)",
          // Carré centré sur la face : aucune orientation ne la coupe.
          left: `${((1 - canvasBox.width) / 2) * 100}%`,
          top: `${((1 - canvasBox.height) / 2) * 100}%`,
          width: `${canvasBox.width * 100}%`,
          height: `${canvasBox.height * 100}%`,
        }}
        className={`pointer-events-none absolute ${webgl ? "" : "invisible"}`}
      />
      <span
        ref={surfacePose}
        className={`absolute inset-0 block [transform-style:preserve-3d] ${webgl ? "opacity-0" : ""}`}
        style={{
          translate: "0 var(--cart-lift, 0px)",
          transform: `rotateX(calc(${rotation.pitch}deg + var(--idle-pitch, 0deg))) rotateY(calc(${rotation.yaw}deg + var(--idle-yaw, 0deg)))`,
          transition:
            viewer && !rotation.reducedMotion ? rotation.boxTransition : "none",
        }}
      >
        <span
          className={`${face} bg-zinc-800 shadow-[inset_0_0_0_2px_#52525b]`}
          style={{
            borderRadius: radius,
            transform: "translateZ(calc(var(--cart-depth) / 2))",
          }}
        >
          {frontUrl && frontUrl !== failedUrl ? (
            <CartridgeLabel
              src={frontUrl}
              alt={alt}
              fit={frontFit}
              platformKey={platformKey}
              sizes={viewer ? "(max-width: 840px) 76vw, 640px" : "220px"}
              onLoad={(event) => onFaceLoad?.(event.currentTarget)}
              onError={() => setFailedUrl(frontUrl)}
            />
          ) : (
            <>
              {/* Pas d'image de l'étiquette : le modèle reste, visuel
                indisponible (en CSS, et en texture pour le modèle WebGL). */}
              <CartridgeLabel src={null} alt={alt} platformKey={platformKey} />
              {/* eslint-disable-next-line @next/next/no-img-element -- source de texture en data:, jamais affichée */}
              <img
                data-cart-unavailable="1"
                src={unavailableVisualImageUrl(
                  t("items.visualUnavailable"),
                  labelAspect,
                )}
                alt=""
                aria-hidden
                className="pointer-events-none absolute size-px opacity-0"
              />
            </>
          )}
          <FaceFinishLayer finish={frontFinish} />
        </span>
        {showEnd && endUrl ? (
          // Source de la texture du dessus (WebGL) ; jamais affichée telle quelle.
          <span
            data-cart-end=""
            aria-hidden
            className="pointer-events-none absolute left-0 top-0 h-[25%] w-full opacity-0"
          >
            <RemoteImage
              src={endUrl}
              alt=""
              fill
              sizes="400px"
              className="object-fill"
              onError={() => setFailedEndUrl(endUrl)}
            />
          </span>
        ) : null}
        <span
          aria-hidden
          className={`${face} bg-gradient-to-br from-zinc-600 via-zinc-800 to-zinc-950 shadow-[inset_0_0_0_2px_#52525b]`}
          style={{
            borderRadius: backRadius,
            transform:
              "rotateY(180deg) translateZ(calc(var(--cart-depth) / 2))",
          }}
        >
          <span className="absolute inset-x-[13%] top-[13%] h-[34%] rounded-md border border-black/45 bg-black/15 shadow-inner" />
          <span className="absolute inset-x-[14%] bottom-[7%] h-[20%] rounded-sm bg-zinc-950 p-[4%]">
            <span
              className={`block h-full rounded-sm ${isCard ? "bg-[repeating-linear-gradient(90deg,#a58547_0_4%,#27272a_4%_7%)]" : "bg-zinc-800"}`}
            />
          </span>
        </span>
        <span
          aria-hidden
          className={`${edge} inset-y-[4%] left-0 w-[var(--cart-depth)] origin-left [transform:translateZ(calc(var(--cart-depth)/2))_rotateY(90deg)]`}
        />
        <span
          aria-hidden
          className={`${edge} inset-y-[4%] right-0 w-[var(--cart-depth)] origin-right [transform:translateZ(calc(var(--cart-depth)/2))_rotateY(-90deg)]`}
        />
        <span
          aria-hidden
          className={`${edge} inset-x-[4%] top-0 h-[var(--cart-depth)] origin-top [transform:translateZ(calc(var(--cart-depth)/2))_rotateX(-90deg)]`}
        />
        <span
          aria-hidden
          className={`${edge} inset-x-[4%] bottom-0 h-[var(--cart-depth)] origin-bottom [transform:translateZ(calc(var(--cart-depth)/2))_rotateX(90deg)]`}
        />
      </span>
    </button>
  );

  if (!viewer) return cartridge;
  function selectSide(side: "face" | "back") {
    rotation.turnToward(side);
  }
  // Une inclinaison négative bascule le haut vers le spectateur.
  const showsTop = rotation.pitch <= -(BOX_PITCH_LIMIT - 1);
  return (
    <div className="relative" onClick={(event) => event.stopPropagation()}>
      <div className="absolute inset-x-0 -top-12 z-10 flex justify-center gap-1">
        <SideTab
          label={faceLabel}
          active={!rotation.flipped && !(showEnd && showsTop)}
          onSelect={() => selectSide("face")}
        />
        {showEnd && topLabel ? (
          <SideTab
            label={topLabel}
            active={!rotation.flipped && showsTop}
            onSelect={() => rotation.turnToward("face", -BOX_PITCH_LIMIT)}
          />
        ) : null}
        <SideTab
          label={backLabel}
          active={rotation.flipped}
          onSelect={() => selectSide("back")}
        />
      </div>
      {cartridge}
    </div>
  );
}
