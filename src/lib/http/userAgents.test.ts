import { describe, expect, it } from "vitest";

import {
  BROWSER_ACCEPT_LANGUAGE,
  BROWSER_HTML_ACCEPT,
  BROWSER_JSON_ACCEPT,
  CHROME_USER_AGENT,
  browserHeaders,
} from "@/lib/http/userAgents";

describe("browserHeaders", () => {
  it("décrit une page HTML en français par défaut", () => {
    expect(browserHeaders("html")).toEqual({
      "User-Agent": CHROME_USER_AGENT,
      Accept: BROWSER_HTML_ACCEPT,
      "Accept-Language": BROWSER_ACCEPT_LANGUAGE.fr,
    });
  });

  it("décrit un appel JSON dans la langue demandée", () => {
    expect(browserHeaders("json", "en")).toEqual({
      "User-Agent": CHROME_USER_AGENT,
      Accept: BROWSER_JSON_ACCEPT,
      "Accept-Language": BROWSER_ACCEPT_LANGUAGE.en,
    });
  });

  it("rend un objet neuf que l'appelant peut compléter", () => {
    const a = browserHeaders("html");
    a.Referer = "https://exemple.test/";
    expect(browserHeaders("html")).not.toHaveProperty("Referer");
  });
});
