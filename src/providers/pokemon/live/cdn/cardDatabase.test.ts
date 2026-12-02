import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";

import {
  clientFoilMaskOverrideFromLongForm,
  collectIdentitiesFromConfigCache,
  extractIdentitiesFromBlob,
  extractIdentitiesFromFile,
  liveFoilMaskOverrideMap,
  writeLiveCardsSqlite,
  writeLiveFoilMasksJson,
} from "./cardDatabase";
import { readJsonFile } from "@/lib/fs/jsonFile";

const tmpDirs: string[] = [];

afterEach(() => {
  for (const dir of tmpDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function lp(text: string): Buffer {
  const raw = Buffer.from(text, "utf8");
  if (raw.length >= 128) throw new Error("lp string too long");
  return Buffer.concat([Buffer.from([raw.length]), raw]);
}

function makeBlob(opts: {
  nameEn: string;
  nameFr: string;
  collector: string;
  longForm: string;
  extraSearch: string;
}): Buffer {
  return Buffer.concat([
    Buffer.from("HDR"),
    lp(""),
    lp(opts.nameEn),
    lp(""),
    lp(opts.nameFr),
    lp(""),
    lp(opts.collector),
    lp(""),
    lp(opts.longForm),
    lp(""),
    lp("198"),
    lp(""),
    lp(opts.extraSearch),
    lp(""),
    lp(opts.nameFr),
    lp(""),
    lp("Collision"),
    Buffer.from("TAIL"),
  ]);
}

describe("cardDatabase", () => {
  it("extractIdentitiesFromBlob on synthetic neighbourhood", () => {
    const blob = makeBlob({
      nameEn: "Flittle",
      nameFr: "Flotillon",
      collector: "100",
      longForm: "Flittle_sv1_100_std_Common_NonFoil_None",
      extraSearch: "flotillon collision",
    });
    const rows = extractIdentitiesFromBlob(blob, { lang: "fr" });
    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    expect(row.bundle_stem).toBe("sv1_fr_100");
    expect(row.live_set).toBe("sv1");
    expect(row.num).toBe(100);
    expect(row.variant).toBe("std");
    expect(row.name_en).toBe("Flittle");
    expect(row.name_fr).toBe("Flotillon");
    expect(row.collector_num).toBe("100");
    expect(row.foil_effect).toBe("NonFoil");
    expect(row.foil_mask).toBe("None");
    expect(row.rarity_code).toBe("Common");
  });

  it("extractIdentitiesFromFile on wrapped JSON", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "card-db-"));
    tmpDirs.push(dir);
    const blob = makeBlob({
      nameEn: "Pineco",
      nameFr: "Pomdepik",
      collector: "1",
      longForm: "Pineco_sv1_1_std_Common_NonFoil_None",
      extraSearch: "pomdepik pression",
    });
    const payload = {
      id: "card-database-sv1_1_fr_0.0",
      keys: {
        table: { contentBinary: blob.toString("base64") },
      },
    };
    const filePath = path.join(dir, "card-database-sv1_1_fr_0.0.json");
    fs.writeFileSync(filePath, JSON.stringify(payload), "utf8");
    const rows = extractIdentitiesFromFile(filePath);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.bundle_stem).toBe("sv1_fr_001");
    expect(rows[0]!.name_fr).toBe("Pomdepik");
    expect(rows[0]!.lang).toBe("fr");
  });

  it("writeLiveCardsSqlite", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "card-db-"));
    tmpDirs.push(dir);
    const blob = makeBlob({
      nameEn: "Pineco",
      nameFr: "Pomdepik",
      collector: "1",
      longForm: "Pineco_sv1_1_ph_Common_FlatSilver_Reverse",
      extraSearch: "pomdepik",
    });
    const rows = extractIdentitiesFromBlob(blob, { lang: "fr" });
    const dest = path.join(dir, "catalog.sqlite");
    const meta = writeLiveCardsSqlite(rows, dest);
    expect(meta.rows).toBe(1);
    expect(fs.existsSync(dest)).toBe(true);

    const db = new DatabaseSync(dest, { readOnly: true });
    try {
      const hit = db
        .prepare(
          "SELECT bundle_stem, name_fr, variant FROM live_cards WHERE name_en=?",
        )
        .get("Pineco") as
        { bundle_stem: string; name_fr: string; variant: string } | undefined;
      expect(hit?.bundle_stem).toBe("sv1_fr_001");
      expect(hit?.name_fr).toBe("Pomdepik");
      expect(hit?.variant).toBe("ph");
    } finally {
      db.close();
    }
  });

  it("writeLiveCardsSqlite keeps the EN and FR rows of one card", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "card-db-"));
    tmpDirs.push(dir);
    const blob = makeBlob({
      nameEn: "Pineco",
      nameFr: "Pomdepik",
      collector: "1",
      longForm: "Pineco_sv1_1_ph_Common_FlatSilver_Reverse",
      extraSearch: "pomdepik",
    });
    const rows = [
      ...extractIdentitiesFromBlob(blob, { lang: "en" }),
      ...extractIdentitiesFromBlob(blob, { lang: "fr" }),
    ];
    const dest = path.join(dir, "live.sqlite");
    expect(writeLiveCardsSqlite(rows, dest).rows).toBe(2);

    const db = new DatabaseSync(dest, { readOnly: true });
    try {
      const stems = db
        .prepare("SELECT bundle_stem FROM live_cards ORDER BY lang")
        .all() as { bundle_stem: string }[];
      expect(stems.map((r) => r.bundle_stem)).toEqual([
        "sv1_en_001",
        "sv1_fr_001",
      ]);
    } finally {
      db.close();
    }
  });

  it("collectIdentitiesFromConfigCache keeps one row per card and language", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "card-cache-"));
    tmpDirs.push(dir);
    const blob = makeBlob({
      nameEn: "Pineco",
      nameFr: "Pomdepik",
      collector: "1",
      longForm: "Pineco_sv1_1_ph_Common_FlatSilver_Reverse",
      extraSearch: "pomdepik",
    });
    for (const id of [
      "card-database-sv1_0_en_0.0",
      "card-database-sv1_0_fr_0.0",
      "card-database-sv1_1_fr_0.0",
    ]) {
      const payload = {
        id,
        keys: { table: { contentBinary: blob.toString("base64") } },
      };
      fs.writeFileSync(
        path.join(dir, `${id}.json`),
        JSON.stringify(payload),
        "utf8",
      );
    }
    const rows = collectIdentitiesFromConfigCache(dir);
    expect(rows.map((r) => r.bundle_stem).sort()).toEqual([
      "sv1_en_001",
      "sv1_fr_001",
    ]);
  });

  it("writeLiveCardsSqlite replaces atomically while a reader holds the old file", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "card-db-lock-"));
    tmpDirs.push(dir);
    const dest = path.join(dir, "catalog.sqlite");

    const first = extractIdentitiesFromBlob(
      makeBlob({
        nameEn: "Pineco",
        nameFr: "Pomdepik",
        collector: "1",
        longForm: "Pineco_sv1_1_ph_Common_FlatSilver_Reverse",
        extraSearch: "pomdepik",
      }),
      { lang: "fr" },
    );
    writeLiveCardsSqlite(first, dest);

    // Seed card_foil on the live file (preserved across rewrite).
    {
      const seed = new DatabaseSync(dest);
      try {
        seed.exec(`
          CREATE TABLE card_foil (
            bundle_id TEXT NOT NULL,
            variant TEXT NOT NULL,
            card_tex TEXT,
            mask_tex TEXT,
            etch_tex TEXT,
            cold_foil_tex TEXT,
            foil TEXT,
            shader TEXT,
            PRIMARY KEY (bundle_id, variant)
          );
        `);
        seed
          .prepare(
            `INSERT INTO card_foil
              (bundle_id, variant, card_tex, mask_tex, etch_tex, cold_foil_tex, foil, shader)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run("sv1_fr_001", "ph", "c", "m", "e", "cf", "f", "s");
      } finally {
        seed.close();
      }
    }

    const reader = new DatabaseSync(dest, { readOnly: true });
    try {
      const second = extractIdentitiesFromBlob(
        makeBlob({
          nameEn: "Oddish",
          nameFr: "Mystherbe",
          collector: "2",
          longForm: "Oddish_sv1_2_std_Common_None_None",
          extraSearch: "mystherbe",
        }),
        { lang: "fr" },
      );
      expect(() => writeLiveCardsSqlite(second, dest)).not.toThrow();
      expect(fs.existsSync(`${dest}.tmp`)).toBe(false);

      // Old handle still sees the first snapshot (prior inode).
      const stale = reader
        .prepare("SELECT name_en FROM live_cards")
        .all() as Array<{ name_en: string }>;
      expect(stale.map((r) => r.name_en)).toEqual(["Pineco"]);
    } finally {
      reader.close();
    }

    const fresh = new DatabaseSync(dest, { readOnly: true });
    try {
      const names = (
        fresh.prepare("SELECT name_en FROM live_cards").all() as Array<{
          name_en: string;
        }>
      ).map((r) => r.name_en);
      expect(names).toEqual(["Oddish"]);
      const foil = fresh
        .prepare(
          "SELECT bundle_id, variant, shader FROM card_foil WHERE bundle_id=?",
        )
        .get("sv1_fr_001") as
        { bundle_id: string; variant: string; shader: string } | undefined;
      expect(foil).toEqual({
        bundle_id: "sv1_fr_001",
        variant: "ph",
        shader: "s",
      });
    } finally {
      fresh.close();
    }
  });

  it("recovers CastAndCure / Poké Ball laminate from longForm suffixes", () => {
    expect(
      clientFoilMaskOverrideFromLongForm(
        "Rampardosex_me5_45_std_DoubleRare_SunPillar_Holo_CastAndCure_SouthernCross",
        "Holo",
      ),
    ).toBe("CastAndCure");
    expect(
      clientFoilMaskOverrideFromLongForm(
        "Sewaddle_rsv10-5_1_sph_PokeBallCommon_FlatSilver_Reverse_CastAndCure_SVPokeBall",
        "Reverse",
      ),
    ).toBe("ReverseLaminatePokeBall");
    expect(
      clientFoilMaskOverrideFromLongForm(
        "Sewaddle_rsv10-5_1_mph_MasterBallCommon_FlatSilver_Reverse_CastAndCure_SVMasterBall",
        "Reverse",
      ),
    ).toBe("ReverseLaminateMasterBall");
    const blob = makeBlob({
      nameEn: "Rampardos ex",
      nameFr: "Charkos-ex",
      collector: "45",
      longForm:
        "Rampardosex_me5_45_std_DoubleRare_SunPillar_Holo_CastAndCure_SouthernCross",
      extraSearch: "charkos",
    });
    const rows = extractIdentitiesFromBlob(blob, { lang: "fr" });
    expect(rows[0]!.foil_mask).toBe("CastAndCure");
    expect(rows[0]!.foil_effect).toBe("SunPillar");
    expect(rows[0]!.long_form_id).toContain("CastAndCure_SouthernCross");
  });

  it("liveFoilMaskOverrideMap / writeLiveFoilMasksJson", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foil-masks-"));
    tmpDirs.push(dir);
    const rows = [
      {
        bundle_stem: "me5_fr_045",
        live_set: "me5",
        num: 45,
        lang: "fr",
        variant: "std",
        // Stored foil_mask stayed Holo; CC lives in the longForm suffix.
        long_form_id:
          "Rampardosex_me5_45_std_DoubleRare_SunPillar_Holo_CastAndCure_SouthernCross",
        card_id: "",
        name_en: "",
        name_fr: "",
        collector_num: "45",
        foil_effect: "SunPillar",
        foil_mask: "Holo",
        rarity_code: "",
        set_code: "",
      },
      {
        bundle_stem: "sv1_fr_001",
        live_set: "sv1",
        num: 1,
        lang: "fr",
        variant: "ph",
        long_form_id: "y_Reverse",
        card_id: "",
        name_en: "",
        name_fr: "",
        collector_num: "1",
        foil_effect: "FlatSilver",
        foil_mask: "Reverse",
        rarity_code: "",
        set_code: "",
      },
    ];
    expect(liveFoilMaskOverrideMap(rows)).toEqual({
      "me5_fr_045::std": "CastAndCure",
    });
    const dest = path.join(dir, "liveFoilMasks.json");
    expect(writeLiveFoilMasksJson(rows, dest).entries).toBe(1);
    expect(readJsonFile(dest)).toEqual({
      "me5_fr_045::std": "CastAndCure",
    });
  });
});
