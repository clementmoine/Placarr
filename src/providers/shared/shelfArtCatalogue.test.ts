import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";

import sharp from "sharp";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  shelfArtFileKey,
  shelfArtFilePath,
} from "@/core/catalog/shelfArtFiles";

import { resetHttpClient } from "@/lib/http/httpClient";
import { runWithProbeAbsences } from "@/lib/http/probeAbsences";

import { localLogoCatalogue, shelfArtMappingProbe } from "./shelfArtCatalogue";

// Le serveur local des tests tient lieu de CDN déclaré par la source.
vi.mock("@/core/catalog/shelfArtOrigins", () => ({
  shelfArtOriginFor: (url: string) => ({
    url: new URL(url),
    origin: { prefix: "" },
  }),
}));
vi.mock("@/core/enrich/media/remoteProxy", () => ({
  remoteImageRequestHeaders: () => ({}),
}));
vi.mock("@/core/enrich/media/remoteImageDiskCache", () => ({
  findCachedRemoteImageUpload: () => null,
}));

const entry = (name: string, aliases: string[] = []) => ({
  name,
  aliases,
  art: {
    kind: "logo" as const,
    url: `https://cdn.example/${encodeURIComponent(name)}.png`,
    tags: [],
    provider: "demo",
    providerLabel: "Demo",
    sourceUrl: "https://example.test/",
  },
});

describe("localLogoCatalogue", () => {
  let directory: string;
  const catalogue = localLogoCatalogue("demo", async () => []);

  beforeEach(() => {
    directory = mkdtempSync(path.join(os.tmpdir(), "placarr-logos-"));
    vi.stubEnv("PLACARR_DATA_DIR", directory);
    mkdirSync(path.join(directory, "demo"));
    writeFileSync(
      path.join(directory, "demo", "shelf-art.json"),
      JSON.stringify([
        entry("Pokémon", ["Pocket Monsters"]),
        ...Array.from({ length: 30 }, (_, i) => entry(`Logo ${i}`)),
      ]),
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(directory, { recursive: true, force: true });
  });

  const store = (url: string) => {
    for (const kind of ["previews", "originals"] as const) {
      const file = shelfArtFilePath(shelfArtFileKey(url), kind)!;
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, "image");
    }
  };

  it("l'aperçu cherche par nom et alias, et borne la page", async () => {
    const list = catalogue.catalog.preview!.list;
    const found = await list({ query: "pocket", filter: "", page: 1 });
    expect(found.entries.map(({ title }) => title)).toEqual(["Pokémon"]);
    const last = await list({ query: "", filter: "", page: 99 });
    expect(last).toMatchObject({ page: 2, pages: 2, total: 31 });
    expect(last.entries).toHaveLength(7);
  });

  it("montre la copie locale dès qu'elle existe", async () => {
    const image = async () =>
      (
        await catalogue.catalog.preview!.list({
          query: "pokemon",
          filter: "",
          page: 1,
        })
      ).entries[0]!.imageUrl;
    expect(await image()).toMatch(/^https:\/\/cdn\.example\//);
    store(entry("Pokémon").art.url);
    expect(await image()).toMatch(/^\/api\/admin\/shelf-art\/preview\?id=/);
  });

  it("ne suggère qu'un logo téléchargé, au nom exact", async () => {
    const suggest = (shelfName: string) =>
      catalogue.suggestShelfArt({ shelfName });
    expect(await suggest("Pokémon")).toEqual([]);
    store(entry("Pokémon").art.url);
    expect(await suggest("pokemon")).toHaveLength(1);
    expect(await suggest("Poké")).toEqual([]);
  });

  it("distingue rien à chercher d'une source qui ne répond plus", async () => {
    const refresh = (found: null | []) =>
      localLogoCatalogue("demo", async () => found).catalog.refresh();
    await expect(refresh(null)).resolves.toBeUndefined();
    await expect(refresh([])).rejects.toThrow("aucun logo trouvé");
    expect(catalogue.listShelfArtCatalogue()).toHaveLength(31);
  });

  it("la sonde de mapping lit le corpus déclaré", async () => {
    const probe = shelfArtMappingProbe(catalogue, {
      name: "Pokémon",
      type: "games",
    });
    expect(await probe.runMappingProbe()).toMatchObject({
      example: "Pokémon",
      statusHint: "ok",
    });
  });
});

describe("Sync d'un logo qui ne se télécharge pas", () => {
  let server: Server;
  let base = "";
  let logo: Buffer;
  let directory: string;
  const hits = new Map<string, number>();

  beforeAll(async () => {
    logo = await sharp({
      create: {
        width: 20,
        height: 10,
        channels: 4,
        background: { r: 255, g: 0, b: 0, alpha: 1 },
      },
    })
      .extend({ left: 10, background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
    server = createServer((req, res) => {
      const url = req.url ?? "";
      hits.set(url, (hits.get(url) ?? 0) + 1);
      if (url.startsWith("/ok")) {
        res.writeHead(200, { "content-type": "image/png" }).end(logo);
      } else if (url.startsWith("/broken")) {
        res.writeHead(200, { "content-type": "image/png" }).end("abîmé");
      } else if (url.startsWith("/page")) {
        res.writeHead(200, { "content-type": "text/html" }).end("<p>non</p>");
      } else if (url.startsWith("/refused")) {
        res.writeHead(403).end();
      } else {
        res.writeHead(404).end();
      }
    });
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });

  beforeEach(() => {
    directory = mkdtempSync(path.join(os.tmpdir(), "placarr-logos-"));
    vi.stubEnv("PLACARR_DATA_DIR", directory);
    hits.clear();
    resetHttpClient();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(directory, { recursive: true, force: true });
  });

  /** Une Sync comme la lance le worker : avec la mémoire des absences. */
  function source(...paths: string[]) {
    const { catalog, listShelfArtCatalogue } = localLogoCatalogue(
      "demo",
      async () =>
        paths.map((name) => {
          const logo = entry(name);
          return { ...logo, art: { ...logo.art, url: `${base}/${name}` } };
        }),
      {},
      { automatic: true, transparentOnly: true, downloadBatchSize: 24 },
    );
    return {
      sync: () =>
        runWithProbeAbsences(path.join(directory, "absences.json"), async () =>
          catalog.refresh({ auto: true }),
        ),
      names: () => listShelfArtCatalogue().map(({ name }) => name),
      progress: () =>
        JSON.parse(
          readFileSync(
            path.join(directory, "demo", "shelf-art-progress.json"),
            "utf8",
          ),
        ),
    };
  }

  it.each(["gone", "broken"])(
    "%s : la Sync finit, et ne le redemande pas à la suivante",
    async (missing) => {
      const demo = source("ok-1", "ok-2", missing);
      await expect(demo.sync()).resolves.toBeUndefined();
      expect(demo.names()).toEqual(["ok-1", "ok-2"]);
      expect(demo.progress()).toEqual({ pending: false });
      await expect(demo.sync()).resolves.toBeUndefined();
      expect(hits.get(`/${missing}`)).toBe(1);
    },
  );

  it.each(["page", "refused"])(
    "%s : une panne reste un échec, retenté à la Sync suivante",
    async (failing) => {
      const demo = source("ok-1", "ok-2", failing);
      await expect(demo.sync()).rejects.toThrow("1 logo(s) non téléchargé(s)");
      expect(demo.names()).toEqual(["ok-1", "ok-2"]);
      expect(demo.progress()).toEqual({ pending: true });
      resetHttpClient();
      const before = hits.get(`/${failing}`)!;
      await expect(demo.sync()).rejects.toThrow("1 logo(s) non téléchargé(s)");
      expect(hits.get(`/${failing}`)).toBeGreaterThan(before);
    },
  );

  it("une source dont la plupart des logos ont disparu est en panne", async () => {
    const demo = source("ok-1", "gone-1", "gone-2");
    const failure = "2 logo(s) introuvable(s) pour 1 en place";
    await expect(demo.sync()).rejects.toThrow(failure);
    // Les absences retenues ne font pas passer la tentative suivante.
    await expect(demo.sync()).rejects.toThrow(failure);
  });
});
