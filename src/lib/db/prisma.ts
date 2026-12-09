import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { Pool } from "pg";
import { prismaLogLevels } from "@/lib/db/prismaLog";
import { isProductionRuntime, readEnv, readEnvNumber } from "@/lib/env";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  pgPool: Pool | undefined;
};

function createPgPool(): Pool {
  const connectionString = readEnv("DATABASE_URL");
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }

  // Cap per-process pool so Vitest workers / Next + worker don't exhaust
  // Postgres max_connections (100). Override with PRISMA_PG_POOL_MAX.
  const max = readEnvNumber("PRISMA_PG_POOL_MAX", 10);
  // Wait for a free client under parallel durable-evidence bursts (enrich
  // fans out dozens of provider reads). 5s was too tight →
  // "timeout exceeded when trying to connect" while Postgres was healthy.
  const connectionTimeoutMillis = readEnvNumber(
    "PRISMA_PG_CONNECT_TIMEOUT_MS",
    15_000,
  );

  return new Pool({
    connectionString,
    max,
    connectionTimeoutMillis,
    idleTimeoutMillis: 30_000,
  });
}

function createPrismaClient(): PrismaClient {
  const pool = globalForPrisma.pgPool ?? createPgPool();
  if (!isProductionRuntime()) {
    globalForPrisma.pgPool = pool;
  }

  const adapter = new PrismaPg(pool);
  return new PrismaClient({
    adapter,
    log: prismaLogLevels(),
  });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (!isProductionRuntime()) globalForPrisma.prisma = prisma;

/** Disconnect Prisma and drain the underlying `pg` pool (adapter does not). */
export async function disconnectPrisma(): Promise<void> {
  await prisma.$disconnect().catch(() => {});
  const pool = globalForPrisma.pgPool;
  if (pool) {
    await pool.end().catch(() => {});
    globalForPrisma.pgPool = undefined;
  }
  globalForPrisma.prisma = undefined;
}
