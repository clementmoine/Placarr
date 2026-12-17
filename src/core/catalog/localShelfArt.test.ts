import { describe, expect, it, vi } from "vitest";

import type { ProviderModule } from "@/types/providerModule";
import { listLocalShelfArt } from "./localShelfArt";

const art = (name: string, provider: string) => ({
  name,
  art: {
    url: `https://cdn.example/${provider}/${name}.png`,
    kind: "logo" as const,
    tags: [],
    provider,
    providerLabel: provider.toUpperCase(),
    sourceUrl: `https://example/${provider}/${name}`,
  },
});

const source = (
  id: string,
  listShelfArtCatalogue: ProviderModule["listShelfArtCatalogue"],
): ProviderModule =>
  ({
    info: { id, label: id.toUpperCase() },
    listShelfArtCatalogue,
  }) as unknown as ProviderModule;

describe("listLocalShelfArt", () => {
  it("lit chaque source qui déclare un corpus de visuels, sans la nommer", async () => {
    const page = await listLocalShelfArt(
      { query: "switch", source: null, page: 1 },
      [
        source("alpha", () => [art("Nintendo Switch", "alpha")]),
        source("beta", async () => [
          art("Nintendo Switch 2", "beta"),
          art("PlayStation", "beta"),
        ]),
      ],
    );
    expect(page.entries.map((entry) => entry.name)).toEqual([
      "Nintendo Switch",
      "Nintendo Switch 2",
    ]);
    expect(page.sources).toEqual([
      { id: "alpha", label: "ALPHA", count: 1, downloaded: 0 },
      { id: "beta", label: "BETA", count: 2, downloaded: 0 },
    ]);
  });

  it("filtre sur une source connue et ignore une source inconnue", async () => {
    const modules = [
      source("alpha", () => [art("Switch", "alpha")]),
      source("beta", () => [art("Switch", "beta")]),
    ];
    const only = await listLocalShelfArt(
      { query: "", source: "beta", page: 1 },
      modules,
    );
    expect(only.entries.map((entry) => entry.provider)).toEqual(["beta"]);
    const unknown = await listLocalShelfArt(
      { query: "", source: "nope", page: 1 },
      modules,
    );
    expect(unknown.total).toBe(2);
  });

  it("affiche les URL distantes et ne lit que les entrées de la page", async () => {
    const read = vi.fn((offset: number, limit: number) =>
      Array.from({ length: limit }, (_, index) =>
        art(`Logo ${offset + index}`, "remote"),
      ),
    );
    const remote = {
      info: { id: "remote", label: "Remote" },
      openRemoteShelfArtCatalogue: async () => ({
        count: 100,
        total: 100,
        read,
      }),
    } as unknown as ProviderModule;
    const page = await listLocalShelfArt({ query: "", source: null, page: 2 }, [
      source("local", () => [art("Local", "local")]),
      remote,
    ]);
    expect(read).toHaveBeenCalledExactlyOnceWith(23, 24);
    expect(page.total).toBe(101);
    expect(page.entries[0]).toMatchObject({
      name: "Logo 23",
      preview: "https://cdn.example/remote/Logo 23.png",
      file: null,
    });
  });

  it("marque indisponible une source dont le corpus est illisible", async () => {
    const page = await listLocalShelfArt(
      { query: "pokemon", source: null, page: 1 },
      [
        source("alpha", () => {
          throw new Error("unreadable index");
        }),
      ],
    );
    expect(page).toMatchObject({
      entries: [],
      total: 0,
      page: 1,
      sources: [
        {
          id: "alpha",
          label: "ALPHA",
          count: 0,
          downloaded: 0,
          unavailable: true,
        },
      ],
    });
  });
});
