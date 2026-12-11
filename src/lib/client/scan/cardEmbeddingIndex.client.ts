/**
 * On-device float16 embedding shards (IndexedDB) + NN shortlist.
 *
 * Packs served under `/assets/<pack>/card-embedding-index.f16` + `.json`.
 * Same topK / centroid logic as server `cardEmbeddingSearch`.
 *
 * Residency: packs stay in RAM as f16 shards (zero-copy native
 * `Float16Array` when available) under a device budget
 * (`RESIDENT_BUDGET_*`). Safari/iOS has no `deviceMemory` and is treated
 * as constrained — the full catalogue (~120 MB f16) plus ORT/OCR heaps
 * has Jetsam-killed WebContent at ~1–2 GB lifetime max on this phone.
 * LRU residents outside the current shortlist are dropped (still on IDB);
 * `prioritizePack` pulls them back. Packs a query scans are promoted to a
 * bounded LRU of hot f32 copies (`HOT_F32_BUDGET_*`), ~6× faster; matching
 * works on either. Nothing blocks the camera: promotion yields, downloads
 * are sequential, identify only reads `getResidentPack`.
 *
 * Freshness: an IndexedDB hit is served immediately, then revalidated once
 * per session with a conditional GET on the meta (`If-None-Match`). A 304
 * costs a few hundred bytes; a 200 means Sync published new vectors and the
 * shard is swapped in place.
 */
import { cosineToDistance } from "@/core/identify/embedMath";
import {
  shortlistPacksByCentroid,
  topKMilliDistances,
} from "@/core/identify/cardEmbeddingSearch";
import {
  expandEmbeddingEntry,
  type CardEmbeddingIndexEntry,
} from "@/core/identify/cardEmbeddingEntry";
import {
  parseCollectorNumberHint,
  printKeyMatchesCollectorHint,
  type CollectorNumberHint,
} from "@/core/identify/collectorNumberHint";
import { decodeFloat16MatrixChunked } from "@/lib/shared/float16";
import { CARD_EMBED_SHARD_FILES } from "@/lib/packAssetUrls";
import {
  clientEmbedDim,
  clientEmbedModelId,
} from "@/lib/client/scan/cardEmbed.client";

import { parseEmbeddingShardMeta } from "@/core/identify/embeddingShardMeta";
import {
  createClientEmbeddingShardLoader,
  type ClientEmbeddingShard,
  materializeClientEmbeddingShard,
} from "./embeddingShardLoader.client";

export type ClientEmbeddingMeta = {
  version: 1;
  packId: string;
  model: string;
  dim: number;
  builtAt: string;
  entries: CardEmbeddingIndexEntry[];
  /** Optional L2 centroid (f32 JSON) for shortlist without decoding full matrix. */
  centroid?: number[];
};

export type ClientLoadedPack = ClientEmbeddingShard<ClientEmbeddingMeta>;

/**
 * Hot f32 copies kept beside the f16 residents. On a desktop-class device
 * 128 MB holds the largest shard (Yu-Gi-Oh ≈ 112 MB f32) or several
 * mid-size packs; the least recently used hot pack is demoted back to its
 * f16 view when a newcomer needs room. A pack whose f32 copy alone exceeds
 * the budget is simply scanned as f16 — slower, never missing.
 */
export const HOT_F32_BUDGET_BYTES = 128 * 1024 * 1024;
/**
 * Phones: iOS Safari evicts a tab well under 1 GB (lower still for a
 * home-screen app). 48 MB keeps mid-size packs fast and leaves giants on f16.
 */
export const HOT_F32_BUDGET_CONSTRAINED_BYTES = 48 * 1024 * 1024;

/**
 * Total resident matrix bytes (f16 view + any hot f32 copy). Desktop can
 * hold the whole catalogue; phones cannot — see Jetsam WebContent
 * lifetimeMax ≈ 2 GB with unbounded residency.
 */
export const RESIDENT_BUDGET_BYTES = 256 * 1024 * 1024;
/**
 * ~80 MB: several mid packs + one large, leaves ORT/OCR/camera headroom on
 * Safari where `navigator.deviceMemory` is hidden.
 */
export const RESIDENT_BUDGET_CONSTRAINED_BYTES = 80 * 1024 * 1024;

/**
 * Chrome exposes `navigator.deviceMemory` (GiB, capped at 8). Browsers that
 * keep it private (Safari, Firefox) are treated as constrained — that is
 * where every iPhone lands.
 */
export function isMemoryConstrainedDevice(
  deviceMemoryGiB: number | undefined,
): boolean {
  return !(deviceMemoryGiB !== undefined && deviceMemoryGiB >= 8);
}

export function hotBudgetForDevice(
  deviceMemoryGiB: number | undefined,
): number {
  return isMemoryConstrainedDevice(deviceMemoryGiB)
    ? HOT_F32_BUDGET_CONSTRAINED_BYTES
    : HOT_F32_BUDGET_BYTES;
}

export function residentBudgetForDevice(
  deviceMemoryGiB: number | undefined,
): number {
  return isMemoryConstrainedDevice(deviceMemoryGiB)
    ? RESIDENT_BUDGET_CONSTRAINED_BYTES
    : RESIDENT_BUDGET_BYTES;
}

/**
 * Un index ne s'ouvre sur l'appareil que s'il tient dans la moitié de son
 * budget résident. Sur un téléphone, charger un index plus gros le met en
 * mémoire en entier (plus sa copie IndexedDB et sa description) avant toute
 * éviction : Magic (129 Mo) tuait l'onglet iOS, relevé du 11 décembre. Ces
 * cartes-là passent par le serveur, comme un index pas encore prêt. Une
 * taille inconnue (0) ne bloque rien.
 */
export function shardFitsDevice(
  bytesF16: number,
  deviceMemoryGiB: number | undefined,
): boolean {
  if (!(bytesF16 > 0)) return true;
  if (!isMemoryConstrainedDevice(deviceMemoryGiB)) return true;
  return bytesF16 <= residentBudgetForDevice(deviceMemoryGiB) / 2;
}

/** `shardFitsDevice` pour l'appareil courant. */
export function shardFitsThisDevice(bytesF16: number): boolean {
  return shardFitsDevice(bytesF16, deviceMemoryGiB());
}

function deviceMemoryGiB(): number | undefined {
  return typeof navigator === "undefined"
    ? undefined
    : (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
}

function deviceHotBudget(): number {
  return hotBudgetForDevice(deviceMemoryGiB());
}

function deviceResidentBudget(): number {
  return residentBudgetForDevice(deviceMemoryGiB());
}

let hotBudget = deviceHotBudget();
let residentBudget = deviceResidentBudget();

type Resident = {
  pack: ClientLoadedPack;
  /** f16 view for demotion; null → no Float16Array, f32 only, never demoted. */
  half: Float16Array | null;
  /** Bytes of the hot f32 copy (0 while reading f16). */
  hotBytes: number;
  lastUsed: number;
};
const memory = new Map<string, Resident>();
let clock = 0;
/** Packs the latest query shortlisted — safe from resident eviction + hot demotion. */
let promoteProtect: ReadonlySet<string> = new Set();

/** Bytes this resident holds in JS heaps (f16 + optional hot f32). */
function residentCost(r: Resident): number {
  const halfBytes = r.half?.byteLength ?? 0;
  if (halfBytes > 0) return halfBytes + r.hotBytes;
  return r.pack.matrix.byteLength;
}

function residentBytesUsed(): number {
  let used = 0;
  for (const r of memory.values()) used += residentCost(r);
  return used;
}

/**
 * Drop LRU residents until under budget. Never evict `protect` (current
 * shortlist) or `keep` (pack just admitted). IDB still has the shard.
 */
function evictResidentsUntilFit(
  protect: ReadonlySet<string>,
  keep: string,
): void {
  while (residentBytesUsed() > residentBudget && memory.size > 1) {
    let victimId: string | null = null;
    let victim: Resident | null = null;
    for (const [id, cand] of memory) {
      if (id === keep || protect.has(id)) continue;
      if (!victim || cand.lastUsed < victim.lastUsed) {
        victimId = id;
        victim = cand;
      }
    }
    if (!victimId) break;
    memory.delete(victimId);
  }
}

function admit(pack: ClientLoadedPack, half: Float16Array | null): void {
  const id = pack.meta.packId;
  memory.set(id, {
    pack,
    half,
    hotBytes: half ? 0 : pack.matrix.byteLength,
    lastUsed: ++clock,
  });
  evictResidentsUntilFit(promoteProtect, id);
}

/** Resident pack (sync) — the only read path identify is allowed to use. */
export function getResidentPack(packId: string): ClientLoadedPack | null {
  const r = memory.get(packId);
  if (!r) return null;
  r.lastUsed = ++clock;
  return r.pack;
}

export function residentPackIds(): string[] {
  return [...memory.keys()];
}

/** True when the pack is being matched from its f32 copy. */
export function isPackHot(packId: string): boolean {
  const r = memory.get(packId);
  return Boolean(r && r.hotBytes > 0);
}

function hotBytesUsed(): number {
  let used = 0;
  for (const r of memory.values()) used += r.hotBytes;
  return used;
}

function demote(r: Resident): void {
  if (!r.half) return;
  r.pack.matrix = r.half;
  r.hotBytes = 0;
}

/**
 * Decode one resident pack to f32 (yielding) so its next scan is fast.
 * Room is made by demoting least recently used hot packs that are not in
 * `protect` (the current query's shortlist); if the pack still does not
 * fit, it simply stays f16 — never thrash siblings of the same query.
 * Callers serialise through {@link promotePacksHot}; direct calls are for
 * tests and are awaited.
 */
export async function promotePackHot(
  packId: string,
  protect: ReadonlySet<string> = new Set(),
): Promise<void> {
  const r = memory.get(packId);
  if (!r || !r.half || r.hotBytes > 0) return;
  const bytes = r.half.length * 4;
  if (bytes > hotBudget) return;
  while (hotBytesUsed() + bytes > hotBudget) {
    let victim: Resident | null = null;
    for (const [id, cand] of memory) {
      if (cand.hotBytes > 0 && cand.half && cand !== r && !protect.has(id)) {
        if (!victim || cand.lastUsed < victim.lastUsed) victim = cand;
      }
    }
    if (!victim) return;
    demote(victim);
  }
  try {
    const f32 = await decodeFloat16MatrixChunked(r.half, r.half.length);
    // The pack may have been swapped (revalidation) while decoding.
    if (memory.get(packId) !== r) return;
    r.pack.matrix = f32;
    r.hotBytes = bytes;
  } catch {
    /* stay on f16 */
  }
}

/** Packs the latest query wants hot, nearest centroid first. */
let promoteWanted: string[] = [];
let promotePumping = false;

async function pumpPromotions(): Promise<void> {
  if (promotePumping) return;
  promotePumping = true;
  try {
    // One decode in flight at a time: a parallel burst of 25 promotions
    // allocated ~140 MB at once and got the tab killed on iOS.
    while (promoteWanted.length) {
      const next = promoteWanted.shift()!;
      await promotePackHot(next, promoteProtect);
    }
  } finally {
    promotePumping = false;
  }
}

/**
 * Fire-and-forget: make the packs a query just scanned hot, in the order
 * given (nearest first), sequentially, within budget. A newer query
 * replaces the pending list — the latest card is what matters.
 */
export function promotePacksHot(packIds: readonly string[]): void {
  promoteProtect = new Set(packIds);
  promoteWanted = packIds.filter((id) => memory.has(id) && !isPackHot(id));
  void pumpPromotions();
}

export { shardRevalidationDecision } from "./embeddingShardLoader.client";

const shards = createClientEmbeddingShardLoader<ClientEmbeddingMeta>({
  dbName: "placarr-embed-shards",
  files: CARD_EMBED_SHARD_FILES,
  parseMeta: (raw, packId) =>
    parseEmbeddingShardMeta(
      raw,
      {
        packId,
        model: clientEmbedModelId(),
        dim: clientEmbedDim(),
      },
      expandEmbeddingEntry,
    ),
  getResident: getResidentPack,
  admit,
  // Phones warm until the resident budget fills. A query can still prioritize a pack.
  mayPrefetch: () =>
    !isMemoryConstrainedDevice(deviceMemoryGiB()) ||
    residentBytesUsed() < residentBudget,
});

export const ensurePackResident = shards.ensure;
/** @deprecated alias kept for callers that still think in "load". */
export const loadClientEmbeddingPack = ensurePackResident;
export const prefetchClientEmbeddingPacks = shards.prefetch;
export const prioritizePack = shards.prioritize;

export type ClientEmbedHit = {
  printKey: string;
  lang: string;
  distance: number;
  artRel: string;
  packId: string;
  method: "embed";
};

function hitsFromPack(
  query: Float32Array,
  pack: ClientLoadedPack,
  limit: number,
  maxDistance: number,
): ClientEmbedHit[] {
  const rows = pack.meta.entries.length;
  const top = topKMilliDistances(query, pack.matrix, rows, {
    limit,
    maxDistance,
    dim: pack.meta.dim || clientEmbedDim(),
  });
  const out: ClientEmbedHit[] = [];
  for (const h of top) {
    const entry = pack.meta.entries.find((e) => e.row === h.row);
    if (!entry) continue;
    out.push({
      printKey: entry.printKey,
      lang: entry.lang,
      distance: h.distance,
      artRel: entry.artRel,
      packId: pack.meta.packId,
      method: "embed",
    });
  }
  return out;
}

/**
 * NN across loaded packs (centroid shortlist when ≥2 packs).
 */
export function matchClientEmbeddings(
  query: Float32Array,
  packs: readonly ClientLoadedPack[],
  opts?: {
    limit?: number;
    maxDistance?: number;
    ocrText?: string | null;
  },
): ClientEmbedHit[] {
  const limit = opts?.limit ?? 5;
  const maxDistance = opts?.maxDistance ?? 320;
  if (!packs.length) return [];

  let active = [...packs];
  if (packs.length > 1) {
    const centroids = packs.map((p) => ({
      packId: p.meta.packId,
      centroid: p.centroid,
    }));
    const short = shortlistPacksByCentroid(query, centroids, {
      minPacks: Math.min(4, packs.length),
      margin: 200,
    });
    if (short.length) {
      const allow = new Set(short.map((s) => s.packId));
      active = packs.filter((p) => allow.has(p.meta.packId));
    }
  }

  let hits: ClientEmbedHit[] = [];
  for (const pack of active) {
    hits.push(...hitsFromPack(query, pack, limit * 2, maxDistance));
  }
  hits.sort((a, b) => a.distance - b.distance);
  hits = dedupePrintKey(hits).slice(0, limit);

  const hint = opts?.ocrText ? parseCollectorNumberHint(opts.ocrText) : null;
  if (hint && (!hits.length || shouldBreakGlass(hits, hint))) {
    const ocrHits = matchByCollectorHint(query, packs, hint, {
      limit,
      maxDistance,
    });
    if (ocrHits.length) {
      hits = dedupePrintKey([...ocrHits, ...hits]).slice(0, limit);
    }
  }
  return hits;
}

function shouldBreakGlass(
  hits: ClientEmbedHit[],
  hint: CollectorNumberHint,
): boolean {
  if (!hits.length) return true;
  const top = hits[0]!;
  return !printKeyMatchesCollectorHint(top.printKey, hint, undefined, {
    requireSet: Boolean(hint.set),
  });
}

function matchByCollectorHint(
  query: Float32Array,
  packs: readonly ClientLoadedPack[],
  hint: CollectorNumberHint,
  opts: { limit: number; maxDistance: number },
): ClientEmbedHit[] {
  const requireSet = Boolean(hint.set);
  const scored: ClientEmbedHit[] = [];
  for (const pack of packs) {
    const dim = pack.meta.dim || clientEmbedDim();
    for (const entry of pack.meta.entries) {
      if (
        !printKeyMatchesCollectorHint(entry.printKey, hint, entry.card, {
          requireSet,
        })
      ) {
        continue;
      }
      const start = entry.row * pack.meta.dim;
      let dot = 0;
      for (let d = 0; d < dim; d++) {
        dot += query[d]! * pack.matrix[start + d]!;
      }
      const distance = cosineToDistance(dot);
      if (distance > opts.maxDistance) continue;
      scored.push({
        printKey: entry.printKey,
        lang: entry.lang,
        distance,
        artRel: entry.artRel,
        packId: pack.meta.packId,
        method: "embed",
      });
    }
  }
  scored.sort((a, b) => a.distance - b.distance);
  return dedupePrintKey(scored).slice(0, opts.limit);
}

function dedupePrintKey(hits: ClientEmbedHit[]): ClientEmbedHit[] {
  const seen = new Set<string>();
  const out: ClientEmbedHit[] = [];
  for (const h of hits) {
    if (seen.has(h.printKey)) continue;
    seen.add(h.printKey);
    out.push(h);
  }
  return out;
}

/** Clear memory cache (tests). */
export function resetClientEmbeddingMemory(): void {
  memory.clear();
  shards.reset();
  promoteWanted = [];
  promoteProtect = new Set();
  hotBudget = deviceHotBudget();
  residentBudget = deviceResidentBudget();
}

/** Tests: shrink the hot budget so eviction is exercised with tiny shards. */
export function setHotF32BudgetForTests(bytes: number): void {
  hotBudget = bytes;
}

/** Tests: shrink total residency so f16 eviction is exercised. */
export function setResidentBudgetForTests(bytes: number): void {
  residentBudget = bytes;
}

/** Tests / diagnostics: bytes of resident matrices currently held. */
export function residentBytesUsedForTests(): number {
  return residentBytesUsed();
}

/** Diagnostic (boîte noire du scan) : index résidents et leur poids. */
export function residentMemorySummary(): { packs: number; mb: number } {
  return {
    packs: memory.size,
    mb: Math.round((residentBytesUsed() / (1024 * 1024)) * 10) / 10,
  };
}

/** Tests: make a raw f16 shard resident exactly like a loaded one. */
export async function admitShardForTests(
  meta: ClientEmbeddingMeta,
  f16: ArrayBuffer,
): Promise<ClientLoadedPack> {
  const { pack, half } = await materializeClientEmbeddingShard(meta, f16);
  admit(pack, half);
  return pack;
}
