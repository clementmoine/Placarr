/**
 * Le journal de chaque requête SQL est opt-in (`PRISMA_LOG_QUERIES=1`) : en
 * dev, un poll d'étagère en écrit des dizaines et noie les logs utiles
 * (timeouts, résumés de sources) tout en chargeant le process Next.
 */
export function prismaLogLevels(
  env: Record<string, string | undefined>,
): Array<"query" | "error" | "warn"> {
  if (env.NODE_ENV !== "development") return ["error"];
  return env.PRISMA_LOG_QUERIES === "1"
    ? ["query", "error", "warn"]
    : ["error", "warn"];
}
