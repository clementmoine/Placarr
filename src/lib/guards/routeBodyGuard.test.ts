import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Une route ne lit jamais un corps JSON sans le valider.
 *
 * Avant ce garde, une seule route validait son corps par zod : les autres
 * lisaient `req.json()` et triaient les champs à la main, ou pas du tout — un
 * corps illisible donnait une erreur 500, un champ du mauvais type était
 * ignoré en silence. La lecture passe par `readJsonBody(req, schema)`
 * (`lib/http/requestBody.ts`), qui répond 400.
 *
 * Les fichiers envoyés (`formData()`) ont leur propre contrôle (type, taille,
 * octets) et ne sont pas concernés.
 */
const API_DIR = path.join(process.cwd(), "src/app/api");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.ts$/.test(entry.name) && !/\.test\.ts$/.test(entry.name)
      ? [full]
      : [];
  });
}

/** Noms donnés à la requête dans le fichier (`req`, `request`, `_req`…). */
function requestNames(source: string): string[] {
  const typed = source.matchAll(/\b(\w+)\s*:\s*(?:Next)?Request\b/g);
  return [...new Set([...typed].map((match) => match[1]!))];
}

/** Lectures directes du corps de la requête, hors aide partagée. */
function rawBodyReads(source: string): string[] {
  return requestNames(source).flatMap((name) => {
    const read = new RegExp(
      String.raw`\b${name}\s*(?:\.clone\(\)\s*)?\.(?:json|text|body)\b`,
      "g",
    );
    return [...source.matchAll(read)].map((match) => match[0]);
  });
}

describe("routeBodyGuard", () => {
  it("toute route lit son corps JSON par readJsonBody", () => {
    const raw = sourceFiles(API_DIR).flatMap((file) =>
      rawBodyReads(readFileSync(file, "utf8")).map(
        (read) => `${path.relative(API_DIR, file)} : ${read}`,
      ),
    );
    expect(raw).toEqual([]);
  });

  it("reconnaît une lecture directe, quel que soit le nom de la requête", () => {
    const route = (name: string, type: string, read: string) =>
      `export async function POST(${name}: ${type}) { await ${read}; }`;
    for (const source of [
      route("req", "NextRequest", "req.json()"),
      route("request", "Request", "request.json().catch(() => ({}))"),
      route("r", "NextRequest", "r.clone().json()"),
      route("req", "Request", "req\n    .text()"),
    ]) {
      expect(rawBodyReads(source), source).toHaveLength(1);
    }
    for (const source of [
      route("req", "NextRequest", "readJsonBody(req, schema)"),
      route("req", "NextRequest", "req.formData()"),
      route("req", "NextRequest", "response.json()"),
    ]) {
      expect(rawBodyReads(source), source).toEqual([]);
    }
  });
});
