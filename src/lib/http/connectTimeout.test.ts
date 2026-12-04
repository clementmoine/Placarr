import { describe, expect, it } from "vitest";
import https from "node:https";

import {
  CONNECT_TIMEOUT_CODE,
  ConnectTimeoutHttpsAgent,
  isHostUnreachableError,
} from "./connectTimeout";

describe("isHostUnreachableError", () => {
  it("reconnaît un host qu'on n'a pas pu joindre", () => {
    for (const code of [
      "ENOTFOUND",
      "EAI_AGAIN",
      "ECONNREFUSED",
      "EHOSTUNREACH",
      "ENETUNREACH",
      "ETIMEDOUT",
      CONNECT_TIMEOUT_CODE,
    ]) {
      expect(isHostUnreachableError({ code }), code).toBe(true);
    }
  });

  it("ne confond pas un host lent ou une connexion coupée avec un host absent", () => {
    expect(isHostUnreachableError({ code: "ECONNRESET" })).toBe(false);
    expect(isHostUnreachableError({ code: "ECONNABORTED" })).toBe(false);
    expect(isHostUnreachableError({ code: "ERR_CANCELED" })).toBe(false);
    expect(
      isHostUnreachableError({ code: "ENOTFOUND", response: { status: 502 } }),
    ).toBe(false);
    expect(isHostUnreachableError(null)).toBe(false);
  });
});

describe("ConnectTimeoutHttpsAgent", () => {
  it("abandonne une connexion qui ne s'établit pas dans le délai", async () => {
    const agent = new ConnectTimeoutHttpsAgent(50);
    const started = Date.now();
    const error = await new Promise<NodeJS.ErrnoException>((resolve) => {
      const request = https.get(
        {
          host: "never.test",
          agent,
          // Résolution DNS qui ne répond jamais.
          lookup: () => undefined,
        },
        () => resolve(new Error("unexpected response")),
      );
      request.on("error", resolve);
    });
    agent.destroy();
    expect(error.code).toBe(CONNECT_TIMEOUT_CODE);
    expect(Date.now() - started).toBeLessThan(2_000);
  });
});
