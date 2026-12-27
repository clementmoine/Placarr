import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Worker } from "node:worker_threads";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { openSqliteReadOnly } from "./sqliteIndexHandle";

/** Écrivain dans un autre fil : tient le verrou exclusif puis le relâche. */
async function lockFor(file: string, ms: number): Promise<Worker> {
  const worker = new Worker(
    `const { DatabaseSync } = require("node:sqlite");
     const { parentPort, workerData } = require("node:worker_threads");
     const db = new DatabaseSync(workerData.file);
     db.exec("BEGIN EXCLUSIVE");
     parentPort.postMessage("locked");
     setTimeout(() => { db.exec("COMMIT"); db.close(); }, workerData.ms);`,
    { eval: true, workerData: { file, ms } },
  );
  await new Promise((resolve, reject) => {
    worker.once("message", resolve);
    worker.once("error", reject);
  });
  return worker;
}

describe("lecture pendant une écriture de l'extraction", () => {
  let dir: string;
  let file: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), "live-lock-"));
    file = path.join(dir, "live.sqlite");
    const db = new DatabaseSync(file);
    db.exec("CREATE TABLE t (v TEXT); INSERT INTO t VALUES ('ok')");
    db.close();
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("attend la fin de l'écriture au lieu d'échouer", async () => {
    const db = openSqliteReadOnly(file);
    const worker = await lockFor(file, 300);
    expect(db.prepare("SELECT v FROM t").get()).toEqual({ v: "ok" });
    db.close();
    await worker.terminate();
  });
});
