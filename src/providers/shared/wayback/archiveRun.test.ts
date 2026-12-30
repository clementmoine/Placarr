import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { createArchivePolicy, knownCopyOf } from "./archivePolicy";
import {
  ArchiveKeysError,
  msUntilNextSlice,
  runArchiveSlice,
} from "./archiveRun";
import {
  createArchiveStore,
  NOT_YET_READABLE,
  type ArchiveStore,
} from "./archiveStore";
import type { CaptureState, SaveOutcome, SavePageNow } from "./savePageNow";

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const IMAGE = "https://i.ebayimg.com/images/g/a/s-l1600.jpg";
const PAGE = "https://petit-site.example/cartes/12";

const targetOf = createArchivePolicy([{ first: ["ebayimg.com"] }]);

let clock = 0;
let store: ArchiveStore;

/** Archive.org simulé : `save` et `state` décident par adresse. */
function fakeClient(over: {
  save?: (url: string) => SaveOutcome;
  state?: (url: string) => CaptureState;
  freeSlots?: () => number | null;
}) {
  const submitted: { url: string; at: number }[] = [];
  const client: SavePageNow = {
    freeSlots: async () => (over.freeSlots ? over.freeSlots() : 3),
    async submit(url) {
      submitted.push({ url, at: clock });
      return over.save?.(url) ?? { status: "accepted", jobId: `job:${url}` };
    },
    async states(ids) {
      return new Map(
        ids.map((id) => {
          const url = id.slice(4);
          return [
            id,
            over.state?.(url) ?? {
              status: "saved",
              timestamp: "20261230120000",
              originalUrl: url,
            },
          ];
        }),
      );
    },
  };
  return { client, submitted };
}

function run(
  client: SavePageNow,
  over: Partial<Parameters<typeof runArchiveSlice>[0]> = {},
) {
  return runArchiveSlice({
    store,
    client,
    quota: { mark: vi.fn(), isBlocked: () => false },
    readCopy: async (_ts, url) =>
      url === PAGE ? Buffer.from("<html>carte</html>") : JPEG,
    now: () => clock,
    wait: async (ms) => {
      clock += ms;
    },
    ...over,
  });
}

const queue = (...urls: string[]) =>
  store.addTargets(urls.map((url) => targetOf(url)!));

beforeEach(() => {
  clock = 1_800_000_000_000;
  store = createArchiveStore(new DatabaseSync(":memory:"), () => clock);
});

describe("runArchiveSlice", () => {
  it("archive dans l'ordre, note la date et le lien après relecture", async () => {
    queue(PAGE, IMAGE);
    const { client, submitted } = fakeClient({});
    expect(await run(client)).toEqual({
      sent: 2,
      archived: 2,
      refused: 0,
      resumeInMs: null,
    });
    expect(submitted.map((s) => s.url)).toEqual([IMAGE, PAGE]);
    expect(submitted[1]!.at - submitted[0]!.at).toBeGreaterThanOrEqual(9_000);
    expect(store.find(IMAGE)).toMatchObject({
      status: "archived",
      timestamp: "20261230120000",
      copyUrl: `https://web.archive.org/web/20261230120000/${IMAGE}`,
      reason: null,
    });
  });

  it("attend une place libre au lieu de buter sur la limite du compte", async () => {
    queue(IMAGE);
    const start = clock;
    const { client, submitted } = fakeClient({
      freeSlots: () => (clock - start < 12_000 ? 0 : 1),
    });
    expect((await run(client)).archived).toBe(1);
    expect(submitted).toHaveLength(1);
    expect(submitted[0]!.at - start).toBeGreaterThanOrEqual(12_000);
  });

  it("envoie quand même si le compte ne dit pas ses places", async () => {
    queue(IMAGE);
    const { client } = fakeClient({ freeSlots: () => null });
    expect((await run(client)).archived).toBe(1);
  });

  it("ne note pas une copie que la relecture dément", async () => {
    queue(IMAGE);
    const { client } = fakeClient({});
    await run(client, { readCopy: async () => Buffer.from("<html>oups") });
    expect(store.find(IMAGE)).toMatchObject({
      status: "refused",
      reason: "la copie n'est pas une image",
      copyUrl: null,
    });
  });

  it("relit plus tard une copie pas encore servie", async () => {
    queue(IMAGE);
    const { client, submitted } = fakeClient({});
    const first = await run(client, {
      readCopy: async () => {
        throw new Error("404");
      },
    });
    expect(first.resumeInMs).toBeLessThanOrEqual(5 * 60_000);
    expect(first.resumeInMs).toBeGreaterThan(0);
    expect(store.find(IMAGE)!.status).toBe("saved");
    clock += first.resumeInMs!;
    expect((await run(client)).archived).toBe(1);
    expect(submitted).toHaveLength(1);
  });

  it("attend plusieurs jours une copie publiée en retard", async () => {
    queue(IMAGE);
    const { client, submitted } = fakeClient({});
    const start = clock;
    const readCopy = async () => {
      if (clock - start < 30 * 60 * 60_000) throw new Error("404");
      return JPEG;
    };
    for (let i = 0; i < 8; i += 1) {
      clock += (await run(client, { readCopy })).resumeInMs ?? 0;
    }
    expect(store.find(IMAGE)!.status).toBe("archived");
    expect(submitted).toHaveLength(1);
  });

  it("renonce à une copie qui ne paraît jamais", async () => {
    queue(IMAGE);
    const { client } = fakeClient({});
    const readCopy = async () => {
      throw new Error("404");
    };
    const start = clock;
    for (let i = 0; i < 8; i += 1) {
      clock += (await run(client, { readCopy })).resumeInMs ?? 0;
    }
    expect(clock - start).toBeGreaterThan(4 * 24 * 60 * 60_000);
    expect(store.find(IMAGE)).toMatchObject({
      status: "refused",
      reason: "copie jamais publiée par Archive.org",
    });
  });

  it("redemande le lendemain une copie refusée trop tôt", () => {
    const db = new DatabaseSync(":memory:");
    const before = createArchiveStore(db, () => clock);
    before.addTargets([targetOf(IMAGE)!, targetOf(PAGE)!]);
    before.markRefused(before.find(IMAGE)!, NOT_YET_READABLE);
    before.markRefused(before.find(PAGE)!, "error:not-found");
    const after = createArchiveStore(db, () => clock);
    expect(after.next()).toBeNull();
    clock += 24 * 60 * 60_000;
    expect(after.next()).toMatchObject({ url: IMAGE, attempts: 0 });
    expect(after.find(PAGE)!.status).toBe("refused");
  });

  it("garde le motif d'un refus définitif sans réessayer", async () => {
    queue(IMAGE);
    const { client, submitted } = fakeClient({
      state: () => ({ status: "failed", reason: "error:not-found" }),
    });
    expect((await run(client)).resumeInMs).toBeNull();
    expect(submitted).toHaveLength(1);
    expect(store.find(IMAGE)).toMatchObject({
      status: "refused",
      reason: "error:not-found",
    });
  });

  it("réessaie un échec passager, puis renonce au troisième", async () => {
    queue(IMAGE);
    const { client, submitted } = fakeClient({
      state: () => ({ status: "failed", reason: "error:gateway-timeout" }),
    });
    for (let i = 0; i < 3; i += 1) {
      const { resumeInMs } = await run(client);
      clock += resumeInMs ?? 0;
    }
    expect(submitted).toHaveLength(3);
    expect(store.find(IMAGE)!.status).toBe("refused");
  });

  it("refuse une annonce finie renvoyée vers l'accueil", async () => {
    const listing = "https://www.ebay.fr/itm/123456789012";
    queue(listing);
    const { client } = fakeClient({
      state: () => ({
        status: "saved",
        timestamp: "20261230120000",
        originalUrl: "https://www.ebay.fr/",
      }),
    });
    await run(client);
    expect(store.find(listing)!.status).toBe("refused");
  });

  it("s'arrête au quota et rend l'adresse à la file", async () => {
    queue(IMAGE, PAGE);
    const mark = vi.fn();
    const { client, submitted } = fakeClient({
      save: () => ({
        status: "paused",
        reason: "HTTP 429",
        retryAfterMs: 900_000,
      }),
    });
    const result = await run(client, {
      quota: { mark, isBlocked: () => false },
    });
    expect(submitted).toHaveLength(1);
    expect(mark).toHaveBeenCalledWith(900_000, "HTTP 429");
    expect(result.resumeInMs).toBe(900_000);
    expect(store.find(IMAGE)).toMatchObject({ status: "pending", attempts: 0 });
  });

  it("quota atteint pendant la capture : pause sans compter d'essai", async () => {
    queue(IMAGE);
    const { client } = fakeClient({
      state: () => ({
        status: "paused",
        reason: "error:max-daily-bandwidth",
        retryAfterMs: 21_600_000,
      }),
    });
    expect((await run(client)).resumeInMs).toBe(21_600_000);
    expect(store.find(IMAGE)).toMatchObject({ status: "pending", attempts: 0 });
  });

  it("n'envoie rien pendant une pause posée par un autre processus", async () => {
    queue(IMAGE);
    const { client, submitted } = fakeClient({});
    const result = await run(client, {
      quota: { mark: vi.fn(), isBlocked: () => true },
    });
    expect(submitted).toHaveLength(0);
    expect(result.resumeInMs).toBeGreaterThan(0);
  });

  it("arrête tout si les clés sont refusées", async () => {
    queue(IMAGE);
    const { client } = fakeClient({ save: () => ({ status: "unauthorized" }) });
    await expect(run(client)).rejects.toBeInstanceOf(ArchiveKeysError);
    expect(store.find(IMAGE)!.status).toBe("pending");
  });

  it("laisse un site qui refuse toujours le robot", async () => {
    const urls = Array.from(
      { length: 8 },
      (_, i) => `https://petit-site.example/${i}.jpg`,
    );
    queue(...urls);
    const { client, submitted } = fakeClient({
      state: () => ({ status: "failed", reason: "error:no-request" }),
    });
    const result = await run(client, { sliceMs: 600_000 });
    expect(submitted.length).toBeLessThan(urls.length);
    expect(result.resumeInMs).toBeNull();
  });

  it("reprend une tranche coupée sans renvoyer la capture en cours", async () => {
    queue(IMAGE);
    store.markSent(store.next()!, `job:${IMAGE}`);
    const { client, submitted } = fakeClient({});
    expect((await run(client)).archived).toBe(1);
    expect(submitted).toHaveLength(0);
  });

  it("n'envoie pas une adresse dont le catalogue cite déjà une copie", async () => {
    store.addKnownCopies([
      knownCopyOf(`https://web.archive.org/web/20200101000000/${IMAGE}`)!,
    ]);
    expect(queue(IMAGE)).toBe(0);
    const { client, submitted } = fakeClient({});
    await run(client);
    expect(submitted).toHaveLength(0);
  });
});

describe("msUntilNextSlice", () => {
  const HOUR = 60 * 60_000;
  const harvestedAt = 1_800_000_000_000;

  it("dort jusqu'à la relecture quotidienne quand tout est envoyé", () => {
    const now = harvestedAt + 5 * HOUR;
    expect(msUntilNextSlice(null, harvestedAt, now)).toBe(19 * HOUR);
  });

  it("n'attend pas un site en pause trente jours pour relire les catalogues", () => {
    expect(msUntilNextSlice(720 * HOUR, harvestedAt, harvestedAt)).toBe(
      24 * HOUR,
    );
  });

  it("garde le délai du travail en cours s'il est plus court", () => {
    expect(msUntilNextSlice(0, harvestedAt, harvestedAt)).toBe(0);
    expect(msUntilNextSlice(HOUR, harvestedAt, harvestedAt)).toBe(HOUR);
  });

  it("relit tout de suite une récolte absente ou échue", () => {
    expect(msUntilNextSlice(null, 0, harvestedAt)).toBe(0);
    expect(msUntilNextSlice(null, harvestedAt, harvestedAt + 24 * HOUR)).toBe(
      0,
    );
  });
});
