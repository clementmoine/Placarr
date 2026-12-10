import { describe, expect, it } from "vitest";

import {
  METADATA_REFRESH_TTL_MS,
  metadataRefreshNeed,
} from "./metadataRefreshNeed";

const recent = "2026-11-01T00:00:00.000Z";

function bookItem(overrides: Record<string, unknown> = {}) {
  return {
    barcode: "9782800100000",
    metadataId: "m1",
    createdAt: "2026-01-01T00:00:00.000Z",
    metadata: {
      lastFetched: recent,
      facts: [{ kind: "genre", label: "Genre", value: "BD" }],
      attachments: [],
    },
    ...overrides,
  };
}

describe("metadataRefreshNeed", () => {
  it("ne demande rien à qui ne peut pas modifier l'objet", () => {
    expect(
      metadataRefreshNeed(
        bookItem({ metadata: null, metadataId: null }),
        {
          type: "books",
        },
        false,
      ),
    ).toEqual({ needsRefresh: false, staleAfterMs: null });
  });

  it("donne l'échéance de fraîcheur d'une fiche récente et complète", () => {
    expect(metadataRefreshNeed(bookItem(), { type: "movies" }, true)).toEqual({
      needsRefresh: false,
      staleAfterMs: new Date(recent).getTime() + METADATA_REFRESH_TTL_MS,
    });
  });

  it("redemande une fiche sans faits d'avant l'enrichissement", () => {
    const item = bookItem({
      metadata: {
        lastFetched: "2026-01-01T00:00:00.000Z",
        facts: [],
        attachments: [],
      },
    });
    expect(
      metadataRefreshNeed(item, { type: "movies" }, true).needsRefresh,
    ).toBe(true);
  });

  it("redemande un jeu ancien sans classification d'âge affichable", () => {
    const item = bookItem({
      metadata: {
        lastFetched: "2026-06-01T00:00:00.000Z",
        facts: [{ kind: "genre", label: "Genre", value: "RPG" }],
        attachments: [],
      },
    });
    expect(
      metadataRefreshNeed(item, { type: "games", name: "Nintendo DS" }, true)
        .needsRefresh,
    ).toBe(true);
  });

  it("sans fiche, ne relance que l'enrichissement en cours d'un code-barres", () => {
    const item = bookItem({
      metadata: null,
      metadataId: null,
      createdAt: new Date().toISOString(),
    });
    expect(metadataRefreshNeed(item, { type: "books" }, true)).toEqual({
      needsRefresh: true,
      staleAfterMs: null,
    });
    expect(
      metadataRefreshNeed({ ...item, barcode: null }, { type: "books" }, true)
        .needsRefresh,
    ).toBe(false);
  });
});
