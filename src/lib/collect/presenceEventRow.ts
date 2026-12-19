import { Prisma } from "@/generated/prisma/client";
import type { ItemPresenceEventDraft } from "@/core/collect/itemAbsence";

/** Snapshot d'un événement d'objet : `null` s'écrit en JSON null. */
export function itemEventSnapshot(
  snap: Record<string, unknown> | null,
): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  return snap == null ? Prisma.JsonNull : (snap as Prisma.InputJsonValue);
}

/** Ligne `ItemPresenceEvent` d'un événement construit par `itemAbsence`. */
export function presenceEventRow(
  itemId: string,
  event: ItemPresenceEventDraft,
): Prisma.ItemPresenceEventUncheckedCreateInput {
  return {
    itemId,
    at: event.at,
    fromPresence: event.fromPresence,
    toPresence: event.toPresence,
    reason: event.reason,
    kind: event.kind,
    snapshot: itemEventSnapshot(event.snapshot),
  };
}
