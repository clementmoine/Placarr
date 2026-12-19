import { describe, expect, it } from "vitest";

import {
  parseNarutopiaChecklistHtml,
  splitNarutopiaHeading,
} from "./parseChecklistPage";

describe("splitNarutopiaHeading", () => {
  it("splits Kayou CODE-NAME", () => {
    expect(splitNarutopiaHeading("NR-001-NARUTO")).toEqual({
      code: "NR-001",
      name: "NARUTO",
    });
    expect(splitNarutopiaHeading("SSR-102-SASUKE")).toEqual({
      code: "SSR-102",
      name: "SASUKE",
    });
  });

  it("keeps Mythos rarity / parallel labels", () => {
    expect(splitNarutopiaHeading("C-001")).toEqual({
      code: "C-001",
      name: null,
    });
    expect(splitNarutopiaHeading("R-104 A")).toEqual({
      code: "R-104 A",
      name: null,
    });
    expect(splitNarutopiaHeading("Mythos - 113 V")).toEqual({
      code: "Mythos 113 V",
      name: null,
    });
    expect(splitNarutopiaHeading("Mission 006")).toEqual({
      code: "Mission 006",
      name: null,
    });
  });
});

describe("parseNarutopiaChecklistHtml", () => {
  it("pairs heading with preceding full-size face", () => {
    const html = `
      <div>
        <img data-src="https://narutopia.fr/wp-content/uploads/2023/05/NR-001-213x300.webp"
          data-srcset="https://narutopia.fr/wp-content/uploads/2023/05/NR-001-213x300.webp 213w, https://narutopia.fr/wp-content/uploads/2023/05/NR-001.webp 320w" />
        <div id="NR-001-NARUTO" data-widget_type="html.default"></div>
        <h3 class="elementor-heading-title elementor-size-small">NR-001-NARUTO</h3>
      </div>`;
    const rows = parseNarutopiaChecklistHtml(html);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      code: "NR-001",
      name: "NARUTO",
      faceUrl: "https://narutopia.fr/wp-content/uploads/2023/05/NR-001.webp",
      widgetId: "NR-001-NARUTO",
    });
  });

  it("une image sans srcset garde sa propre face (NRZ08 après un srcset)", () => {
    const html = `
      <img data-src="https://narutopia.fr/wp-content/uploads/2023/08/HR-200-213x300.webp"
        data-srcset="https://narutopia.fr/wp-content/uploads/2023/08/HR-200.webp 320w" />
      <div data-id="aaa" id="HR-200" data-widget_type="html.default"></div>
      <h2 class="elementor-heading-title">HR-200</h2>
      <img src="data:image/svg+xml;base64,AA=="
        data-src="https://narutopia.fr/wp-content/uploads/2026/04/NRZ08-HR-001.webp" />
      <div data-id="bbb" id="NRZ08-HR-001" data-widget_type="html.default"></div>
      <h2 class="elementor-heading-title">NRZ08-HR-001</h2>
      <h2 class="elementor-heading-title">VERSION NOBLE</h2>`;
    expect(
      parseNarutopiaChecklistHtml(html).map((r) => [
        r.heading,
        r.faceUrl,
        r.widgetId,
      ]),
    ).toEqual([
      [
        "HR-200",
        "https://narutopia.fr/wp-content/uploads/2023/08/HR-200.webp",
        "aaa",
      ],
      [
        "NRZ08-HR-001",
        "https://narutopia.fr/wp-content/uploads/2026/04/NRZ08-HR-001.webp",
        "bbb",
      ],
      [
        "VERSION NOBLE",
        "https://narutopia.fr/wp-content/uploads/2026/04/NRZ08-HR-001.webp",
        "bbb",
      ],
    ]);
  });
});
