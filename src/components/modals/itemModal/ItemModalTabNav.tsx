"use client";

import {
  Settings,
  Image as ImageIcon,
  BookOpen,
  PanelLeft,
  PanelTop,
} from "lucide-react";

import { cn } from "@/lib/shared/utils";

import { SideImageTab } from "./itemModalShared";
import type { ItemModalState } from "./itemModalState";

/** La barre des onglets de la modale (Général, Face, faces de l'édition, Fond d'écran). */
export function ItemModalTabNav({ modal }: { modal: ItemModalState }) {
  const {
    activeTab,
    hasCoverTab,
    setActiveTab,
    showBackTab,
    showEndTab,
    showSpineTab,
    showTopTab,
    t,
  } = modal;
  return (
    <>
      {/* Sidebar for tabs (when editing, when metadata available, or when coming from a scan) */}
      {hasCoverTab && (
        <div className="w-[calc(100%-2rem)] mx-auto mt-3 bg-zinc-200/50 dark:bg-zinc-900/60 border border-border/60 p-1 flex gap-1 rounded-xl shrink-0 overflow-x-auto backdrop-blur-md">
          <button
            type="button"
            onClick={() => setActiveTab("general")}
            className={cn(
              "group flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg select-none cursor-pointer whitespace-nowrap transition-all flex-1 border border-transparent",
              activeTab === "general"
                ? "bg-white text-zinc-950 dark:bg-zinc-800 dark:text-zinc-50 shadow-sm border-zinc-200/50 dark:border-zinc-700/50"
                : "text-muted-foreground hover:text-foreground hover:bg-zinc-300/30 dark:hover:bg-zinc-800/40",
            )}
          >
            <Settings
              className={cn(
                "size-4 shrink-0 transition-all duration-500 ease-out group-hover:rotate-45",
                activeTab === "general"
                  ? "text-amber-500"
                  : "text-muted-foreground group-hover:text-amber-500",
              )}
            />
            <span className="hidden sm:inline">
              {t("items.editTabs.general")}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("poster")}
            className={cn(
              "group flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg select-none cursor-pointer whitespace-nowrap transition-all flex-1 border border-transparent",
              activeTab === "poster"
                ? "bg-white text-zinc-950 dark:bg-zinc-800 dark:text-zinc-50 shadow-sm border-zinc-200/50 dark:border-zinc-700/50"
                : "text-muted-foreground hover:text-foreground hover:bg-zinc-300/30 dark:hover:bg-zinc-800/40",
            )}
          >
            <ImageIcon
              className={cn(
                "size-4 shrink-0 transition-all duration-500 ease-out group-hover:scale-110 group-hover:rotate-3",
                activeTab === "poster"
                  ? "text-emerald-500"
                  : "text-muted-foreground group-hover:text-emerald-500",
              )}
            />
            <span className="hidden sm:inline">
              {t("items.editTabs.poster")}
            </span>
          </button>

          {(
            [
              showBackTab && (["back", BookOpen] as const),
              showSpineTab && (["spine", PanelLeft] as const),
              showTopTab && (["top", PanelTop] as const),
              showEndTab && (["end", PanelTop] as const),
            ].filter(Boolean) as (readonly [SideImageTab, typeof BookOpen])[]
          ).map(([tab, TabIcon]) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={cn(
                "group flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg select-none cursor-pointer whitespace-nowrap transition-all flex-1 border border-transparent",
                activeTab === tab
                  ? "bg-white text-zinc-950 dark:bg-zinc-800 dark:text-zinc-50 shadow-sm border-zinc-200/50 dark:border-zinc-700/50"
                  : "text-muted-foreground hover:text-foreground hover:bg-zinc-300/30 dark:hover:bg-zinc-800/40",
              )}
            >
              <TabIcon
                className={cn(
                  "size-4 shrink-0",
                  activeTab === tab
                    ? "text-violet-500"
                    : "text-muted-foreground group-hover:text-violet-500",
                )}
              />
              <span className="hidden sm:inline">
                {t(`items.editTabs.${tab}`)}
              </span>
            </button>
          ))}

          <button
            type="button"
            onClick={() => setActiveTab("background")}
            className={cn(
              "group flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg select-none cursor-pointer whitespace-nowrap transition-all flex-1 border border-transparent",
              activeTab === "background"
                ? "bg-white text-zinc-950 dark:bg-zinc-800 dark:text-zinc-50 shadow-sm border-zinc-200/50 dark:border-zinc-700/50"
                : "text-muted-foreground hover:text-foreground hover:bg-zinc-300/30 dark:hover:bg-zinc-800/40",
            )}
          >
            <ImageIcon
              className={cn(
                "size-4 shrink-0 transition-all duration-500 ease-out group-hover:-rotate-6 group-hover:scale-105",
                activeTab === "background"
                  ? "text-blue-500"
                  : "text-muted-foreground group-hover:text-blue-500",
              )}
            />
            <span className="hidden sm:inline">
              {t("items.editTabs.background")}
            </span>
          </button>
        </div>
      )}
    </>
  );
}
