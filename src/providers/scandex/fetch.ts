import { httpGet, isAxiosError } from "@/lib/http/httpClient";
import { readEnv } from "@/lib/env";
import { createLog } from "@/lib/log";

const scanDexLog = createLog("ScanDex");

export interface ScanDexLookupResult {
  id: number;
  source: string;
  igdb_metadata?: {
    id: number;
    name: string;
    platform?: {
      id: number;
      name: string;
    } | null;
  } | null;
}

type ScanDexLookupOptions = {
  timeoutMs?: number;
  suppressNotFoundLog?: boolean;
};

export async function fetchFromScanDex(
  barcode: string,
  options: ScanDexLookupOptions = {},
): Promise<ScanDexLookupResult | null> {
  const cleanedBarcode = barcode.replace(/[^\d]/g, "").trim();
  if (!cleanedBarcode) return null;

  const token = readEnv("SCANDEX_ACCESS_TOKEN");
  if (!token) {
    scanDexLog.warn("Access token not configured in environment variables.");
    return null;
  }

  try {
    const res = await httpGet<ScanDexLookupResult>(
      "https://scandex.gamery.app/api/v2/lookup",
      {
        params: { value: cleanedBarcode },
        headers: {
          Authorization: `Bearer ${token}`,
        },
        timeout: options.timeoutMs ?? 5000,
      },
    );
    return res.data ?? null;
  } catch (error: unknown) {
    if (isAxiosError(error) && error.response?.status === 404) {
      if (!options.suppressNotFoundLog) {
        scanDexLog.info(`Barcode "${cleanedBarcode}" not found (404).`);
      }
    } else {
      const message = error instanceof Error ? error.message : String(error);
      scanDexLog.error(`Error fetching barcode "${cleanedBarcode}":`, message);
    }
    return null;
  }
}
