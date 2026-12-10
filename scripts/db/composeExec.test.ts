import { describe, expect, it } from "vitest";

import {
  assertDatabaseName,
  backupDir,
  dumpName,
  latestDump,
  restoreTarget,
  timeoutMessage,
} from "./composeExec";

describe("sauvegardes Postgres sans dossier monté", () => {
  it("nomme le dump comme backup.sh, en UTC", () => {
    expect(dumpName(new Date("2026-12-10T08:05:09.123Z"))).toBe(
      "placarr-20261210-080509.dump",
    );
  });

  it("prend le dump le plus récent et ignore le reste", () => {
    expect(
      latestDump([
        "placarr-20261209-200929.dump",
        ".partial",
        "placarr-20261210-081010.dump",
        "notes.txt",
      ]),
    ).toBe("placarr-20261210-081010.dump");
    expect(latestDump([".partial"])).toBeNull();
  });

  it("suit PLACARR_BACKUP_DIR comme compose.yml", () => {
    expect(backupDir({})).toBe("backups/postgres");
    expect(backupDir({ PLACARR_BACKUP_DIR: "/Volumes/nas/pg" })).toBe(
      "/Volumes/nas/pg",
    );
  });

  it("refuse un nom de base qui sortirait de la commande SQL", () => {
    expect(assertDatabaseName("placarr_restore_test")).toBe(
      "placarr_restore_test",
    );
    expect(() => assertDatabaseName('x"; DROP DATABASE placarr; --')).toThrow();
  });

  it("dit quoi faire quand Docker ne répond pas", () => {
    expect(timeoutMessage("pg_dump", 600_000)).toContain(
      "redémarrer Docker Desktop",
    );
  });

  it("n'écrase la base vivante qu'avec FORCE=1", () => {
    expect(restoreTarget(undefined, "placarr", false)).toBe(
      "placarr_restore_test",
    );
    expect(() => restoreTarget("placarr", "placarr", false)).toThrow(/FORCE=1/);
    expect(restoreTarget("placarr", "placarr", true)).toBe("placarr");
  });
});
