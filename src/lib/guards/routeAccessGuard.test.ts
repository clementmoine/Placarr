import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Une route qui écrit dit qui a le droit d'écrire.
 *
 * La lecture est publique dans Placarr ; l'écriture demande le propriétaire
 * déverrouillé. Avant ce garde, une aide unique devinait le niveau d'accès
 * d'après la méthode HTTP, et chaque route recopiait à la main le refus des
 * invités. Désormais chaque méthode déclare son niveau
 * (`lib/auth/session.ts`) :
 *
 * - `readSession()` — lecture publique, `GET` / `HEAD` seulement ;
 * - `requireOwner()` — écriture ;
 * - `requireAdmin()` (ou `requireCatalogueRequest`, qui l'appelle) —
 *   administration.
 *
 * Une méthode `POST` / `PUT` / `PATCH` / `DELETE` sans `requireOwner` ni
 * `requireAdmin` est une écriture ouverte à tous : c'est ce que ce garde
 * refuse.
 */
const API_DIR = path.join(process.cwd(), "src/app/api");

const WRITE_METHODS = ["POST", "PUT", "PATCH", "DELETE"] as const;
const WRITE_ACCESS = /\b(requireOwner|requireAdmin|requireCatalogueRequest)\(/;

/**
 * Méthodes d'écriture qui ne passent pas par `requireOwner` / `requireAdmin`,
 * avec leur raison. À ne pas allonger : une nouvelle route d'écriture
 * déclare son accès.
 */
const EXPLICIT_WRITES: Record<string, string> = {
  // Inscription : par nature sans session ; fermée dès qu'un compte existe,
  // et limitée par adresse.
  "auth/register/route.ts POST": "inscription publique",
  // Changement du mot de passe : lit la session et le jeton elle-même
  // (401 sans session, 403 pour un invité).
  "users/route.ts PATCH": "session et jeton vérifiés sur place",
};

function routeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return routeFiles(full);
    return entry.name === "route.ts" ? [full] : [];
  });
}

/** Corps de chaque méthode exportée d'un fichier de route. */
function methodBodies(source: string): Array<{ method: string; body: string }> {
  const parts = source.split(
    /^(?=export async function (?:GET|HEAD|POST|PUT|PATCH|DELETE)\b)/m,
  );
  return parts.flatMap((part) => {
    const match = /^export async function ([A-Z]+)\b/.exec(part);
    return match ? [{ method: match[1]!, body: part }] : [];
  });
}

const routes = routeFiles(API_DIR).map((file) => ({
  name: path.relative(API_DIR, file).split(path.sep).join("/"),
  source: readFileSync(file, "utf8"),
}));

describe("routeAccessGuard", () => {
  it("toute méthode d'écriture exige le propriétaire ou l'admin", () => {
    const open: string[] = [];
    for (const route of routes) {
      for (const { method, body } of methodBodies(route.source)) {
        if (!(WRITE_METHODS as readonly string[]).includes(method)) continue;
        const key = `${route.name} ${method}`;
        if (key in EXPLICIT_WRITES) continue;
        if (!WRITE_ACCESS.test(body)) open.push(key);
      }
    }
    expect(open).toEqual([]);
  });

  it("aucune écriture ne se contente de la lecture publique", () => {
    const wrong: string[] = [];
    for (const route of routes) {
      for (const { method, body } of methodBodies(route.source)) {
        if (!(WRITE_METHODS as readonly string[]).includes(method)) continue;
        if (/\breadSession\(/.test(body)) wrong.push(`${route.name} ${method}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it("les exceptions déclarées existent encore", () => {
    const known = new Set(
      routes.flatMap((route) =>
        methodBodies(route.source).map(
          ({ method }) => `${route.name} ${method}`,
        ),
      ),
    );
    expect(
      Object.keys(EXPLICIT_WRITES).filter((key) => !known.has(key)),
    ).toEqual([]);
  });

  it("l'ancienne aide qui devinait l'accès d'après la méthode ne revient pas", () => {
    const users = routes
      .filter((route) => /\brequireGuestOrHigher\b/.test(route.source))
      .map((route) => route.name);
    expect(users).toEqual([]);
  });
});
