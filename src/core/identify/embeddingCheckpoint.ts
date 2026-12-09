import { runWithConcurrency } from "@/lib/async";

/**
 * Shared cadence for mid-build embedding shard flushes (card + product).
 * 1% of todo work, floored at 1000 — override in tests.
 */

const CHECKPOINT_PCT_DENOM = 100;
const CHECKPOINT_MIN = 1000;

export function embeddingCheckpointInterval(
  todoCount: number,
  override?: number,
): number {
  if (override != null && Number.isFinite(override) && override > 0) {
    return Math.max(1, Math.floor(override));
  }
  if (todoCount <= 0) return CHECKPOINT_MIN;
  return Math.max(CHECKPOINT_MIN, Math.ceil(todoCount / CHECKPOINT_PCT_DENOM));
}

export type EmbeddingCheckpointOptions = {
  onProgress?: (done: number, total: number) => void;
  onCheckpoint?: (vectorCount: number) => void;
  checkpointEvery?: number;
};

type VectorHit<Face> = { row: Face; vec: Float32Array };
const EMBED_CONCURRENCY = 3; // ONNX already uses several threads per inference.

export async function buildEmbeddingWithCheckpoints<
  Face,
  Entry,
  Meta extends { entries: Entry[] },
>(
  input: EmbeddingCheckpointOptions & {
    reuse: readonly VectorHit<Face>[];
    todo: readonly Face[];
    dimension: number;
    encode: (face: Face) => Promise<Float32Array | null>;
    entryFor: (face: Face, row: number) => Entry;
    persist: (entries: Entry[], vectors: Float32Array[]) => Meta;
    entriesEqual: (left: readonly Entry[], right: readonly Entry[]) => boolean;
    priorMeta?: Meta;
    emptyError: string;
  },
): Promise<Meta> {
  const { reuse, todo } = input;
  const total = reuse.length + todo.length;
  for (let done = 1; done <= reuse.length; done++) {
    input.onProgress?.(done, total);
  }

  const interval = embeddingCheckpointInterval(
    todo.length,
    input.checkpointEvery,
  );
  const completed: VectorHit<Face>[] = [];
  const stop = new AbortController();
  let attempted = 0;
  let firstError: unknown;
  let lastCheckpoint: Meta | undefined;

  const snapshot = (hits: readonly (VectorHit<Face> | null)[]) => {
    const entries: Entry[] = [];
    const vectors: Float32Array[] = [];
    for (const hit of [...reuse, ...hits]) {
      if (!hit) continue;
      entries.push(input.entryFor(hit.row, entries.length));
      vectors.push(hit.vec);
    }
    return { entries, vectors };
  };

  const encoded = await runWithConcurrency(
    todo,
    EMBED_CONCURRENCY,
    async (row) => {
      try {
        const vec = await input.encode(row);
        if (!vec || vec.length < input.dimension) return null;
        const hit = { row, vec: vec.slice(0, input.dimension) };
        completed.push(hit);
        return hit;
      } catch (error) {
        firstError ??= error;
        return null;
      } finally {
        if (!stop.signal.aborted) {
          attempted++;
          try {
            input.onProgress?.(reuse.length + attempted, total);
            if (
              attempted % interval === 0 &&
              completed.length > 0 &&
              lastCheckpoint?.entries.length !== reuse.length + completed.length
            ) {
              const { entries, vectors } = snapshot(completed);
              lastCheckpoint = input.persist(entries, vectors);
              input.onCheckpoint?.(entries.length);
            }
          } catch (error) {
            // Let in-flight encodes settle before returning a failed write to the caller.
            stop.abort(error);
          }
        }
      }
    },
    { signal: stop.signal },
  );

  stop.signal.throwIfAborted();
  const { entries, vectors } = snapshot(encoded);
  if (!entries.length) {
    if (firstError instanceof Error) throw firstError;
    throw new Error(firstError == null ? input.emptyError : String(firstError));
  }
  if (
    completed.length === 0 &&
    input.priorMeta &&
    input.entriesEqual(input.priorMeta.entries, entries)
  ) {
    return input.priorMeta;
  }
  if (lastCheckpoint && input.entriesEqual(lastCheckpoint.entries, entries)) {
    return lastCheckpoint;
  }
  return input.persist(entries, vectors);
}
