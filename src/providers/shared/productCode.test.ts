import { describe, expect, it } from "vitest";

import {
  PRODUCT_CODE_EXTERNAL_ID,
  productCodeFromContext,
  productCodeFromSerial,
} from "./productCode";

describe("productCodeFromSerial", () => {
  it.each([
    ["NTR-YHZP-EUR", "YHZP"],
    ["NTR-AMCP-NOE", "AMCP"],
    ["NTR-AMCP-EUR (Modul)", "AMCP"],
    ["CTR-P-AREP", "AREP"],
    ["RVL-RMCP-EUR", "RMCP"],
    ["YHZP", "YHZP"],
    ["yhze", "YHZE"],
    ["SLES-52856", "SLES-52856"],
    ["SLUS 01234", "SLUS-01234"],
  ])("%s → %s", (serial, code) => {
    expect(productCodeFromSerial(serial)).toBe(code);
  });

  it.each(["", "   ", "1234", "NTR", "SOMETHING-ELSE-ENTIRELY"])(
    "rien de reconnaissable dans %j",
    (serial) => {
      expect(productCodeFromSerial(serial)).toBeNull();
    },
  );
});

describe("productCodeFromContext", () => {
  it("lit le contexte direct puis le contexte partagé", () => {
    expect(
      productCodeFromContext({
        externalIds: { [PRODUCT_CODE_EXTERNAL_ID]: "NTR-YHZP-EUR" },
      }),
    ).toBe("YHZP");
    expect(
      productCodeFromContext({
        match: {
          barcodes: [],
          primaryTitle: "x",
          titles: [],
          acceptanceTitles: [],
          shelfType: "games",
          externalIds: { [PRODUCT_CODE_EXTERNAL_ID]: "AMCP" },
        },
      }),
    ).toBe("AMCP");
    expect(productCodeFromContext({})).toBeNull();
  });
});
