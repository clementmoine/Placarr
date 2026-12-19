"use client";

import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import type { usePhysicalRotation } from "./physicalRotation";
import { physicalPerspective } from "@/core/render/physicalPerspective";
import { cn } from "@/lib/shared/utils";

export function usePhysicalStageSize() {
  const stageRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const element = stageRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const rect = entry?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setStage({ width: rect.width, height: rect.height });
      }
    });
    observer.observe(element);
    setStage({ width: element.clientWidth, height: element.clientHeight });
    return () => observer.disconnect();
  }, []);

  return { stage, stageRef };
}

export function PhysicalObjectStage({
  stageRef,
  swayRef,
  viewer,
  width,
  height,
  actionLabel,
  rotation,
  onOpen,
  onHoverChange,
  children,
}: {
  stageRef: Ref<HTMLDivElement>;
  swayRef: Ref<HTMLDivElement>;
  viewer: boolean;
  width: number;
  height: number;
  actionLabel?: string;
  rotation: ReturnType<typeof usePhysicalRotation>;
  onOpen?: () => void;
  onHoverChange?: (hovered: boolean) => void;
  children: ReactNode;
}) {
  const {
    pitch,
    yaw,
    flipped,
    onPointerDown,
    onPointerMove,
    endDrag,
    onKeyDown,
    boxTransition,
    reducedMotion,
  } = rotation;

  return (
    <div
      ref={stageRef}
      role="button"
      tabIndex={0}
      aria-label={actionLabel}
      aria-pressed={viewer ? flipped : undefined}
      onPointerEnter={
        !viewer && onHoverChange ? () => onHoverChange(true) : undefined
      }
      onPointerLeave={
        !viewer && onHoverChange ? () => onHoverChange(false) : undefined
      }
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
          width: width * 0.8,
          height: height * 0.1,
          marginTop: height / 2,
        }}
      />
      <div
        className="pointer-events-none absolute inset-0 grid place-items-center"
        style={{ perspective: physicalPerspective(width) }}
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
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
