import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  limitlessJaLocalId,
  parseLimitlessJaIndex,
  parseLimitlessJaSet,
  readLimitlessJaSets,
  refreshLimitlessJaSets,
} from "./japaneseSets";

const INDEX = `<table>
<tr><th>Name</th><th>Release Date</th></tr>
<tr><th class="sub-heading" colspan=4>Black & White</th></tr>
<tr>
  <td><a href="/cards/jp/BW1w"><img alt="BW1w"> White Collection <span class="code annotation">BW1w</span></a></td>
  <td><a href="/cards/jp/BW1w">17 Dec 10</a></td>
  <td><a href="/cards/jp/BW1w">54</a></td>
</tr>
<tr>
  <td><a href="/cards/jp/BWP"> BW Promos <span class="code annotation">BWP</span></a></td>
  <td><a href="/cards/jp/BWP"></a></td>
</tr></table>`;

const page = (label: string) => `<table>
<tr><th>Set</th><th>No.</th></tr>
<tr data-hover="https://x/BW1w_1.png">
  <td><span class="card-set" data-tooltip="${label}">BW1w</span></td>
  <td><a href="/cards/jp/BW1w/1">1</a></td>
  <td><a href="/cards/jp/BW1w/1">ツタージャ</a></td>
  <td><a href="/cards/jp/BW1w/1">Common</a></td>
</tr></table>`;

describe("listes japonaises de Limitless", () => {
  it("lit le code et la date de chaque série", () => {
    expect(parseLimitlessJaIndex(INDEX)).toEqual([
      { code: "BW1w", nameEn: "White Collection", releasedAt: "2010-12-17" },
      { code: "BWP", nameEn: "BW Promos", releasedAt: null },
    ]);
  });

  it("garde le nom de l'extension sans « paquet d'extension »", () => {
    expect(
      parseLimitlessJaSet(page("拡張パック「ホワイトコレクション」")),
    ).toEqual({
      name: "ホワイトコレクション",
      cards: [{ number: "1", title: "ツタージャ" }],
    });
    expect(parseLimitlessJaSet(page("スタートデッキ100"))?.name).toBe(
      "スタートデッキ100",
    );
    expect(parseLimitlessJaSet("<html></html>")).toBeNull();
  });

  it("écrit le numéro comme le catalogue", () => {
    expect(
      ["1", "123", "22a", "R", "r", "NAN7"].map(limitlessJaLocalId),
    ).toEqual(["001", "123", "022A", "FIR", "FIR", "NAN7"]);
  });
});

describe("relecture", () => {
  let root = "";
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "placarr-lim-"));
    vi.stubEnv("PLACARR_DATA_DIR", root);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("ne redemande pas une série ancienne", async () => {
    const asked: string[] = [];
    const fetchHtml = async (url: string) => {
      asked.push(url);
      if (url.endsWith("/cards/jp")) return INDEX;
      return url.includes("BW1w") ? page("拡張パック「X」") : null;
    };
    await refreshLimitlessJaSets({ fetchHtml, delayMs: 0 });
    expect(readLimitlessJaSets().map((set) => set.code)).toEqual(["BW1w"]);
    asked.length = 0;
    await refreshLimitlessJaSets({ fetchHtml, delayMs: 0 });
    expect(asked.filter((url) => url.includes("BW1w"))).toEqual([]);
  });
});
