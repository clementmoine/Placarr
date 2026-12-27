/**
 * Reverses d'avant 2011 : la liste des cartes que TCGdex dit imprimées en
 * reverse, un masque par mise en page, et un par carte là où seul le décor de
 * l'illustration brille. Une holo déjà masquée prête le sien : même décor.
 */
import { createHash } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";

import sharp from "sharp";

import { writeJsonFile } from "@/lib/fs/jsonFile";
import { foilPackDir } from "@/lib/packPaths";
import { POKEMON_PACK_ID } from "@/providers/pokemon/paths";

import { readTcgdexCardFacts, type TcgdexCardFact } from "../../cardFacts";
import { communityFoilFor } from "../../communityFoils";
import { printKeyFromTcgdexIds } from "../../fetch";
import {
  clearReverseFoilsCache,
  readReverseFoils,
  type ReverseFoilIndex,
  reverseFoilsPath,
  type ReversePrint,
} from "../../reverseFoils";
import {
  isEvolved,
  pokemonSubjects,
  subjectMethod,
} from "../communityMasks/generatedSources";
import {
  displayedFace,
  upToDate,
  writeMasks,
} from "../communityMasks/syncCommunityFoils";
import {
  backgroundMask,
  isRefusedReverse,
  type Layout,
  REVERSE_LAYOUTS,
  reverseLayoutOf,
  reverseMaskSvg,
} from "./reverseLayouts";

/** Nom des masques de reverse, comme chez le client. */
const MASK_FILE = "mask-ph.webp";
const layoutMask = (id: string) => `reverse/${id}/${MASK_FILE}`;
const REFERENCE_LANG = "en";
const LANGS = ["en", "fr"] as const;
/** À augmenter quand le calcul change. */
const METHOD = 1;
/** Écriture régulière : une Sync interrompue garde ce qu'elle a calculé. */
const SAVE_EVERY = 20;

type ReverseCard = { card: TcgdexCardFact; layout: Layout; printKey: string };

const split = (cardId: string) => {
  const cut = cardId.lastIndexOf("-");
  return [cardId.slice(0, cut), cardId.slice(cut + 1)] as const;
};

export function reverseCards(facts: readonly TcgdexCardFact[]): ReverseCard[] {
  return facts.flatMap((card) => {
    const layout = reverseLayoutOf(card);
    const printKey = layout && printKeyFromTcgdexIds(...split(card.id));
    return printKey ? [{ card, layout, printKey }] : [];
  });
}

const layoutIndex = (): ReverseFoilIndex["layouts"] =>
  Object.fromEntries(
    REVERSE_LAYOUTS.map(({ id, material, zone }) => [
      id,
      {
        material,
        ...(zone === "background"
          ? {}
          : {
              maskUrl: `/assets/${POKEMON_PACK_ID}/textures/${layoutMask(id)}`,
            }),
      },
    ]),
  );

export const reverseIndex = (
  prints: ReverseFoilIndex["prints"],
): ReverseFoilIndex => ({
  version: 1,
  observedAt: new Date().toISOString(),
  layouts: layoutIndex(),
  prints,
});

async function writeLayoutMasks(): Promise<void> {
  const dir = path.join(foilPackDir(POKEMON_PACK_ID), "textures");
  for (const layout of REVERSE_LAYOUTS) {
    if (layout.zone === "background") continue;
    const file = path.join(dir, layoutMask(layout.id));
    mkdirSync(path.dirname(file), { recursive: true });
    await sharp(Buffer.from(reverseMaskSvg(layout)))
      .removeAlpha()
      .webp({ lossless: true })
      .toFile(file);
  }
}

const methodOf = (
  cardId: string,
  { window, badge }: Layout,
  evolved: boolean,
) =>
  createHash("md5")
    .update(
      JSON.stringify([METHOD, subjectMethod(cardId), window, badge, evolved]),
    )
    .digest("hex")
    .slice(0, 12);

function dropCardMasks(cardId: string): void {
  const [setId, localId] = split(cardId);
  for (const lang of LANGS) {
    const face = displayedFace(setId, lang, localId);
    if (face) rmSync(path.join(path.dirname(face), MASK_FILE), { force: true });
  }
}

/** Masque déjà posé pour la version holo de la même carte. */
function holoMask(printKey: string): ReversePrint["own"] | null {
  const holo = LANGS.map((lang) => communityFoilFor(printKey, lang)).find(
    Boolean,
  );
  return holo
    ? { maskUrls: holo.maskUrls, faces: holo.faces, method: "holo" }
    : null;
}

export async function syncReverseFoils(
  opts: {
    /** Temps de détourage accordé (essais). */
    budgetMs?: number;
    signal?: AbortSignal;
    onProgress?: (message: string) => void;
  } = {},
): Promise<void> {
  const progress = opts.onProgress ?? (() => {});
  const cards = reverseCards(readTcgdexCardFacts("en")?.cards ?? []);
  if (cards.length === 0) {
    progress("aucune variante au relevé des fiches — index précédent gardé");
    return;
  }
  await writeLayoutMasks();
  const previous = readReverseFoils()?.prints ?? {};
  const prints: ReverseFoilIndex["prints"] = {};
  const save = () => {
    writeJsonFile(reverseFoilsPath(), reverseIndex(prints));
    clearReverseFoilsCache();
  };
  const cut: ReverseCard[] = [];
  for (const entry of cards) {
    const { card, layout, printKey } = entry;
    const refused = isRefusedReverse(card.id);
    if (refused) dropCardMasks(card.id);
    const own =
      !refused && layout.zone === "background"
        ? (holoMask(printKey) ?? previous[printKey]?.own)
        : undefined;
    if (layout.zone === "background" && !refused && own?.method !== "holo") {
      cut.push(entry);
    }
    prints[printKey] = {
      layout: layout.id,
      finishes: card.finishes!,
      ...(own ? { own } : {}),
    };
  }
  save();

  const subjects = pokemonSubjects(opts);
  let written = 0;
  let later = 0;
  const unclear: string[] = [];
  const failed: string[] = [];
  try {
    for (const { card, layout, printKey } of cut) {
      opts.signal?.throwIfAborted();
      const [setId, localId] = split(card.id);
      const evolved = isEvolved(card);
      const method = methodOf(card.id, layout, evolved);
      const print = prints[printKey]!;
      if (upToDate(setId, localId, print.own, method, MASK_FILE)) continue;
      const face = displayedFace(setId, REFERENCE_LANG, localId);
      try {
        const subject = face
          ? await subjects.subjectOf(card.id, face, layout.window)
          : "unclear";
        if (subject === "later") {
          later += 1;
          continue;
        }
        delete print.own;
        if (subject === "unclear") {
          unclear.push(card.id);
          continue;
        }
        const mask = backgroundMask(layout, subject, evolved);
        const done = await writeMasks(setId, localId, mask, null, MASK_FILE);
        if (!done) continue;
        print.own = { ...done, method };
        written += 1;
        if (written % SAVE_EVERY === 0) save();
      } catch {
        // Une carte illisible ne prive pas les autres : la Sync la reprendra.
        opts.signal?.throwIfAborted();
        failed.push(card.id);
      }
    }
  } finally {
    save();
    await subjects.close();
  }
  progress(
    `${cards.length} cartes reverse, ${written} décors détourés` +
      (later ? `, ${later} à la prochaine Sync` : "") +
      (failed.length ? `, en échec : ${failed.join(", ")}` : "") +
      (unclear.length ? `, sans détourage net : ${unclear.join(", ")}` : ""),
  );
}
