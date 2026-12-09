/**
 * Dump Rainier CDN ``manifest_<locale>_<bucket>`` UnityFS → JSON.
 * Node port of ``unity/dump_cdn_manifest.py`` (ADR-021 phase A).
 */

import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";

import { httpGet } from "@/lib/http/httpClient";
import { parseAssetManifestEntries } from "@/lib/unity/assetManifest";
import type { CdnManifestDump, ManifestAssetEntry } from "./cdnManifest";
import { DEFAULT_UA } from ".";
import { normalizeContentBase } from "../gameSettings";
import { readJsonFile } from "@/lib/fs/jsonFile";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

export function manifestUrl(
  contentBase: string,
  bucket: string,
  locale: string,
): string {
  const base = normalizeContentBase(contentBase);
  return `${base}${bucket}/manifest_${locale}_${bucket}`;
}

export function directoriesFromDirsManifest(dirsManifest: string): string[] {
  if (!existsSync(dirsManifest)) return [];
  try {
    const raw = readJsonFile<{
      keys?: { manifest?: { contentString?: string } };
    }>(dirsManifest);
    const inner = JSON.parse(raw.keys?.manifest?.contentString ?? "{}") as {
      directories?: unknown[];
    };
    return (inner.directories ?? []).map(String);
  } catch {
    return [];
  }
}

export function resolveBuckets(
  bucketsArg: string | undefined,
  fallback: string,
  dirsManifest: string | undefined,
  extraBuckets?: readonly string[],
): string[] {
  const extras = (extraBuckets ?? []).map((s) => s.trim()).filter(Boolean);
  if (!bucketsArg) {
    return extras.length ? [...new Set([fallback, ...extras])] : [fallback];
  }
  if (bucketsArg.trim().toLowerCase() !== "all") {
    const listed = bucketsArg
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return extras.length ? [...new Set([...listed, ...extras])] : listed;
  }
  // ``all``: prefer ADB asset-bundle-manifest dirs; cold-start = fallback ∪ extras
  // (CDN epoch probe) when the manifest is absent.
  if (dirsManifest && existsSync(dirsManifest)) {
    const dirs = directoriesFromDirsManifest(dirsManifest);
    const base = dirs.length ? dirs : [fallback];
    return extras.length ? [...new Set([...base, ...extras])] : base;
  }
  return extras.length ? [...new Set([fallback, ...extras])] : [fallback];
}

async function fetchBytes(url: string, timeoutMs: number): Promise<Uint8Array> {
  const res = await httpGet<ArrayBuffer>(url, {
    responseType: "arraybuffer",
    timeout: timeoutMs,
    headers: { "User-Agent": DEFAULT_UA },
    noDedup: true,
  });
  return new Uint8Array(res.data);
}

export type DumpCdnManifestOpts = {
  contentBase: string;
  bucket?: string;
  locale?: string;
  buckets?: string;
  locales?: string;
  out?: string;
  outDir?: string;
  dirsManifest?: string;
  /** Probed / extra epochs merged into the bucket list (dated Live drops). */
  extraBuckets?: readonly string[];
  skipExisting?: boolean;
  timeoutMs?: number;
};

export type DumpCdnManifestResult = {
  ok: boolean;
  buckets: number;
  locales: number;
  written: number;
  failed: { bucket: string; locale: string; error: string }[];
  assetRows: number;
};

export async function dumpCdnManifests(
  opts: DumpCdnManifestOpts,
): Promise<DumpCdnManifestResult> {
  if (!opts.out && !opts.outDir) {
    throw new Error("one of out / outDir is required");
  }
  const contentBase = normalizeContentBase(opts.contentBase);
  const buckets = resolveBuckets(
    opts.buckets,
    opts.bucket ?? "10101_0000",
    opts.dirsManifest,
    opts.extraBuckets,
  );
  const locales = opts.locales
    ? opts.locales
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : [opts.locale ?? "fr"];
  const single =
    Boolean(opts.out) && buckets.length === 1 && locales.length === 1;
  const timeoutMs = opts.timeoutMs ?? 60_000;

  const written: string[] = [];
  const failed: DumpCdnManifestResult["failed"] = [];
  let total = 0;
  let done = 0;
  const planned = buckets.length * locales.length;

  for (const bucket of buckets) {
    for (const locale of locales) {
      const outPath = single
        ? (opts.out as string)
        : path.join(opts.outDir as string, `manifest_${locale}_${bucket}.json`);
      if (opts.skipExisting && existsSync(outPath)) {
        done += 1;
        continue;
      }
      const url = manifestUrl(contentBase, bucket, locale);
      let data: Uint8Array;
      try {
        data = await fetchBytes(url, timeoutMs);
      } catch (err) {
        failed.push({
          bucket,
          locale,
          error: err instanceof Error ? err.message : String(err),
        });
        done += 1;
        continue;
      }
      if (
        data.length < 7 ||
        String.fromCharCode(...data.subarray(0, 7)) !== "UnityFS"
      ) {
        failed.push({ bucket, locale, error: "not-unityfs" });
        done += 1;
        continue;
      }
      const entries = parseAssetManifestEntries(data);
      const dump: CdnManifestDump = {
        contentBase,
        bucket,
        locale,
        assetCount: entries.length,
        assets: entries.map((e) => e.name),
        entries: entries.map((e): ManifestAssetEntry => ({
          name: e.name,
          crc: e.crc,
          hash: e.hash,
          dependencies: e.dependencies,
        })),
        source: url,
      };
      mkdirSync(path.dirname(outPath), { recursive: true });
      // Compact JSON — pretty 6–7MB × 6 langs blocked the event loop on write.
      writeFileSync(outPath, `${JSON.stringify(dump)}\n`, "utf8");
      written.push(outPath);
      total += entries.length;
      done += 1;
      rawLog.info(`  [ok] ${locale}/${bucket} assets=${entries.length}`);
      // UnityFS parse + big write are sync — yield so foil heartbeats can run.
      if (done % 2 === 0 || done === planned) {
        await new Promise<void>((r) => setImmediate(r));
      }
    }
  }

  return {
    ok: failed.length === 0 || written.length > 0,
    buckets: buckets.length,
    locales: locales.length,
    written: written.length,
    failed,
    assetRows: total,
  };
}
