import { describe, expect, it } from "vitest";

import { neuronFullAndroidUrl } from "@/providers/yugioh/sources/neuron/download";

const FULL = {
  size_android: 235595978,
  size_high: 762166038,
  size_low: 229852406,
  lasted_version: "1.1.631",
  path: "full_1.1.631",
  url: "https://d1xxetyyss4ajs.cloudfront.net/",
};

describe("URL d'archive Neuron", () => {
  it("construit l'URL android complète par région", () => {
    expect(neuronFullAndroidUrl(FULL, "tcg")).toBe(
      "https://d1xxetyyss4ajs.cloudfront.net/tcg/full_1.1.631/android.zip",
    );
    expect(neuronFullAndroidUrl(FULL, "ocg")).toBe(
      "https://d1xxetyyss4ajs.cloudfront.net/ocg/full_1.1.631/android.zip",
    );
  });
});
