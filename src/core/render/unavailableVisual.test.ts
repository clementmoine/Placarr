import { describe, expect, it } from "vitest";
import { unavailableVisualImageUrl } from "@/core/render/unavailableVisual";

function svgOf(url: string): string {
  return decodeURIComponent(
    url.replace(/^data:image\/svg\+xml;charset=utf-8,/, ""),
  );
}

describe("visuel « indisponible » en image", () => {
  it("porte le libellé traduit, échappé", () => {
    const svg = svgOf(unavailableVisualImageUrl("Image <unavailable> & co", 1));
    expect(svg).toContain("IMAGE &lt;UNAVAILABLE&gt; &amp; CO");
  });

  it("prend les proportions de la zone qui le reçoit", () => {
    const svg = svgOf(unavailableVisualImageUrl("Visuel indisponible", 2));
    expect(svg).toMatch(/width="1024" height="512"/);
  });

  it("retombe sur un carré pour des proportions invalides", () => {
    const svg = svgOf(unavailableVisualImageUrl("Visuel indisponible", NaN));
    expect(svg).toMatch(/width="512" height="512"/);
  });
});
