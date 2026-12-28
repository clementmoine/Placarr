/**
 * Relève les faces françaises qui montrent en fait la carte anglaise.
 *
 * Une adresse `/fr/` ne garantit rien : TCGdex y sert l'anglais pour EX Team
 * Rocket Returns, Skyridge, Base Set 2 et les promos récentes, avec un autre
 * fichier que sous `/en/`. Chaque face est donc comparée au scan anglais du même
 * tirage, par son texte imprimé. Rien n'est effacé : `disk/foreignFaces.ts`
 * écarte ces faces du choix, et une vraie face française prend leur place.
 */
import { createHash } from "node:crypto";
import { statSync } from "node:fs";
import path from "node:path";

import { runWithConcurrency } from "@/lib/async";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { packCardsDir } from "@/lib/packPaths";

import {
  listStoredPokemonArtFiles,
  pokemonFaceSourceOf,
} from "../disk/faceChoice";
import {
  clearForeignFacesCache,
  faceKey,
  foreignFacesPath,
  readForeignFaces,
  type ForeignFace,
  type ForeignFaceIndex,
} from "../disk/foreignFaces";
import { pokemonLiveCardDir, pokemonPaperCardDir } from "../disk/paperCardDisk";
import { ensureTcgdexIndex } from "../indexStore";
import { readTcgdexCardFacts, type TcgdexCardFact } from "../cardFacts";
import {
  comparePrintedText,
  readPrintedText,
  textVerdict,
  type PrintedText,
} from "./printedText";

/** À augmenter quand la règle change : la Sync relit alors tout. */
const METHOD = 1;
const LANG = "fr";
const REFERENCE_LANG = "en";
const CONCURRENCY = 3;
/** Une source sert toute une série en anglais : assez de cartes, presque toutes. */
const SET_MIN_FACES = 10;
const SET_SHARE = 0.8;

/** Cartes à la mise en page éclatée ; leur nom anglais le dit toujours. */
const SPLIT_LAYOUT = /\b(?:LEGEND|BREAK|V-UNION)\b/;

export type FacePrint = {
  setId: string;
  localId: string;
  providerId: string;
  /** TCGdex publie cette carte en français. */
  french: boolean;
};

type Face = { key: string; dir: string; file: string; source: string };
type Judged = Face & {
  french: boolean;
  verdict: ReturnType<typeof textVerdict>;
  reference?: string;
};

/** Source → langue du dossier → série. */
type ScanLedger = {
  scans: Record<
    string,
    Record<
      string,
      /** Sans `localIds`, toute la série. */
      Record<string, { language: string; localIds?: string[] }>
    >
  >;
};

const curatedLedgerPath = () =>
  path.join(
    process.cwd(),
    "src/providers/pokemon/tcgdex/curated/sources/foreign-scans.json",
  );

/**
 * Le texte d'une énergie de base est le même partout, et une LÉGENDE, un TURBO
 * ou une V-UNION ne porte pas le sien aux places comparées.
 */
export function hasComparableText(fact: TcgdexCardFact): boolean {
  return fact.category !== "Energy" && !SPLIT_LAYOUT.test(fact.name);
}

function listPrints(): FacePrint[] {
  const rows = (ensureTcgdexIndex()
    ?.prepare(
      `SELECT LOWER(set_id) AS setId, local_id AS localId,
              provider_id AS providerId,
              EXISTS (SELECT 1 FROM print_titles t
                       WHERE t.print_key = p.print_key AND t.lang = 'fr')
                AS french
         FROM prints p ORDER BY 1, 2`,
    )
    .all() ?? []) as (Omit<FacePrint, "french"> & { french: number })[];
  return rows.map((row) => ({ ...row, french: row.french === 1 }));
}

/** À la milliseconde, comme la date du relevé à laquelle on la compare. */
const mtimeMs = (file: string) => Math.floor(statSync(file).mtimeMs);

function storedFaces(dir: string): Face[] {
  return listStoredPokemonArtFiles(dir).flatMap((file) => {
    const source = pokemonFaceSourceOf(file)!;
    return source === "reconstructed" || source === "live"
      ? []
      : [{ key: faceKey(dir, file), dir, file, source }];
  });
}

function referenceFiles(
  print: FacePrint,
  cardsRoot: string,
  curated: ReadonlyMap<string, string>,
): string[] {
  const id = { ...print, lang: REFERENCE_LANG, cardsRoot };
  const paper = storedFaces(pokemonPaperCardDir(id)).filter(
    ({ key }) => !curated.has(key),
  );
  if (paper.length > 0)
    return paper.map(({ dir, file }) => path.join(dir, file));
  const live = pokemonLiveCardDir(id);
  return listStoredPokemonArtFiles(live).map((file) => path.join(live, file));
}

/** Faces relues à l'œil : clé → langue réelle. */
function curatedFaces(
  bySet: ReadonlyMap<string, readonly FacePrint[]>,
  cardsRoot: string,
): Map<string, string> {
  const out = new Map<string, string>();
  const { scans } = readJsonFile<ScanLedger>(curatedLedgerPath());
  for (const [source, langs] of Object.entries(scans)) {
    for (const [lang, sets] of Object.entries(langs)) {
      for (const [setId, { language, localIds }] of Object.entries(sets)) {
        const prints = bySet.get(setId);
        if (!prints) continue;
        for (const localId of localIds ??
          prints.map((print) => print.localId)) {
          const dir = pokemonPaperCardDir({ setId, lang, localId, cardsRoot });
          for (const face of storedFaces(dir)) {
            if (face.source === source) out.set(face.key, language);
          }
        }
      }
    }
  }
  return out;
}

/** Ce que le relevé à l'œil dit d'une série : s'il change, elle est relue. */
function ledgerMark(faces: readonly [string, string][]): string | undefined {
  if (faces.length === 0) return undefined;
  return createHash("sha1")
    .update(JSON.stringify([...faces].sort()))
    .digest("hex")
    .slice(0, 12);
}

async function judgeFace(
  face: Face & { french: boolean },
  references: readonly { file: string; text: PrintedText }[],
  cardsRoot: string,
): Promise<Judged> {
  const text = await readPrintedText(path.join(face.dir, face.file));
  let verdict: Judged["verdict"] = "unclear";
  for (const reference of references) {
    const next = textVerdict(comparePrintedText(text, reference.text));
    if (next === "same") {
      const from = path.relative(cardsRoot, reference.file);
      return {
        ...face,
        verdict: next,
        reference: from.split(path.sep).join("/"),
      };
    }
    if (next === "different") verdict = next;
  }
  return { ...face, verdict };
}

/** Sources qui servent toute la série dans l'autre langue. */
function foreignSources(judged: readonly Judged[]): Set<string> {
  const counts = new Map<string, { same: number; clear: number }>();
  for (const { source, verdict } of judged) {
    const count = counts.get(source) ?? { same: 0, clear: 0 };
    if (verdict === "same") count.same += 1;
    if (verdict !== "unclear") count.clear += 1;
    counts.set(source, count);
  }
  return new Set(
    [...counts]
      .filter(
        ([, { same, clear }]) =>
          same >= SET_MIN_FACES && same >= clear * SET_SHARE,
      )
      .map(([source]) => source),
  );
}

export type ForeignFacesReport = {
  sets: number;
  faces: number;
  /** Faces étrangères de toute la base, par série. */
  foreign: Record<string, number>;
};

export async function syncForeignFaces(
  opts: {
    cardsRoot?: string;
    /** Limite aux séries citées. */
    sets?: readonly string[];
    signal?: AbortSignal;
    onProgress?: (message: string) => void;
    /** Pour les tests ; par défaut l'index et les fiches de la Sync. */
    prints?: readonly FacePrint[];
    facts?: readonly TcgdexCardFact[];
  } = {},
): Promise<ForeignFacesReport> {
  const cardsRoot = opts.cardsRoot ?? packCardsDir("pokemon");
  const progress = opts.onProgress ?? (() => {});
  const facts = opts.facts ?? readTcgdexCardFacts(REFERENCE_LANG)?.cards ?? [];
  const report: ForeignFacesReport = { sets: 0, faces: 0, foreign: {} };
  if (facts.length === 0) {
    progress(
      "langue des faces : fiches TCGdex absentes, relevé précédent gardé",
    );
    return report;
  }
  const factById = new Map(facts.map((fact) => [fact.id.toLowerCase(), fact]));

  const bySet = new Map<string, FacePrint[]>();
  for (const print of opts.prints ?? listPrints()) {
    const setId = print.setId.toLowerCase();
    if (opts.sets && !opts.sets.includes(setId)) continue;
    bySet.set(setId, [...(bySet.get(setId) ?? []), { ...print, setId }]);
  }
  const curated = curatedFaces(bySet, cardsRoot);

  const previous = readForeignFaces();
  const usable = previous?.method === METHOD ? previous : null;
  const index: ForeignFaceIndex = {
    version: 1,
    method: METHOD,
    observedAt: new Date().toISOString(),
    sets: { ...usable?.sets },
    faces: { ...usable?.faces },
  };

  for (const [setId, prints] of bySet) {
    opts.signal?.throwIfAborted();
    const startedAt = new Date().toISOString();
    const work = prints
      .map((print) => ({
        print,
        faces: storedFaces(
          pokemonPaperCardDir({ ...print, lang: LANG, cardsRoot }),
        ).map((face) => ({ ...face, french: print.french })),
        references: referenceFiles(print, cardsRoot, curated),
      }))
      .filter(({ faces }) => faces.length > 0);
    const curatedHere = [...curated].filter(
      ([key]) => key.split("/")[1] === setId,
    );
    if (work.length === 0 && curatedHere.length === 0) continue;

    const newest = Math.max(
      0,
      ...work.flatMap(({ faces, references }) => [
        ...faces.map(({ dir, file }) => mtimeMs(path.join(dir, file))),
        ...references.map(mtimeMs),
      ]),
    );
    const done = index.sets[setId];
    const count = work.reduce((n, { faces }) => n + faces.length, 0);
    const ledger = ledgerMark(curatedHere);
    if (
      done &&
      done.faces === count &&
      done.ledger === ledger &&
      newest <= Date.parse(done.checkedAt)
    ) {
      continue;
    }

    const judged: Judged[] = [];
    await runWithConcurrency(
      work,
      CONCURRENCY,
      async ({ print, faces, references }) => {
        opts.signal?.throwIfAborted();
        const fact = factById.get(print.providerId.toLowerCase());
        if (!fact || !hasComparableText(fact) || references.length === 0) {
          for (const face of faces)
            judged.push({ ...face, verdict: "unclear" });
          return;
        }
        try {
          const texts = await Promise.all(
            references.map(async (file) => ({
              file,
              text: await readPrintedText(file),
            })),
          );
          for (const face of faces) {
            judged.push(await judgeFace(face, texts, cardsRoot));
          }
        } catch {
          // Une image illisible ne prive pas la série de son relevé.
          for (const face of faces) {
            if (!judged.some(({ key }) => key === face.key)) {
              judged.push({ ...face, verdict: "unclear" });
            }
          }
        }
      },
    );

    for (const key of Object.keys(index.faces)) {
      if (key.split("/")[1] === setId) delete index.faces[key];
    }
    const wholeSet = foreignSources(judged);
    const add = (key: string, face: Omit<ForeignFace, "size">) => {
      const size = statSync(path.join(cardsRoot, key)).size;
      index.faces[key] = { ...face, size };
    };
    let foreign = 0;
    for (const { key, source, verdict, reference, french } of judged) {
      if (curated.has(key)) continue;
      if (verdict === "same") {
        add(key, { language: REFERENCE_LANG, by: "text", reference });
      } else if (
        wholeSet.has(source) &&
        // Un texte vraiment autre reste français, sauf dans une série jamais
        // publiée en français : c'est alors une autre édition anglaise.
        (verdict === "unclear" || !french)
      ) {
        add(key, { language: REFERENCE_LANG, by: "set" });
      } else continue;
      foreign += 1;
    }
    for (const [key, language] of curatedHere) {
      if (key.startsWith(`${LANG}/`)) foreign += 1;
      add(key, { language, by: "curated" });
    }
    index.sets[setId] = {
      checkedAt: startedAt,
      faces: count,
      foreign,
      ledger,
    };
    report.sets += 1;
    report.faces += judged.length;
    if (foreign > 0)
      progress(`${setId} : ${foreign} / ${count} faces anglaises`);
    // Série par série : une Sync interrompue reprend où elle en était.
    writeJsonFile(foreignFacesPath(), index);
    clearForeignFacesCache();
  }

  for (const [setId, { foreign }] of Object.entries(index.sets)) {
    if (foreign > 0) report.foreign[setId] = foreign;
  }
  return report;
}
