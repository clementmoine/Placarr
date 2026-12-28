/**
 * Balayage des fiches produites par des règles d'enrichissement plus
 * anciennes (`ENRICHMENT_REVISION`). Quand un correctif change ce qu'un
 * enrichissement enregistre, chaque fiche déjà en collection est rafraîchie
 * d'elle-même, comme par le bouton « Rafraîchir » : les choix de l'utilisateur
 * (Affiche épinglée, dos, tranche) sont gardés, rien n'est réinitialisé.
 *
 * Par petits lots, et seulement quand aucun rafraîchissement n'attend : les
 * demandes de l'utilisateur passent toujours devant, et les sources distantes
 * ne sont pas submergées.
 *
 * Reprend aussi une fiche restée avec le lien direct d'une image que sa source
 * n'autorise qu'en copie locale : la copie a été coupée en route.
 */
import { localImageCopyOnlySourceIds } from "@/core/catalog/sourceTraits";
import { resolveItemMetadataLookupQuery } from "@/core/collect/metadataLookupQuery";
import { startItemMetadataRefresh } from "@/core/collect/jobs/scheduleMetadataRefresh";
import {
  BACKGROUND_WORK_KIND,
  BACKGROUND_WORK_STATUS,
} from "@/core/collect/jobs/workQueue";
import { ENRICHMENT_REVISION } from "@/core/enrich/enrichmentRevision";
import { prisma } from "@/lib/db/prisma";
import { readEnvFlag, readEnvNumber } from "@/lib/env";
import { createLog } from "@/lib/log";

const enrichmentRevisionLog = createLog("EnrichmentRevision");

const DEFAULT_BATCH = 5;
const DEFAULT_INTERVAL_MS = 5 * 60 * 1000;

export async function enqueueStaleEnrichmentRefreshes(
  limit: number = DEFAULT_BATCH,
): Promise<number> {
  const waiting = await prisma.backgroundWorkJob.count({
    where: {
      kind: BACKGROUND_WORK_KIND.metadataRefresh,
      status: {
        in: [BACKGROUND_WORK_STATUS.pending, BACKGROUND_WORK_STATUS.running],
      },
    },
  });
  if (waiting > 0) return 0;

  const items = await prisma.item.findMany({
    where: {
      metadataRefreshStartedAt: null,
      metadata: {
        OR: [
          { enrichmentRevision: null },
          { enrichmentRevision: { lt: ENRICHMENT_REVISION } },
          {
            attachments: {
              some: {
                source: { in: localImageCopyOnlySourceIds() },
                url: { startsWith: "http" },
              },
            },
          },
        ],
      },
    },
    orderBy: { metadata: { lastFetched: "asc" } },
    take: limit,
    select: {
      id: true,
      name: true,
      barcode: true,
      shelf: { select: { type: true, name: true } },
      metadata: { select: { title: true } },
    },
  });

  let started = 0;
  for (const item of items) {
    try {
      await startItemMetadataRefresh({
        itemId: item.id,
        lookupQuery: resolveItemMetadataLookupQuery({
          name: item.name,
          barcode: item.barcode,
          metadataTitle: item.metadata?.title,
        }),
        shelfType: item.shelf.type,
        barcode: item.barcode,
        shelfName: item.shelf.name,
        // L'image affichée reste jusqu'au nouvel enregistrement.
        clearRemoteCover: false,
        bypassMetadataCache: true,
        forceRefresh: true,
        discoverAllEligibleProviders: true,
      });
      started++;
    } catch (error) {
      enrichmentRevisionLog.error(
        `Rafraîchissement non planifié pour ${item.id}`,
        error,
      );
    }
  }
  return started;
}

function isEnabled(): boolean {
  return readEnvFlag("PLACARR_ENRICHMENT_SWEEP", true);
}

function intervalMs(): number {
  return readEnvNumber("PLACARR_ENRICHMENT_SWEEP_MS", DEFAULT_INTERVAL_MS);
}

let loopStarted = false;

/** Démarré par le worker qui traite les rafraîchissements de fiches. */
export function startEnrichmentRevisionSweepLoop(): void {
  if (!isEnabled() || loopStarted) return;
  loopStarted = true;
  const tick = () => {
    void enqueueStaleEnrichmentRefreshes().catch((error) => {
      enrichmentRevisionLog.error("Balayage échoué", error);
    });
  };
  tick();
  setInterval(tick, intervalMs()).unref?.();
}
