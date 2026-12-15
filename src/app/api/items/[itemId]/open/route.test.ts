import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  lookupPrintCandidate: vi.fn(),
  updateMany: vi.fn(),
  createChild: vi.fn(),
  createEvent: vi.fn(),
  createLink: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requireOwner: async () => ({ user: { id: "owner", role: "user" } }),
}));
vi.mock("@/lib/routing/resolveIds", () => ({
  resolveItemId: async () => "box",
}));
vi.mock("@/lib/routing/itemSlug", () => ({
  allocateUniqueItemSlug: async () => "card-slug",
}));
vi.mock("@/core/identify/printSearch", () => ({
  lookupPrintCandidate: mocks.lookupPrintCandidate,
}));
vi.mock("@/core/collect/present", () => ({
  presentItemFromStorage: () => ({ id: "box" }),
}));
vi.mock("@/lib/collect/sealedProductsLoad", () => ({
  loadSealedProductEntries: () => [
    {
      slug: "deck",
      behavior: "known_bundle",
      contentsKnown: true,
      lang: "fr",
      prints: [{ printKey: "lorcana:1-1" }],
    },
  ],
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    item: { findUnique: mocks.findUnique },
    $transaction: mocks.transaction,
  },
}));

import { POST as declare } from "../declare/route";
import { POST } from "./route";

beforeEach(() => {
  vi.resetAllMocks();
  const parent = {
    id: "box",
    userId: "owner",
    shelfId: "shelf",
    shelf: { type: "tcg" },
    kind: "sealed",
    skuKey: "lorcana::deck",
    skuLanguage: "fr",
    openedAt: null,
    presence: "owned",
    purchasePriceCents: 500,
  };
  mocks.findUnique.mockResolvedValue(parent);
  mocks.lookupPrintCandidate.mockResolvedValue({ title: "Mickey" });
  mocks.updateMany
    .mockResolvedValueOnce({ count: 1 })
    .mockResolvedValueOnce({ count: 0 });
  mocks.createChild.mockResolvedValue({ id: "card" });
  mocks.transaction.mockImplementation((work) =>
    work({
      item: { updateMany: mocks.updateMany, create: mocks.createChild },
      itemPresenceEvent: { create: mocks.createEvent },
      itemContainmentLink: { create: mocks.createLink },
    }),
  );
});

it("creates children once when concurrent requests both read an unopened item", async () => {
  mocks.createEvent
    .mockResolvedValueOnce({ id: "open-event" })
    .mockResolvedValueOnce({ id: "child-event" });
  const context = { params: Promise.resolve({ itemId: "box" }) };
  const makeRequest = () =>
    new NextRequest("http://localhost/api/items/box/open", { method: "POST" });
  const responses = await Promise.all([
    POST(makeRequest(), context),
    POST(makeRequest(), context),
  ]);
  expect(responses.map((response) => response.status).sort()).toEqual([
    200, 400,
  ]);
  expect(
    await responses.find((response) => response.status === 400)?.json(),
  ).toMatchObject({
    reason: "already_opened",
  });
  expect(mocks.updateMany).toHaveBeenCalledTimes(2);
  expect(mocks.updateMany).toHaveBeenCalledWith({
    where: { id: "box", openedAt: null },
    data: { openedAt: expect.any(Date) },
  });
  expect(mocks.createChild).toHaveBeenCalledExactlyOnceWith({
    data: expect.objectContaining({
      name: "Mickey",
      printKey: "lorcana:1-1",
      purchasePriceCents: 500,
    }),
  });
  expect(mocks.createEvent).toHaveBeenCalledTimes(2);
  expect(mocks.createLink).toHaveBeenCalledExactlyOnceWith({
    data: {
      parentId: "box",
      childId: "card",
      role: "content",
      eventId: "child-event",
    },
  });
});

it("records both pull declarations and only one opening event", async () => {
  let seq = 0;
  mocks.createEvent.mockImplementation(async () => ({ id: `event-${++seq}` }));
  const context = { params: Promise.resolve({ itemId: "box" }) };
  const makeRequest = () =>
    new NextRequest("http://localhost/api/items/box/declare", {
      method: "POST",
      body: JSON.stringify({
        prints: [{ printKey: "lorcana:1-1", name: "Mickey" }],
      }),
    });

  const responses = await Promise.all([
    declare(makeRequest(), context),
    declare(makeRequest(), context),
  ]);

  expect(responses.map((response) => response.status)).toEqual([200, 200]);
  const events = mocks.createEvent.mock.calls.map(([args]) => args.data);
  expect(events.filter((event) => event.kind === "opened")).toHaveLength(1);
  expect(events.filter((event) => event.kind === "declared")).toHaveLength(4);
  expect(mocks.createChild).toHaveBeenCalledTimes(2);
  expect(mocks.lookupPrintCandidate).not.toHaveBeenCalled();
});

it("accepts the body sent by the open button", async () => {
  mocks.createEvent.mockResolvedValue({ id: "event" });
  const response = await POST(
    new NextRequest("http://localhost/api/items/box/open", {
      method: "POST",
      body: JSON.stringify({
        createShell: false,
        childBoosterSlug: "booster",
        packCount: 2,
        takeSealedCount: 0,
      }),
    }),
    { params: Promise.resolve({ itemId: "box" }) },
  );
  expect(response.status).toBe(200);
});

it("refuse en 400 un corps invalide, sans rien ouvrir", async () => {
  const context = { params: Promise.resolve({ itemId: "box" }) };
  const request = (body: unknown) =>
    new NextRequest("http://localhost/api/items/box", {
      method: "POST",
      body: JSON.stringify(body),
    });

  for (const body of [null, { createShell: "oui" }, { packCount: "2" }]) {
    const response = await POST(request(body), context);
    expect(response.status, JSON.stringify(body)).toBe(400);
  }
  for (const body of [
    {},
    { prints: "lorcana:1-1" },
    { prints: ["lorcana:1-1"] },
    { prints: [{ printKey: "lorcana:1-1", name: 3 }] },
  ]) {
    const response = await declare(request(body), context);
    expect(response.status, JSON.stringify(body)).toBe(400);
  }
  expect(mocks.transaction).not.toHaveBeenCalled();
});
