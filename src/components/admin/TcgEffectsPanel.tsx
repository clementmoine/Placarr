"use client";

import { useCallback, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";

import {
  FoilPlayroom,
  type PlayroomSample,
} from "@/components/admin/FoilPlayroom";
import {
  CorpusPanel,
  packSourceIssuesNotice,
  useCatalogueCorpora,
} from "@/components/admin/CatalogueCorporaPanel";
import { CataloguePicker } from "@/components/admin/CataloguePicker";
import { CatalogueSyncMenu } from "@/components/admin/CatalogueSyncMenu";
import type { PlayroomArt } from "@/effects/pokemon/playroomArt";
import { getItems } from "@/lib/api/items";
import { Skeleton } from "@/components/ui/skeleton";
import {
  catalogueFranchises,
  cataloguePackForDataPack,
  resolveCataloguePackId,
  type CataloguePackId,
} from "@/lib/admin/cataloguePackQueries";
import type { CatalogueTarget } from "@/lib/admin/catalogueTarget";
import { catalogueCorporaForMediaType } from "@/lib/client/catalogueCorpora";

/**
 * Admin Catalogue, côté cartes : choix du catalogue et Sync, puis le contenu.
 *
 * `?pack=` is always the line / data pack id (or a non-pack corpus provider).
 * Mount only when the Catalogue tab is open — the foil grid spins WebGL canvases.
 *
 * Pack selection is optimistic: the dropdown + browse grid switch on click,
 * `router.replace` only syncs the URL afterward (no wait for searchParams).
 */
export function TcgEffectsPanel({ locale }: { locale: string }) {
  const fr = locale === "fr";
  const searchParams = useSearchParams();
  const {
    corpora,
    isLoading: corporaLoading,
    busy,
    refresh,
  } = useCatalogueCorpora();

  const { data: items, isLoading: itemsLoading } = useQuery({
    queryKey: ["foilPlayroomSample"],
    queryFn: () => getItems(),
  });

  const { data: catalog, isLoading: catalogLoading } = useQuery({
    queryKey: ["foilPlayroomCatalog"],
    queryFn: async () => {
      const response = await fetch("/api/admin/foil-playroom-samples");
      if (!response.ok) {
        throw new Error("foil playroom catalog unavailable");
      }
      return (await response.json()) as {
        samples: PlayroomSample[];
        packArts?: Record<string, Record<string, PlayroomArt[]>>;
      };
    },
  });

  const franchises = useMemo(() => catalogueFranchises(), []);

  const cardCorpora = useMemo(
    () =>
      catalogueCorporaForMediaType(corpora, "tcg").filter(
        (corpus) => !cataloguePackForDataPack(corpus.dataPack),
      ),
    [corpora],
  );

  const requested = searchParams.get("pack");
  const packFromUrl = resolveCataloguePackId(requested);
  const corpusFromUrl =
    cardCorpora.find(
      (corpus) =>
        corpus.providerId === requested || corpus.dataPack === requested,
    ) ?? null;
  const defaultPackId: CataloguePackId | null =
    franchises[0]?.lines[0]?.id ?? null;

  /** Pending pack click — wins over URL until `?pack=` catches up. */
  const [pendingPackId, setPendingPackId] = useState<CataloguePackId | null>(
    null,
  );
  /** Pending non-pack corpus click (indexes). */
  const [pendingCorpusId, setPendingCorpusId] = useState<string | null>(null);

  // The URL caught up: drop the pending clicks during render (no effect pass).
  if (pendingPackId != null && packFromUrl === pendingPackId) {
    setPendingPackId(null);
  }
  if (
    pendingCorpusId != null &&
    (corpusFromUrl?.providerId === pendingCorpusId ||
      corpusFromUrl?.dataPack === pendingCorpusId)
  ) {
    setPendingCorpusId(null);
  }

  const activePackId: CataloguePackId | null =
    pendingPackId ??
    packFromUrl ??
    (pendingCorpusId || corpusFromUrl || (requested && corporaLoading)
      ? null
      : defaultPackId);
  const activeCorpus = pendingCorpusId
    ? (cardCorpora.find(
        (corpus) =>
          corpus.providerId === pendingCorpusId ||
          corpus.dataPack === pendingCorpusId,
      ) ?? null)
    : pendingPackId
      ? null
      : corpusFromUrl;

  // Sites en défaut à la dernière Sync du pack ouvert (ADR-057).
  const activePackIssues = activePackId
    ? packSourceIssuesNotice(
        corpora
          .filter(
            (corpus) =>
              cataloguePackForDataPack(corpus.dataPack)?.id === activePackId,
          )
          .flatMap((corpus) => corpus.status.lastSourceIssues ?? []),
        fr,
      )
    : "";

  const selectTarget = useCallback(({ kind, id }: CatalogueTarget) => {
    if (kind !== "tcg") return;
    const resolved = resolveCataloguePackId(id);
    setPendingPackId(resolved);
    setPendingCorpusId(resolved ? null : id);
  }, []);

  const samples = useMemo<PlayroomSample[]>(() => {
    const fromCollection = (items ?? [])
      .filter((item) => item.printKey && item.variant)
      .map((item) => ({
        id: item.id,
        name: item.name,
        variant: item.variant ?? null,
        printKey: item.printKey ?? null,
        numberingLanguage: item.numberingLanguage ?? null,
        shelfType: item.shelf?.type ?? null,
        imageUrl: item.imageUrl ?? null,
      }));

    const ownedKeys = new Set(
      fromCollection.map((sample) => `${sample.printKey}|${sample.variant}`),
    );

    const fromCatalog = (catalog?.samples ?? []).filter(
      (sample) =>
        sample.printKey &&
        !ownedKeys.has(`${sample.printKey}|${sample.variant}`),
    );

    return [...fromCollection, ...fromCatalog];
  }, [catalog?.samples, items]);

  const syncAll = {
    run: () => void refresh({ all: true }),
    disabled: busy !== null || corporaLoading || corpora.length === 0,
  };
  const picker = (
    <CataloguePicker
      corpora={corpora}
      target={{
        kind: "tcg",
        id: activePackId ?? activeCorpus?.providerId ?? requested ?? "",
      }}
      onTargetChange={selectTarget}
    />
  );
  const bar = (
    <div className="flex items-center gap-2 sm:justify-between">
      {picker}
      <CatalogueSyncMenu syncAll={syncAll} />
    </div>
  );

  if (!activePackId && !activeCorpus && (itemsLoading || catalogLoading)) {
    return (
      <div className="space-y-4">
        {bar}
        <Skeleton className="h-12 w-full rounded-xl" />
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {activePackId ? (
        <FoilPlayroom
          samples={samples}
          packArts={catalog?.packArts}
          locale={locale}
          chromeLeading={picker}
          notice={activePackIssues}
          syncAll={syncAll}
          cataloguePackId={activePackId}
        />
      ) : activeCorpus ? (
        <>
          {bar}
          <CorpusPanel corpus={activeCorpus} busy={busy} onRefresh={refresh} />
        </>
      ) : (
        bar
      )}
    </div>
  );
}
