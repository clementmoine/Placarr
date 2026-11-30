"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

import { SideTab } from "./FlippableCard";

import {
  caseTurnToward,
  IDLE_RESUME_MS,
  idleSway,
  swayAmplitudeStep,
  usePhysicalRotation,
} from "./CaseBox3D";
import { physicalPerspective } from "@/core/render/physicalPerspective";
import { createCartridgeRenderer } from "@/core/render/cartridgeWebGL";
import { RemoteImage } from "./RemoteImage";
import type { CartridgeFaceFit } from "@/core/enrich/media/resolveBoxFaces";

const cartridgeShapes: Record<string, { aspect: string; depth: string }> = {
  ds: { aspect: "33 / 36", depth: "7px" },
  "3ds": { aspect: "34 / 35", depth: "7px" },
  switch: { aspect: "21 / 31", depth: "6px" },
  gb: { aspect: "57 / 65", depth: "14px" },
  gbc: { aspect: "57 / 65", depth: "14px" },
  gba: { aspect: "60 / 34", depth: "13px" },
  nes: { aspect: "120 / 133", depth: "24px" },
  snes: { aspect: "135 / 88", depth: "20px" },
  n64: { aspect: "117 / 76", depth: "19px" },
};

const genericShape = { aspect: "5 / 4", depth: "14px" };
const face = "absolute inset-0 overflow-hidden [backface-visibility:hidden]";
const edge =
  "pointer-events-none absolute bg-gradient-to-b from-zinc-600 via-zinc-800 to-zinc-950";

export function Cartridge3D({
  frontUrl,
  frontFit = "photo",
  platformKey,
  alt,
  actionLabel,
  onOpen,
  faceLabel,
  backLabel,
  pausePreview = false,
}: {
  frontUrl?: string | null;
  /** `label` : étiquette seule, posée sur tout l'autocollant (`cartridgeFaceFit`). */
  frontFit?: CartridgeFaceFit;
  platformKey?: string | null;
  alt: string;
  actionLabel: string;
  onOpen?: () => void;
  faceLabel?: string;
  backLabel?: string;
  pausePreview?: boolean;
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
  const { dragPointerId, lastInteractAt } = rotation;
  const [webgl, setWebgl] = useState(false);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const shape = cartridgeShapes[platformKey ?? ""] ?? genericShape;
  const radius = platformKey === "ds" ? "4% 4% 4% 11%" : "6%";
  const backRadius = platformKey === "ds" ? "4% 4% 11% 4%" : radius;
  const isCard =
    platformKey === "ds" || platformKey === "3ds" || platformKey === "switch";

  useEffect(() => {
    const surface = canvas.current;
    const button = frame.current;
    if (!surface || !button) return;
    const controller = new AbortController();
    let renderer: ReturnType<typeof createCartridgeRenderer> = null;
    const modelPlatform =
      platformKey === "ds" || platformKey === "3ds" ? platformKey : null;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let previewTime = 0;
    // Sur la fiche, le balancement est plein ; en vue agrandie il s'efface
    // pendant qu'on tourne la cartouche et revient au repos, comme le boîtier.
    let amplitude = viewer ? 0 : 1;
    let lastFrame = performance.now();
    let animation = 0;
    let uploaded = "";
    const draw = () => {
      const now = performance.now();
      button.style.perspective = physicalPerspective(button.clientWidth) + "px";
      const image = button.querySelector("img");
      if (
        renderer &&
        image?.complete &&
        image.naturalWidth &&
        image.currentSrc !== uploaded
      ) {
        if (renderer.texture(image, fit.current)) uploaded = image.currentSrc;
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
        renderer.draw(yaw, -pitch);
      }
      setWebgl(Boolean(renderer && (modelPlatform || !frontUrl || uploaded)));
      animation = requestAnimationFrame(draw);
    };
    const onLoss = () => {
      renderer?.dispose();
      renderer = null;
      setWebgl(false);
    };
    surface.addEventListener("webglcontextlost", onLoss);
    if (modelPlatform) {
      void import("@/core/render/cartridgeModel")
        .then(({ createCartridgeModel }) =>
          createCartridgeModel(surface, modelPlatform, controller.signal),
        )
        .then((model) => {
          if (controller.signal.aborted) return model.dispose();
          renderer = model;
        })
        .catch(() => {
          if (!controller.signal.aborted) setWebgl(false);
        });
    } else {
      renderer = createCartridgeRenderer(
        surface,
        parseFloat(shape.depth),
        isCard,
      );
    }
    draw();
    return () => {
      controller.abort();
      cancelAnimationFrame(animation);
      surface.removeEventListener("webglcontextlost", onLoss);
      renderer?.dispose();
      setWebgl(false);
    };
  }, [
    frontUrl,
    shape.depth,
    isCard,
    platformKey,
    viewer,
    dragPointerId,
    lastInteractAt,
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
        key={platformKey}
        ref={canvas}
        aria-hidden
        style={{ translate: "0 var(--cart-lift, 0px)" }}
        className={`pointer-events-none absolute -inset-[10%] h-[120%] w-[120%] ${webgl ? "" : "invisible"}`}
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
            <RemoteImage
              src={frontUrl}
              alt={alt}
              fill
              sizes={viewer ? "(max-width: 840px) 76vw, 640px" : "220px"}
              className="object-contain"
              onError={() => setFailedUrl(frontUrl)}
            />
          ) : (
            <span className="absolute inset-[9%] rounded-md bg-zinc-900/70 shadow-inner" />
          )}
        </span>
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
    rotation.turnTo(caseTurnToward(rotation.yaw, side));
  }
  return (
    <div className="relative" onClick={(event) => event.stopPropagation()}>
      <div className="absolute inset-x-0 -top-12 flex justify-center gap-1">
        <SideTab
          label={faceLabel}
          active={!rotation.flipped}
          onSelect={() => selectSide("face")}
        />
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
