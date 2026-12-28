import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

import sharp from "sharp";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { resetHttpClient } from "@/lib/http/httpClient";
import { runWithProbeAbsences } from "@/lib/http/probeAbsences";
import { packProbeAbsencesPath } from "@/lib/packPaths";
import type { LocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";

import { cardsFrShopPrintKey } from "./cardsFrPrintRef";
import { fillOpecardsFaces } from "./fillCardsFrFaces";
import { tcgCardsSite } from "./sites";

describe("fillOpecardsFaces", () => {
  it("maps opecards host to onepiece pack / printGame", () => {
    expect(typeof fillOpecardsFaces).toBe("function");
    expect(tcgCardsSite("opecards").packId).toBe("onepiece");
    expect(tcgCardsSite("opecards").printGame).toBe("onepiece");
  });

  it("does not invent printKeys from shop tiles without a Bandai ref", () => {
    expect(
      cardsFrShopPrintKey({
        game: "onepiece",
        print: { slug: "luffy-random", ref: null, image: null },
      }),
    ).toBeNull();
  });
});

describe("faces absentes du magasin", () => {
  let server: Server;
  let base = "";
  let root = "";
  const hits = new Map<string, number>();

  beforeAll(async () => {
    const face = await sharp({
      create: {
        width: 300,
        height: 420,
        channels: 3,
        background: "#888",
        noise: { type: "gaussian", mean: 128, sigma: 40 },
      },
    })
      .jpeg()
      .toBuffer();
    server = createServer((req, res) => {
      const url = req.url ?? "";
      hits.set(url, (hits.get(url) ?? 0) + 1);
      if (url.includes("001")) {
        res.writeHead(200, { "content-type": "image/jpeg" });
        res.end(face);
      } else if (url.includes("003")) {
        res.writeHead(400);
        res.end("refus");
      } else {
        res.writeHead(404);
        res.end("absente");
      }
    });
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    root = mkdtempSync(path.join(tmpdir(), "shop-faces-"));
    vi.stubEnv("PLACARR_DATA_DIR", root);
    mkdirSync(path.join(root, "onepiece"), { recursive: true });
    writeFileSync(
      path.join(root, "onepiece", "opecards-fr.json"),
      JSON.stringify(
        ["OP01-001", "OP01-002", "OP01-003"].map((ref) => ({
          slug: ref.toLowerCase(),
          ref,
          lang: "fr",
          imageFront: `${base}/${ref}.webp`,
        })),
      ),
    );
  });

  afterEach(() => resetHttpClient());

  afterAll(() => {
    vi.unstubAllEnvs();
    server.closeAllConnections();
    server.close();
    rmSync(root, { recursive: true, force: true });
  });

  const index = {
    lookupRow: (printKey: string) => ({
      setCode: "op01",
      number: printKey.split("-").at(-1)!,
    }),
    writeAssets: () => undefined,
  } as unknown as LocalPrintsIndex;

  const sync = () =>
    runWithProbeAbsences(packProbeAbsencesPath("onepiece"), () =>
      fillOpecardsFaces({ index, downloadDelayMs: 0 }),
    );

  it("ne redemande pas une face absente à la Sync suivante", async () => {
    expect(await sync()).toMatchObject({
      tried: 3,
      written: 1,
      absent: 1,
      failed: 1,
    });
    expect(await sync()).toMatchObject({
      written: 0,
      skipped: 1,
      absent: 1,
      failed: 1,
    });
    expect(hits.get("/OP01-002.webp")).toBe(1);
    // Un refus n'est pas une absence : il est retenté.
    expect(hits.get("/OP01-003.webp")).toBeGreaterThan(1);
  });
});
