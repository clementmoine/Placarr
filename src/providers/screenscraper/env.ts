import { readEnv } from "@/lib/env";

export const SCREEN_SCRAPER_ENV_NAMES = [
  "SCREENSCRAPER_DEV_PSEUDO",
  "SCREENSCRAPER_PASSWORD",
];

/** jeuRecherche/jeuInfos can exceed 8s on broad queries (observed ~13s unscoped). */
export const SCREEN_SCRAPER_REQUEST_TIMEOUT_MS = 15_000;

export type ScreenScraperEnv = {
  devId: string;
  devPass: string;
  ssUser: string;
  ssPass: string;
  devDebugPassword: string;
  forceUpdate: boolean;
};

export function getScreenScraperEnv(): ScreenScraperEnv | null {
  const devId = readEnv("SCREENSCRAPER_DEV_PSEUDO") ?? "";
  const devPass = readEnv("SCREENSCRAPER_PASSWORD") ?? "";
  const ssUser = readEnv("SCREENSCRAPER_MEMBER") ?? "";
  const ssPass = readEnv("SCREENSCRAPER_ACCOUNT_PASSWORD") ?? "";
  const devDebugPassword = readEnv("SCREENSCRAPER_DEBUG_PASSWORD") ?? "";

  if (!devId || !devPass) return null;

  return {
    devId,
    devPass,
    ssUser,
    ssPass,
    devDebugPassword,
    forceUpdate: readEnv("SCREENSCRAPER_FORCE_UPDATE") === "1",
  };
}

export function isScreenScraperConfigured(): boolean {
  return Boolean(getScreenScraperEnv());
}

export function buildScreenScraperBaseParams(
  credentials: ScreenScraperEnv,
): Record<string, string> {
  return {
    devid: credentials.devId,
    devpassword: credentials.devPass,
    softname: "Placarr",
    output: "json",
    ...(credentials.ssUser && credentials.ssPass
      ? { ssid: credentials.ssUser, sspassword: credentials.ssPass }
      : {}),
  };
}

export function getScreenScraperDebugParams(
  credentials: ScreenScraperEnv,
): Record<string, string> {
  if (!credentials.forceUpdate || !credentials.devDebugPassword) return {};
  return {
    devdebugpassword: credentials.devDebugPassword,
    forceupdate: "1",
  };
}
