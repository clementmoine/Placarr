/**
 * Mythos rarity / parallel → house foil (flare + full-face mask).
 *
 * Parallels are distinct printKeys (grouping `v` / `vv2` / `h` / …), not a
 * picker on a common — foil-only once stamped, like DBS JCC Holo rows.
 * Exception : les communes que le guide officiel montre en holo sous le même
 * numéro, avec leur masque mesuré (`sources/guideFoil.ts`).
 */
import { existsSync } from "node:fs";
import path from "node:path";

import { printCardFolder } from "@/core/identify/printKey";
import { NARUTO_MYTHOS_FULL_FOIL_MASK_URL } from "@/effects/narutomythos";
import { foilPackDir } from "@/lib/packPaths";
import type { PrintCandidate } from "@/types/providerModule";
import type { LocalPrintSearchRow } from "@/providers/shared/cardCatalogue/localPrintsIndex";

import { NARUTO_MYTHOS_PACK_ID } from "./pack";

/** Canonical finish key declared on the effect pack. */
export type MythosFoilFinish = "holo";

const PLAIN_FINISH = "normal";

/**
 * Raretés que le guide officiel décrit toutes brillantes (« Rare » en
 * arc-en-ciel avec relief, « POP » lenticulaire…), consulté le 2026-12-28 :
 * https://www.narutotcgmythos.com/collection-guide
 * Seules les communes et peu communes existent aussi sans foil.
 */
const FOIL_RARITIES = new Set([
  "r",
  "ra",
  "sp",
  "chibi",
  "shinobi",
  "pop",
  "m",
  "mythos",
  "s",
  "sv",
  "l",
  "legendary",
  "secret gold v",
]);

/** Même guide : ces déclinaisons brillent, même notées « Common » au relevé. */
const FOIL_GROUPINGS = new Set(["chibi", "shinobi", "pop", "sp"]);

export function mythosFoilFromRarity(
  rarity: string | null | undefined,
): MythosFoilFinish | null {
  const key = rarity?.trim().toLowerCase() ?? "";
  if (!key) return null;
  if (FOIL_RARITIES.has(key)) return "holo";
  if (key.includes("holo") || key.includes("gold")) return "holo";
  return null;
}

/** Grouping slugs that mark a foil parallel (`h`, `gold`, Mythos `v`/`vv2`). */
export function mythosFoilFromGrouping(
  grouping: string | null | undefined,
): MythosFoilFinish | null {
  const g = grouping?.trim().toLowerCase() ?? "";
  if (!g) return null;
  // Variant=gold → `…gold…`. Variant=holo → `h` before `vN` or at end (`ah`, `hv2`).
  // Do not use bare `includes("h")`: a slug with an `h` is not a holo.
  if (FOIL_GROUPINGS.has(g)) return "holo";
  if (g.includes("gold") || /h(?:v\d|$)/.test(g)) return "holo";
  // Mythos rarity parallels: `v`, `vv2`, `vv2w`, …
  if (g === "v" || g.startsWith("vv") || /^v\d/.test(g)) return "holo";
  return null;
}

export function mythosFoilForPrint(
  rarity: string | null | undefined,
  grouping: string | null | undefined,
): MythosFoilFinish | null {
  return mythosFoilFromRarity(rarity) ?? mythosFoilFromGrouping(grouping);
}

export function mythosGuideMaskFile(
  setCode: string,
  number: string,
  grouping: string | null,
): string {
  return `${setCode}-${printCardFolder(number, grouping)}_foil_mask.webp`;
}

/** Masque mesuré pour ce tirage, `null` si le guide ne le montre pas. */
export function mythosGuideMaskUrl(
  setCode: string,
  number: string,
  grouping: string | null,
): string | null {
  const file = mythosGuideMaskFile(setCode, number, grouping);
  return existsSync(path.join(foilPackDir(NARUTO_MYTHOS_PACK_ID), file))
    ? `/assets/${NARUTO_MYTHOS_PACK_ID}/${file}`
    : null;
}

export function decorateMythosCandidate(
  candidate: PrintCandidate,
  row: LocalPrintSearchRow,
): PrintCandidate {
  const rarity = row.rarity ?? candidate.rarity;
  const finish = mythosFoilForPrint(rarity, row.grouping);
  if (!finish) {
    // Commune montrée en holo par le guide officiel : les deux existent.
    const mask = mythosGuideMaskUrl(row.setCode, row.number, row.grouping);
    if (!mask) return candidate;
    return {
      ...candidate,
      finishes: [PLAIN_FINISH, "holo"],
      plainFinishes: [PLAIN_FINISH],
      foilMaskUrl: mask,
    };
  }
  return {
    ...candidate,
    finishes: [finish],
    plainFinishes: [],
    foilMaskUrl: NARUTO_MYTHOS_FULL_FOIL_MASK_URL,
  };
}
