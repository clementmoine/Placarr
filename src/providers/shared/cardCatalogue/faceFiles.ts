import {
  existsSync,
  copyFileSync,
  mkdirSync,
  readdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import type { DbscardsIndexEntry } from "@/providers/shared/tcgcards/list";
import path from "node:path";
import { writeLosslessWebpFile } from "@/lib/media/losslessWebp";
import { curatedDestStale } from "@/providers/shared/curatedCardsInstall";
import { readJsonFile } from "@/lib/fs/jsonFile";
import { imageExtFromBytes } from "@/lib/media/imageBytes";

export function existingHostArt(cardDir: string, host: string): string | null {
  if (!existsSync(cardDir)) return null;
  const re = new RegExp(`^art\\.${host}\\.`, "i");
  return readdirSync(cardDir).find((name) => re.test(name)) ?? null;
}

/**
 * Écrit la face d'un hôte, `art.<hôte>.<ext>` (`.bin` si les octets ne sont
 * pas une image reconnue), et retire l'ancienne face du même hôte sous une
 * autre extension. Rend le nom écrit.
 */
export function writeHostArt(
  cardDir: string,
  host: string,
  buf: Buffer,
  opts: { gif?: boolean } = {},
): string {
  const destName = `art.${host}${imageExtFromBytes(buf, opts) ?? ".bin"}`;
  const re = new RegExp(`^art\\.${host}\\.`, "i");
  mkdirSync(cardDir, { recursive: true });
  for (const name of readdirSync(cardDir)) {
    if (re.test(name) && name !== destName) {
      unlinkSync(path.join(cardDir, name));
    }
  }
  writeFileSync(path.join(cardDir, destName), buf);
  return destName;
}

export async function writeFaceWebp(
  src: string,
  dest: string,
  force?: boolean,
): Promise<boolean> {
  if (!force && !curatedDestStale(src, dest)) return false;
  mkdirSync(path.dirname(dest), { recursive: true });
  if (/\.webp$/i.test(src)) {
    copyFileSync(src, dest);
    return true;
  }
  await writeLosslessWebpFile(src, dest);
  return true;
}

export function isSafeSegment(name: string): boolean {
  return (
    Boolean(name) &&
    !name.startsWith(".") &&
    !name.includes("..") &&
    !name.includes("/") &&
    !name.includes("\\")
  );
}

export function loadCardsIndex(file: string): DbscardsIndexEntry[] {
  if (!existsSync(file)) return [];
  try {
    const raw = readJsonFile(file);
    return Array.isArray(raw) ? (raw as DbscardsIndexEntry[]) : [];
  } catch {
    return [];
  }
}
