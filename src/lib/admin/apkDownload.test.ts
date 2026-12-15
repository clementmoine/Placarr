import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { downloadToFile } from "./apkStoreFetch";

// Un ZIP commence par « PK » : c'est tout ce que le téléchargement vérifie.
const ZIP_BODY = Buffer.concat([
  Buffer.from("PK\u0003\u0004"),
  Buffer.alloc(256_000, 7),
]);

let server: Server;
let base = "";
const seen: { url: string; cookie?: string; userAgent?: string }[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    seen.push({
      url: req.url ?? "",
      cookie: req.headers.cookie,
      userAgent: req.headers["user-agent"],
    });
    if (req.url === "/ok.zip") {
      res.writeHead(200, { "content-type": "application/zip" });
      res.end(ZIP_BODY);
    } else if (req.url === "/moved") {
      res.writeHead(302, { location: "/ok.zip" });
      res.end();
    } else if (req.url === "/challenge") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end("<html><title>Just a moment...</title></html>");
    } else if (req.url === "/huge") {
      res.writeHead(200, { "content-length": String(3 * 1024 ** 3) });
      res.flushHeaders();
    } else if (req.url === "/slow") {
      res.writeHead(200);
      res.write("PK");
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

const dest = () =>
  path.join(mkdtempSync(path.join(os.tmpdir(), "apk-dl-")), "artifact.bin");

describe("downloadToFile", () => {
  it("écrit l'archive sur disque, octet pour octet, avec le cookie et l'agent fournis", async () => {
    const file = dest();
    const result = await downloadToFile(`${base}/ok.zip`, file, {
      cookie: "cf=1",
      userAgent: "UA-test",
    });
    expect(result).toEqual({ ok: true, detail: "ok" });
    expect(readFileSync(file).equals(ZIP_BODY)).toBe(true);
    expect(seen.at(-1)).toMatchObject({ cookie: "cf=1", userAgent: "UA-test" });
  });

  it("suit une redirection", async () => {
    const file = dest();
    expect((await downloadToFile(`${base}/moved`, file, {})).ok).toBe(true);
    expect(readFileSync(file).equals(ZIP_BODY)).toBe(true);
  });

  it("refuse une erreur HTTP sans rien installer", async () => {
    const file = dest();
    expect(await downloadToFile(`${base}/missing`, file, {})).toEqual({
      ok: false,
      detail: "HTTP 404",
    });
    expect(existsSync(file)).toBe(false);
  });

  it("refuse une page de défi : ce qui n'est pas un ZIP est supprimé", async () => {
    const file = dest();
    const result = await downloadToFile(`${base}/challenge`, file, {});
    expect(result.ok).toBe(false);
    expect(result.detail).toMatch(/not a ZIP/);
    expect(existsSync(file)).toBe(false);
  });

  it("refuse une archive annoncée au-delà du plafond", async () => {
    const result = await downloadToFile(`${base}/huge`, dest(), {});
    expect(result.ok).toBe(false);
    expect(result.detail).toMatch(/too large|maxContentLength/i);
  });

  it("une annulation remonte à l'appelant au lieu d'être rendue comme un échec", async () => {
    const controller = new AbortController();
    const pending = downloadToFile(`${base}/slow`, dest(), {
      signal: controller.signal,
    });
    setTimeout(() => controller.abort(), 150);
    await expect(pending).rejects.toBeTruthy();
  });
});
