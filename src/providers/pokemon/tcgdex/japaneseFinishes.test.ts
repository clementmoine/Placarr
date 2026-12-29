import { expect, it } from "vitest";

import { finishOfListing } from "./japaneseFinishes";

it("lit la finition vendue, jamais l'édition", () => {
  expect(finishOfListing("1st Edition Holofoil")).toBe("holo");
  expect(finishOfListing("Unlimited Holofoil")).toBe("holo");
  expect(finishOfListing("Reverse Holofoil")).toBe("reverse");
  expect(finishOfListing("1st Edition")).toBe("normal");
  expect(finishOfListing("Normal")).toBe("normal");
  expect(finishOfListing("Autre chose")).toBeNull();
});
