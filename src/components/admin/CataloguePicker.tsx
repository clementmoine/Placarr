"use client";

import { useMemo } from "react";
import { Gamepad2, Image as ImageIcon, Layers } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  catalogueFranchises,
  cataloguePackForDataPack,
  cataloguePackInfo,
} from "@/lib/admin/cataloguePackQueries";
import {
  applyCatalogueTarget,
  catalogueTargetFromValue,
  catalogueTargetValue,
  type CatalogueKind,
  type CatalogueTarget,
} from "@/lib/admin/catalogueTarget";
import {
  catalogueCorporaForMediaType,
  catalogueGameCorpora,
  type CatalogueCorpusRow,
} from "@/lib/client/catalogueCorpora";
import { useLocale } from "@/lib/client/providers/LocaleProvider";

const KIND_ICONS = {
  tcg: Layers,
  games: Gamepad2,
  logos: ImageIcon,
} as const satisfies Record<CatalogueKind, unknown>;

type PickerGroup = {
  label: string;
  options: { target: CatalogueTarget; label: string }[];
};

/**
 * Un seul choix pour tout le Catalogue : jeux de cartes (une ligne par gamme),
 * index de jeux vidéo, logos d'étagère. La liste vient des packs et des corpus
 * déclarés, jamais de noms écrits ici.
 */
export function CataloguePicker({
  corpora,
  target,
  onTargetChange,
}: {
  corpora: readonly CatalogueCorpusRow[];
  target: CatalogueTarget;
  /** Appelé au clic, avant l'adresse : l'affichage n'attend pas la navigation. */
  onTargetChange?: (target: CatalogueTarget) => void;
}) {
  const { t, locale } = useLocale();
  const fr = locale === "fr";
  const router = useRouter();
  const searchParams = useSearchParams();

  const groups = useMemo<PickerGroup[]>(() => {
    const franchises = catalogueFranchises();
    const single = franchises.filter(({ lines }) => lines.length === 1);
    const several = franchises.filter(({ lines }) => lines.length > 1);
    const corpusOptions = (kind: CatalogueKind, rows: CatalogueCorpusRow[]) =>
      rows.map((row) => ({
        target: { kind, id: row.providerId },
        label: row.label,
      }));
    return [
      {
        label: t("admin.catalogue.cards"),
        options: single.map(({ lines, labelFr, labelEn }) => ({
          target: { kind: "tcg" as const, id: lines[0]!.id },
          label: fr ? labelFr : labelEn,
        })),
      },
      ...several.map(({ lines, labelFr, labelEn }) => ({
        label: fr ? labelFr : labelEn,
        options: lines.map((line) => {
          const family = fr
            ? line.lineFamily?.labelFr
            : line.lineFamily?.labelEn;
          const name = fr ? line.lineLabelFr : line.lineLabelEn;
          return {
            target: { kind: "tcg" as const, id: line.id },
            label:
              family && !name.includes(family) ? `${family} · ${name}` : name,
          };
        }),
      })),
      {
        label: t("admin.catalogue.indexes"),
        options: corpusOptions(
          "tcg",
          catalogueCorporaForMediaType(corpora, "tcg").filter(
            (row) => !cataloguePackForDataPack(row.dataPack),
          ),
        ),
      },
      {
        label: t("admin.catalogue.games"),
        options: corpusOptions("games", catalogueGameCorpora(corpora)),
      },
      {
        label: t("admin.catalogue.images"),
        options: [
          {
            target: { kind: "logos" as const, id: "" },
            label: t("admin.catalogue.logos"),
          },
        ],
      },
    ].filter(({ options }) => options.length > 0);
  }, [corpora, fr, t]);

  const value = catalogueTargetValue(target);
  const active = groups
    .flatMap(({ options }) => options)
    .find((option) => catalogueTargetValue(option.target) === value);
  // Une gamme se lit avec sa franchise : « Naruto · Carddass », pas « Carddass ».
  const info = target.kind === "tcg" ? cataloguePackInfo(target.id) : null;
  const franchise = info
    ? fr
      ? info.franchiseLabelFr
      : info.franchiseLabelEn
    : "";
  // Sans l'éditeur, qui se lit dans la liste : la place manque sur téléphone.
  const line = info ? (fr ? info.lineLabelFr : info.lineLabelEn) : "";
  const label = !active
    ? t("common.loading")
    : franchise && active.label !== franchise
      ? `${franchise} · ${line}`
      : active.label;
  const Icon = KIND_ICONS[target.kind];

  const select = (next: string) => {
    const picked = catalogueTargetFromValue(next);
    onTargetChange?.(picked);
    const params = new URLSearchParams(searchParams.toString());
    applyCatalogueTarget(params, picked);
    router.replace(`/admin?${params.toString()}`, { scroll: false });
  };

  return (
    <Select value={value} onValueChange={select}>
      <SelectTrigger
        className="min-w-0 flex-1 font-medium sm:max-w-sm sm:min-w-64"
        aria-label={t("admin.catalogue.pick")}
      >
        <SelectValue>
          <Icon />
          <span className="truncate">{label}</span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent className="max-w-[calc(100vw-2rem)] max-h-[min(28rem,var(--radix-select-content-available-height))]">
        {groups.map((group) => (
          <SelectGroup key={group.label}>
            <SelectLabel>{group.label}</SelectLabel>
            {group.options.map((option) => (
              <SelectItem
                key={catalogueTargetValue(option.target)}
                value={catalogueTargetValue(option.target)}
              >
                {option.label}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}
