"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { CatalogueCorpusRow } from "@/lib/client/catalogueCorpora";
import type { ProviderCatalogPreviewPage } from "@/types/providerModule";

const ALL_FILTERS = "__all__";

async function fetchPage(
  input: {
    providerId: string;
    query: string;
    filter: string;
    page: number;
  },
  signal: AbortSignal,
): Promise<ProviderCatalogPreviewPage> {
  const params = new URLSearchParams({
    providerId: input.providerId,
    q: input.query,
    filter: input.filter === ALL_FILTERS ? "" : input.filter,
    page: String(input.page),
  });
  const response = await fetch(
    `/api/admin/catalogue-corpora/preview?${params}`,
    { signal },
  );
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {
      error?: string;
    };
    throw new Error(body.error || `HTTP ${response.status}`);
  }
  return (await response.json()) as ProviderCatalogPreviewPage;
}

export function CataloguePreview({
  corpus,
  locale,
}: {
  corpus: CatalogueCorpusRow;
  locale: string;
}) {
  const fr = locale === "fr";
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState(ALL_FILTERS);
  const [page, setPage] = useState(1);
  const { data, isPending, isError, isFetching, error, refetch } = useQuery({
    queryKey: ["cataloguePreview", corpus.providerId, query, filter, page],
    queryFn: ({ signal }) =>
      fetchPage(
        {
          providerId: corpus.providerId,
          query,
          filter,
          page,
        },
        signal,
      ),
    placeholderData: keepPreviousData,
  });

  return (
    <section
      className="space-y-4"
      aria-label={
        fr
          ? `Aperçu du catalogue ${corpus.label}`
          : `${corpus.label} catalogue preview`
      }
    >
      <div className="flex flex-wrap items-center gap-3">
        <Input
          type="search"
          value={query}
          aria-label={fr ? "Rechercher dans le catalogue" : "Search catalogue"}
          placeholder={fr ? "Rechercher" : "Search"}
          className="max-w-sm"
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(1);
          }}
        />
        {data?.filters.length ? (
          <Select
            value={filter}
            onValueChange={(next) => {
              setFilter(next);
              setPage(1);
            }}
          >
            <SelectTrigger
              size="sm"
              className="min-w-[14rem] max-w-[24rem]"
              aria-label={fr ? "Filtrer le catalogue" : "Filter catalogue"}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_FILTERS}>
                {fr ? "Tous les types" : "All types"}
              </SelectItem>
              {data.filters.map(({ value, label, count }) => (
                <SelectItem key={value} value={value}>
                  {label} ({count.toLocaleString(fr ? "fr-FR" : "en-GB")})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
      </div>

      {isError && (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-destructive">
            {error instanceof Error
              ? error.message
              : fr
                ? "Aperçu du catalogue indisponible."
                : "Catalogue preview unavailable."}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refetch()}
          >
            {fr ? "Réessayer" : "Retry"}
          </Button>
        </div>
      )}

      {isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          {fr ? "Chargement…" : "Loading…"}
        </p>
      )}

      {data && (
        <>
          <p role="status" className="text-sm text-muted-foreground">
            {data.total.toLocaleString(fr ? "fr-FR" : "en-GB")}{" "}
            {fr
              ? data.total === 1
                ? "élément"
                : "éléments"
              : data.total === 1
                ? "item"
                : "items"}
          </p>
          {data.entries.length > 0 ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
              {data.entries.map((entry) => (
                <article
                  key={entry.id}
                  className="min-w-0 overflow-hidden rounded-lg border bg-card"
                >
                  {entry.imageUrl ? (
                    <a
                      href={entry.imageUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex aspect-[4/3] items-center justify-center bg-muted p-3"
                      title={
                        fr
                          ? `Ouvrir l’image source ${corpus.label}`
                          : `Open the ${corpus.label} source image`
                      }
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- image distante, chargée à la demande */}
                      <img
                        src={entry.imageUrl}
                        alt={entry.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="max-h-full max-w-full object-contain"
                      />
                    </a>
                  ) : (
                    <div className="flex aspect-[4/3] items-center justify-center bg-muted p-3 text-center text-xs text-muted-foreground">
                      {fr ? "Aucun visuel" : "No image"}
                    </div>
                  )}
                  <div className="space-y-1 p-3">
                    <p className="break-words text-sm font-medium">
                      {entry.title}
                    </p>
                    {entry.subtitle ? (
                      <p className="break-words text-xs text-muted-foreground">
                        {entry.subtitle}
                      </p>
                    ) : null}
                    {entry.details.map((detail, index) => (
                      <p
                        key={`${detail}-${index}`}
                        className="break-words text-xs"
                      >
                        {detail}
                      </p>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {fr
                ? "Aucun élément ne correspond à la recherche."
                : "No items match this search."}
            </p>
          )}
          {data.pages > 1 && (
            <nav
              aria-label={fr ? "Pages du catalogue" : "Catalogue pages"}
              className="flex items-center justify-center gap-3"
            >
              <Button
                type="button"
                aria-label={fr ? "Page précédente" : "Previous page"}
                variant="outline"
                size="sm"
                disabled={data.page <= 1 || isFetching}
                onClick={() => setPage(data.page - 1)}
              >
                {fr ? "Précédent" : "Previous"}
              </Button>
              <span className="text-sm tabular-nums">
                {data.page} / {data.pages}
              </span>
              <Button
                type="button"
                aria-label={fr ? "Page suivante" : "Next page"}
                variant="outline"
                size="sm"
                disabled={data.page >= data.pages || isFetching}
                onClick={() => setPage(data.page + 1)}
              >
                {fr ? "Suivant" : "Next"}
              </Button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
