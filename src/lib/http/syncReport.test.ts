import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { httpGet, resetHttpClient } from "./httpClient";
import {
  recordSyncRequest,
  reportSyncGap,
  runWithSyncReport,
  syncReportActive,
} from "./syncReport";

let server: Server;
let base = "";

beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.url === "/ok") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("ok");
    } else if (req.url === "/bucket-missing") {
      // Stockage objet (S3, Spaces) : clé absente sans droit de liste.
      res.writeHead(403, { "content-type": "application/xml" });
      res.end(
        '<?xml version="1.0" encoding="UTF-8"?><Error><Code>AccessDenied</Code></Error>',
      );
    } else if (req.url === "/blocked") {
      res.writeHead(403);
      res.end("forbidden");
    } else {
      res.writeHead(404);
      res.end("nope");
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

describe("runWithSyncReport", () => {
  it("compte par site et donne un statut ok / partiel / muet", async () => {
    const { result, sources } = await runWithSyncReport(async () => {
      recordSyncRequest("https://a.test/1", { kind: "ok" });
      recordSyncRequest("https://a.test/2", { kind: "ok" });
      recordSyncRequest("https://b.test/1", { kind: "ok" });
      recordSyncRequest("https://b.test/2", {
        kind: "failed",
        reason: "HTTP 500",
      });
      recordSyncRequest("https://c.test/1", {
        kind: "blocked",
        reason: "HTTP 403",
      });
      return 42;
    });
    expect(result).toBe(42);
    expect(sources).toEqual([
      expect.objectContaining({ source: "a.test", requests: 2, status: "ok" }),
      expect.objectContaining({
        source: "b.test",
        ok: 1,
        failed: 1,
        status: "partiel",
        lastError: "HTTP 500",
      }),
      expect.objectContaining({ source: "c.test", blocked: 1, status: "muet" }),
    ]);
  });

  it("une absence répondue à une sonde n'est ni un échec ni un silence", async () => {
    const { sources } = await runWithSyncReport(async () => {
      recordSyncRequest("https://f.test/1", { kind: "absent" });
      recordSyncRequest("https://f.test/2", { kind: "absent" });
      recordSyncRequest("https://g.test/1", { kind: "ok" });
      recordSyncRequest("https://g.test/2", { kind: "absent" });
    });
    expect(sources).toEqual([
      expect.objectContaining({
        source: "f.test",
        requests: 2,
        ok: 0,
        absent: 2,
        failed: 0,
        status: "ok",
      }),
      expect.objectContaining({ source: "g.test", absent: 1, status: "ok" }),
    ]);
  });

  it("une page bloquée puis rattrapée par le solveur reste ok", async () => {
    const { sources } = await runWithSyncReport(async () => {
      recordSyncRequest("https://d.test/p", { kind: "blocked" });
      recordSyncRequest("https://d.test/p", { kind: "rescued" });
    });
    expect(sources).toEqual([
      expect.objectContaining({
        source: "d.test",
        ok: 1,
        blocked: 1,
        rescued: 1,
        status: "ok",
      }),
    ]);
  });

  it("relève une lacune déclarée par un pack sous son propre nom", async () => {
    const { sources } = await runWithSyncReport(async () => {
      reportSyncGap("staging lorcana", "fichier absent");
    });
    expect(sources).toEqual([
      expect.objectContaining({
        source: "staging lorcana",
        failed: 1,
        status: "muet",
        lastError: "fichier absent",
      }),
    ]);
  });

  it("un relevé imbriqué remonte aussi dans le relevé englobant", async () => {
    const outer = await runWithSyncReport(async () => {
      recordSyncRequest("https://outer.test/", { kind: "ok" });
      const inner = await runWithSyncReport(async () => {
        recordSyncRequest("https://inner.test/", { kind: "ok" });
      });
      expect(inner.sources.map((s) => s.source)).toEqual(["inner.test"]);
    });
    expect(outer.sources.map((s) => s.source)).toEqual([
      "inner.test",
      "outer.test",
    ]);
  });

  it("ne relève rien hors d'une Sync", () => {
    expect(syncReportActive()).toBe(false);
    expect(() =>
      recordSyncRequest("https://e.test/", { kind: "ok" }),
    ).not.toThrow();
  });
});

describe("relevé des requêtes de httpGet", () => {
  it("compte réussites, pages absentes et blocages du site", async () => {
    resetHttpClient();
    const host = new URL(base).host;
    const { sources } = await runWithSyncReport(async () => {
      await httpGet(`${base}/ok`, { noDedup: true, retries: 1 });
      await httpGet(`${base}/missing`, {
        noDedup: true,
        retries: 1,
        validateStatus: () => true,
      });
      await httpGet(`${base}/blocked`, {
        noDedup: true,
        retries: 1,
        challengeFallback: false,
      }).catch(() => null);
    });
    expect(sources).toEqual([
      expect.objectContaining({
        source: host,
        requests: 3,
        ok: 1,
        failed: 1,
        blocked: 1,
        status: "partiel",
      }),
    ]);
  });

  it("une sonde compte l'absence d'une ressource, pas un blocage", async () => {
    resetHttpClient();
    const host = new URL(base).host;
    const probe = {
      noDedup: true,
      retries: 1,
      challengeFallback: false,
      probe: true,
    } as const;
    const { sources } = await runWithSyncReport(async () => {
      await httpGet(`${base}/missing`, probe).catch(() => null);
      await httpGet(`${base}/bucket-missing`, probe).catch(() => null);
      await httpGet(`${base}/blocked`, probe).catch(() => null);
    });
    expect(sources).toEqual([
      expect.objectContaining({
        source: host,
        requests: 3,
        absent: 2,
        failed: 0,
        blocked: 1,
      }),
    ]);
  });

  it("sans sonde, le 403 d'un stockage objet reste un blocage", async () => {
    resetHttpClient();
    const { sources } = await runWithSyncReport(async () => {
      await httpGet(`${base}/bucket-missing`, {
        noDedup: true,
        retries: 1,
        challengeFallback: false,
      }).catch(() => null);
    });
    expect(sources[0]).toEqual(
      expect.objectContaining({ blocked: 1, status: "muet" }),
    );
  });

  it("ne compte pas une requête annulée", async () => {
    const controller = new AbortController();
    controller.abort();
    const { sources } = await runWithSyncReport(async () => {
      await httpGet(`${base}/ok`, {
        noDedup: true,
        signal: controller.signal,
      }).catch(() => null);
    });
    expect(sources).toEqual([]);
  });
});
