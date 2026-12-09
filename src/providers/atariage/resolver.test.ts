import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./fetch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./fetch")>()),
  searchAtariAge: vi.fn(),
  fetchAtariAgeCartScans: vi.fn(),
}));

import {
  fetchAtariAgeCartScans,
  parseAtariAgeCartPage,
  parseAtariAgeSoftwareList,
  searchAtariAge,
} from "./fetch";
import { fetchFromAtariAge, pickAtariAgeVariants } from "./resolver";

const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const rows = parseAtariAgeSoftwareList(fixture("search-river-raid.html"));

describe("AtariAge resolver", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(searchAtariAge).mockResolvedValue(rows);
    vi.mocked(fetchAtariAgeCartScans).mockResolvedValue(
      parseAtariAgeCartPage(fixture("cart-409.html")),
    );
  });

  it("garde le même titre, régions de l'app puis les plus courantes", () => {
    const picked = pickAtariAgeVariants(rows, "River Raid");
    expect(picked.length).toBeLessThanOrEqual(4);
    expect(picked[0]).toMatchObject({ softwareLabelId: "409" });
    expect(picked.every((row) => row.title === "River Raid")).toBe(true);
    const sequel = pickAtariAgeVariants(rows, "River Raid II");
    expect(sequel.length).toBeGreaterThan(0);
    expect(sequel.every((row) => row.title === "River Raid II")).toBe(true);
    expect(pickAtariAgeVariants(rows, "Galaxian")).toEqual([]);
  });

  it("donne la face et la tranche de chaque variante, sous le même titre, avec leur fiche", async () => {
    const result = await fetchFromAtariAge(["River Raid"], "Atari 2600");
    expect(result?.externalIds).toEqual({ atariage: "409" });
    expect(result?.attachments?.slice(0, 2)).toEqual([
      {
        type: "image",
        url: "https://atariage.com/2600/carts/c_RiverRaid_front.jpg",
        role: "cart-us",
        title: "River Raid — Activision · Standard",
        source: "atariage",
        sourceUrl: "https://atariage.com/software_page.php?SoftwareLabelID=409",
        platformKey: "atari2600",
      },
      expect.objectContaining({
        url: "https://atariage.com/2600/carts/c_RiverRaid_end.jpg",
        role: "cart-end-us",
        title: "River Raid — Activision · Standard",
      }),
    ]);
  });

  it("ne cherche rien hors des plateformes du site", async () => {
    expect(await fetchFromAtariAge(["River Raid"], "NES")).toBeNull();
    expect(await fetchFromAtariAge(["River Raid"], null)).toBeNull();
    expect(searchAtariAge).not.toHaveBeenCalled();
  });

  it("retrouve les scans d'un sigle indexé avec des points", async () => {
    const variant = rows[0];
    vi.mocked(searchAtariAge)
      .mockResolvedValueOnce([
        { ...variant, title: "HERO", hasCartScan: false },
      ])
      .mockResolvedValueOnce([
        { ...variant, title: "H.E.R.O.", hasCartScan: true },
      ]);

    const result = await fetchFromAtariAge(["Hero"], "atari2600");

    expect(searchAtariAge).toHaveBeenNthCalledWith(2, "2600", "H.E.R.O.");
    expect(result?.title).toBe("H.E.R.O.");
    expect(result?.attachments?.map((attachment) => attachment.role)).toEqual([
      "cart",
      "cart-end",
    ]);
  });
});
