import { describe, expect, it } from "vitest";

import { prismaLogLevels } from "./prismaLog";

describe("prismaLogLevels", () => {
  it("ne journalise pas chaque requête SQL en dev sans demande explicite", () => {
    expect(prismaLogLevels({ NODE_ENV: "development" })).toEqual([
      "error",
      "warn",
    ]);
    expect(
      prismaLogLevels({ NODE_ENV: "development", PRISMA_LOG_QUERIES: "1" }),
    ).toEqual(["query", "error", "warn"]);
    expect(prismaLogLevels({ NODE_ENV: "production" })).toEqual(["error"]);
  });
});
