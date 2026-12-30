import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "@/generated/prisma/client";
import { hasEnv, readEnv } from "@/lib/env";

import {
  BACKGROUND_WORK_KIND,
  CATALOG_WORKER_KINDS,
  claimNextBackgroundWorkJob,
  INTERACTIVE_WORKER_KINDS,
} from "./workQueue";

/**
 * Ordre de prise de la file, figé sur un vrai Postgres.
 *
 * La requête de prise nomme sa table sans schéma : une table TEMPORAIRE du
 * même nom, propre à la connexion du test, passe devant la vraie. Le test
 * exécute donc le vrai SQL sans lire ni écrire une ligne de la file vivante,
 * et un worker en marche ne voit jamais ces jobs.
 *
 * `expectedClaim` redit la règle en TypeScript, sans partager de code avec la
 * requête : c'est la référence à laquelle toute réécriture doit rester égale.
 */

const h = vi.hoisted(() => ({
  prisma: {
    $queryRaw: undefined as unknown,
    setting: { findUnique: async (): Promise<unknown> => null },
  },
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: h.prisma }));

const K = BACKGROUND_WORK_KIND;
const UNKNOWN_KIND = "sorteInconnue";
/**
 * Valeurs encore stockables d'anciennes Sync par corpus (alias déclarés par
 * les providers, `legacyCatalogKinds.ts`). La file ne les connaît pas : elles
 * passent au rang d'une `catalogProviderSync`.
 */
const LEGACY_KIND = "icollectCatalogSync";
const OTHER_LEGACY_KINDS = ["nointroIndexSync", "launchboxIndexSync"] as const;

type Job = {
  id: string;
  kind: string;
  status: "pending" | "running";
  /** Rang d'ancienneté : 0 est le plus ancien. */
  age: number;
  /** Pas encore prenable (reprise ou report). */
  future?: boolean;
};

let pool: Pool;
let client: PrismaClient;

async function seed(jobs: readonly Job[]): Promise<void> {
  await pool.query(`TRUNCATE pg_temp."BackgroundWorkJob"`);
  if (jobs.length === 0) return;
  await pool.query(
    `INSERT INTO pg_temp."BackgroundWorkJob"
       ("id", "kind", "status", "payload", "updatedAt", "createdAt", "runAfter")
     SELECT job.id, job.kind, job.status, '{}', NOW(),
       TIMESTAMP '2026-01-01' + job.age * INTERVAL '1 second',
       NOW() + CASE WHEN job.future THEN INTERVAL '1 hour' ELSE INTERVAL '-1 hour' END
     FROM jsonb_to_recordset($1::jsonb)
       AS job(id text, kind text, status text, age int, future boolean)`,
    [JSON.stringify(jobs.map((job) => ({ future: false, ...job })))],
  );
}

function expectedClaim(
  jobs: readonly Job[],
  kinds: readonly string[] | null,
): string | null {
  const ready = jobs.filter((job) => job.status === "pending" && !job.future);
  const running = (kind: string) =>
    jobs.filter((job) => job.status === "running" && job.kind === kind).length;
  const metadataWaits = ready.some((job) => job.kind === K.metadataRefresh);
  const priceSlotFree = running(K.priceRefresh) === 0;

  const allowed = ready.filter((job) => {
    if (kinds && !kinds.includes(job.kind)) return false;
    if (job.kind === K.priceRefresh) return !metadataWaits || priceSlotFree;
    if (job.kind === K.catalogueExtract || job.kind === K.catalogProviderSync) {
      return running(job.kind) === 0;
    }
    return true;
  });
  const rank = (kind: string) => {
    if (kind === K.priceRefresh && priceSlotFree) return -1;
    if (kind === K.metadataRefresh) return 0;
    if (kind === K.catalogueExtract) return 3;
    return 1;
  };
  allowed.sort((a, b) => rank(a.kind) - rank(b.kind) || a.age - b.age);
  return allowed[0]?.id ?? null;
}

/** Prend jusqu'à ce que plus rien ne soit prenable, en comparant à chaque fois. */
async function expectDrainMatches(
  initial: readonly Job[],
  kinds: readonly string[] | null,
): Promise<string[]> {
  const jobs = initial.map((job) => ({ ...job }));
  await seed(jobs);
  const taken: string[] = [];
  for (;;) {
    const expected = expectedClaim(jobs, kinds);
    const claimed = await claimNextBackgroundWorkJob("test", kinds);
    if ((claimed?.id ?? null) !== expected) {
      expect.fail(
        `attendu ${expected}, pris ${claimed?.id ?? null}\n` +
          `pool ${kinds?.join(",") ?? "toutes"}, déjà pris [${taken.join(", ")}]\n` +
          JSON.stringify(initial),
      );
    }
    if (!claimed) return taken;
    taken.push(claimed.id);
    const job = jobs.find((candidate) => candidate.id === claimed.id);
    if (job) job.status = "running";
  }
}

function combinations<T>(choices: readonly (readonly T[])[]): T[][] {
  return choices.reduce<T[][]>(
    (acc, options) =>
      acc.flatMap((head) => options.map((option) => [...head, option])),
    [[]],
  );
}

const POOLS = [
  ["toutes les sortes", null],
  // Comme `withLegacyCatalogKinds` : qui prend les Sync prend leurs alias.
  ["interactif", [...INTERACTIVE_WORKER_KINDS, LEGACY_KIND]],
  ["catalogue", [...CATALOG_WORKER_KINDS, LEGACY_KIND]],
] as const;

describe.skipIf(!hasEnv("DATABASE_URL"))("ordre de prise de la file", () => {
  beforeAll(async () => {
    // Une seule connexion, jamais fermée en route : la table temporaire y vit.
    pool = new Pool({
      connectionString: readEnv("DATABASE_URL"),
      max: 1,
      idleTimeoutMillis: 0,
    });
    await pool.query(
      `CREATE TEMPORARY TABLE "BackgroundWorkJob"
         (LIKE public."BackgroundWorkJob" INCLUDING DEFAULTS INCLUDING INDEXES)`,
    );
    client = new PrismaClient({ adapter: new PrismaPg(pool) });
    h.prisma.$queryRaw = client.$queryRaw.bind(client);
  });

  afterAll(async () => {
    await client?.$disconnect();
    await pool?.end();
  });

  it("vise bien la table temporaire", async () => {
    const { rows } = await pool.query(
      `SELECT '"BackgroundWorkJob"'::regclass::oid = 'pg_temp."BackgroundWorkJob"'::regclass::oid AS temporaire`,
    );
    expect(rows[0].temporaire).toBe(true);
  });

  /*
    Cinq sortes, chacune absente ou en attente (les métadonnées aussi « en
    attente mais pas encore dues »), croisées avec ce qui tourne déjà parmi
    les trois sortes que la requête compte ou surveille. Vider la file rejoue
    en plus tous les états « en cours » intermédiaires.
  */
  it.each(POOLS)(
    "toutes les combinaisons en attente / en cours — %s",
    { timeout: 120_000 },
    async (_label, kinds) => {
      const pendingChoices = [
        ["absent", "due", "future"],
        ...Array.from({ length: 4 }, () => ["absent", "due"]),
      ];
      const pendingKinds = [
        K.metadataRefresh,
        K.priceRefresh,
        LEGACY_KIND,
        K.catalogueExtract,
        K.catalogProviderSync,
      ];
      const runningKinds = [
        K.metadataRefresh,
        K.priceRefresh,
        K.catalogueExtract,
      ];
      const scenarios = combinations([
        ...pendingChoices,
        ...runningKinds.map(() => ["absent", "running"]),
      ]);
      expect(scenarios).toHaveLength(384);

      for (const [index, states] of scenarios.entries()) {
        const jobs: Job[] = [];
        pendingKinds.forEach((kind, slot) => {
          const state = states[slot];
          if (state === "absent") return;
          // Deux jobs par sorte, et l'ancienneté des sortes s'inverse une fois
          // sur deux : le rang décide, pas l'ordre d'insertion.
          const order = index % 2 ? pendingKinds.length - slot : slot;
          for (const copy of [1, 0]) {
            jobs.push({
              id: `${kind}-${copy}`,
              kind,
              status: "pending",
              age: order + copy * 10,
              future: state === "future",
            });
          }
        });
        runningKinds.forEach((kind, slot) => {
          if (states[pendingKinds.length + slot] === "running") {
            jobs.push({
              id: `${kind}-tourne`,
              kind,
              status: "running",
              age: 0,
            });
          }
        });
        await expectDrainMatches(jobs, kinds);
      }
    },
  );

  it("départage par ancienneté les sortes sans règle propre, même inconnues", async () => {
    const plain = [
      OTHER_LEGACY_KINDS[0],
      UNKNOWN_KIND,
      K.apkStoreFetch,
      OTHER_LEGACY_KINDS[1],
      K.catalogProviderSync,
    ];
    const jobs = plain.map((kind, age): Job => ({
      id: kind,
      kind,
      status: "pending",
      age,
    }));
    expect(await expectDrainMatches(jobs, null)).toEqual(plain);
  });

  it("compte les prix en cours : un seul passe devant des métadonnées", async () => {
    const jobs: Job[] = [
      { id: "m0", kind: K.metadataRefresh, status: "pending", age: 0 },
      { id: "m1", kind: K.metadataRefresh, status: "pending", age: 1 },
      { id: "p0", kind: K.priceRefresh, status: "pending", age: 2 },
      { id: "p1", kind: K.priceRefresh, status: "pending", age: 3 },
      { id: "s0", kind: K.catalogProviderSync, status: "pending", age: 4 },
    ];
    expect(await expectDrainMatches(jobs, null)).toEqual([
      "p0",
      "m0",
      "m1",
      "p1",
      "s0",
    ]);
  });

  it("l'archivage passe après tout le reste, une tranche à la fois", async () => {
    await seed([
      { id: "a0", kind: K.webArchive, status: "pending", age: 0 },
      { id: "a1", kind: K.webArchive, status: "pending", age: 1 },
      { id: "x", kind: K.catalogueExtract, status: "pending", age: 2 },
      { id: "s", kind: K.catalogProviderSync, status: "pending", age: 3 },
    ]);
    const taken: (string | undefined)[] = [];
    for (let i = 0; i < 4; i += 1) {
      taken.push((await claimNextBackgroundWorkJob("test"))?.id);
    }
    expect(taken).toEqual(["s", "x", "a0", undefined]);
  });

  it("une métadonnée en attente bloque même hors du pool qui prend", async () => {
    const jobs: Job[] = [
      { id: "m", kind: K.metadataRefresh, status: "pending", age: 1 },
      { id: "p", kind: K.priceRefresh, status: "pending", age: 0 },
      { id: "p-tourne", kind: K.priceRefresh, status: "running", age: 0 },
    ];
    expect(await expectDrainMatches(jobs, [K.priceRefresh])).toEqual([]);
  });

  it("une sorte en pause n'est pas prise, mais bloque toujours les autres", async () => {
    const setting = vi
      .spyOn(h.prisma.setting, "findUnique")
      .mockResolvedValue({ value: JSON.stringify([K.metadataRefresh]) });
    try {
      await seed([
        { id: "m", kind: K.metadataRefresh, status: "pending", age: 0 },
        { id: "p-tourne", kind: K.priceRefresh, status: "running", age: 0 },
        { id: "p", kind: K.priceRefresh, status: "pending", age: 1 },
        { id: "i", kind: LEGACY_KIND, status: "pending", age: 2 },
        { id: "s", kind: K.catalogProviderSync, status: "pending", age: 3 },
      ]);
      expect((await claimNextBackgroundWorkJob("test"))?.id).toBe("i");
      expect((await claimNextBackgroundWorkJob("test"))?.id).toBe("s");
      expect(await claimNextBackgroundWorkJob("test")).toBeNull();
    } finally {
      setting.mockRestore();
    }
  });

  it("marque le job pris : en cours, verrouillé, un essai de plus", async () => {
    await seed([
      { id: "m", kind: K.metadataRefresh, status: "pending", age: 0 },
    ]);
    expect(await claimNextBackgroundWorkJob("worker-a")).toMatchObject({
      id: "m",
      status: "running",
      attempts: 1,
      lockedBy: "worker-a",
      lockedAt: expect.any(Date),
    });
  });
});
