import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { readJsonFileIfExists } from "@/lib/fs/jsonFile";

import { httpGet, resetHttpClient } from "./httpClient";
import { PROBE_ABSENCE_TTL_MS, runWithProbeAbsences } from "./probeAbsences";
import { runWithSyncReport } from "./syncReport";

let server: Server;
let base = "";
let dir = "";
const hits = new Map<string, number>();

beforeAll(async () => {
  server = createServer((req, res) => {
    hits.set(req.url ?? "", (hits.get(req.url ?? "") ?? 0) + 1);
    if (req.url === "/ok") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("ok");
    } else if (req.url === "/bucket-missing") {
      res.writeHead(403, { "content-type": "application/xml" });
      res.end("<Error><Code>AccessDenied</Code></Error>");
    } else {
      res.writeHead(404);
      res.end("nope");
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  dir = mkdtempSync(path.join(tmpdir(), "probe-absences-"));
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  hits.clear();
  resetHttpClient();
});

const probe = {
  noDedup: true,
  retries: 1,
  challengeFallback: false,
  probe: true,
} as const;

function ledgerFile(name: string): string {
  return path.join(dir, `${name}.json`);
}

describe("runWithProbeAbsences", () => {
  it("ne redemande pas une adresse sondée absente lors d'une Sync suivante", async () => {
    const file = ledgerFile("again");
    await runWithProbeAbsences(file, async () => {
      await httpGet(`${base}/missing`, probe).catch(() => null);
      await httpGet(`${base}/bucket-missing`, probe).catch(() => null);
    });
    expect(hits.get("/missing")).toBe(1);
    expect(
      Object.keys(
        readJsonFileIfExists<{ absences: Record<string, string> }>(file)
          ?.absences ?? {},
      ).sort(),
    ).toEqual([`${base}/bucket-missing`, `${base}/missing`]);

    const error = await runWithProbeAbsences(file, () =>
      httpGet(`${base}/missing`, probe).then(
        () => null,
        (err: unknown) => err as { response?: { status?: number } },
      ),
    );
    expect(error?.response?.status).toBe(404);
    expect(hits.get("/missing")).toBe(1);
  });

  it("ne compte pas une absence mémorisée comme une requête du relevé", async () => {
    const file = ledgerFile("report");
    await runWithProbeAbsences(file, () =>
      httpGet(`${base}/missing`, probe).catch(() => null),
    );
    const { sources } = await runWithSyncReport(() =>
      runWithProbeAbsences(file, () =>
        httpGet(`${base}/missing`, probe).catch(() => null),
      ),
    );
    expect(sources).toEqual([]);
  });

  it("revérifie une absence passé le délai", async () => {
    const file = ledgerFile("ttl");
    const t0 = Date.parse("2026-12-01T00:00:00Z");
    await runWithProbeAbsences(
      file,
      () => httpGet(`${base}/missing`, probe).catch(() => null),
      { now: () => t0 },
    );
    await runWithProbeAbsences(
      file,
      () => httpGet(`${base}/missing`, probe).catch(() => null),
      { now: () => t0 + PROBE_ABSENCE_TTL_MS + 1 },
    );
    expect(hits.get("/missing")).toBe(2);
  });

  it("ne mémorise ni une requête ordinaire ni une ressource présente", async () => {
    const file = ledgerFile("plain");
    await runWithProbeAbsences(file, async () => {
      await httpGet(`${base}/missing`, {
        noDedup: true,
        retries: 1,
      }).catch(() => null);
      await httpGet(`${base}/ok`, probe);
    });
    await runWithProbeAbsences(file, async () => {
      await httpGet(`${base}/missing`, {
        noDedup: true,
        retries: 1,
      }).catch(() => null);
      await httpGet(`${base}/ok`, probe);
    });
    expect(hits.get("/missing")).toBe(2);
    expect(hits.get("/ok")).toBe(2);
  });

  it("une sonde « fresh » compte absente mais repart à chaque Sync", async () => {
    const file = ledgerFile("fresh");
    const fresh = { ...probe, probe: "fresh" } as const;
    const sync = () =>
      runWithSyncReport(() =>
        runWithProbeAbsences(file, () =>
          httpGet(`${base}/bucket-missing`, fresh).catch(() => null),
        ),
      );
    const { sources } = await sync();
    expect(sources).toMatchObject([{ absent: 1, blocked: 0, status: "ok" }]);
    await sync();
    expect(hits.get("/bucket-missing")).toBe(2);
  });

  it("hors d'une Sync, une sonde part toujours", async () => {
    const file = ledgerFile("outside");
    await runWithProbeAbsences(file, () =>
      httpGet(`${base}/missing`, probe).catch(() => null),
    );
    await httpGet(`${base}/missing`, probe).catch(() => null);
    expect(hits.get("/missing")).toBe(2);
  });

  it("garde ce qu'il a appris même si la Sync échoue", async () => {
    const file = ledgerFile("throw");
    await expect(
      runWithProbeAbsences(file, async () => {
        await httpGet(`${base}/missing`, probe).catch(() => null);
        throw new Error("Sync interrompue");
      }),
    ).rejects.toThrow("Sync interrompue");
    await runWithProbeAbsences(file, () =>
      httpGet(`${base}/missing`, probe).catch(() => null),
    );
    expect(hits.get("/missing")).toBe(1);
  });
});
