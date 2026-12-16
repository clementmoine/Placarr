import { Client } from "pg";

import { readEnv } from "@/lib/env";

export type PgListenerHandlers = {
  /** `LISTEN` est actif : plus aucune notification ne sera manquée. */
  onListening: () => void;
  onNotification: (payload: string) => void;
  /** Connexion refusée ou perdue. Appelé une fois, jamais après `close()`. */
  onClosed: (error?: unknown) => void;
};

/**
 * Écoute un canal `NOTIFY` sur une connexion dédiée : `LISTEN` appartient à
 * une session Postgres, et une connexion du pool Prisma n'en garantit pas.
 *
 * Une écoute perdue ne se relance pas seule : l'appelant sait s'il doit
 * rouvrir (file de jobs) ou prévenir ses abonnés (flux SSE).
 */
export function openPgListener(
  channel: string,
  { onListening, onNotification, onClosed }: PgListenerHandlers,
): { close: () => void } {
  const client = new Client({
    connectionString: readEnv("DATABASE_URL"),
    connectionTimeoutMillis: 5_000,
    keepAlive: true,
  });
  let open = true;

  const stop = () => {
    open = false;
    void client.end().catch(() => undefined);
  };
  const lost = (error?: unknown) => {
    if (!open) return;
    stop();
    onClosed(error);
  };
  client.on("error", lost);
  client.on("end", () => lost());
  client.on("notification", (message) => {
    if (open && message.channel === channel) {
      onNotification(message.payload ?? "");
    }
  });

  void (async () => {
    try {
      await client.connect();
      if (!open) return;
      await client.query(`LISTEN "${channel.replaceAll('"', '""')}"`);
      if (open) onListening();
    } catch (error) {
      lost(error);
    }
  })();

  return {
    close: () => {
      if (open) stop();
    },
  };
}
