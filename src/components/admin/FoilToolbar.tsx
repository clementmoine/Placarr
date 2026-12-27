"use client";

import { useState } from "react";

import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns2,
  LayoutGrid,
  RectangleVertical,
  SlidersHorizontal,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { FoilBackendPreference } from "@/core/render/foil";
import { foilsMatching } from "@/core/render/foil/foilSearch";
import type { FoilSource } from "@/core/render/foil/types";
import { useLocale } from "@/lib/client/providers/LocaleProvider";

export type PlayroomLayout = "grid" | "focus" | "compare";

/** Which pair fills the compare view. */
export type ComparePair = "unity" | "simey";

const LAYOUTS = [
  { value: "grid", icon: LayoutGrid },
  { value: "focus", icon: RectangleVertical },
  { value: "compare", icon: Columns2 },
] as const;

const BACKENDS = [
  { value: "auto", label: "Auto" },
  { value: "webgl", label: "Unity" },
  { value: "css", label: "Web" },
] as const;

const PAIRS = [
  { value: "unity", label: "Unity | CSS" },
  { value: "simey", label: "CSS | Simey" },
] as const;

/**
 * Barre de l'onglet Rendu, sur une seule ligne : disposition, foil affiché
 * quand il n'y en a qu'un, et un menu pour les réglages rarement touchés
 * (moteur de rendu ou paire comparée, inclinaison).
 */
export function FoilToolbar({
  layout,
  onLayoutChange,
  backend,
  onBackendChange,
  comparePair,
  onComparePairChange,
  hasSheetPair,
  tilt,
  onTiltChange,
  materials,
  aliasesOf,
  material,
  onMaterialChange,
}: {
  layout: PlayroomLayout;
  onLayoutChange: (next: PlayroomLayout) => void;
  backend: FoilBackendPreference;
  onBackendChange: (next: FoilBackendPreference) => void;
  comparePair: ComparePair;
  onComparePairChange: (next: ComparePair) => void;
  /** Le jeu a aussi une feuille de style d'auteur à comparer. */
  hasSheetPair: boolean;
  tilt: boolean;
  onTiltChange: (next: boolean) => void;
  materials: readonly string[];
  /** Autres noms d'un foil, montrés et cherchés avec le sien. */
  aliasesOf: (name: string) => readonly FoilSource[];
  /** Foil affiché seul ou comparé ; `null` en grille. */
  material: string | null;
  onMaterialChange: (name: string) => void;
}) {
  const { t } = useLocale();
  const index = material ? Math.max(0, materials.indexOf(material)) : 0;
  const step = (delta: number) => {
    const next = materials.at((index + delta) % materials.length);
    if (next) onMaterialChange(next);
  };

  const keepOpen = (event: Event) => event.preventDefault();
  const choices =
    layout !== "compare"
      ? {
          title: t("admin.foils.engine"),
          items: BACKENDS.map(({ value, label }) => ({
            label,
            checked: backend === value,
            select: () => onBackendChange(value),
          })),
        }
      : hasSheetPair
        ? {
            title: t("admin.foils.pair"),
            items: PAIRS.map(({ value, label }) => ({
              label,
              checked: comparePair === value,
              select: () => onComparePairChange(value),
            })),
          }
        : null;

  return (
    <div className="flex items-center gap-2">
      <ToggleGroup
        type="single"
        variant="outline"
        className="shrink-0"
        value={layout}
        onValueChange={(next) => {
          if (next) onLayoutChange(next as PlayroomLayout);
        }}
        aria-label={t("admin.foils.layout")}
      >
        {LAYOUTS.map(({ value, icon: Icon }) => (
          <ToggleGroupItem
            key={value}
            value={value}
            aria-label={t(`admin.foils.${value}`)}
            title={t(`admin.foils.${value}`)}
          >
            <Icon />
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {material ? (
        <div className="flex min-w-0 flex-1 items-center sm:max-w-sm">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="shrink-0 rounded-r-none max-sm:w-8"
            onClick={() => step(-1)}
            aria-label={t("admin.foils.previous")}
          >
            <ChevronLeft />
          </Button>
          <FoilPicker
            materials={materials}
            aliasesOf={aliasesOf}
            material={material}
            position={index + 1}
            onMaterialChange={onMaterialChange}
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="shrink-0 rounded-l-none max-sm:w-8"
            onClick={() => step(1)}
            aria-label={t("admin.foils.next")}
          >
            <ChevronRight />
          </Button>
        </div>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="ml-auto shrink-0 sm:ml-0"
            aria-label={t("admin.foils.settings")}
          >
            <SlidersHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          {choices ? (
            <>
              <DropdownMenuLabel>{choices.title}</DropdownMenuLabel>
              {choices.items.map(({ label, checked, select }) => (
                <DropdownMenuCheckboxItem
                  key={label}
                  checked={checked}
                  onCheckedChange={select}
                  onSelect={keepOpen}
                >
                  {label}
                </DropdownMenuCheckboxItem>
              ))}
              <DropdownMenuSeparator />
            </>
          ) : null}
          <DropdownMenuCheckboxItem
            checked={tilt}
            onCheckedChange={onTiltChange}
            onSelect={keepOpen}
          >
            {t("admin.foils.tilt")}
          </DropdownMenuCheckboxItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** Liste des foils, avec une recherche par nom ou autre nom. */
function FoilPicker({
  materials,
  aliasesOf,
  material,
  position,
  onMaterialChange,
}: {
  materials: readonly string[];
  aliasesOf: (name: string) => readonly FoilSource[];
  material: string;
  position: number;
  onMaterialChange: (name: string) => void;
}) {
  const { t } = useLocale();
  const [query, setQuery] = useState("");
  const found = foilsMatching(materials, aliasesOf, query);
  // Le menu donne le focus à la ligne survolée : la saisie s'arrêterait là.
  const keepTyping = (event: React.PointerEvent) => event.preventDefault();

  return (
    <DropdownMenu onOpenChange={() => setQuery("")}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="min-w-0 flex-1 rounded-none border-x-0 font-normal max-sm:px-2"
          aria-label={`${t("admin.foils.foil")} : ${material}`}
        >
          <span className="truncate">{material}</span>
          <span className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums max-sm:hidden">
            {position}/{materials.length}
          </span>
          <ChevronDown className="shrink-0 opacity-50 max-sm:ml-auto" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="max-h-96 w-72 max-w-[calc(100vw-2rem)]"
      >
        <Input
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" || event.key === "Tab") return;
            // Sinon le menu prend les lettres pour un raccourci vers une ligne.
            event.stopPropagation();
            const first = event.currentTarget
              .closest("[role=menu]")
              ?.querySelector<HTMLElement>("[role=menuitemcheckbox]");
            if (event.key === "Enter") first?.click();
            if (event.key === "ArrowDown") {
              event.preventDefault();
              first?.focus();
            }
          }}
          placeholder={t("admin.foils.search")}
          aria-label={t("admin.foils.search")}
          className="sticky top-0 z-10 mb-1 bg-popover"
        />
        {found.map((name) => (
          <DropdownMenuCheckboxItem
            key={name}
            checked={name === material}
            onCheckedChange={() => onMaterialChange(name)}
            onPointerMove={keepTyping}
            onPointerLeave={keepTyping}
            className="hover:bg-accent"
          >
            <span className="shrink-0">{name}</span>
            <span className="ml-auto truncate text-xs text-muted-foreground">
              {aliasesOf(name)
                .map((alias) => alias.name)
                .join(", ")}
            </span>
          </DropdownMenuCheckboxItem>
        ))}
        {found.length === 0 ? (
          <p className="px-2 py-1.5 text-sm text-muted-foreground">
            {t("admin.foils.noMatch")}
          </p>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
