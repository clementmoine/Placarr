"use client";

import { useEffect, useRef } from "react";

import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { cn } from "@/lib/shared/utils";

/** Rangée de pastilles qui change le contenu affiché dessous. */
export function PillTabs<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (next: T) => void;
  /** `count` : combien d'éléments l'onglet contient ; rien tant qu'il est inconnu. */
  options: readonly {
    value: T;
    label: string;
    count?: number | string;
  }[];
  label: string;
}) {
  const { locale } = useLocale();
  const barRef = useRef<HTMLDivElement>(null);
  // Les nombres arrivent après les libellés et élargissent la rangée.
  const counts = options.map((option) => option.count ?? "").join("|");
  // Sur un petit écran la rangée défile : le choix actif doit rester visible.
  useEffect(() => {
    const bar = barRef.current;
    const active = bar?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!bar || !active) return;
    const { left, right } = bar.getBoundingClientRect();
    const box = active.getBoundingClientRect();
    const edge = parseFloat(getComputedStyle(bar).paddingLeft);
    if (box.right + edge > right) bar.scrollLeft += box.right + edge - right;
    else if (box.left - edge < left) bar.scrollLeft -= left + edge - box.left;
  }, [value, counts]);

  return (
    <div
      ref={barRef}
      role="tablist"
      aria-label={label}
      className="-mx-4 flex gap-0.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:gap-1 sm:px-0"
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              "h-8 shrink-0 rounded-full px-2 text-[13px] whitespace-nowrap transition-colors sm:px-3.5 sm:text-sm",
              selected
                ? "bg-foreground font-medium text-background"
                : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            {option.label}
            {option.count === undefined ? null : (
              <span
                className={cn(
                  "ml-1.5 text-xs font-normal tabular-nums",
                  selected ? "text-background/70" : "text-muted-foreground/70",
                )}
              >
                {typeof option.count === "number"
                  ? option.count.toLocaleString(locale)
                  : option.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
