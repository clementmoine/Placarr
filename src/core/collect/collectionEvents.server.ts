import { prisma } from "@/lib/db/prisma";
import { parseCollectionItemChange } from "./collectionEvents";
import { openPgListener } from "@/lib/db/pgListener";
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
let listener: { close: () => void } | undefined;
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

function startListener() {
  // One connection serves all open streams in this Next process and never
  // takes a Prisma pool slot.
  listener = openPgListener(channel, {
    onListening: () => {
      listening = true;
      for (const subscriber of subscribers) subscriber.ready();
    },
    onNotification: (payload) => {
      const change = parseCollectionItemChange(payload);
      if (!change) return;
      const { userId } = JSON.parse(payload);
      if (typeof userId !== "string") return;
      const { itemId, shelfId, itemSlug, shelfSlug } = change;
      const body = JSON.stringify({ itemId, shelfId, itemSlug, shelfSlug });
      for (const subscriber of subscribers) {
        if (subscriber.userId === userId) subscriber.changed(body);
      }
    },
    onClosed: (error) => {
      if (!listening) {
        collectionEventsLog.warn("PostgreSQL listener unavailable", error);
      }
      listener = undefined;
      listening = false;
      for (const subscriber of subscribers) subscriber.disconnected();
      subscribers.clear();
    },
  });
}

export function subscribeToCollectionItems(subscriber: Subscriber): () => void {
  subscribers.add(subscriber);
  if (!listener) startListener();
  else if (listening) subscriber.ready();

  return () => {
    subscribers.delete(subscriber);
    if (!subscribers.size && listener) {
      listener.close();
      listener = undefined;
      listening = false;
    }
  };
}
