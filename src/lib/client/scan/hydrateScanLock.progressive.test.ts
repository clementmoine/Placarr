import { describe, expect, it, vi } from "vitest";

vi.mock("axios", () => ({
  default: { get: vi.fn(async () => ({ data: [] })) },
}));
vi.mock("@/lib/api/metadata", () => ({
  getMetadataPreview: vi.fn(async () => null),
}));
vi.mock("@/lib/client/scan/barcodeStream", () => ({
  fetchBarcodeProgressive: vi.fn(
    async (_params: URLSearchParams, onPartial: (r: unknown) => void) => {
      onPartial({
        matches: [{ name: "Hotel Giant (Nintendo DS)" }],
        shelfType: "games",
      });
      return {
        matches: [{ name: "Hotel Giant DS", suggestions: [] }],
        shelfType: "games",
        platformKey: "ds",
      };
    },
  ),
}));

import { hydrateScanLock } from "@/lib/client/scan/hydrateScanLock";
import type { HydratedScanLock } from "@/lib/client/scan/hydrateScanLock";

describe("hydrateScanLock — scan progressif", () => {
  it("montre le jeu en chargement dès la première vague, puis le final", async () => {
    const seen: HydratedScanLock[] = [];
    const final = await hydrateScanLock(
      {
        id: "barcode:3760137145179",
        kind: "barcode",
        key: "3760137145179",
      } as Parameters<typeof hydrateScanLock>[0],
      {
        shelves: [],
        pathname: "/shelves",
        onProgress: (state: HydratedScanLock) => seen.push(state),
      } as unknown as Parameters<typeof hydrateScanLock>[1],
    );
    const provisional = seen.find(
      (state) => state.title === "Hotel Giant (Nintendo DS)",
    );
    expect(provisional?.status).toBe("loading");
    expect(final.title).toBe("Hotel Giant DS");
  });
});
