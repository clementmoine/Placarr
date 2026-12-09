import { EnvSource, readEnv, readEnvFlag } from "@/lib/env";
/**
 * Le journal de chaque requête SQL est opt-in (`PRISMA_LOG_QUERIES=1`) : en
 * dev, un poll d'étagère en écrit des dizaines et noie les logs utiles
 * (timeouts, résumés de sources) tout en chargeant le process Next.
 */
export function prismaLogLevels(
  env?: EnvSource,
): Array<"query" | "error" | "warn"> {
  if (readEnv("NODE_ENV", env) !== "development") return ["error"];
  return readEnvFlag("PRISMA_LOG_QUERIES", false, env)
    ? ["query", "error", "warn"]
    : ["error", "warn"];
}
