import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { hasEnv, readEnv } from "@/lib/env";

import { openPgListener } from "./pgListener";

describe.skipIf(!hasEnv("DATABASE_URL"))("openPgListener", () => {
  let sender: Client;
  beforeAll(async () => {
    sender = new Client({ connectionString: readEnv("DATABASE_URL") });
    await sender.connect();
  });
  afterAll(() => sender.end());

  function listen() {
    const channel = `test_${randomUUID()}`;
    const handlers = {
      onListening: vi.fn(),
      onNotification: vi.fn(),
      onClosed: vi.fn(),
    };
    return { channel, handlers, ...openPgListener(channel, handlers) };
  }
  const notify = (channel: string, payload: string) =>
    sender.query("SELECT pg_notify($1, $2)", [channel, payload]);

  it("transmet les notifications de son canal, pas celles des autres", async () => {
    const { channel, handlers, close } = listen();
    await vi.waitFor(() => expect(handlers.onListening).toHaveBeenCalled());
    await notify(`${channel}_autre`, "non");
    await notify(channel, "oui");
    await vi.waitFor(() =>
      expect(handlers.onNotification.mock.calls).toEqual([["oui"]]),
    );
    close();
    expect(handlers.onClosed).not.toHaveBeenCalled();
  });

  it("prévient une seule fois quand la connexion est coupée", async () => {
    const { channel, handlers } = listen();
    await vi.waitFor(() => expect(handlers.onListening).toHaveBeenCalled());
    await sender.query(
      "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE query = $1",
      [`LISTEN "${channel}"`],
    );
    await vi.waitFor(() => expect(handlers.onClosed).toHaveBeenCalled());
    await notify(channel, "perdu");
    expect(handlers.onClosed).toHaveBeenCalledTimes(1);
    expect(handlers.onNotification).not.toHaveBeenCalled();
  });

  it("ferme sans prévenir, même avant d'être connecté", async () => {
    const { handlers, close } = listen();
    close();
    await new Promise((resolve) => setImmediate(resolve));
    expect(handlers.onListening).not.toHaveBeenCalled();
    expect(handlers.onClosed).not.toHaveBeenCalled();
  });
});
