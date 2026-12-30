"use client";

import { useEffect, useState } from "react";
import { Layers, Loader2, Search } from "lucide-react";
import { useInfiniteQuery } from "@tanstack/react-query";

import {
  CatalogueCardFacesDialog,
  catalogueFaceBadgeLabel,
} from "@/components/admin/CatalogueCardFacesDialog";
import { OrientedMediaFrame } from "@/components/OrientedMediaFrame";
import { LenticularStripArt } from "@/components/LenticularStripArt";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useArtFaceOrientation } from "@/lib/client/hooks/useArtFaceOrientation";
import { printLanguageLabel } from "@/lib/shared/printLanguages";
import type { CataloguePackId } from "@/lib/admin/cataloguePackQueries";
import type {
  CatalogueCardRow,
  CataloguePrintedFilter,
} from "@/lib/admin/catalogueCards";
import { formatEuroCents } from "@/lib/money/formatEuros";
import {
  CatalogueBrowseError,
  CatalogueBrowseSkeleton,
} from "./CatalogueBrowseStatus";

type CatalogueCardsResponse = {
  pack: CataloguePackId;
  total: number;
  offset: number;
  limit: number;
  cards: CatalogueCardRow[];
  availableLocales?: string[];
};

const PAGE = 48;
/** Afficher toutes les locales du pack (audit Ninja Ranks, etc.). */
const ALL_LOCALES = "all";

function catalogueIncompleteTags(
  card: CatalogueCardRow,
  fr: boolean,
): string[] {
  const tags: string[] = [];
  if (
    !card.name?.trim() &&
    card.kind !== "pack-back" &&
    card.kind !== "set-back"
  ) {
    tags.push(fr ? "sans nom" : "no name");
  }
  if (card.missingArt) tags.push(fr ? "sans image" : "no art");
  if (card.versoOnly) tags.push(fr ? "verso seul" : "back only");
  if (card.artFallbackFrom) {
    tags.push(fr ? "art emprunté" : "borrowed art");
  } else if (card.artLocaleFrom) {
    tags.push(
      fr
        ? `art ${card.artLocaleFrom.toUpperCase()}`
        : `${card.artLocaleFrom.toUpperCase()} art`,
    );
  }
  if (card.nameLocaleFrom) {
    tags.push(
      fr
        ? `nom ← ${card.nameLocaleFrom.toUpperCase()}`
        : `name from ${card.nameLocaleFrom.toUpperCase()}`,
    );
  } else if (card.nameSource) {
    tags.push(fr ? `nom ~ ${card.nameSource}` : `derived: ${card.nameSource}`);
  }
  if (card.printed === false) tags.push(fr ? "non éditée" : "unprinted");
  return tags;
}

/** Évite « sans image » en double quand la tuile affiche déjà le placeholder. */
function catalogueCaptionTags(card: CatalogueCardRow, fr: boolean): string[] {
  return catalogueIncompleteTags(card, fr).filter(
    (tag) => !(card.missingArt && tag === (fr ? "sans image" : "no art")),
  );
}

function CatalogueCardArt({
  card,
  fr,
}: {
  card: CatalogueCardRow;
  fr: boolean;
}) {
  const artUrl = card.thumbUrl ?? card.artUrl;
  const orient = useArtFaceOrientation(artUrl, {
    landscapeFace: card.landscapeFace,
    faceQuarterTurns: card.faceQuarterTurns,
    landscapePrint: card.landscapePrint,
  });
  const wide = orient.landscapeFace || (orient.faceQuarterTurns ?? 0) % 2 === 1;
  const lenticular =
    card.lenticularGrid &&
    card.lenticularGrid.cols * card.lenticularGrid.rows > 1;
  const badge = catalogueFaceBadgeLabel(card, fr);

  return (
    <div
      className={`relative overflow-hidden rounded-md bg-muted/40 ${
        wide ? "aspect-[88/63]" : "aspect-[63/88]"
      }`}
    >
      {card.missingArt || !artUrl ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 px-1 text-center">
          <span className="text-[10px] font-medium text-muted-foreground">
            {fr ? "sans image" : "no art"}
          </span>
        </div>
      ) : (
        <OrientedMediaFrame
          aspectRatio="63 / 88"
          faceQuarterTurns={orient.faceQuarterTurns}
          landscapeFace={orient.landscapeFace}
          className="h-full w-full"
        >
          {lenticular && card.lenticularGrid ? (
            <LenticularStripArt
              imageUrl={artUrl}
              grid={card.lenticularGrid}
              lenticularCropProfile={card.lenticularCropProfile}
              alt={card.label}
              className="h-full w-full"
            />
          ) : (
            <img
              src={artUrl}
              alt={card.label}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-full w-full object-contain"
            />
          )}
        </OrientedMediaFrame>
      )}
      {badge ? (
        <span
          title={badge.title}
          className={`pointer-events-none absolute right-1 top-1 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium tabular-nums shadow-sm backdrop-blur-sm ${
            card.faceCount === 0
              ? "bg-amber-500/85 text-white"
              : "bg-background/85 text-foreground"
          }`}
        >
          <Layers className="h-2.5 w-2.5" aria-hidden />
          {badge.short}
        </span>
      ) : null}
    </div>
  );
}

async function fetchPage(input: {
  pack: CataloguePackId;
  offset: number;
  q: string;
  preferLang: string;
  allLocales: boolean;
  missingArtOnly: boolean;
  missingNameOnly: boolean;
  missingPriceOnly: boolean;
  borrowedArtOnly: boolean;
  printed: CataloguePrintedFilter;
}): Promise<CatalogueCardsResponse> {
  const params = new URLSearchParams({
    pack: input.pack,
    offset: String(input.offset),
    limit: String(PAGE),
    locales: input.allLocales ? "all" : "preferred",
  });
  if (input.q.trim()) params.set("q", input.q.trim());
  if (input.preferLang) params.set("lang", input.preferLang);
  if (input.missingArtOnly) params.set("missingArt", "1");
  if (input.missingNameOnly) params.set("missingName", "1");
  if (input.missingPriceOnly) params.set("missingPrice", "1");
  if (input.borrowedArtOnly) params.set("borrowedArt", "1");
  if (input.printed && input.printed !== "all") {
    params.set("printed", input.printed);
  }
  const res = await fetch(`/api/admin/catalogue-cards?${params}`);
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || `HTTP ${res.status}`);
  }
  return (await res.json()) as CatalogueCardsResponse;
}

function formatCardPriceCents(
  cents: number | null | undefined,
  fr: boolean,
): string | null {
  if (cents == null || !(cents > 0)) return null;
  return formatEuroCents(cents, fr ? "fr-FR" : "en-GB");
}

/** Source et date du prix, en infobulle. */
function priceOrigin(
  card: Pick<CatalogueCardRow, "priceSource" | "priceObservedAt">,
  fr: boolean,
): string | undefined {
  const date = card.priceObservedAt
    ? new Date(card.priceObservedAt).toLocaleDateString(fr ? "fr-FR" : "en-GB")
    : null;
  return [card.priceSource, date].filter(Boolean).join(" · ") || undefined;
}

/** Signed 30-day move — compact `↑0,25 €` / `↓0,25 €`, null when unknown. */
function formatCardPriceDeltaCents(
  deltaCents: number | null | undefined,
  fr: boolean,
): string | null {
  if (deltaCents == null || !Number.isFinite(deltaCents) || deltaCents === 0) {
    return null;
  }
  const abs = new Intl.NumberFormat(fr ? "fr-FR" : "en-GB", {
    style: "currency",
    currency: "EUR",
    signDisplay: "never",
  }).format(Math.abs(deltaCents) / 100);
  return `${deltaCents > 0 ? "↑" : "↓"}${abs}`;
}

/**
 * Flat grid of every local catalogue face (cards-index), for Catalogue → Toutes
 * and for packs without a foil playroom (e.g. Ninja Ranks).
 */
export function CatalogueBrowser({
  packId,
  locale,
}: {
  packId: CataloguePackId;
  locale: string;
}) {
  const fr = locale === "fr";
  const defaultLang = fr ? "fr" : "en";
  const [query, setQuery] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [langFilter, setLangFilter] = useState<string>(defaultLang);
  const [missingArtOnly, setMissingArtOnly] = useState(false);
  const [missingNameOnly, setMissingNameOnly] = useState(false);
  const [missingPriceOnly, setMissingPriceOnly] = useState(false);
  const [borrowedArtOnly, setBorrowedArtOnly] = useState(false);
  const [printedFilter, setPrintedFilter] =
    useState<CataloguePrintedFilter>("all");
  const [facesCard, setFacesCard] = useState<CatalogueCardRow | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQ(query), 250);
    return () => clearTimeout(timer);
  }, [query]);

  // Another pack (or its default language): reset the filters during render.
  const filtersKey = `${packId}\0${defaultLang}`;
  const [filtersFor, setFiltersFor] = useState(filtersKey);
  if (filtersFor !== filtersKey) {
    setFiltersFor(filtersKey);
    setLangFilter(defaultLang);
    setMissingArtOnly(false);
    setMissingNameOnly(false);
    setMissingPriceOnly(false);
    setBorrowedArtOnly(false);
    setPrintedFilter("all");
  }

  const auditActive =
    missingArtOnly ||
    missingNameOnly ||
    missingPriceOnly ||
    borrowedArtOnly ||
    printedFilter !== "all";

  const allLocales = langFilter === ALL_LOCALES;
  const preferLang = allLocales ? defaultLang : langFilter;

  const {
    data,
    isPending,
    isFetching,
    isError,
    error,
    refetch,
    fetchNextPage,
    hasNextPage,
  } = useInfiniteQuery({
    queryKey: [
      "catalogueCards",
      "v4-face-files",
      packId,
      debouncedQ,
      langFilter,
      preferLang,
      allLocales,
      missingArtOnly,
      missingNameOnly,
      missingPriceOnly,
      borrowedArtOnly,
      printedFilter,
    ],
    queryFn: ({ pageParam }) =>
      fetchPage({
        pack: packId,
        offset: pageParam,
        q: debouncedQ,
        preferLang,
        allLocales,
        missingArtOnly,
        missingNameOnly,
        missingPriceOnly,
        borrowedArtOnly,
        printed: printedFilter,
      }),
    initialPageParam: 0,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    getNextPageParam: (lastPage) => {
      // Advance by requested limit (not cards.length) so optional pack-back
      // tiles on page 0 do not shift the SQL/face offset.
      const next = lastPage.offset + lastPage.limit;
      return next < lastPage.total ? next : undefined;
    },
  });

  const cards = data?.pages.flatMap((page) => page.cards) ?? [];
  // Les dos de carte s'affichent en tête, mais ne sont pas des cartes.
  const shownCount = cards.filter(
    (card) => card.kind !== "pack-back" && card.kind !== "set-back",
  ).length;
  const total = data?.pages[0]?.total ?? 0;
  const availableLocales = data?.pages[0]?.availableLocales ?? [];
  const localeOptions =
    availableLocales.length > 0 ? availableLocales : [defaultLang];
  const awaitingFirstPage = isPending || (isFetching && !data);

  // The pack has no card in the picked language: fall back during render.
  if (
    availableLocales.length > 0 &&
    langFilter !== ALL_LOCALES &&
    !availableLocales.includes(langFilter)
  ) {
    setLangFilter(
      availableLocales.includes(defaultLang)
        ? defaultLang
        : availableLocales.includes("en")
          ? "en"
          : availableLocales[0]!,
    );
  }

  const hasMore = Boolean(hasNextPage);
  const loadMore = () => {
    void fetchNextPage();
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[12rem] flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={fr ? "Rechercher set / n°…" : "Search set / #…"}
            className="h-8 pl-8 text-sm"
          />
        </div>
        <p className="text-xs text-muted-foreground tabular-nums">
          {auditActive
            ? missingPriceOnly && !missingArtOnly && !missingNameOnly
              ? fr
                ? `${shownCount.toLocaleString("fr-FR")} / ${total.toLocaleString("fr-FR")} sans prix`
                : `${shownCount.toLocaleString("en-GB")} / ${total.toLocaleString("en-GB")} missing price`
              : missingArtOnly && missingNameOnly
                ? fr
                  ? `${shownCount.toLocaleString("fr-FR")} / ${total.toLocaleString("fr-FR")} incomplets`
                  : `${shownCount.toLocaleString("en-GB")} / ${total.toLocaleString("en-GB")} incomplete`
                : missingArtOnly
                  ? fr
                    ? `${shownCount.toLocaleString("fr-FR")} / ${total.toLocaleString("fr-FR")} sans image`
                    : `${shownCount.toLocaleString("en-GB")} / ${total.toLocaleString("en-GB")} missing art`
                  : missingNameOnly
                    ? fr
                      ? `${shownCount.toLocaleString("fr-FR")} / ${total.toLocaleString("fr-FR")} sans nom`
                      : `${shownCount.toLocaleString("en-GB")} / ${total.toLocaleString("en-GB")} missing name`
                    : fr
                      ? `${shownCount.toLocaleString("fr-FR")} / ${total.toLocaleString("fr-FR")} filtrés`
                      : `${shownCount.toLocaleString("en-GB")} / ${total.toLocaleString("en-GB")} filtered`
            : fr
              ? `${shownCount.toLocaleString("fr-FR")} / ${total.toLocaleString("fr-FR")} cartes`
              : `${shownCount.toLocaleString("en-GB")} / ${total.toLocaleString("en-GB")} cards`}
        </p>
        {localeOptions.length > 0 ? (
          <Select value={langFilter} onValueChange={setLangFilter}>
            <SelectTrigger
              aria-label={fr ? "Langue du catalogue" : "Catalogue language"}
              className="h-8 w-[11rem] text-xs"
            >
              <SelectValue placeholder={fr ? "Langue" : "Language"} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_LOCALES}>
                {fr ? "Toutes locales" : "All locales"}
              </SelectItem>
              {localeOptions.map((code) => {
                const label = printLanguageLabel(code);
                return (
                  <SelectItem key={code} value={code}>
                    {label.flag ? `${label.flag} ` : ""}
                    {label.name}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        ) : null}
        <Select
          value={printedFilter}
          onValueChange={(value) =>
            setPrintedFilter(value as CataloguePrintedFilter)
          }
        >
          <SelectTrigger
            aria-label={fr ? "Filtre carton" : "Cardboard filter"}
            className="h-8 w-[11rem] text-xs"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{fr ? "Toutes" : "All"}</SelectItem>
            <SelectItem value="printed">
              {fr ? "Imprimées" : "Printed"}
            </SelectItem>
            <SelectItem value="unprinted">
              {fr ? "Non imprimées" : "Unprinted"}
            </SelectItem>
          </SelectContent>
        </Select>
        <div className="flex h-8 items-center gap-2">
          <Checkbox
            id="catalogue-missing-art"
            checked={missingArtOnly}
            onCheckedChange={(checked) => setMissingArtOnly(checked === true)}
          />
          <Label
            htmlFor="catalogue-missing-art"
            className="cursor-pointer text-xs font-normal text-muted-foreground"
          >
            {fr ? "Sans image" : "Missing art"}
          </Label>
        </div>
        <div className="flex h-8 items-center gap-2">
          <Checkbox
            id="catalogue-borrowed-art"
            checked={borrowedArtOnly}
            onCheckedChange={(checked) => setBorrowedArtOnly(checked === true)}
          />
          <Label
            htmlFor="catalogue-borrowed-art"
            className="cursor-pointer text-xs font-normal text-muted-foreground"
          >
            {fr ? "Art emprunté" : "Borrowed art"}
          </Label>
        </div>
        <div className="flex h-8 items-center gap-2">
          <Checkbox
            id="catalogue-missing-name"
            checked={missingNameOnly}
            onCheckedChange={(checked) => setMissingNameOnly(checked === true)}
          />
          <Label
            htmlFor="catalogue-missing-name"
            className="cursor-pointer text-xs font-normal text-muted-foreground"
          >
            {fr ? "Sans nom" : "Missing name"}
          </Label>
        </div>
        <div className="flex h-8 items-center gap-2">
          <Checkbox
            id="catalogue-missing-card-price"
            checked={missingPriceOnly}
            onCheckedChange={(checked) => setMissingPriceOnly(checked === true)}
          />
          <Label
            htmlFor="catalogue-missing-card-price"
            className="cursor-pointer text-xs font-normal text-muted-foreground"
          >
            {fr ? "Sans prix" : "Missing price"}
          </Label>
        </div>
        {isFetching ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
        ) : null}
      </div>

      {isError ? (
        <CatalogueBrowseError error={error} onRetry={() => void refetch()} />
      ) : null}

      {awaitingFirstPage ? (
        <CatalogueBrowseSkeleton count={12} tileClassName="aspect-[2/3]" />
      ) : !isFetching && cards.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {auditActive
            ? fr
              ? "Aucune fiche pour ce filtre d’audit."
              : "No entries for this audit filter."
            : fr
              ? "Aucune carte dans le catalogue local. Lance une sync depuis la barre d’outils."
              : "No cards in the local catalogue. Run a sync from the toolbar."}
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8">
          {cards.map((card) => {
            const debugTags = catalogueCaptionTags(card, fr);
            const highlightIncomplete = auditActive;
            const priceLabel = formatCardPriceCents(card.priceCents, fr);
            const deltaLabel = formatCardPriceDeltaCents(
              card.priceDeltaCents,
              fr,
            );
            return (
              <figure
                key={`${card.printKey}:${card.lang}`}
                className={`flex flex-col gap-1 ${
                  highlightIncomplete
                    ? "rounded-md ring-1 ring-amber-500/40 ring-offset-1 ring-offset-background"
                    : ""
                }`}
              >
                {card.faceFiles ? (
                  <button
                    type="button"
                    onClick={() => setFacesCard(card)}
                    aria-label={
                      fr
                        ? `Voir les faces de ${card.label}`
                        : `Show faces of ${card.label}`
                    }
                    className="block w-full cursor-pointer rounded-md text-left transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <CatalogueCardArt card={card} fr={fr} />
                  </button>
                ) : (
                  <CatalogueCardArt card={card} fr={fr} />
                )}
                <figcaption className="truncate text-[11px] text-muted-foreground">
                  {card.label}
                  {/*
                    Pack/set backs already encode locale in the label
                    (« Dos · pack · JA ») — do not re-append lang / « · back ».
                  */}
                  {card.kind !== "pack-back" &&
                  card.kind !== "set-back" &&
                  card.lang &&
                  card.lang !== "—" ? (
                    <span className="ml-1 font-medium uppercase text-foreground/80">
                      {` ${card.lang}`}
                    </span>
                  ) : null}
                  {priceLabel ? (
                    <span className="ml-1 tabular-nums text-foreground/80">
                      · {card.priceConverted ? "~" : ""}
                      {card.priceUrl ? (
                        <a
                          href={card.priceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="underline-offset-2 hover:underline"
                          title={priceOrigin(card, fr)}
                        >
                          {priceLabel}
                        </a>
                      ) : (
                        <span title={priceOrigin(card, fr)}>{priceLabel}</span>
                      )}
                      {deltaLabel ? (
                        <span
                          className={
                            (card.priceDeltaCents ?? 0) > 0
                              ? " text-emerald-700/90 dark:text-emerald-400/90"
                              : " text-rose-700/90 dark:text-rose-400/90"
                          }
                          title={
                            fr
                              ? "Variation Cardmarket 30 jours"
                              : "Cardmarket 30-day move"
                          }
                        >
                          {" "}
                          {deltaLabel}
                        </span>
                      ) : null}
                    </span>
                  ) : card.kind !== "pack-back" && card.kind !== "set-back" ? (
                    <span className="ml-1 text-amber-700/90 dark:text-amber-400/90">
                      · {fr ? "sans prix" : "no price"}
                    </span>
                  ) : null}
                  {card.hasFoil ? (
                    <span className="ml-1 text-foreground/70">· foil</span>
                  ) : null}
                  {debugTags.map((tag) => (
                    <span
                      key={tag}
                      className="ml-1 text-amber-700/90 dark:text-amber-400/90"
                    >
                      · {tag}
                    </span>
                  ))}
                </figcaption>
              </figure>
            );
          })}
        </div>
      )}

      {hasMore ? (
        <div className="flex justify-center pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isFetching}
            onClick={loadMore}
          >
            {isFetching ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : null}
            {fr ? "Charger plus" : "Load more"}
          </Button>
        </div>
      ) : null}

      <CatalogueCardFacesDialog
        card={facesCard}
        fr={fr}
        onOpenChange={(open) => {
          if (!open) setFacesCard(null);
        }}
      />
    </div>
  );
}
