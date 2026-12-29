"use client";

import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
  type SyntheticEvent,
} from "react";

import {
  lenticularIdleNorm,
  lenticularPointerNorm,
  resolveLenticularStripQuad,
  type LenticularGrid,
  type LenticularPanelCrop,
} from "@/core/render/kayouLenticularArt";
import {
  createLenticularMotion,
  type LenticularMotion,
} from "@/core/render/lenticular/motion";
import { lensGrid, nextFaceMask } from "@/core/render/lenticular/optics";
import {
  faceLayout,
  type LenticularSheet,
} from "@/core/render/lenticular/sheet";
import { readLenticularSheet } from "@/lib/client/lenticularSheet";
import { cn } from "@/lib/shared/utils";

export type LenticularStripArtHandle = {
  /** Vue de la carte, de 0 à 1 par axe. */
  setTarget: (normX: number, normY: number) => void;
};

export type LenticularStripArtProps = {
  ref?: Ref<LenticularStripArtHandle>;
  imageUrl: string;
  grid: LenticularGrid;
  alt: string;
  className?: string;
  /** Inclinaison au bord, en degrés ; 0 quand un parent penche déjà la carte. */
  tilt?: number;
  /** `false` : le parent donne la vue par `setTarget`. */
  listenPointer?: boolean;
  /** Marges attestées de la planche, au lieu de la mesure. */
  lenticularCropProfile?: string | null;
  onLoad?: (
    naturalWidth: number,
    naturalHeight: number,
    panelCrops: LenticularPanelCrop[],
  ) => void;
};

const DEFAULT_TILT = 10;
const PERSPECTIVE_PX = 1000;

function applyMask(layer: HTMLElement, mask: string): void {
  if (layer.dataset.mask === mask) return;
  layer.dataset.mask = mask;
  layer.style.visibility = mask === "hidden" ? "hidden" : "inherit";
  const image = mask === "hidden" || mask === "opaque" ? "none" : mask;
  layer.style.setProperty("-webkit-mask-image", image);
  layer.style.setProperty("mask-image", image);
}

/** Relief des lentilles vu de près : invisible sur une tuile. */
function ribbing(axis: "x" | "y", pitchPx: number): string {
  const direction = axis === "x" ? "to right" : "to bottom";
  return `repeating-linear-gradient(${direction}, rgba(0,0,0,0.5) 0, rgba(255,255,255,0.35) ${pitchPx / 2}px, rgba(0,0,0,0.5) ${pitchPx}px)`;
}

/**
 * Carte lenticulaire en CSS : l'image suivante se fond sur la première à
 * travers un seul dégradé, qui traverse la carte quand la vue tourne. Même
 * optique et même mouvement que le rendu WebGL (`core/render/lenticular`).
 *
 * Images en grille : les colonnes se fondent dans chaque rangée, puis les deux
 * rangées entre elles, donc les quatre voisines se mélangent en diagonale.
 */
export function LenticularStripArt({
  ref,
  imageUrl,
  grid,
  alt,
  className,
  tilt = DEFAULT_TILT,
  listenPointer = true,
  lenticularCropProfile = null,
  onLoad,
}: LenticularStripArtProps) {
  const { cols, rows } = grid;
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<HTMLDivElement | null>(null);
  const ribsRef = useRef<HTMLDivElement | null>(null);
  const nextRowRef = useRef<HTMLDivElement | null>(null);
  const nextColumnRefs = useRef<(HTMLDivElement | null)[]>([]);
  const faceRefs = useRef<(HTMLImageElement | null)[]>([]);
  const sheetRef = useRef<LenticularSheet | null>(null);
  const motionRef = useRef<LenticularMotion | null>(null);
  const sizeRef = useRef({ w: 0, h: 0 });
  const layoutKeyRef = useRef("");
  const visibleRef = useRef(true);
  const frameRef = useRef(0);
  const [loaded, setLoaded] = useState(false);

  const paint = useCallback((view: { x: number; y: number }) => {
    const sheet = sheetRef.current;
    const { w, h } = sizeRef.current;
    if (!sheet || w <= 0 || h <= 0) return;
    const quad = resolveLenticularStripQuad(sheet.grid, view.x, view.y);

    const key = [w, h, quad.tl, quad.tr, quad.bl, quad.br].join(":");
    if (key !== layoutKeyRef.current) {
      [quad.tl, quad.tr, quad.bl, quad.br].forEach((panel, slot) => {
        const face = faceRefs.current[slot];
        const layout = face && faceLayout(sheet, panel, w, h);
        if (!layout) return;
        face.style.width = `${layout.width}px`;
        face.style.height = `${layout.height}px`;
        face.style.left = `${layout.left}px`;
        face.style.top = `${layout.top}px`;
      });
      layoutKeyRef.current = key;
    }

    const columnMask = nextFaceMask("x", quad.blendX);
    for (const layer of nextColumnRefs.current) {
      if (layer) applyMask(layer, columnMask);
    }
    if (nextRowRef.current) {
      applyMask(nextRowRef.current, nextFaceMask("y", quad.blendY));
    }
  }, []);

  const request = useCallback(() => {
    const draw = (now: number) => {
      frameRef.current = 0;
      const motion = motionRef.current;
      if (!motion || !visibleRef.current) return;
      const { view, moving } = motion.step(now);
      paint(view);
      if (moving) frameRef.current = requestAnimationFrame(draw);
    };
    if (!frameRef.current) frameRef.current = requestAnimationFrame(draw);
  }, [paint]);

  // Une autre grille est une autre carte : le mouvement repart de sa première image.
  useEffect(() => {
    const shape = { cols, rows };
    motionRef.current = createLenticularMotion(
      shape,
      lenticularIdleNorm(shape),
      {
        reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)")
          .matches,
      },
    );
    layoutKeyRef.current = "";
    request();
  }, [cols, rows, request]);

  const setView = useCallback(
    (x: number, y: number) => {
      motionRef.current?.setTarget({ x, y }, performance.now());
      request();
    },
    [request],
  );
  useImperativeHandle(ref, () => ({ setTarget: setView }), [setView]);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const visibility = new IntersectionObserver(([entry]) => {
      visibleRef.current = Boolean(entry?.isIntersecting);
      if (visibleRef.current) request();
    });
    visibility.observe(wrapper);
    const resize = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width: w, height: h } = entry.contentRect;
      sizeRef.current = { w, h };
      const ribs = ribsRef.current;
      if (ribs) {
        const ratio = window.devicePixelRatio || 1;
        const { pitchPx, detail } = lensGrid(w * ratio, h * ratio);
        ribs.style.opacity = `${0.12 * detail}`;
        ribs.style.backgroundImage = detail
          ? [
              ...(cols > 1 ? [ribbing("x", pitchPx / ratio)] : []),
              ...(rows > 1 ? [ribbing("y", pitchPx / ratio)] : []),
            ].join(", ")
          : "none";
      }
      request();
    });
    resize.observe(wrapper);
    return () => {
      visibility.disconnect();
      resize.disconnect();
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
      frameRef.current = 0;
    };
  }, [cols, rows, request]);

  useEffect(() => {
    if (!listenPointer) return;
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const shape = { cols, rows };
    /** Une carte que personne ne touche reste à plat. */
    const lean = (x: number, y: number) => {
      if (!sceneRef.current || tilt <= 0) return;
      sceneRef.current.style.transform = `perspective(${PERSPECTIVE_PX}px) rotateX(${x.toFixed(2)}deg) rotateY(${y.toFixed(2)}deg)`;
    };
    const onMove = (event: PointerEvent) => {
      const rect = wrapper.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const px = (event.clientX - rect.left) / rect.width;
      const py = (event.clientY - rect.top) / rect.height;
      const view = lenticularPointerNorm(shape, px, py);
      setView(view.x, view.y);
      lean((0.5 - py) * 2 * tilt, (0.5 - px) * 2 * tilt);
    };
    const onLeave = () => {
      const rest = lenticularIdleNorm(shape);
      setView(rest.x, rest.y);
      lean(0, 0);
    };
    wrapper.addEventListener("pointermove", onMove, { passive: true });
    wrapper.addEventListener("pointerleave", onLeave, { passive: true });
    wrapper.addEventListener("pointercancel", onLeave, { passive: true });
    return () => {
      wrapper.removeEventListener("pointermove", onMove);
      wrapper.removeEventListener("pointerleave", onLeave);
      wrapper.removeEventListener("pointercancel", onLeave);
    };
  }, [cols, rows, listenPointer, setView, tilt]);

  const handleLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    const image = event.currentTarget;
    if (!image.naturalWidth || !image.naturalHeight) return;
    const sheet = readLenticularSheet(image, grid, lenticularCropProfile);
    sheetRef.current = sheet;
    layoutKeyRef.current = "";
    setLoaded(true);
    onLoad?.(sheet.natural.w, sheet.natural.h, sheet.crops ?? []);
    request();
  };

  const face = (index: number) => (
    <img
      ref={(node) => {
        faceRefs.current[index] = node;
      }}
      src={imageUrl}
      alt=""
      aria-hidden
      draggable={false}
      onLoad={index === 0 ? handleLoad : undefined}
      className="pointer-events-none absolute max-w-none select-none"
    />
  );
  /** Une rangée : son image, et la colonne suivante fondue par-dessus. */
  const row = (index: 0 | 1) => (
    <>
      {face(index * 2)}
      {cols > 1 ? (
        <div
          ref={(node) => {
            nextColumnRefs.current[index] = node;
          }}
          className="absolute inset-0 overflow-hidden"
        >
          {face(index * 2 + 1)}
        </div>
      ) : null}
    </>
  );

  return (
    <div
      ref={wrapperRef}
      className={cn("relative h-full w-full select-none", className)}
      aria-label={alt}
      role="img"
    >
      <div
        ref={sceneRef}
        className={cn(
          "absolute inset-0 overflow-hidden rounded-[inherit] transition-transform duration-200 ease-out",
          !loaded && "invisible",
        )}
      >
        {row(0)}
        {rows > 1 ? (
          <div ref={nextRowRef} className="absolute inset-0 overflow-hidden">
            {row(1)}
          </div>
        ) : null}
        <div
          ref={ribsRef}
          aria-hidden
          className="pointer-events-none absolute inset-0 mix-blend-soft-light"
        />
      </div>
    </div>
  );
}
