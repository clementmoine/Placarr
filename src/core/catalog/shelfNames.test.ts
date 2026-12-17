import { expect, it, vi } from "vitest";

const findMany = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/prisma", () => ({ prisma: { shelf: { findMany } } }));

import { listShelfNames } from "./shelfNames";

it("rend chaque nom d'étagère une fois, sans les noms vides", async () => {
  findMany.mockResolvedValue(
    ["Pokémon", "POKEMON", " Unlock! ", "", "  "].map((name) => ({ name })),
  );
  expect(await listShelfNames()).toEqual(["Pokémon", "Unlock!"]);
});
