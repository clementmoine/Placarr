import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { readJsonFile } from "@/lib/fs/jsonFile";

const httpGet = vi.hoisted(() => vi.fn());
vi.mock("@/lib/http/httpClient", () => ({ httpGet }));

import {
  dbsJccCarddassFrNamesLedgerPath,
  harvestCarddassFrDbzNames,
  type CarddassFrNameRow,
} from "./carddassFrNames";

const NAME_PAGE = "<title>carte</title>";

describe("noms carddass.fr (Wayback)", () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "jcc-names-"));
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  });

  it("ne relit que les captures manquantes et garde les noms connus", async () => {
    vi.stubEnv("PLACARR_DATA_DIR", root);
    httpGet.mockResolvedValue({ data: NAME_PAGE });
    const cold = await harvestCarddassFrDbzNames({ limit: 2, delayMs: 0 });
    expect(httpGet).toHaveBeenCalledTimes(2);
    // La page d'essai n'a pas de nom : rien n'est écrit, rien n'est inventé.
    expect(cold.names).toBe(0);

    const urls = httpGet.mock.calls.map((call) => String(call[0]));
    const { writeJsonFile } = await import("@/lib/fs/jsonFile");
    const known: CarddassFrNameRow[] = urls.map((waybackUrl, i) => ({
      printed: `D-${i + 1}`,
      number: `d000${i + 1}`,
      setHint: "part1",
      name: `Nom ${i + 1}`,
      waybackUrl,
      timestamp: "2007",
    }));
    writeJsonFile(dbsJccCarddassFrNamesLedgerPath(), { names: known });
    httpGet.mockClear();
    httpGet.mockRejectedValue(new Error("503"));
    const again = await harvestCarddassFrDbzNames({ limit: 1, delayMs: 0 });
    expect(urls).not.toContain(String(httpGet.mock.calls[0]?.[0]));
    expect(again.names).toBe(2);
    expect(
      readJsonFile<{ names: CarddassFrNameRow[] }>(
        dbsJccCarddassFrNamesLedgerPath(),
      ).names,
    ).toEqual(known);
  });
});
