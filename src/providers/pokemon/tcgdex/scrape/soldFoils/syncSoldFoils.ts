/**
 * Foils vendus sous le même numéro : relève ce que TCGplayer et TCGdex
 * attestent, puis détoure un masque aux cartes dont le client n'a pas la holo.
 */
import { existsSync, rmSync } from "node:fs";
import path from "node:path";

import { soldMask } from "@/effects/pokemon/houseFoils";
import {
  paperArtUrl,
  paperCard,
  resolveLiveBundleForPrintKey,
} from "@/effects/pokemon/resolveEffect";
import { fileMtimeMs } from "@/lib/fs/dirs";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { foilPackDir, packCardsDir } from "@/lib/packPaths";
import { POKEMON_PACK_ID } from "@/providers/pokemon/paths";
import { writeFoilMask } from "@/providers/shared/cardFoilMask/cardSubjects";
import { readTcgplayerGroupIndex } from "@/providers/shared/tcgplayerCatalogue/groupIndex";

import { readTcgdexCardFacts, type TcgdexCardFact } from "../../cardFacts";
import { listTcgdexRowsForLanguage } from "../../indexStore";
import {
  clearSoldFoilsCache,
  type SoldFoil,
  type SoldFoilIndex,
  soldFoilsPath,
  type SoldFoilPrint,
} from "../../soldFoils";
import {
  generatedMethod,
  layoutOfCard,
  pokemonSubjects,
} from "../communityMasks/generatedSources";
import {
  mergeSoldFoils,
  namedHolo,
  soldFoilsOnTcgplayer,
  soldLayoutOf,
} from "./soldFoilSources";

const LANGS = ["en", "fr"] as const;
/** TCGplayer ne vend que la version américaine. */
const TCGPLAYER_LANG = "en";
/** Écriture régulière : une Sync interrompue garde ce qu'elle a détouré. */
const SAVE_EVERY = 20;

type AttestedCard = {
  printKey: string;
  fact: TcgdexCardFact;
  foils: SoldFoil[];
};

const cardSourceUrl = (lang: string, id: string) =>
  `https://api.tcgdex.net/v2/${lang}/cards/${encodeURIComponent(id)}`;

function attestedCards(): AttestedCard[] {
  const facts = LANGS.map((lang) => ({
    lang,
    byId: new Map(
      (readTcgdexCardFacts(lang)?.cards ?? []).map((card) => [card.id, card]),
    ),
  }));
  const english = facts[0]!.byId;
  const rows = listTcgdexRowsForLanguage(TCGPLAYER_LANG).flatMap((row) => {
    const fact = english.get(row.providerId);
    return fact ? [{ row, fact }] : [];
  });
  const sold = soldFoilsOnTcgplayer(
    readTcgplayerGroupIndex(POKEMON_PACK_ID)?.groups ?? [],
    rows.map(({ row, fact }) => ({
      id: fact.id,
      name: fact.name,
      official: Number(row.setOfficialCount) || null,
      promo: /promo/i.test(row.setName ?? ""),
    })),
  );
  return rows.flatMap(({ row, fact }) => {
    const foils = mergeSoldFoils([
      ...facts.flatMap(({ lang, byId }) =>
        namedHolo(byId.get(fact.id)?.holoFoils).map((foil) => ({
          ...foil,
          langs: [lang],
          sourceUrl: cardSourceUrl(lang, fact.id),
        })),
      ),
      ...(sold.get(fact.id) ?? []).map((foil) => ({
        ...foil,
        langs: [TCGPLAYER_LANG],
      })),
    ]);
    return foils.length > 0 ? [{ printKey: row.printKey, fact, foils }] : [];
  });
}

/** Image du client, ou `null` : la carte n'y est pas. */
function liveFace(printKey: string, name: string) {
  const bundle = resolveLiveBundleForPrintKey(printKey, "en", name);
  const entry = bundle ? paperCard(bundle) : null;
  if (!bundle || !entry) return null;
  const url = paperArtUrl(bundle, entry.std?.cardTex ?? entry.ph?.cardTex);
  // `/assets/pokemon/cards/<langue>/<série>/<carte>/<fichier>`
  const [lang, set, card, file] = (url ?? "").split("/").slice(4);
  if (!lang || !set || !card || !file) return null;
  const root = packCardsDir(POKEMON_PACK_ID);
  const found = [
    path.join(root, set, lang, card, file),
    path.join(root, lang, set, card, file),
  ].find((candidate) => existsSync(candidate));
  return found ? { file: found, holo: !!entry.std?.maskTex } : null;
}

export async function syncSoldFoils(
  opts: {
    /** Limite le détourage aux cartes citées (essais). */
    cards?: readonly string[];
    subjects?: { budgetMs?: number; modelDir?: string };
    signal?: AbortSignal;
    onProgress?: (message: string) => void;
  } = {},
): Promise<{ prints: number; written: number; later: number }> {
  const { signal } = opts;
  const progress = opts.onProgress ?? (() => {});
  const attested = attestedCards();
  if (attested.length === 0) {
    progress("aucun foil attesté — relevé précédent gardé");
    return { prints: 0, written: 0, later: 0 };
  }
  const previous =
    readJsonFileIfExists<SoldFoilIndex>(soldFoilsPath())?.prints ?? {};
  const prints: Record<string, SoldFoilPrint> = {};
  const save = () => {
    writeJsonFile(soldFoilsPath(), {
      version: 1,
      observedAt: new Date().toISOString(),
      prints,
    } satisfies SoldFoilIndex);
    clearSoldFoilsCache();
  };
  const toCut: { card: AttestedCard; face: string }[] = [];
  for (const card of attested) {
    const { printKey, fact, foils } = card;
    const print: SoldFoilPrint = { finishes: fact.finishes ?? [], foils };
    prints[printKey] = print;
    const live = liveFace(printKey, fact.name);
    const layout = soldLayoutOf(fact);
    if (!live || live.holo || !layout) continue;
    const { mask, method } = previous[printKey] ?? {};
    const file = maskFile(fact.id);
    if (mask && existsSync(file)) {
      print.mask = mask;
      print.method = method;
      const fresh = fileMtimeMs(file) >= fileMtimeMs(live.file);
      if (fresh && method === generatedMethod(fact, layout)) continue;
    }
    toCut.push({ card, face: live.file });
  }
  save();

  const subjects = pokemonSubjects({ ...opts.subjects, signal });
  let written = 0;
  let later = 0;
  const unclear: string[] = [];
  try {
    for (const { card, face } of toCut) {
      signal?.throwIfAborted();
      const { fact, printKey } = card;
      if (opts.cards && !opts.cards.includes(fact.id)) {
        later += 1;
        continue;
      }
      const layout = soldLayoutOf(fact)!;
      const print = prints[printKey]!;
      const mask = await subjects.maskOf(
        fact.id,
        face,
        layoutOfCard(fact, layout),
      );
      if (typeof mask === "string") {
        if (mask === "later") later += 1;
        else {
          unclear.push(fact.id);
          // Un masque gardé d'un contrôle plus souple ne vaut plus.
          delete print.mask;
          delete print.method;
          rmSync(maskFile(fact.id), { force: true });
        }
        continue;
      }
      await writeFoilMask(maskFile(fact.id), mask);
      print.mask = `/assets/${POKEMON_PACK_ID}/textures/${soldMask(fact.id)}`;
      print.method = generatedMethod(fact, layout);
      written += 1;
      if (written % SAVE_EVERY === 0) save();
    }
  } finally {
    await subjects.close();
    save();
  }
  progress(
    `${attested.length} cartes, ${written} masques détourés` +
      (later ? `, ${later} à la prochaine Sync` : "") +
      (unclear.length ? `, sans sujet net : ${unclear.join(", ")}` : ""),
  );
  return { prints: attested.length, written, later };
}

const maskFile = (cardId: string) =>
  path.join(foilPackDir(POKEMON_PACK_ID), "textures", soldMask(cardId));
