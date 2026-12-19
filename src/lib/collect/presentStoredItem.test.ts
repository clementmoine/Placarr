import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  findUnique: vi.fn(),
  present: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: { item: { findUnique: h.findUnique } },
}));
vi.mock("@/core/collect/present", () => ({
  presentItemFromStorage: h.present,
}));

import { presentStoredItem } from "./presentStoredItem";

beforeEach(() => {
  h.findUnique.mockReset();
  h.present.mockReset().mockImplementation((item) => ({ ...item, shown: 1 }));
});

describe("presentStoredItem", () => {
  it("relit l'objet avec son étagère et ses métadonnées, puis le présente", async () => {
    h.findUnique.mockResolvedValue({ id: "i1" });
    expect(await presentStoredItem("i1", "fr")).toEqual({ id: "i1", shown: 1 });
    expect(h.findUnique).toHaveBeenCalledWith({
      where: { id: "i1" },
      include: {
        shelf: true,
        metadata: {
          include: { attachments: true, authors: true, publishers: true },
        },
      },
    });
    expect(h.present).toHaveBeenCalledWith({ id: "i1" }, { uiLocale: "fr" });
  });

  it("rend null quand l'objet a disparu", async () => {
    h.findUnique.mockResolvedValue(null);
    expect(await presentStoredItem("i1", "en")).toBeNull();
    expect(h.present).not.toHaveBeenCalled();
  });
});
