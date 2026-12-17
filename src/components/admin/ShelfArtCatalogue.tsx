"use client";

import { useState } from "react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { LocalShelfArtPage } from "@/core/catalog/localShelfArt";
import { getBackgroundJobs } from "@/lib/api/backgroundJobs";
import { enqueueCatalogueRefresh } from "@/lib/client/catalogueCorpora";

export function ShelfArtCatalogue({ locale }: { locale: string }) {
  const fr = locale === "fr";
  const client = useQueryClient();
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("all");
  const [page, setPage] = useState(1);
  const { data: background } = useQuery({
    queryKey: ["backgroundJobs"],
    queryFn: getBackgroundJobs,
  });
  const { data, isPending, isError, isFetching, refetch } = useQuery({
    queryKey: ["localShelfArt", query, source, page],
    queryFn: async ({ signal }): Promise<LocalShelfArtPage> => {
      const params = new URLSearchParams({
        q: query,
        source,
        page: String(page),
      });
      const response = await fetch(`/api/admin/shelf-art?${params}`, {
        signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    },
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  });
  // Sources déclarées par le serveur (providers à corpus de visuels).
  const sources = data?.sources ?? [];
  const syncableSources = sources.filter(({ syncable }) => syncable !== false);
  const idleSources = syncableSources
    .filter(
      ({ label }) =>
        !background?.jobs.some(
          (job) =>
            job.kind === "catalogProviderSync" &&
            job.name === label &&
            !job.done,
        ),
    )
    .map(({ id }) => id);
  const syncing = syncableSources.length > 0 && idleSources.length === 0;
  const sync = useMutation({
    mutationFn: () =>
      Promise.all(
        idleSources.map((providerId) =>
          enqueueCatalogueRefresh({ providerId }),
        ),
      ),
    onSuccess: () =>
      toast.success(
        fr ? "Synchronisation des logos mise en file" : "Logo sync queued",
      ),
    onSettled: () => client.invalidateQueries({ queryKey: ["backgroundJobs"] }),
    onError: (error) => toast.error(error.message),
  });

  return (
    <section
      className="space-y-4"
      aria-label={fr ? "Logos d’étagère" : "Shelf logos"}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[{ id: "all", label: null }, ...sources].map((filter) => (
            <Button
              key={filter.id}
              type="button"
              variant={source === filter.id ? "default" : "outline"}
              size="sm"
              aria-pressed={source === filter.id}
              onClick={() => {
                setSource(filter.id);
                setPage(1);
              }}
            >
              {filter.label ?? (fr ? "Toutes les sources" : "All sources")}
              {"count" in filter && !filter.live && (
                <span className="opacity-80">
                  {filter.remote
                    ? filter.count
                    : `${filter.downloaded} / ${filter.count}`}
                </span>
              )}
            </Button>
          ))}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={sync.isPending || idleSources.length === 0}
          onClick={() => sync.mutate()}
        >
          <RefreshCw className={syncing ? "size-4 animate-spin" : "size-4"} />
          {syncing
            ? fr
              ? "Synchronisation en cours"
              : "Sync in progress"
            : fr
              ? "Tout synchroniser"
              : "Sync all logos"}
        </Button>
      </div>

      <Input
        type="search"
        value={query}
        aria-label={fr ? "Rechercher un logo" : "Find a logo"}
        placeholder={fr ? "Rechercher un logo" : "Find a logo"}
        className="max-w-sm"
        onChange={(event) => {
          setQuery(event.target.value);
          setPage(1);
        }}
      />

      {isError && (
        <div
          role="alert"
          className="flex items-center gap-3 text-sm text-muted-foreground"
        >
          {fr
            ? "Catalogue local indisponible."
            : "Local catalogue unavailable."}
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
      {sources.some(({ unavailable }) => unavailable) && (
        <p role="status" className="text-sm text-muted-foreground">
          {fr ? "Catalogue indisponible pour" : "Catalogue unavailable for"}{" "}
          {sources
            .filter(({ unavailable }) => unavailable)
            .map(({ label }) => label)
            .join(", ")}
          .
        </p>
      )}
      {data && (
        <>
          <p role="status" className="text-sm text-muted-foreground">
            {data.total}{" "}
            {fr
              ? data.total === 1
                ? "visuel"
                : "visuels"
              : data.total === 1
                ? "image"
                : "images"}
            {data.total === 0 &&
              (fr ? " pour cette recherche." : " match this search.")}
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {data.entries.map((logo, index) => (
              <article
                key={`${logo.provider}:${logo.preview}:${index}`}
                className="min-w-0 overflow-hidden rounded-lg border bg-card"
              >
                <div className="flex aspect-[2/1] items-center justify-center bg-muted p-3">
                  {logo.preview ? (
                    <img
                      src={logo.preview}
                      alt={logo.name}
                      loading="lazy"
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-center text-xs text-muted-foreground">
                      {fr ? "À télécharger" : "Not downloaded"}
                    </span>
                  )}
                </div>
                <div className="space-y-2 p-3">
                  <p className="break-words text-sm font-medium">{logo.name}</p>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <a
                      href={logo.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="underline underline-offset-2"
                      title={logo.author ?? undefined}
                    >
                      {logo.providerLabel}
                    </a>
                    {logo.kind === "icon" && (
                      <Badge variant="secondary">{fr ? "Icône" : "Icon"}</Badge>
                    )}
                    {logo.file && (
                      <a
                        href={logo.file}
                        download
                        className="underline underline-offset-2"
                      >
                        {logo.publishedPreview
                          ? fr
                            ? "Image publiée"
                            : "Published image"
                          : fr
                            ? "Original"
                            : "Original file"}
                      </a>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
          {data.pages > 1 && (
            <nav
              aria-label={fr ? "Pages du catalogue" : "Catalogue pages"}
              className="flex items-center justify-center gap-3"
            >
              <Button
                type="button"
                aria-label={fr ? "Page précédente" : "Previous page"}
                variant="outline"
                size="icon"
                disabled={data.page <= 1 || isFetching}
                onClick={() => setPage(data.page - 1)}
              >
                <ChevronLeft />
              </Button>
              <span className="text-sm tabular-nums">
                {data.page} / {data.pages}
              </span>
              <Button
                type="button"
                aria-label={fr ? "Page suivante" : "Next page"}
                variant="outline"
                size="icon"
                disabled={data.page >= data.pages || isFetching}
                onClick={() => setPage(data.page + 1)}
              >
                <ChevronRight />
              </Button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
