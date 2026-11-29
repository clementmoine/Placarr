import { describe, expect, it } from "vitest";

import {
  buildScreenScraperBaseParams,
  getScreenScraperDebugParams,
  getScreenScraperEnv,
  SCREEN_SCRAPER_REQUEST_TIMEOUT_MS,
} from "./env";

describe("ScreenScraper env", () => {
  it("exposes a request timeout above the legacy 8s cap", () => {
    expect(SCREEN_SCRAPER_REQUEST_TIMEOUT_MS).toBeGreaterThan(8_000);
  });

  it("builds base API params from dev credentials", () => {
    const keys = [
      "SCREENSCRAPER_DEV_PSEUDO",
      "SCREENSCRAPER_PASSWORD",
      "SCREENSCRAPER_MEMBER",
      "SCREENSCRAPER_ACCOUNT_PASSWORD",
      "SCREENSCRAPER_DEBUG_PASSWORD",
    ] as const;
    const previous = Object.fromEntries(
      keys.map((key) => [key, process.env[key]]),
    );
    process.env.SCREENSCRAPER_DEV_PSEUDO = "dev-pseudo";
    process.env.SCREENSCRAPER_PASSWORD = "dev-pass";
    delete process.env.SCREENSCRAPER_MEMBER;
    delete process.env.SCREENSCRAPER_ACCOUNT_PASSWORD;
    delete process.env.SCREENSCRAPER_DEBUG_PASSWORD;

    try {
      const credentials = getScreenScraperEnv();
      expect(credentials).not.toBeNull();
      if (!credentials) return;

      expect(buildScreenScraperBaseParams(credentials)).toEqual({
        devid: "dev-pseudo",
        devpassword: "dev-pass",
        softname: "Placarr",
        output: "json",
      });
    } finally {
      for (const key of keys) {
        const value = previous[key];
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  it("includes member credentials when configured", () => {
    const keys = [
      "SCREENSCRAPER_DEV_PSEUDO",
      "SCREENSCRAPER_PASSWORD",
      "SCREENSCRAPER_MEMBER",
      "SCREENSCRAPER_ACCOUNT_PASSWORD",
      "SCREENSCRAPER_DEBUG_PASSWORD",
    ] as const;
    const previous = Object.fromEntries(
      keys.map((key) => [key, process.env[key]]),
    );
    process.env.SCREENSCRAPER_DEV_PSEUDO = "dev-pseudo";
    process.env.SCREENSCRAPER_PASSWORD = "dev-pass";
    process.env.SCREENSCRAPER_MEMBER = "member";
    process.env.SCREENSCRAPER_ACCOUNT_PASSWORD = "account-pass";
    delete process.env.SCREENSCRAPER_DEBUG_PASSWORD;

    try {
      const credentials = getScreenScraperEnv();
      expect(credentials).not.toBeNull();
      if (!credentials) return;

      expect(buildScreenScraperBaseParams(credentials)).toEqual({
        devid: "dev-pseudo",
        devpassword: "dev-pass",
        softname: "Placarr",
        output: "json",
        ssid: "member",
        sspassword: "account-pass",
      });
    } finally {
      for (const key of keys) {
        const value = previous[key];
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  it("does not accept the previous env variable names", () => {
    const keys = [
      "SCREENSCRAPER_DEV_ID",
      "SCREENSCRAPER_DEV_PASSWORD",
      "SCREENSCRAPER_USER",
      "SCREENSCRAPER_DEV_PSEUDO",
      "SCREENSCRAPER_PASSWORD",
    ] as const;
    const previous = Object.fromEntries(
      keys.map((key) => [key, process.env[key]]),
    );
    process.env.SCREENSCRAPER_DEV_ID = "old-id";
    process.env.SCREENSCRAPER_DEV_PASSWORD = "old-pass";
    process.env.SCREENSCRAPER_USER = "old-member";
    delete process.env.SCREENSCRAPER_DEV_PSEUDO;
    delete process.env.SCREENSCRAPER_PASSWORD;

    try {
      expect(getScreenScraperEnv()).toBeNull();
    } finally {
      for (const key of keys) {
        const value = previous[key];
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  it("uses DebugPassword only for force-update requests", () => {
    const keys = [
      "SCREENSCRAPER_DEV_PSEUDO",
      "SCREENSCRAPER_PASSWORD",
      "SCREENSCRAPER_DEBUG_PASSWORD",
      "SCREENSCRAPER_DEV_DEBUG_PASSWORD",
      "SCREENSCRAPER_FORCE_UPDATE",
    ] as const;
    const previous = Object.fromEntries(
      keys.map((key) => [key, process.env[key]]),
    );
    process.env.SCREENSCRAPER_DEV_PSEUDO = "dev-pseudo";
    process.env.SCREENSCRAPER_PASSWORD = "dev-pass";
    process.env.SCREENSCRAPER_DEBUG_PASSWORD = "debug-pass";
    delete process.env.SCREENSCRAPER_DEV_DEBUG_PASSWORD;
    process.env.SCREENSCRAPER_FORCE_UPDATE = "1";

    try {
      const credentials = getScreenScraperEnv();
      expect(credentials).not.toBeNull();
      if (!credentials) return;

      expect(buildScreenScraperBaseParams(credentials)).not.toHaveProperty(
        "devdebugpassword",
      );
      expect(getScreenScraperDebugParams(credentials)).toEqual({
        devdebugpassword: "debug-pass",
        forceupdate: "1",
      });
    } finally {
      for (const key of keys) {
        const value = previous[key];
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});
