"use client";

import { useMemo, useState } from "react";

import {
  CorpusPanel,
  SyncAllCorporaButton,
  useCatalogueCorpora,
} from "@/components/admin/CatalogueCorporaPanel";
import {
  CatalogueNav,
  catalogueTopTabValue,
  type CatalogueTopTab,
} from "@/components/admin/CatalogueNav";
import { CataloguePreview } from "@/components/admin/CataloguePreview";
import { catalogueGameCorpora } from "@/lib/client/catalogueCorpora";

export function GamesCataloguePanel({ locale }: { locale: string }) {
  const { corpora, isLoading, busy, refresh } = useCatalogueCorpora();
  const gameCorpora = useMemo(() => catalogueGameCorpora(corpora), [corpora]);
  const [selectedProviderId, setSelectedProviderId] = useState("");
  const selectedCorpus =
    gameCorpora.find((corpus) => corpus.providerId === selectedProviderId) ??
    gameCorpora[0] ??
    null;
  const topTabs = useMemo<CatalogueTopTab[]>(
    () =>
      gameCorpora.map((corpus) => ({
        kind: "corpus",
        providerId: corpus.providerId,
        label: corpus.label,
      })),
    [gameCorpora],
  );
  const topValue = selectedCorpus
    ? catalogueTopTabValue({
        kind: "corpus",
        providerId: selectedCorpus.providerId,
        label: selectedCorpus.label,
      })
    : "";
  const fr = locale === "fr";

  return (
    <div className="space-y-4">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {topTabs.length > 0 ? (
          <CatalogueNav
            topTabs={topTabs}
            topValue={topValue}
            onTopChange={(value) => {
              const corpus = gameCorpora.find(
                (candidate) =>
                  catalogueTopTabValue({
                    kind: "corpus",
                    providerId: candidate.providerId,
                    label: candidate.label,
                  }) === value,
              );
              if (corpus) setSelectedProviderId(corpus.providerId);
            }}
            lines={[]}
            packId={null}
            locale={locale}
          />
        ) : (
          <span className="text-sm text-muted-foreground">
            {isLoading
              ? fr
                ? "Chargement…"
                : "Loading…"
              : fr
                ? "Aucun corpus"
                : "No corpora"}
          </span>
        )}
        <SyncAllCorporaButton
          busy={busy}
          disabled={isLoading || corpora.length === 0}
          onRefresh={refresh}
        />
      </div>
      {selectedCorpus ? (
        <CorpusPanel corpus={selectedCorpus} busy={busy} onRefresh={refresh} />
      ) : null}
      {selectedCorpus?.previewAvailable ? (
        <CataloguePreview corpus={selectedCorpus} locale={locale} />
      ) : selectedCorpus ? (
        <p className="text-sm text-muted-foreground">
          {fr
            ? `Aucun aperçu disponible pour ${selectedCorpus.label}.`
            : `No preview available for ${selectedCorpus.label}.`}
        </p>
      ) : null}
    </div>
  );
}
