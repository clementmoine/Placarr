import {
  existsSync,
  readFileSync,
  copyFileSync,
  mkdirSync,
  readdirSync,
} from "node:fs";
import type { DbscardsIndexEntry } from "@/providers/shared/tcgcards/list";
import path from "node:path";
import { writeLosslessWebpFile } from "@/lib/media/losslessWebp";
import { curatedDestStale } from "@/providers/shared/curatedCardsInstall";

export function existingHostArt(cardDir: string, host: string): string | null {
  if (!existsSync(cardDir)) return null;
  const re = new RegExp(`^art\\.${host}\\.`, "i");
  return readdirSync(cardDir).find((name) => re.test(name)) ?? null;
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
    const raw = JSON.parse(readFileSync(file, "utf8")) as unknown;
    return Array.isArray(raw) ? (raw as DbscardsIndexEntry[]) : [];
  } catch {
    return [];
  }
}
