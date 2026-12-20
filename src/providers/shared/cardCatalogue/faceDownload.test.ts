import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { downloadCardFaceBytes } from "./faceInstall";

// Une face JPEG : les trois premiers octets suffisent à la reconnaître.
const JPEG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.alloc(4_000, 1),
]);
// Une page d'erreur servie en 200 à la place de l'image.
const HTML = Buffer.from(`<html><body>${"x".repeat(4_000)}</body></html>`);

let server: Server;
let base = "";
const seen: IncomingHttpHeaders[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    seen.push(req.headers);
    if (req.url === "/face.jpg") {
      res.writeHead(200, { "content-type": "image/jpeg" });
      res.end(JPEG);
    } else if (req.url === "/page.jpg") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(HTML);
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

describe("downloadCardFaceBytes", () => {
  it("rend les octets de la face, avec Referer, Accept et en-têtes du site", async () => {
    seen.length = 0;
    const buf = await downloadCardFaceBytes(`${base}/face.jpg`, {
      referer: "https://site.test/",
      accept: "*/*",
      headers: { Origin: "https://site.test" },
      minBytes: 1_000,
    });
    expect(buf?.equals(JPEG)).toBe(true);
    expect(seen[0]?.referer).toBe("https://site.test/");
    expect(seen[0]?.accept).toBe("*/*");
    expect(seen[0]?.origin).toBe("https://site.test");
  });

  it("garde l'Accept image par défaut", async () => {
    seen.length = 0;
    await downloadCardFaceBytes(`${base}/face.jpg`);
    expect(seen[0]?.accept).toBe("image/*,*/*;q=0.8");
  });

  it("refuse une page qui n'est pas une image quand l'appelant l'exige", async () => {
    const url = `${base}/page.jpg`;
    expect(
      await downloadCardFaceBytes(url, { minBytes: 1_000 }),
    ).not.toBeNull();
    expect(
      await downloadCardFaceBytes(url, { minBytes: 1_000, requireImage: true }),
    ).toBeNull();
  });

  it("refuse une face trop petite et une 404", async () => {
    expect(
      await downloadCardFaceBytes(`${base}/face.jpg`, { minBytes: 10_000 }),
    ).toBeNull();
    expect(await downloadCardFaceBytes(`${base}/absent.jpg`)).toBeNull();
  });
});
