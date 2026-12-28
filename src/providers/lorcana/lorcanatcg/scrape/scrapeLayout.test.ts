import { describe, expect, it } from "vitest";

import type { LorcanaCard } from "@/providers/lorcana/lorcanajson/fetch";

import { mergeSamePrintCards } from "./cards";

describe("mergeSamePrintCards", () => {
  it("un tirage à deux noms régionaux : une ligne, deux noms cherchables", () => {
    const card = (searchName: string) =>
      ({ printKey: "lorcana:7-26-p2", searchName }) as LorcanaCard;
    expect(
      mergeSamePrintCards([card("moana"), card("vaiana")]).map(
        (c) => c.searchName,
      ),
    ).toEqual(["vaiana moana"]);
  });
});
