import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { mergeSurugaHtmlIntoListingsTsv } from "./surugaPaste";
import { parseSurugaDataCarddassListingsTsv } from "../parse/catalogues";

// —— mergeSurugaPaste ——
{
  describe("mergeSurugaHtmlIntoListingsTsv", () => {
    it("appends new product ids from category HTML", () => {
      const tmp = mkdtempSync(path.join(os.tmpdir(), "placarr-suruga-merge-"));
      const tsvPath = path.join(tmp, "listings.tsv");
      writeFileSync(
        tsvPath,
        "# productId\tprinted\nG8903919\tNM-031\n",
        "utf8",
      );

      const html = `
        items.push({ item_id: "G8903919", item_name: "NM - 031: already" });
        items.push({ item_id: "G9999999", item_name: "DN - 099 T: Naruto" });
      `;
      const report = mergeSurugaHtmlIntoListingsTsv(html, tsvPath);
      expect(report.before).toBe(1);
      expect(report.added).toBe(1);
      expect(report.after).toBe(2);

      const rows = parseSurugaDataCarddassListingsTsv(
        readFileSync(tsvPath, "utf8"),
      );
      expect(rows.map((r) => r.id).sort()).toEqual(["G8903919", "G9999999"]);
    });

    it("merges kaitori search_buy rows into the TSV", () => {
      const tmp = mkdtempSync(
        path.join(os.tmpdir(), "placarr-suruga-kaitori-"),
      );
      const tsvPath = path.join(tmp, "listings.tsv");
      writeFileSync(tsvPath, "# productId\tprinted\n", "utf8");
      // Un <tr> hors <table> disparaît au parseur HTML5 : la page réelle l'y met.
      const html = `<table>
        <tr class="listap">
          <td><input type="hidden" name="shinaban" value="GL344283"></td>
          <td><h3 class="product-name">NF-151[N]：うずまきナルト(疾風伝)</h3></td>
        </tr></table>
      `;
      const report = mergeSurugaHtmlIntoListingsTsv(html, tsvPath);
      expect(report.added).toBe(1);
      expect(
        parseSurugaDataCarddassListingsTsv(readFileSync(tsvPath, "utf8")),
      ).toEqual([
        {
          id: "GL344283",
          printed: "NF-151",
          title: "NF-151[N]：うずまきナルト(疾風伝)",
        },
      ]);
    });

    it("crée la liste absente et complète le titre d'une annonce connue", () => {
      const tmp = mkdtempSync(path.join(os.tmpdir(), "placarr-suruga-cold-"));
      const row = (id: string, title: string) =>
        `<table><tr class="listap"><td><input type="hidden" name="shinaban" value="${id}"></td><td><h3 class="product-name">${title}</h3></td></tr></table>`;
      const cold = path.join(tmp, "sources", "listings.tsv");
      expect(
        mergeSurugaHtmlIntoListingsTsv(row("GL1", "NX-174[N]：綱手"), cold),
      ).toMatchObject({ before: 0, after: 1, added: 1 });

      const known = path.join(tmp, "listings.tsv");
      writeFileSync(known, "# productId\tprinted\nGL1\tNX-174\nGL2\tNX-175\n");
      mergeSurugaHtmlIntoListingsTsv(row("GL1", "NX-174[N]：綱手"), known);
      expect(
        parseSurugaDataCarddassListingsTsv(readFileSync(known, "utf8")),
      ).toEqual([
        { id: "GL1", printed: "NX-174", title: "NX-174[N]：綱手" },
        { id: "GL2", printed: "NX-175" },
      ]);
    });
  });
}
