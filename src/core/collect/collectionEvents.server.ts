import { Client } from "pg";

import { prisma } from "@/lib/db/prisma";
import { parseCollectionItemChange } from "./collectionEvents";
import { readEnv } from "@/lib/env";
import { createLog } from "@/lib/log";

const collectionEventsLog = createLog("CollectionEvents");

const channel = "placarr_collection_items";
type Subscriber = {
  userId: string;
  changed: (payload: string) => void;
  ready: () => void;
  disconnected: () => void;
};

const subscribers = new Set<Subscriber>();
let listener: Client | undefined;
let listening = false;

/** Sent after the write commits. The owner and shelf come from the stored item. */
export async function publishCollectionItemChange(
  itemId: string,
): Promise<void> {
  try {
    await prisma.$executeRaw`
      SELECT pg_notify(${channel}, json_build_object(
        'userId', i."userId", 'itemId', i.id, 'shelfId', i."shelfId",
        'itemSlug', i.slug, 'shelfSlug', s.slug
      )::text)
      FROM "Item" i JOIN "Shelf" s ON s.id = i."shelfId"
      WHERE i.id = ${itemId}
    `;
  } catch (error) {
    collectionEventsLog.warn("Could not publish item change", error);
  }
}

function stopListener(client: Client) {
  if (listener !== client) return;
  listener = undefined;
  listening = false;
  void client.end().catch(() => undefined);
}

function startListener() {
  // LISTEN belongs to a single Postgres session. One connection serves all
  // open streams in this Next process and never takes a Prisma pool slot.
  const client = new Client({
    connectionString: readEnv("DATABASE_URL"),
    connectionTimeoutMillis: 5_000,
    keepAlive: true,
  });
  listener = client;

  const disconnect = () => {
    if (listener !== client) return;
    stopListener(client);
    for (const subscriber of subscribers) subscriber.disconnected();
    subscribers.clear();
  };
  client.on("error", disconnect);
  client.on("end", disconnect);
  client.on("notification", ({ channel: received, payload }) => {
    if (received !== channel || !payload || listener !== client) return;
    const change = parseCollectionItemChange(payload);
    if (!change) return;
    const { userId } = JSON.parse(payload);
    if (typeof userId !== "string") return;
    const { itemId, shelfId, itemSlug, shelfSlug } = change;
    const body = JSON.stringify({ itemId, shelfId, itemSlug, shelfSlug });
    for (const subscriber of subscribers) {
      if (subscriber.userId === userId) subscriber.changed(body);
    }
  });

  void (async () => {
    try {
      await client.connect();
      if (listener !== client) return;
      await client.query(`LISTEN ${channel}`);
      if (listener !== client) return;
      listening = true;
      for (const subscriber of subscribers) subscriber.ready();
    } catch (error) {
      if (listener === client) {
        collectionEventsLog.warn("PostgreSQL listener unavailable", error);
        disconnect();
      }
    }
  })();
}

export function subscribeToCollectionItems(subscriber: Subscriber): () => void {
  subscribers.add(subscriber);
  if (!listener) startListener();
  else if (listening) subscriber.ready();

  return () => {
    subscribers.delete(subscriber);
    if (!subscribers.size && listener) stopListener(listener);
  };
}
