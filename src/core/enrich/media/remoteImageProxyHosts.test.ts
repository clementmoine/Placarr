import { describe, expect, it } from "vitest";

import { PROVIDERS } from "@/core/catalog/catalog";

import {
  isClientSafeRemoteImageProxyTarget,
  REMOTE_IMAGE_PROXY_HOST_FRAGMENTS,
} from "./remoteImageProxyHosts";

describe("REMOTE_IMAGE_PROXY_HOST_FRAGMENTS", () => {
  it("matches registry providers with remoteImageReferer + coverUrlHost", () => {
    const registryHosts = [
      ...new Set(
        PROVIDERS.filter(
          (provider) => provider.remoteImageReferer && provider.coverUrlHost,
        ).map((provider) => provider.coverUrlHost as string),
      ),
    ].sort();

    expect([...REMOTE_IMAGE_PROXY_HOST_FRAGMENTS].sort()).toEqual(
      [
        ...registryHosts,
        "https://thumb.wikimedia.org/",
        "https://upload.wikimedia.org/",
        "www.micromania.fr",
      ].sort(),
    );
  });

  it("allows Wikimedia uploads without matching lookalike hosts", () => {
    expect(
      isClientSafeRemoteImageProxyTarget(
        "https://upload.wikimedia.org/wikipedia/commons/logo.png",
      ),
    ).toBe(true);
    expect(
      isClientSafeRemoteImageProxyTarget(
        "https://upload.wikimedia.org.evil.test/logo.png",
      ),
    ).toBe(false);
  });
});
