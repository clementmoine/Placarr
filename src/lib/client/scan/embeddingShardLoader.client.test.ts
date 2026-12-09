import { afterEach, beforeEach, expect, it, vi } from "vitest";

const storage = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock("@/lib/client/idbStore", () => ({
  createIdbStore: ({ failSilently }: { failSilently?: boolean }) => ({
    get: (key: string) =>
      failSilently ? storage.get(key).catch(() => null) : storage.get(key),
    put: (record: unknown) =>
      failSilently
        ? storage.put(record).catch(() => undefined)
        : storage.put(record),
  }),
}));

import { clientEmbedDim, clientEmbedModelId } from "./cardEmbed.client";
import {
  ensurePackResident,
  resetClientEmbeddingMemory,
} from "./cardEmbeddingIndex.client";
import {
  ensureProductPackResident,
  getResidentProductPack,
  resetClientProductEmbeddingMemory,
} from "./productEmbeddingIndex.client";

const packId = "test-pack";
const model = clientEmbedModelId();
const dim = clientEmbedDim();
const baseline = {
  version: 1,
  packId,
  model,
  dim,
  builtAt: "old",
};
const card = {
  ...baseline,
  entries: [
    {
      printKey: "test:set-1",
      lang: "en",
      set: "set",
      card: "1",
      art: "front.webp",
      row: 0,
    },
  ],
};
const product = {
  ...baseline,
  cropMode: "full",
  entries: [
    {
      productKey: "test::box",
      slug: "box",
      lang: "en",
      art: "front.webp",
      row: 0,
    },
  ],
};
const matrix = () => new ArrayBuffer(dim * 2);

beforeEach(() => {
  storage.get.mockReset().mockResolvedValue(null);
  storage.put.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  resetClientEmbeddingMemory();
  resetClientProductEmbeddingMemory();
  vi.unstubAllGlobals();
});

it("loads from the network when IndexedDB fails, deduplicating requests", async () => {
  storage.get.mockRejectedValue(new Error("not available"));
  storage.put.mockRejectedValue(new Error("quota"));
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(card))
    .mockResolvedValueOnce(new Response(matrix()));
  vi.stubGlobal("fetch", fetch);

  const first = ensurePackResident(packId);
  expect(ensurePackResident(packId)).toBe(first);
  expect(await first).toMatchObject({
    meta: { packId, entries: [{ printKey: "test:set-1" }] },
  });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(storage.put).toHaveBeenCalledOnce();
});

it("recovers from an unreadable cached record and retries a truncated download", async () => {
  storage.get.mockResolvedValue({
    ...baseline,
    metaJson: "broken JSON",
    matrixF16: matrix(),
  });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(product))
    .mockResolvedValueOnce(new Response(new ArrayBuffer(dim)))
    .mockResolvedValueOnce(Response.json(product))
    .mockResolvedValueOnce(new Response(matrix()));
  vi.stubGlobal("fetch", fetch);

  expect(await ensureProductPackResident(packId)).toBeNull();
  expect(storage.put).not.toHaveBeenCalled();
  expect(await ensureProductPackResident(packId)).toMatchObject({
    meta: { packId },
  });
  expect(storage.put).toHaveBeenCalledOnce();
});

it("serves a cached sealed pack then revalidates it using its ETag", async () => {
  storage.get.mockResolvedValue({
    ...baseline,
    metaJson: JSON.stringify(product),
    matrixF16: matrix(),
    etag: '"old"',
  });
  const response = Promise.withResolvers<Response>();
  const fetch = vi
    .fn()
    .mockReturnValueOnce(response.promise)
    .mockResolvedValueOnce(new Response(matrix()));
  vi.stubGlobal("fetch", fetch);

  expect((await ensureProductPackResident(packId))?.meta.builtAt).toBe("old");
  expect(fetch).toHaveBeenCalledWith(
    expect.stringContaining("product-embedding-index.json"),
    expect.objectContaining({ headers: { "If-None-Match": '"old"' } }),
  );
  response.resolve(
    Response.json(
      { ...product, builtAt: "new" },
      { headers: { etag: '"new"' } },
    ),
  );
  await vi.waitFor(() =>
    expect(getResidentProductPack(packId)?.meta.builtAt).toBe("new"),
  );
  expect(storage.put).toHaveBeenCalledWith(
    expect.objectContaining({ builtAt: "new", etag: '"new"' }),
  );
});

it("skips the download when the server confirms the cached sealed pack", async () => {
  storage.get.mockResolvedValue({
    ...baseline,
    metaJson: JSON.stringify(product),
    matrixF16: matrix(),
    etag: '"old"',
  });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 304 }));
  vi.stubGlobal("fetch", fetch);

  expect((await ensureProductPackResident(packId))?.meta.builtAt).toBe("old");
  expect(fetch).toHaveBeenCalledOnce();
  expect(storage.put).not.toHaveBeenCalled();
});

it("cannot repopulate memory after resetting a pending load", async () => {
  const response = Promise.withResolvers<Response>();
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(product))
    .mockReturnValueOnce(response.promise);
  vi.stubGlobal("fetch", fetch);
  const old = ensureProductPackResident(packId);
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  resetClientProductEmbeddingMemory();
  response.resolve(new Response(matrix()));

  expect(await old).toBeNull();
  expect(getResidentProductPack(packId)).toBeNull();
  expect(storage.put).not.toHaveBeenCalled();
});
