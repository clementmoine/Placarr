import { describe, expect, vi } from "vitest";

import { officialMaskContract } from "../../../../tests/helpers/officialMaskContract";

const COMPUTED = "/calcule.webp";

vi.mock("./communityFoils", async (original) => ({
  ...(await original<typeof import("./communityFoils")>()),
  communityFoilFor: () => ({
    material: "Galaxy",
    maskUrls: { fr: COMPUTED, en: COMPUTED },
    maskFrom: [],
    faces: {},
    method: "1",
  }),
}));
vi.mock("./reverseFoils", async (original) => ({
  ...(await original<typeof import("./reverseFoils")>()),
  reverseFoilFor: () => ({
    material: "Rainbow",
    maskUrl: COMPUTED,
    finishes: ["reverse"],
  }),
}));

import { MASK_FRAME } from "@/providers/shared/cardFoilMask/foilMask";

import { mapTcgdexCard } from "./fetch";
import { toPrintCandidate } from "./index";
import { hasOfficialFoilEntry } from "./officialFoilEntry";
import { writeMasks } from "./scrape/communityMasks/syncCommunityFoils";

vi.mock("./officialFoilEntry", { spy: true });

describe("masque officiel d'abord", () => {
  officialMaskContract({
    computed: COMPUTED,
    shown: () => {
      const { foilMaskUrl, finishFoilMaskUrls } = toPrintCandidate({
        ...mapTcgdexCard(
          {
            id: "bw10-16",
            localId: "16",
            name: "Démo",
            set: { id: "bw10", name: "Glaciation Plasma" },
          },
          "fr",
        )!,
        finishes: ["holo", "reverse"],
      });
      return [foilMaskUrl, ...Object.values(finishFoilMaskUrls ?? {})];
    },
    write: async () => {
      const mask = new Uint8Array(MASK_FRAME.width * MASK_FRAME.height);
      const done = await writeMasks("bw10", "16", mask, null);
      // Refusé pour la bonne raison, pas faute de face sur le disque.
      expect(vi.mocked(hasOfficialFoilEntry)).toHaveReturnedWith(true);
      return done !== null;
    },
  });
});
