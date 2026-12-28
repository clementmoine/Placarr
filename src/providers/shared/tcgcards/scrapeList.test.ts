import {
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { writeJsonFile } from "@/lib/fs/jsonFile";

const httpGet = vi.hoisted(() => vi.fn());
vi.mock("@/lib/http/httpClient", () => ({ httpGet }));
vi.mock("./list", async (original) => ({
  ...(await original<typeof import("./list")>()),
  parseDbscardsListPage: (html: string) =>
    html
      .split(" ")
      .filter(Boolean)
      .map((slug) => ({ slug })),
}));

import { DBSCARDS_LIST_MAX_AGE_MS, scrapeDbscardsIndex } from "./scrapeList";

let dir: string;
let file: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "cards-list-"));
  file = path.join(dir, "list.json");
  httpGet.mockReset();
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Une réponse par page : son contenu, ou l'état HTTP d'une panne (0 : réseau). */
function serve(pages: readonly (string | number)[]) {
  for (const page of pages) {
    if (typeof page === "string") httpGet.mockResolvedValueOnce({ data: page });
    else
      httpGet.mockRejectedValueOnce(
        Object.assign(new Error("panne"), { response: { status: page } }),
      );
  }
}
const crawl = () =>
  scrapeDbscardsIndex({ packId: "demo", indexPath: file, delayMs: 0 });
const slugs = () =>
  (JSON.parse(readFileSync(file, "utf8")) as { slug: string }[]).map(
    (row) => row.slug,
  );
function held(...names: string[]) {
  writeJsonFile(
    file,
    names.map((slug) => ({ slug })),
  );
  const old = new Date(Date.now() - 2 * DBSCARDS_LIST_MAX_AGE_MS);
  utimesSync(file, old, old);
}

describe("scrapeDbscardsIndex", () => {
  it("remplace la liste quand le site la donne jusqu'au bout", async () => {
    held("a", "retirée");
    serve(["a b", "c", "", ""]);
    expect(await crawl()).toMatchObject({ cards: 3, pages: 2 });
    expect(slugs()).toEqual(["a", "b", "c"]);
  });

  it("prend une page absente pour la fin, pas pour une panne", async () => {
    held("retirée");
    serve(["a", 404, 404]);
    await crawl();
    expect(slugs()).toEqual(["a"]);
  });

  it("garde les cartes déjà connues quand le site tombe en route", async () => {
    held("a", "b", "c", "d");
    serve(["a b", 0, 0]);
    expect(await crawl()).toMatchObject({ cards: 4, incomplete: true });
    expect(slugs()).toEqual(["a", "b", "c", "d"]);
    // Pas « fraîche » : la prochaine Sync la relit.
    const age = Date.now() - statSync(file).mtimeMs;
    expect(age).toBeGreaterThan(DBSCARDS_LIST_MAX_AGE_MS);
  });

  it("ne vide pas la liste d'un site qui ne répond pas", async () => {
    held("a", "b");
    serve([503, 503]);
    expect(await crawl()).toMatchObject({ cards: 2, incomplete: true });
    expect(slugs()).toEqual(["a", "b"]);
  });
});
