import React, { useMemo } from "react";
import { RemoteImage } from "@/components/RemoteImage";
import colorLib from "color";
import { cn } from "@/lib/shared/utils";
import type { ShelfBestItem, ShelfWithItemCount } from "@/types/shelves";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { ShelfTypeIcon } from "@/components/ShelfTypeIcon";
import { fluidTitleScale } from "@/components/fluidTitle";

export type ShelfCardDisplay = {
  name: string;
  color?: string | null;
  imageUrl?: string | null;
  /** Drawn in place of the logo when the shelf has none. */
  type?: string | null;
  bestItem?: ShelfBestItem | null;
};

/**
 * Shared logo sizing — keep modal preview + grid cards in sync. Widths are in
 * card units (`cqi`, the card is the container) so the logo keeps the same
 * share of the card at every column count instead of jumping per breakpoint.
 */
export const SHELF_CARD_LOGO_CLASSNAME =
  "max-h-full w-auto max-w-[48cqi] object-contain object-left drop-shadow-md";

type ShelfCardProps = (ShelfCardDisplay | ShelfWithItemCount) & {
  className?: string;
  /** Grid cards lift on hover; modal preview stays still. Default true. */
  interactive?: boolean;
  /** Replaces the logo/initials band (upload control in the shelf modal). */
  logoAccessory?: React.ReactNode;
  /** Absolute overlay (drag hint, error ring content, etc.). */
  children?: React.ReactNode;
};

export function ShelfCard({
  color,
  imageUrl,
  name,
  type,
  bestItem,
  className,
  interactive = true,
  logoAccessory,
  children,
}: ShelfCardProps) {
  const { t } = useLocale();
  const shownName = name.trim().length > 1 ? name : t("common.noName");
  const backgroundImageUrl =
    bestItem?.backgroundImageUrl || bestItem?.imageUrl || null;

  const safeColor = useMemo(() => {
    if (!color) return undefined;
    try {
      return colorLib(color);
    } catch {
      return undefined;
    }
  }, [color]);

  const backgroundColor = useMemo(() => {
    if (!safeColor) return undefined;
    return safeColor.string();
  }, [safeColor]);

  const foregroundColor = useMemo(() => {
    if (!safeColor) return undefined;
    return safeColor.lighten(0.8).string();
  }, [safeColor]);

  return (
    <div
      className={cn(
        "@container cv-card-shelf group relative w-full select-none overflow-hidden rounded-2xl shadow-md",
        "bg-card/45 dark:bg-zinc-950/30 backdrop-blur-md",
        "border border-border dark:border-zinc-800/65",
        "aspect-[3/2] md:aspect-[1.618/1]",
        interactive &&
          "cursor-pointer hover:-translate-y-1 transition-all duration-300 ease-out",
        className,
      )}
      style={{ backgroundColor }}
    >
      {backgroundImageUrl && (
        <RemoteImage
          src={backgroundImageUrl}
          alt=""
          fill
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 320px"
          className="absolute inset-0 object-cover object-center transition-transform duration-500 ease-out group-hover:scale-105"
        />
      )}

      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(180deg, rgba(${safeColor?.rgb().array().join(", ") ?? "7, 30, 44"}, 0.7) 0%, rgba(7, 30, 44, 0.45) 55%, rgba(0, 0, 0, 0.75) 100%)`,
        }}
      />

      {/* Foreground: logo band on top, title at the bottom, never overlapping.
        Padding and gap scale with the card width (`cqi`), so a narrow desktop
        column is not eaten by a phone-sized padding and vice versa. */}
      <div
        className={cn(
          "pointer-events-none absolute inset-0 z-1 flex min-h-0 flex-col justify-between",
          "gap-[clamp(4px,2.5cqi,10px)] p-[clamp(10px,6.5cqi,22px)]",
        )}
      >
        <div
          className={cn(
            "flex h-[40%] min-h-0 items-start justify-start",
            // Grid: clip tall logos. Edit: let the padded hit target breathe.
            logoAccessory ? "overflow-visible" : "overflow-hidden",
          )}
        >
          {logoAccessory ??
            (imageUrl ? (
              <RemoteImage
                src={imageUrl}
                width={128}
                height={128}
                alt="Shelf Logo"
                className={SHELF_CARD_LOGO_CLASSNAME}
              />
            ) : (
              <ShelfTypeIcon
                type={type}
                aria-hidden
                className="size-[clamp(20px,11cqi,34px)] shrink-0 drop-shadow-md"
                style={{ color: foregroundColor ?? "white" }}
              />
            ))}
        </div>

        {/* Type follows the card width and shrinks a little for long names,
          on two lines at most rather than cut after a few words. */}
        <span
          className={cn(
            "shrink-0 line-clamp-2 text-left font-semibold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]",
            "leading-tight",
          )}
          style={{
            fontSize: `calc(clamp(14px, 8.5cqi, 24px) * ${fluidTitleScale(shownName)})`,
          }}
        >
          {shownName}
        </span>
      </div>

      {children}
    </div>
  );
}
