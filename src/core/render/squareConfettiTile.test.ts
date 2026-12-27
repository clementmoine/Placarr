import { describe, expect, it } from "vitest";

import { squareConfettiTile } from "./squareConfettiTile";

describe("squareConfettiTile", () => {
  it("rend toujours la même image, sans adresse à charger", () => {
    const tile = squareConfettiTile();
    expect(squareConfettiTile()).toBe(tile);
    expect(tile).toMatch(/^url\("data:image\/svg\+xml,%3Csvg /);
    expect(tile.slice(5, -2)).not.toMatch(/["#<>]/);
    // Portée par le style de chaque carte : elle doit rester légère.
    expect(tile.length).toBeLessThan(40_000);
  });

  it("se répète sans couture : ce qui dépasse à droite revient à gauche", () => {
    const svg = decodeURIComponent(squareConfettiTile().slice(5, -2));
    expect(svg).toMatch(/M-\d+ \d+l/);
    expect(svg).toMatch(/M\d+ -\d+l/);
  });
});
