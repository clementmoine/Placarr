import { afterEach, describe, expect, it, vi } from "vitest";

import {
  SCAN_SERVER_IDENTIFY_FLAG,
  serverIdentifyOnly,
} from "./serverIdentifyFlag";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubStorage(value: string | null) {
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) =>
        key === SCAN_SERVER_IDENTIFY_FLAG ? value : null,
    },
  });
}

describe("serverIdentifyOnly", () => {
  it("s'active avec le drapeau « 1 » dans le stockage du navigateur", () => {
    stubStorage("1");
    expect(serverIdentifyOnly()).toBe(true);
  });

  it("reste éteint sans drapeau, avec une autre valeur, ou sans stockage", () => {
    stubStorage(null);
    expect(serverIdentifyOnly()).toBe(false);
    stubStorage("0");
    expect(serverIdentifyOnly()).toBe(false);
    vi.stubGlobal("window", {
      get localStorage() {
        throw new Error("denied");
      },
    });
    expect(serverIdentifyOnly()).toBe(false);
  });
});
