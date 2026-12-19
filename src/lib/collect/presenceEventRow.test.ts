import { describe, expect, it } from "vitest";

import { Prisma } from "@/generated/prisma/client";

import { itemEventSnapshot, presenceEventRow } from "./presenceEventRow";

describe("presenceEventRow", () => {
  const at = new Date("2026-12-19T10:00:00.000Z");

  it("met un événement en ligne de base, snapshot compris", () => {
    expect(
      presenceEventRow("i1", {
        at,
        fromPresence: "owned",
        toPresence: "away",
        reason: "loaned",
        kind: "departed",
        snapshot: { recipient: "Léa" },
      }),
    ).toEqual({
      itemId: "i1",
      at,
      fromPresence: "owned",
      toPresence: "away",
      reason: "loaned",
      kind: "departed",
      snapshot: { recipient: "Léa" },
    });
  });

  it("écrit un snapshot absent en JSON null, pas en champ omis", () => {
    expect(itemEventSnapshot(null)).toBe(Prisma.JsonNull);
    expect(
      presenceEventRow("i1", {
        at,
        fromPresence: "owned",
        toPresence: "owned",
        reason: null,
        kind: "acquired",
        snapshot: null,
      }).snapshot,
    ).toBe(Prisma.JsonNull);
  });
});
