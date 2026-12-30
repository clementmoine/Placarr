import type { Prisma } from "@/generated/prisma/browser";

import { prisma } from "@/lib/db/prisma";
import { ITEM_ENRICH_WINDOW_MS } from "@/core/collect/enrichment";
import {
  cancelAndClearItemMetadataRefresh,
  getInMemoryMetadataRefreshItemIds,
  reconcileOrphanedMetadataRefreshesForUser,
} from "@/core/collect/jobs/metadataRefreshSession";
import {
  BACKGROUND_WORK_KIND,
  BACKGROUND_WORK_STATUS,
  cancelBackgroundWorkJobById,
  cancelBackgroundWorkJobsForUser,
  cancelBackgroundWorkJobsOfKind,
  cancelOpenCatalogueJobsVisibleToUser,
} from "@/core/collect/jobs/workQueue";
import {
  catalogSyncKinds,
  catalogSyncPayloadOf,
} from "@/core/collect/jobs/legacyCatalogKinds";
import { getProviderModule } from "@/core/catalog/catalog";
import {
  adminCatalogueHref,
  adminCatalogueHrefForExtractTarget,
  cataloguePackForDataPack,
  cataloguePackInfo,
  resolveCataloguePackId,
} from "@/lib/admin/cataloguePacks";
import {
  catalogueExtractLabel,
  normalizeCatalogueExtractTarget,
  type CatalogueExtractTarget,
} from "@/lib/admin/catalogueExtractRunner";
import { itemPath } from "@/lib/routing/slugs";

export type BackgroundJobKind =
  | "metadataRefresh"
  | "metadataEnrich"
  | "priceRefresh"
  | "foilExtract"
  | "apkStoreFetch"
  | "catalogProviderSync"
  | "webArchive";

export type BackgroundJobRow = {
  id: string;
  name: string;
  slug: string | null;
  kind: BackgroundJobKind;
  startedAt: Date;
  cancellable: boolean;
  /** Foil extract pack target — drives per-pack loading / logs in admin. */
  foilTarget?: CatalogueExtractTarget | null;
  /**
   * Most-scoped place to open this job (item page, or Catalogue pack/corpus).
   * Null only when there is nowhere useful to land.
   */
  href: string | null;
  /**
   * After `catalogProviderSync` densifies prints — how many shelf items got a
   * soft metadata refresh enqueued (`payload.propagatedItemCount`).
   */
  propagatedItemCount?: number;
  /**
   * Recently finished catalogue Sync kept briefly in the list so admin UI can
   * show « propagé N » even when the worker completed between polls.
   */
  done?: boolean;
  /**
   * Tâche de fond de plusieurs semaines : montrée, mais ni comptée comme une
   * activité à attendre, ni arrêtée par « Tout annuler ».
   */
  standing?: boolean;
  shelf: {
    id: string;
    name: string;
    slug: string | null;
    type: string;
  } | null;
};

/** How long a completed Sync stays visible for the propagate toast / subtitle. */
const CATALOG_SYNC_DONE_WINDOW_MS = 90_000;

function propagatedItemCountFromPayload(payload: unknown): number | undefined {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return undefined;
  }
  const value = (payload as { propagatedItemCount?: unknown })
    .propagatedItemCount;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return undefined;
  }
  return Math.floor(value);
}

function hrefForItemJob(item: {
  id: string;
  name: string;
  slug: string | null;
  shelf: BackgroundJobRow["shelf"];
}): string | null {
  if (!item.shelf) return null;
  return itemPath(item.shelf, item);
}

/** Catalogue tab for a `catalogProviderSync` / index corpus provider. */
function hrefForCatalogProvider(providerId: string): string {
  const mdl = getProviderModule(providerId);
  if (mdl?.info.capabilities.includes("shelfArt")) {
    return "/admin?tab=catalogue&view=logos";
  }
  const dataPack = mdl?.catalog?.dataPack?.trim();
  if (dataPack) {
    const pack = cataloguePackForDataPack(dataPack);
    return adminCatalogueHref(pack?.id ?? dataPack);
  }
  return adminCatalogueHref(providerId);
}

const backgroundJobSelect = {
  id: true,
  name: true,
  slug: true,
  metadataId: true,
  createdAt: true,
  metadataRefreshStartedAt: true,
  shelf: {
    select: {
      id: true,
      name: true,
      slug: true,
      type: true,
    },
  },
} satisfies Prisma.ItemSelect;

type BackgroundJobDbRow = Prisma.ItemGetPayload<{
  select: typeof backgroundJobSelect;
}>;

function activeBackgroundJobsWhere(userId: string): Prisma.ItemWhereInput {
  const enrichCutoff = new Date(Date.now() - ITEM_ENRICH_WINDOW_MS);

  return {
    userId,
    OR: [
      // Stamp stays set for the whole queue wait — no 15m cutoff (mass refresh).
      { metadataRefreshStartedAt: { not: null } },
      {
        metadataId: null,
        metadataRefreshStartedAt: null,
        createdAt: { gte: enrichCutoff },
      },
    ],
  };
}

function toBackgroundJobRow(
  item: BackgroundJobDbRow,
  inMemoryIds: Set<string>,
): BackgroundJobRow {
  const isRefresh = Boolean(item.metadataRefreshStartedAt);
  const startedAt = isRefresh ? item.metadataRefreshStartedAt! : item.createdAt;

  return {
    id: item.id,
    name: item.name,
    slug: item.slug,
    kind: isRefresh ? "metadataRefresh" : "metadataEnrich",
    startedAt,
    cancellable: isRefresh || inMemoryIds.has(item.id),
    href: hrefForItemJob(item),
    shelf: item.shelf,
  };
}

async function listPriceRefreshJobsForUser(
  userId: string,
): Promise<BackgroundJobRow[]> {
  const jobs = await prisma.backgroundWorkJob.findMany({
    where: {
      userId,
      kind: BACKGROUND_WORK_KIND.priceRefresh,
      status: {
        in: [BACKGROUND_WORK_STATUS.pending, BACKGROUND_WORK_STATUS.running],
      },
    },
    orderBy: [{ createdAt: "asc" }],
    take: 50,
    select: {
      itemId: true,
      createdAt: true,
      lockedAt: true,
    },
  });

  const itemIds = [
    ...new Set(
      jobs
        .map((job) => job.itemId)
        .filter((id): id is string => typeof id === "string" && id.length > 0),
    ),
  ];
  if (itemIds.length === 0) return [];

  const items = await prisma.item.findMany({
    where: { id: { in: itemIds }, userId },
    select: backgroundJobSelect,
  });
  const byId = new Map(items.map((item) => [item.id, item]));

  const rows: BackgroundJobRow[] = [];
  for (const job of jobs) {
    if (!job.itemId) continue;
    const item = byId.get(job.itemId);
    if (!item) continue;
    rows.push({
      id: item.id,
      name: item.name,
      slug: item.slug,
      kind: "priceRefresh",
      startedAt: job.lockedAt ?? job.createdAt,
      cancellable: true,
      href: hrefForItemJob(item),
      shelf: item.shelf,
    });
  }
  return rows;
}

async function listCatalogIndexJobsForUser(
  userId: string,
): Promise<BackgroundJobRow[]> {
  const kinds = [...catalogSyncKinds(), BACKGROUND_WORK_KIND.apkStoreFetch];

  const doneSince = new Date(Date.now() - CATALOG_SYNC_DONE_WINDOW_MS);
  const jobs = await prisma.backgroundWorkJob.findMany({
    where: {
      OR: [
        {
          kind: { in: kinds },
          status: {
            in: [
              BACKGROUND_WORK_STATUS.pending,
              BACKGROUND_WORK_STATUS.running,
            ],
          },
          OR: [{ userId }, { userId: null }],
        },
        // Keep Sync results visible long enough for the admin poll + toast.
        {
          kind: BACKGROUND_WORK_KIND.catalogProviderSync,
          status: BACKGROUND_WORK_STATUS.completed,
          finishedAt: { gte: doneSince },
          OR: [{ userId }, { userId: null }],
        },
      ],
    },
    orderBy: [{ createdAt: "asc" }],
    take: 40,
    select: {
      id: true,
      kind: true,
      status: true,
      payload: true,
      createdAt: true,
      lockedAt: true,
    },
  });

  return jobs.map((job) => {
    if (job.kind === BACKGROUND_WORK_KIND.apkStoreFetch) {
      const packRaw =
        typeof (job.payload as { pack?: unknown })?.pack === "string"
          ? (job.payload as { pack: string }).pack
          : "apk";
      const packId = resolveCataloguePackId(packRaw) ?? packRaw;
      const packInfo = cataloguePackInfo(packId);
      return {
        id: job.id,
        name: packInfo?.labelEn ?? packRaw,
        slug: null,
        kind: "apkStoreFetch" as const,
        startedAt: job.lockedAt ?? job.createdAt,
        cancellable: true,
        href: packInfo
          ? adminCatalogueHref(packInfo.id)
          : adminCatalogueHref(packRaw),
        shelf: null,
      };
    }
    const syncProviderId = catalogSyncPayloadOf(job)?.providerId;
    const providerId =
      typeof syncProviderId === "string" ? syncProviderId : "catalogue";
    const label =
      getProviderModule(providerId)?.info.label?.trim() || providerId;
    const propagatedItemCount = propagatedItemCountFromPayload(job.payload);
    const done = job.status === BACKGROUND_WORK_STATUS.completed;
    return {
      id: job.id,
      name: label,
      slug: null,
      kind: "catalogProviderSync" as const,
      startedAt: job.lockedAt ?? job.createdAt,
      cancellable: !done,
      href: hrefForCatalogProvider(providerId),
      ...(propagatedItemCount !== undefined ? { propagatedItemCount } : {}),
      ...(done ? { done: true } : {}),
      shelf: null,
    };
  });
}

async function listCatalogueExtractJobsForUser(
  userId: string,
): Promise<BackgroundJobRow[]> {
  const jobs = await prisma.backgroundWorkJob.findMany({
    where: {
      kind: BACKGROUND_WORK_KIND.catalogueExtract,
      status: {
        in: [BACKGROUND_WORK_STATUS.pending, BACKGROUND_WORK_STATUS.running],
      },
      // Admin-enqueued jobs carry userId; CLI registers with null (system-wide).
      OR: [{ userId }, { userId: null }],
    },
    orderBy: [{ createdAt: "asc" }],
    take: 10,
    select: {
      id: true,
      payload: true,
      createdAt: true,
      lockedAt: true,
    },
  });

  return jobs.flatMap((job) => {
    const payload = job.payload as { target?: unknown };
    const target = normalizeCatalogueExtractTarget(payload?.target);
    if (!target) return [];
    return [
      {
        id: job.id,
        name: catalogueExtractLabel(target),
        slug: null,
        kind: "foilExtract" as const,
        startedAt: job.lockedAt ?? job.createdAt,
        cancellable: true,
        foilTarget: target,
        href: adminCatalogueHrefForExtractTarget(target),
        shelf: null,
      },
    ];
  });
}

/** L'archivage des sources : une seule ligne, d'une tranche à l'autre. */
async function listWebArchiveJob(userId: string): Promise<BackgroundJobRow[]> {
  const job = await prisma.backgroundWorkJob.findFirst({
    where: {
      kind: BACKGROUND_WORK_KIND.webArchive,
      status: {
        in: [BACKGROUND_WORK_STATUS.pending, BACKGROUND_WORK_STATUS.running],
      },
      OR: [{ userId }, { userId: null }],
    },
    select: { createdAt: true },
  });
  if (!job) return [];
  return [
    {
      // Chaque tranche est un nouveau job : la sorte est le seul id stable.
      id: BACKGROUND_WORK_KIND.webArchive,
      name: BACKGROUND_WORK_KIND.webArchive,
      slug: null,
      kind: "webArchive",
      startedAt: job.createdAt,
      cancellable: true,
      standing: true,
      href: "/admin?tab=providers",
      shelf: null,
    },
  ];
}

export async function listBackgroundJobsForUser(
  userId: string,
): Promise<BackgroundJobRow[]> {
  await reconcileOrphanedMetadataRefreshesForUser(userId);

  const inMemoryIds = new Set(getInMemoryMetadataRefreshItemIds());
  const items = await prisma.item.findMany({
    where: activeBackgroundJobsWhere(userId),
    select: backgroundJobSelect,
    orderBy: [{ metadataRefreshStartedAt: "desc" }, { createdAt: "desc" }],
    take: 50,
  });

  const metadataJobs = items.map((item) =>
    toBackgroundJobRow(item, inMemoryIds),
  );
  const metadataIds = new Set(metadataJobs.map((job) => job.id));
  const priceJobs = (await listPriceRefreshJobsForUser(userId)).filter(
    (job) => !metadataIds.has(job.id),
  );
  const foilJobs = await listCatalogueExtractJobsForUser(userId);
  const catalogJobs = await listCatalogIndexJobsForUser(userId);

  // En tête : sous cinquante objets, la ligne serait introuvable.
  return [
    ...(await listWebArchiveJob(userId)),
    ...[...foilJobs, ...catalogJobs, ...metadataJobs, ...priceJobs].slice(
      0,
      50,
    ),
  ];
}

export async function cancelBackgroundJobForUser(
  userId: string,
  id: string,
): Promise<boolean> {
  if (id === BACKGROUND_WORK_KIND.webArchive) {
    return (await cancelBackgroundWorkJobsOfKind(id)) > 0;
  }
  const item = await prisma.item.findFirst({
    where: { id, userId },
    select: { id: true },
  });
  if (item) {
    await cancelAndClearItemMetadataRefresh(item.id);
    return true;
  }

  if (await cancelBackgroundWorkJobById(id, userId)) return true;
  // Catalog index syncs are often system-wide (null userId).
  return cancelBackgroundWorkJobById(id);
}

export async function cancelAllBackgroundJobsForUser(
  userId: string,
): Promise<number> {
  // Foil / catalogue Sync first — often `userId: null` (auto + admin Sync)
  // while still listed in the menu.
  const catalogueCancelled = await cancelOpenCatalogueJobsVisibleToUser(
    userId,
    catalogSyncKinds(),
  );
  // Remaining work rows stamped with this user (price / metadata queue…).
  // L'archivage dure des semaines et s'arrête à part, sur sa propre ligne.
  const workCancelled = await cancelBackgroundWorkJobsForUser(userId, [
    BACKGROUND_WORK_KIND.webArchive,
  ]);

  const inMemoryIds = getInMemoryMetadataRefreshItemIds();
  const items = await prisma.item.findMany({
    where: {
      userId,
      OR: [
        { metadataRefreshStartedAt: { not: null } },
        ...(inMemoryIds.length > 0 ? [{ id: { in: inMemoryIds } }] : []),
      ],
    },
    select: { id: true },
  });

  const itemIds = Array.from(
    new Set([...items.map((item) => item.id), ...inMemoryIds]),
  );

  for (const itemId of itemIds) {
    await cancelAndClearItemMetadataRefresh(itemId);
  }

  return catalogueCancelled + workCancelled + itemIds.length;
}
