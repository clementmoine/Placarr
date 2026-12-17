import { describe, expect, it } from "vitest";

import { PROVIDER_MODULES } from "./catalog";
import { shelfArtOriginFor } from "./shelfArtOrigins";

const PROVIDERS = [
  {
    shelfArtOrigins: [
      { prefix: "https://cdn.example/logos/", minIntervalMs: 500 },
    ],
  },
  {},
];
const origin = (url: string) => shelfArtOriginFor(url, PROVIDERS);

describe("shelfArtOriginFor", () => {
  it("accepte une adresse sous un préfixe déclaré", () => {
    expect(origin("https://cdn.example/logos/a.png")?.origin).toEqual(
      PROVIDERS[0]!.shelfArtOrigins![0],
    );
  });

  it.each([
    "https://cdn.example/autre/a.png",
    "https://cdn.example/logos/../autre/a.png",
    "https://cdn.example.evil.test/logos/a.png",
    "https://cdn.example:8443/logos/a.png",
    "https://user:pass@cdn.example/logos/a.png",
    "http://cdn.example/logos/a.png",
    "file:///etc/passwd",
    "pas une adresse",
  ])("refuse %s", (url) => {
    expect(origin(url)).toBeNull();
  });

  it("chaque préfixe déclaré est une adresse https terminée par /", () => {
    for (const { info } of PROVIDER_MODULES) {
      for (const { prefix } of info.shelfArtOrigins ?? []) {
        expect(prefix, info.id).toMatch(/^https:\/\/[^/]+\/(?:.*\/)?$/);
        expect(new URL(prefix).href, info.id).toBe(prefix);
      }
    }
  });
});
