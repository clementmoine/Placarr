import {
  computePackCentroid,
  type EmbeddingMatrix,
} from "@/core/identify/cardEmbeddingSearch";
import type { EmbeddingShardMeta } from "@/core/identify/embeddingShardMeta";
import { createIdbStore } from "@/lib/client/idbStore";
import { assetsPackFileUrl } from "@/lib/packAssetUrls";
import { decodeFloat16MatrixChunked, float16View } from "@/lib/shared/float16";

type ShardMeta = EmbeddingShardMeta<unknown>;

export type ClientEmbeddingShard<Meta extends ShardMeta> = {
  meta: Meta;
  matrix: EmbeddingMatrix;
  centroid: Float32Array;
};

type ShardRecord = {
  packId: string;
  model: string;
  dim: number;
  builtAt: string;
  metaJson: string;
  matrixF16: ArrayBuffer;
  etag?: string;
};

export async function materializeClientEmbeddingShard<Meta extends ShardMeta>(
  meta: Meta,
  bytes: ArrayBuffer,
) {
  const values = meta.entries.length * meta.dim;
  if (bytes.byteLength !== values * Uint16Array.BYTES_PER_ELEMENT) {
    throw new Error("Embedding shard size does not match metadata");
  }
  const half = float16View(bytes, values);
  const matrix = half ?? (await decodeFloat16MatrixChunked(bytes, values));
  const centroid =
    meta.centroid?.length === meta.dim
      ? Float32Array.from(meta.centroid)
      : computePackCentroid(matrix, meta.entries.length, meta.dim);
  return { pack: { meta, matrix, centroid }, half };
}

export function shardRevalidationDecision(input: {
  status: number;
  storedEtag?: string;
  storedBuiltAt: string;
  serverBuiltAt?: string;
}): "keep" | "refresh" {
  if (input.status < 200 || input.status >= 300) return "keep";
  if (input.storedEtag) return "refresh";
  return input.serverBuiltAt && input.serverBuiltAt !== input.storedBuiltAt
    ? "refresh"
    : "keep";
}

export function createClientEmbeddingShardLoader<Meta extends ShardMeta>({
  dbName,
  files,
  parseMeta,
  getResident,
  admit,
  mayPrefetch,
}: {
  dbName: string;
  files: { meta: string; f16: string };
  parseMeta: (raw: unknown, packId: string) => Meta | null;
  getResident: (packId: string) => ClientEmbeddingShard<Meta> | null;
  admit: (pack: ClientEmbeddingShard<Meta>, half: Float16Array | null) => void;
  mayPrefetch?: () => boolean;
}) {
  type Pack = ClientEmbeddingShard<Meta>;
  const store = createIdbStore<ShardRecord>({
    dbName,
    storeName: "packs",
    version: 1,
    keyPath: "packId",
    failSilently: true,
  });
  const pending = new Map<string, Promise<Pack | null>>();
  const revalidated = new Set<string>();
  const queue = new Set<string>();
  let drain: Promise<void> | null = null;
  let generation = 0;

  async function fetchMeta(packId: string, etag?: string) {
    return fetch(assetsPackFileUrl(packId, files.meta), {
      cache: "no-cache",
      priority: "low",
      ...(etag ? { headers: { "If-None-Match": etag } } : {}),
    });
  }

  async function fetchShard(
    packId: string,
    response: Response,
    run: number,
    stored?: ShardRecord,
  ) {
    if (!response.ok) return null;
    const meta = parseMeta(await response.json(), packId);
    if (!meta?.entries.length || run !== generation) return null;
    if (
      stored &&
      shardRevalidationDecision({
        status: response.status,
        storedEtag: stored.etag,
        storedBuiltAt: stored.builtAt,
        serverBuiltAt: meta.builtAt,
      }) === "keep"
    )
      return null;
    const bin = await fetch(assetsPackFileUrl(packId, files.f16), {
      cache: "no-cache",
      priority: "low",
    });
    if (!bin.ok) return null;
    const matrixF16 = await bin.arrayBuffer();
    const materialized = await materializeClientEmbeddingShard(meta, matrixF16);
    if (run !== generation) return null;
    const etag = response.headers.get("etag") ?? undefined;
    void store.put({
      packId,
      model: meta.model,
      dim: meta.dim,
      builtAt: meta.builtAt,
      metaJson: JSON.stringify(meta),
      matrixF16,
      ...(etag ? { etag } : {}),
    });
    return materialized;
  }

  async function loadCached(packId: string) {
    try {
      const record = await store.get(packId);
      if (!record) return null;
      const meta = parseMeta(JSON.parse(record.metaJson), packId);
      if (
        !meta?.entries.length ||
        meta.model !== record.model ||
        meta.dim !== record.dim
      )
        return null;
      return {
        ...(await materializeClientEmbeddingShard(meta, record.matrixF16)),
        record,
      };
    } catch {
      return null;
    }
  }

  async function revalidate(
    packId: string,
    record: ShardRecord,
    resident: Pack,
    run: number,
  ) {
    if (revalidated.has(packId)) return;
    revalidated.add(packId);
    try {
      const next = await fetchShard(
        packId,
        await fetchMeta(packId, record.etag),
        run,
        record,
      );
      if (next && run === generation && getResident(packId) === resident) {
        admit(next.pack, next.half);
      }
    } catch {
      // The already validated cached copy is still usable offline.
    }
  }

  function ensure(packId: string): Promise<Pack | null> {
    const resident = getResident(packId);
    if (resident) return Promise.resolve(resident);
    const inflight = pending.get(packId);
    if (inflight) return inflight;
    const run = generation;
    const job = (async () => {
      try {
        const cached = await loadCached(packId);
        if (run !== generation) return null;
        if (cached) {
          admit(cached.pack, cached.half);
          void revalidate(packId, cached.record, cached.pack, run);
          return cached.pack;
        }
        const fetched = await fetchShard(packId, await fetchMeta(packId), run);
        if (!fetched || run !== generation) return null;
        admit(fetched.pack, fetched.half);
        revalidated.add(packId);
        return fetched.pack;
      } catch {
        return null;
      }
    })().finally(() => {
      if (pending.get(packId) === job) pending.delete(packId);
    });
    pending.set(packId, job);
    return job;
  }

  function prefetch(packIds: readonly string[]): Promise<void> {
    for (const packId of packIds) {
      if (!getResident(packId) && !pending.has(packId)) queue.add(packId);
    }
    drain ??= pump();
    return drain;
  }

  async function pump(): Promise<void> {
    await Promise.resolve();
    try {
      for (const packId of queue) {
        if (mayPrefetch?.() === false) {
          queue.clear();
          break;
        }
        queue.delete(packId);
        await ensure(packId);
      }
    } finally {
      drain = null;
    }
  }

  function prioritize(packId: string) {
    queue.delete(packId);
    void ensure(packId);
  }

  function reset() {
    generation += 1;
    pending.clear();
    revalidated.clear();
    queue.clear();
  }

  return { ensure, prefetch, prioritize, reset };
}
