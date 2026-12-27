"use client";

import { useMemo } from "react";
import { useSearchParams } from "next/navigation";

import {
  CorpusPanel,
  useCatalogueCorpora,
} from "@/components/admin/CatalogueCorporaPanel";
import { CataloguePicker } from "@/components/admin/CataloguePicker";
import { CataloguePreview } from "@/components/admin/CataloguePreview";
import { CatalogueSyncMenu } from "@/components/admin/CatalogueSyncMenu";
import { catalogueGameCorpora } from "@/lib/client/catalogueCorpora";
import { useOptimisticUrlValue } from "@/lib/client/useOptimisticUrlValue";

/** Admin Catalogue, côté jeux vidéo : un index à la fois, porté par `?pack=`. */
export function GamesCataloguePanel({ locale }: { locale: string }) {
  const { corpora, isLoading, busy, refresh } = useCatalogueCorpora();
  const gameCorpora = useMemo(() => catalogueGameCorpora(corpora), [corpora]);
  const { value: selectedId, setOptimistic } = useOptimisticUrlValue(
    useSearchParams().get("pack"),
  );
  const selectedCorpus =
    gameCorpora.find((corpus) => corpus.providerId === selectedId) ??
    gameCorpora[0] ??
    null;
  const fr = locale === "fr";

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 sm:justify-between">
        <CataloguePicker
          corpora={corpora}
          target={{ kind: "games", id: selectedCorpus?.providerId ?? "" }}
          onTargetChange={({ kind, id }) => {
            if (kind === "games") setOptimistic(id);
          }}
        />
        <CatalogueSyncMenu
          syncAll={{
            run: () => void refresh({ all: true }),
            disabled: busy !== null || isLoading || corpora.length === 0,
          }}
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
