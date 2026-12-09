import {
  Search,
  Link2,
  Coins,
  Clock3,
  Trophy,
  BookOpen,
  ListMusic,
  ShieldCheck,
  Users,
  Star,
  Gauge,
  Layers,
  type LucideIcon,
} from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { foldDiacritics } from "@/lib/text/fold";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { cn } from "@/lib/shared/utils";
import { marketOfferConditionsForItem } from "@/core/collect/condition";
import {
  type DetailFact,
  parsePlayerFactRange,
  parseFactSourceList,
  formatDetailFactSourceToken,
} from "@/core/enrich/facts/playerFacts";
import { displayFactCitationUrl } from "@/core/enrich/facts/displayFacts";

type TranslateFn = (key: string, options?: Record<string, unknown>) => string;

const ITEM_RATING_SCALE = 10;

export function formatRuntimeMinutes(minutes?: number | null) {
  if (!minutes || minutes <= 0) return null;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${String(rest).padStart(2, "0")}` : `${hours} h`;
}

export function formatDurationSeconds(seconds?: number | null) {
  if (!seconds || seconds <= 0) return null;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.round((seconds % 3600) / 60);
  if (!hours) return `${minutes} min`;
  return minutes
    ? `${hours} h ${String(minutes).padStart(2, "0")}`
    : `${hours} h`;
}

// Map statique kind → icône : lecture de référence pendant le render, pas de
// création de composant (règle react-hooks/static-components).
const FACT_ICONS: Record<string, LucideIcon> = {
  "estimated-value": Coins,
  "age-rating": ShieldCheck,
  players: Users,
  "completion-time": Trophy,
  "external-link": Link2,
  playtime: Clock3,
  "time-to-beat": Clock3,
  duration: Clock3,
  pages: BookOpen,
  tracks: ListMusic,
  complexity: Gauge,
  rating: Star,
  popularity: Star,
  franchise: Layers,
};

function factTone(kind: string) {
  if (kind === "estimated-value") {
    return {
      icon: "text-amber-600 dark:text-amber-400",
      value: "text-amber-700 dark:text-amber-300",
      bg: "bg-amber-500/10 border-amber-500/25",
    };
  }
  if (kind === "age-rating") {
    return {
      icon: "text-emerald-600 dark:text-emerald-400",
      value: "text-emerald-700 dark:text-emerald-300",
      bg: "bg-emerald-500/10 border-emerald-500/25",
    };
  }
  if (kind === "duration" || kind === "playtime" || kind === "time-to-beat") {
    return {
      icon: "text-sky-600 dark:text-sky-400",
      value: "text-sky-700 dark:text-sky-300",
      bg: "bg-sky-500/10 border-sky-500/25",
    };
  }
  if (kind === "completion-time") {
    return {
      icon: "text-fuchsia-600 dark:text-fuchsia-400",
      value: "text-fuchsia-700 dark:text-fuchsia-300",
      bg: "bg-fuchsia-500/10 border-fuchsia-500/25",
    };
  }
  if (kind === "pages" || kind === "tracks") {
    return {
      icon: "text-violet-600 dark:text-violet-400",
      value: "text-violet-700 dark:text-violet-300",
      bg: "bg-violet-500/10 border-violet-500/25",
    };
  }
  if (kind === "players") {
    return {
      icon: "text-cyan-600 dark:text-cyan-400",
      value: "text-cyan-700 dark:text-cyan-300",
      bg: "bg-cyan-500/10 border-cyan-500/25",
    };
  }
  if (kind === "rating" || kind === "popularity") {
    return {
      icon: "text-rose-600 dark:text-rose-400",
      value: "text-rose-700 dark:text-rose-300",
      bg: "bg-rose-500/10 border-rose-500/25",
    };
  }
  if (kind === "complexity") {
    return {
      icon: "text-indigo-600 dark:text-indigo-400",
      value: "text-indigo-700 dark:text-indigo-300",
      bg: "bg-indigo-500/10 border-indigo-500/25",
    };
  }
  if (kind === "franchise") {
    return {
      icon: "text-teal-600 dark:text-teal-400",
      value: "text-teal-700 dark:text-teal-300",
      bg: "bg-teal-500/10 border-teal-500/25",
    };
  }
  return {
    icon: "text-zinc-600 dark:text-zinc-400",
    value: "text-foreground dark:text-zinc-100",
    bg: "bg-zinc-50/60 dark:bg-zinc-950/20 border-border/60 dark:border-zinc-800/60",
  };
}

function formatFactValue(fact: DetailFact) {
  if (fact.kind === "players") {
    return fact.value.replace(/^(\d+)\s*[-–—]\s*(\d+)$/, "$1 à $2");
  }

  if (
    fact.kind === "duration" ||
    fact.kind === "completion-time" ||
    fact.kind === "playtime" ||
    fact.kind === "time-to-beat"
  ) {
    return fact.value.replace(
      /\b(\d+)\s*h\s+(\d)(?!\d)(?:\s*min)?\b/g,
      "$1 h 0$2",
    );
  }

  return fact.value;
}

function resolveFactSourceDisplay(fact: DetailFact) {
  const names = (fact.sourceNames || [])
    .map((name) => name.trim())
    .filter(Boolean);

  if (names.length > 0) {
    return {
      count: names.length,
      names,
      meta: fact.sourceMeta,
    };
  }

  if (fact.sourceCount != null && fact.sourceCount > 0) {
    return {
      count: fact.sourceCount,
      names: [],
      meta: fact.sourceMeta,
    };
  }

  if (!fact.source) return null;

  const normalizedCount = fact.source.trim().toLowerCase();
  const sourcesCountMatch = normalizedCount.match(/^(\d+)\s+sources?$/);
  if (sourcesCountMatch) {
    return {
      count: Number(sourcesCountMatch[1]),
      names: [],
      meta: fact.sourceMeta,
    };
  }

  const parsedSources = parseFactSourceList(fact.source);
  if (parsedSources.length > 0) {
    return {
      count: parsedSources.length,
      names: parsedSources,
      meta: fact.sourceMeta,
    };
  }

  return null;
}

function formatSourceCountLabel(count: number, t: TranslateFn) {
  return count === 1
    ? t("items.info.oneSource")
    : t("items.info.sourcesCount", { count });
}

export function FactSourceFooter({ fact }: { fact: DetailFact }) {
  const { t } = useLocale();
  const display = resolveFactSourceDisplay(fact);
  if (!display) return null;

  const formattedNames = display.names.map((name) =>
    formatDetailFactSourceToken(fact, name),
  );
  const countLabel = formatSourceCountLabel(display.count, t);
  const countNode = (
    <span
      className={cn(
        formattedNames.length > 0 &&
          "cursor-help underline decoration-dotted underline-offset-2",
      )}
    >
      {countLabel}
    </span>
  );

  return (
    <span className="text-[9px] font-semibold text-zinc-400 dark:text-zinc-600 truncate">
      {formattedNames.length > 0 ? (
        <Tooltip>
          <TooltipTrigger asChild>{countNode}</TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={6}>
            {formattedNames.join(" · ")}
          </TooltipContent>
        </Tooltip>
      ) : (
        countNode
      )}
      {display.meta ? <span> · {display.meta}</span> : null}
    </span>
  );
}

export function priceObservationConditions(
  condition?: string | null,
  shelfType?: string | null,
  prices?: {
    priceUsedCIB?: number | null;
    priceObservations?: Array<{ condition?: string | null }> | null;
  } | null,
  options?: {
    variant?: string | null;
    plainFinishes?: readonly (string | null | undefined)[] | null;
  },
) {
  return marketOfferConditionsForItem(condition, shelfType, prices, options);
}

export function isPrimaryInfoFact(fact: DetailFact) {
  return [
    "age-rating",
    "completion-time",
    "complexity",
    "duration",
    "estimated-value",
    "pages",
    "players",
    "playtime",
    "rating",
    "time-to-beat",
    "tracks",
  ].includes(fact.kind);
}

export function isDetailTableFact(fact: DetailFact) {
  return [
    "artist",
    "category",
    "cooperative",
    "family",
    "format",
    "franchise",
    "genre",
    "mechanic",
    "modes",
    "platform",
    "series",
    "store",
    "tag",
    "weight",
  ].includes(fact.kind);
}

export function isTagLikeDetailFact(fact: DetailFact) {
  return ["tag", "category", "genre", "mechanic", "family", "modes"].includes(
    fact.kind,
  );
}

const FACT_DISPLAY_ORDER: Record<string, number> = {
  "estimated-value": 10,
  "age-rating": 20,
  duration: 30,
  playtime: 30,
  "time-to-beat": 30,
  "completion-time": 40,
  rating: 50,
  popularity: 55,
  complexity: 62,
  players: 60,
  pages: 70,
  tracks: 80,
};

function getFactDisplayOrder(fact: DetailFact) {
  return FACT_DISPLAY_ORDER[fact.kind] ?? 500;
}

export function sortDetailFacts(a: DetailFact, b: DetailFact) {
  const orderDiff = getFactDisplayOrder(a) - getFactDisplayOrder(b);
  if (orderDiff !== 0) return orderDiff;

  const priorityDiff = (b.priority ?? 0) - (a.priority ?? 0);
  if (priorityDiff !== 0) return priorityDiff;

  return `${a.label}:${a.value}`.localeCompare(`${b.label}:${b.value}`);
}

export function isPcLikeGameShelf(shelfName?: string | null) {
  if (!shelfName) return false;
  const normalized = foldDiacritics(shelfName).toLowerCase();
  return /\b(pc|windows|steam)\b/.test(normalized);
}

export function isNtscLikeGameShelf(shelfName?: string | null) {
  if (!shelfName) return false;
  const normalized = foldDiacritics(shelfName).toLowerCase();
  return /\b(ntsc|usa?|canada|japan|jp|jpn)\b/.test(normalized);
}

function isPcSpecificFact(fact: DetailFact) {
  return fact.isPcSpecificFact === true;
}

export function isHowLongToBeatSource(fact: DetailFact) {
  return fact.isHowLongToBeatSource === true;
}

function isDurationLikeFact(fact: DetailFact) {
  return ["completion-time", "duration", "playtime", "time-to-beat"].includes(
    fact.kind,
  );
}

function normalizeDisplayFact(fact: DetailFact): DetailFact | null {
  const citation = displayFactCitationUrl(fact.url);

  if (fact.kind === "external-link") {
    return citation ? { ...fact, url: citation } : null;
  }

  if (fact.kind === "time-to-beat") {
    const label = fact.label.toLowerCase();
    if (label.includes("extra")) return null;

    if (label.includes("compl")) {
      return {
        ...fact,
        kind: "completion-time",
        label: "Complétion",
        url: isHowLongToBeatSource(fact) ? citation : undefined,
      };
    }

    return {
      ...fact,
      kind: "duration",
      label: "Durée",
      url: isHowLongToBeatSource(fact) ? citation : undefined,
    };
  }

  // Dig indicative quotes (Naruto YT…) — surface as estimated-value with proof.
  // Other `price` rows stay hidden via filterRedundantDisplayFacts.
  if (fact.kind === "price" && citation && /^estimation$/i.test(fact.label)) {
    return {
      ...fact,
      kind: "estimated-value",
      url: citation,
    };
  }

  // Keep stamped dig / offer proofs (Distribution, …).
  // Homepage stamps are already null after sanitize.
  return {
    ...fact,
    url: citation,
  };
}

function parseRatingOnScale(fact: DetailFact): number | null {
  const value = fact.value.replace(",", ".").trim();
  const fractional = value.match(/([\d.]+)\s*\/\s*([\d.]+)/);
  if (fractional) {
    const score = Number(fractional[1]);
    const max = Number(fractional[2]);
    if (Number.isFinite(score) && Number.isFinite(max) && max > 0) {
      return Math.max(
        0,
        Math.min(ITEM_RATING_SCALE, (score / max) * ITEM_RATING_SCALE),
      );
    }
  }

  const percent = value.match(/([\d.]+)\s*%/);
  if (percent) {
    const score = Number(percent[1]);
    if (Number.isFinite(score)) {
      return Math.max(
        0,
        Math.min(ITEM_RATING_SCALE, (score / 100) * ITEM_RATING_SCALE),
      );
    }
  }

  return null;
}

function formatRatingOnScale(value: number, locale: string) {
  return `${value.toLocaleString(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}/${ITEM_RATING_SCALE}`;
}

function isStoredConsensusRating(fact: DetailFact) {
  return (
    fact.kind === "rating" &&
    (fact.source === "consensus" || fact.label === "Note")
  );
}

function parseAgeRatingYears(fact: DetailFact): number | null {
  const age = normalizeRatingAge(fact.value);
  return age !== null && age > 0 ? age : null;
}

export function consolidateAgeRatingFacts(facts: DetailFact[]): DetailFact[] {
  const ageFacts = facts.filter((fact) => fact.kind === "age-rating");
  if (ageFacts.length <= 1) {
    return facts.filter(
      (fact) =>
        fact.kind !== "age-rating" || parseAgeRatingYears(fact) !== null,
    );
  }

  const validAgeFacts = ageFacts.filter(
    (fact) => parseAgeRatingYears(fact) !== null,
  );
  if (validAgeFacts.length === 0) {
    return facts.filter((fact) => fact.kind !== "age-rating");
  }

  const best = validAgeFacts.reduce((currentBest, fact) => {
    const bestAge = parseAgeRatingYears(currentBest) ?? 0;
    const factAge = parseAgeRatingYears(fact) ?? 0;
    return factAge >= bestAge ? fact : currentBest;
  });

  const sourceNames = Array.from(
    new Set(
      validAgeFacts.flatMap((fact) => {
        if (fact.sourceNames?.length) return fact.sourceNames;
        if (!fact.source) return [];
        return parseFactSourceList(fact.source).map((entry) =>
          formatDetailFactSourceToken(fact, entry),
        );
      }),
    ),
  );

  return [
    ...facts.filter((fact) => fact.kind !== "age-rating"),
    {
      ...best,
      source: undefined,
      sourceCount: sourceNames.length > 0 ? sourceNames.length : undefined,
      sourceNames: sourceNames.length > 0 ? sourceNames : undefined,
    },
  ];
}

function canonicalRatingSourceName(fact: DetailFact): string | null {
  if (fact.isBoardGameRatingSource) {
    return (
      fact.providerLabel ??
      formatDetailFactSourceToken(fact, fact.source ?? fact.label ?? "")
    );
  }
  const label = fact.label?.trim() || "";
  if (label) return label;
  if (fact.providerLabel && fact.source) return fact.providerLabel;
  if (fact.source) return formatDetailFactSourceToken(fact, fact.source);
  return null;
}

function collectRatingSourceNames(facts: DetailFact[]) {
  return Array.from(
    new Set(
      facts
        .map(canonicalRatingSourceName)
        .filter((name): name is string => Boolean(name)),
    ),
  );
}

export function buildAverageRatingFact(
  facts: DetailFact[],
  t: TranslateFn,
  locale: string,
): DetailFact | null {
  const ratingFacts = facts.filter(
    (fact) => fact.kind === "rating" && !isStoredConsensusRating(fact),
  );
  const values = ratingFacts
    .map(parseRatingOnScale)
    .filter((value): value is number => value !== null);

  if (values.length === 0) return null;

  const average = values.reduce((sum, value) => sum + value, 0) / values.length;
  const sourceNames = collectRatingSourceNames(ratingFacts);

  return {
    kind: "rating",
    label: t("items.info.averageRating"),
    value: formatRatingOnScale(average, locale),
    sourceCount: sourceNames.length,
    sourceNames,
    priority: 84,
  };
}

function normalizeRatingAge(value: string): number | null {
  const match = value.match(/\d+/);
  if (!match) return null;
  const age = Number(match[0]);
  return Number.isFinite(age) ? age : null;
}

export function isDisplayableAgeRatingFact(
  fact: DetailFact,
  shelfName?: string | null,
) {
  if (fact.kind !== "age-rating") return false;
  const label = fact.label.toUpperCase();
  const value = fact.value.trim().toUpperCase();

  if (label === "ESRB" && !isNtscLikeGameShelf(shelfName)) {
    return false;
  }

  return (
    normalizeRatingAge(value) !== null ||
    [
      "ALL",
      "ALL AGES",
      "EVERYONE",
      "G",
      "TP",
      "TOUT PUBLIC",
      "TOUS PUBLICS",
    ].includes(value)
  );
}

function formatPublicValue(fact: DetailFact, t: TranslateFn): string | null {
  const label = fact.label.toUpperCase();
  const value = fact.value.trim().toUpperCase();
  const age = normalizeRatingAge(value);

  if (label === "PEGI") {
    if (age === null) return null;
    return age <= 3
      ? t("items.info.allAges")
      : t("items.info.ageAndUp", { age });
  }

  if (label === "ESRB") {
    if (["EC", "E", "EVERYONE"].includes(value)) {
      return t("items.info.allAges");
    }
    if (value.includes("10")) return t("items.info.ageAndUp", { age: 10 });
    if (value === "T" || value === "TEEN") {
      return t("items.info.ageAndUp", { age: 13 });
    }
    if (value === "M" || value === "MATURE") {
      return t("items.info.ageAndUp", { age: 17 });
    }
    if (value === "AO") return t("items.info.ageAndUp", { age: 18 });
    return null;
  }

  if (age !== null) {
    return age <= 3
      ? t("items.info.allAges")
      : t("items.info.ageAndUp", { age });
  }

  if (
    [
      "ALL",
      "ALL AGES",
      "EVERYONE",
      "G",
      "TP",
      "TOUT PUBLIC",
      "TOUS PUBLICS",
    ].includes(value)
  ) {
    return t("items.info.allAges");
  }

  return fact.value;
}

export function localizeDisplayFact(
  fact: DetailFact,
  t: TranslateFn,
  options: { compactVideoGamePlayers?: boolean } = {},
): DetailFact | null {
  if (fact.kind === "age-rating") {
    const value = formatPublicValue(fact, t);
    if (!value) return null;
    return {
      ...fact,
      label: t("items.info.public"),
      value,
      source: undefined,
    };
  }

  if (fact.kind === "players") {
    let value = fact.value;
    if (value.includes("|")) {
      const parts = value.split("|");
      const orSeparator = ` ${t("items.info.or") || "ou"} `;

      // Collapse "upper-bound" parts into a single "up to X or Y". A part is an
      // upper bound when it's "N max", or — in compact video-game mode — a
      // "1-N" range that we already render as "up to N".
      const caps = parts.map((p) => {
        if (p.endsWith(" max")) return Number(p.slice(0, -4));
        const rangeMatch = p.match(/^(\d+)-(\d+)$/);
        if (
          rangeMatch &&
          options.compactVideoGamePlayers &&
          Number(rangeMatch[1]) === 1
        ) {
          return Number(rangeMatch[2]);
        }
        return null;
      });
      if (caps.every((c) => c !== null)) {
        const numbers = Array.from(new Set(caps as number[])).sort(
          (a, b) => a - b,
        );
        return {
          ...fact,
          label: t("items.info.players"),
          value: t("items.info.upToPlayers", {
            count: numbers.join(orSeparator),
          }),
        };
      }

      const allRanges = parts.every((p) => p.includes("-"));
      if (allRanges) {
        const ranges = parts.map((p) => p.split("-").map(Number));
        const firstMin = ranges[0][0];
        const sameMin = ranges.every((r) => r[0] === firstMin);
        if (sameMin) {
          const maxes = ranges.map((r) => r[1]).sort((a, b) => a - b);
          const maxString = maxes.join(orSeparator);
          return {
            ...fact,
            label: t("items.info.players"),
            value: t("items.info.playersRange", {
              min: firstMin,
              max: maxString,
            }),
          };
        }
      }

      const localizedParts = parts.map((part) => {
        let partValue = part;
        let partLabel = "Players";
        if (part.endsWith(" max")) {
          partValue = part.slice(0, -4);
          partLabel = "Max players";
        }
        const tempFact = { ...fact, value: partValue, label: partLabel };
        return localizeDisplayFact(tempFact, t, options)?.value || partValue;
      });

      return {
        ...fact,
        label: t("items.info.players"),
        value: localizedParts.join(orSeparator),
      };
    }

    const range = parsePlayerFactRange(fact);
    if (range) {
      if (
        range.maxOnly ||
        (options.compactVideoGamePlayers && range.min === 1 && range.max > 1)
      ) {
        value = t("items.info.upToPlayers", { count: range.max });
      } else if (range.min === 1 && range.max === 1) {
        value = t("items.info.solo");
      } else if (range.min === range.max) {
        value = t("items.info.multiplePlayers", { count: range.min });
      } else if (range.min !== null) {
        value = t("items.info.playersRange", {
          min: range.min,
          max: range.max,
        });
      }
    }
    return {
      ...fact,
      label: t("items.info.players"),
      value,
    };
  }

  const labelByKind: Record<string, string> = {
    "completion-time": t("items.info.completion"),
    cooperative: t("items.info.coop"),
    duration: t("items.info.duration"),
    modes: t("items.info.gameModes"),
    pages: t("items.info.pages"),
    playtime: t("items.info.playtime"),
    tracks: t("items.info.tracks"),
    tag: t("items.info.themes"),
    genre: t("items.info.themes"),
  };

  if (fact.value.includes("|")) {
    const parts = fact.value.split("|");
    const orSeparator = ` ${t("items.info.or") || "ou"} `;
    const localizedParts = parts.map((part) => {
      const tempFact = { ...fact, value: part };
      const localized = localizeDisplayFact(tempFact, t, options);
      return localized ? localized.value : part;
    });
    return {
      ...fact,
      label: labelByKind[fact.kind] || fact.label,
      value: localizedParts.join(orSeparator),
    };
  }

  return {
    ...fact,
    label: labelByKind[fact.kind] || fact.label,
  };
}

export function normalizeDisplayFacts(
  facts: DetailFact[],
  options: {
    includeEsrbAgeRatings?: boolean;
    includePcFacts?: boolean;
  } = {},
) {
  const hasDirectHltb = facts.some(
    (fact) => isHowLongToBeatSource(fact) && isDurationLikeFact(fact),
  );

  return facts
    .filter(
      (fact) =>
        !hasDirectHltb ||
        !isDurationLikeFact(fact) ||
        isHowLongToBeatSource(fact),
    )
    .filter((fact) => options.includePcFacts || !isPcSpecificFact(fact))
    .filter(
      (fact) =>
        options.includeEsrbAgeRatings ||
        fact.kind !== "age-rating" ||
        fact.label.toUpperCase() !== "ESRB",
    )
    .map(normalizeDisplayFact)
    .filter((fact): fact is DetailFact => Boolean(fact));
}

export function DetailInfoItem({ fact }: { fact: DetailFact }) {
  // Lecture inline de la map — référence stable pour le compilateur React.
  const Icon = FACT_ICONS[fact.kind] ?? Search;
  const tone = factTone(fact.kind);
  const content = (
    <div
      className={cn(
        "group/info w-full sm:w-[176px] h-[62px] inline-flex items-center gap-2 rounded-lg border px-2.5 py-2 shadow-sm transition-colors",
        tone.bg,
        fact.url ? "hover:bg-zinc-100/70 dark:hover:bg-zinc-900/40" : "",
      )}
    >
      <div className="size-8 rounded-md bg-background/70 dark:bg-zinc-950/40 border border-white/40 dark:border-zinc-800/70 flex items-center justify-center shrink-0">
        <Icon className={cn("size-4", tone.icon)} />
      </div>
      <div className="min-w-0 flex flex-col leading-tight">
        <span className="text-[10px] font-bold tracking-wide text-zinc-500 dark:text-zinc-400 truncate">
          {fact.label}
        </span>
        <span className={cn("text-sm font-black truncate", tone.value)}>
          {formatFactValue(fact)}
        </span>
        <FactSourceFooter fact={fact} />
      </div>
      {fact.url && <Link2 className="ml-auto size-3 text-zinc-400 shrink-0" />}
    </div>
  );

  if (!fact.url) return content;

  return (
    <a
      href={fact.url}
      target="_blank"
      rel="noopener noreferrer"
      className="block w-full sm:w-auto"
    >
      {content}
    </a>
  );
}
