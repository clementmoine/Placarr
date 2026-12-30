import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";

const lookupPrintCandidate = vi.hoisted(() =>
  vi.fn(
    async (
      printKey: string,
      _type: string,
      options: { language?: string | null },
    ) => ({ printKey, title: options.language ?? "défaut" }),
  ),
);
vi.mock("@/core/identify/printSearch", () => ({
  lookupPrintCandidate,
  printSearchCatalogues: vi.fn(),
  searchPrintCandidates: vi.fn(),
  supportsPrintSearch: () => true,
}));

import { GET } from "./route";

const titleOf = async (query: string) => {
  const response = await GET(
    new NextRequest(`http://localhost/api/prints?type=tcg&${query}`),
  );
  const { candidates } = (await response.json()) as {
    candidates: Record<string, { title: string }>;
  };
  return candidates["jeu:1-1"]?.title;
};

it("lit un lot dans la langue demandée : le même numéro y nomme une autre carte", async () => {
  expect(await titleOf("printKeys=jeu:1-1&language=ja")).toBe("ja");
  expect(await titleOf("printKeys=jeu:1-1")).toBe("défaut");
});
