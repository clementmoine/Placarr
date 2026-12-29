/**
 * Parse Bleach FR carddass.fr HTML + CDX image scout into a ledger.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { packCardDir } from "@/lib/packPaths";
import { waybackRawUrl as waybackIdUrl } from "@/providers/shared/wayback/waybackRawUrl";

import {
  BLEACH_SCB_PACK_ID,
  bleachScbCuratedDir,
  bleachScbSyncedSourcePath,
} from "../pack";
import { parseBleachScbPrinted } from "../printKey";
import { load } from "cheerio";
import { elementLine } from "@/providers/shared/jsonLdHtml";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";

function filesIdentical(a: string, b: string): boolean {
  if (!existsSync(a) || !existsSync(b)) return false;
  return readFileSync(a).equals(readFileSync(b));
}

const FINISHES = ["N", "Stamp", "Holo"] as const;
export type BleachFinish = (typeof FINISHES)[number];

export type BleachScbCard = {
  printed: string;
  set: string;
  number: string;
  nameFr?: string;
  nameJa?: string;
  type?: string;
  /** Finition imprimée dans la liste officielle : `N`, `Stamp` ou `Holo`. */
  finish?: BleachFinish;
  faceUrlFr?: string;
  faceUrlJa?: string;
  note?: string;
};

/** One Promo-*.gif (or jpeg) under carddass.fr `promos + carddass/`. */
export type BleachCarddassFrPromoAsset = {
  file: string;
  /** Padded collector numbers this file covers (`001`, or `015`+`016`). */
  numbers: string[];
  exclusive: boolean;
  waybackUrl: string;
  timestamp: string;
  printed: string[];
  /** Local durable copy under curated/sources/wayback/promos/ when present. */
  localRel?: string;
};

/** Durable Wayback scout — under provider curated (not `data/staging/`). */
const SCOUT_BLEACH = path.join(
  bleachScbCuratedDir(),
  "sources",
  "wayback",
  "carddass_fr_bleach_.json",
);
const LISTE_HTML = path.join(
  bleachScbCuratedDir(),
  "sources",
  "wayback",
  "bleach-liste.html",
);
const PROMOS_DIR = path.join(
  bleachScbCuratedDir(),
  "sources",
  "wayback",
  "promos",
);
const PROMOS_LEDGER = bleachScbSyncedSourcePath(
  "carddass-fr-bleach-promos.json",
);

const TYPE_FROM_DIR: Record<string, string> = {
  "ames+logo": "ame",
  "combat+logo": "combat",
  "evenements+logo": "evenement",
  "zanpakutos+logo": "zanpakuto",
  "promos+%20carddass": "promo",
  "promos + carddass": "promo",
};

/** Exclusive face beats a dual Promo-N-M collage. */
const FACE_SCORE_EXCLUSIVE = 2;
const FACE_SCORE_COMPOSITE = 1;

/**
 * Parse a carddass.fr promo filename stem (`Promo-1`, `Promo-15-16`).
 * Dual files illustrate both numbers but are weaker than exclusive GIFs.
 */
export function parseBleachCarddassFrPromoFile(file: string): {
  file: string;
  numbers: string[];
  exclusive: boolean;
} | null {
  const base = file.replace(/\.(jpe?g|png|gif)$/i, "");
  const dual = base.match(/^Promo-(\d+)-(\d+)$/i);
  if (dual) {
    return {
      file: `${base}${file.slice(base.length)}`,
      numbers: [dual[1]!.padStart(3, "0"), dual[2]!.padStart(3, "0")],
      exclusive: false,
    };
  }
  const single = base.match(/^Promo-(\d+)$/i);
  if (!single) return null;
  const ext = file.slice(base.length) || ".gif";
  return {
    file: `Promo-${single[1]}${ext}`,
    numbers: [single[1]!.padStart(3, "0")],
    exclusive: true,
  };
}

type FaceMeta = { score: number };

function assignPromoFace(
  byPrinted: Map<string, BleachScbCard>,
  faceScore: Map<string, FaceMeta>,
  number: string,
  faceUrlFr: string,
  exclusive: boolean,
): void {
  const parsed = parseBleachScbPrinted(`P${number}`);
  if (!parsed) return;
  const score = exclusive ? FACE_SCORE_EXCLUSIVE : FACE_SCORE_COMPOSITE;
  const prev = byPrinted.get(parsed.printed);
  const prevScore = faceScore.get(parsed.printed)?.score ?? 0;
  if (!prev) {
    byPrinted.set(parsed.printed, {
      printed: parsed.printed,
      set: parsed.set,
      number: parsed.number,
      type: "promo",
      faceUrlFr,
      note: exclusive
        ? "carddass.fr Wayback promo"
        : "carddass.fr Wayback promo (composite fallback)",
    });
    faceScore.set(parsed.printed, { score });
    return;
  }
  if (!prev.faceUrlFr || score > prevScore) {
    prev.faceUrlFr = faceUrlFr;
    prev.type = "promo";
    if (!exclusive && prevScore === 0) {
      prev.note = "carddass.fr Wayback promo (composite fallback)";
    } else if (exclusive) {
      prev.note = "carddass.fr Wayback promo";
    }
    faceScore.set(parsed.printed, { score });
  }
}

/** Collect unique Promo-* assets from the durable CDX scout. */
export function listBleachCarddassFrPromoAssets(): BleachCarddassFrPromoAsset[] {
  if (!existsSync(SCOUT_BLEACH)) return [];
  const rows = readJsonFile<
    Array<{
      timestamp: string;
      original: string;
    }>
  >(SCOUT_BLEACH);
  const byFile = new Map<string, BleachCarddassFrPromoAsset>();
  for (const row of rows) {
    let pathname = "";
    try {
      pathname = decodeURIComponent(new URL(row.original).pathname);
    } catch {
      continue;
    }
    const m = pathname.match(
      /\/bleach\/images\/cartes[^/]*\/promos[^/]*\/(Promo-[^/]+\.(?:jpe?g|png|gif))$/i,
    );
    if (!m) continue;
    const parsed = parseBleachCarddassFrPromoFile(m[1]!);
    if (!parsed) continue;
    const key = parsed.file.toLowerCase();
    const prev = byFile.get(key);
    if (prev && prev.timestamp >= row.timestamp) continue;
    byFile.set(key, {
      file: parsed.file,
      numbers: parsed.numbers,
      exclusive: parsed.exclusive,
      waybackUrl: waybackIdUrl(row.timestamp, row.original),
      timestamp: row.timestamp,
      printed: parsed.numbers.map((n) => `P${n}`),
    });
  }
  return [...byFile.values()].sort((a, b) => a.file.localeCompare(b.file));
}

/**
 * Copy Promo-* bytes we already hold (installed P faces) into curated
 * `sources/wayback/promos/`, and write a durable promo ledger.
 */
export function materializeBleachCarddassFrPromos(): {
  assets: BleachCarddassFrPromoAsset[];
  copied: number;
  missing: string[];
  outPath: string;
} {
  mkdirSync(PROMOS_DIR, { recursive: true });
  const assets = listBleachCarddassFrPromoAssets();
  let copied = 0;
  const missing: string[] = [];

  for (const asset of assets) {
    const dest = path.join(PROMOS_DIR, asset.file);
    if (existsSync(dest)) {
      asset.localRel = `sources/wayback/promos/${asset.file}`;
      continue;
    }
    // Exclusive Promo-N ← installed P face (same Wayback bytes historically).
    // Skip when a dual Promo-N-M also exists for that number *and* we have no
    // curated exclusive yet: P015 used to hold the Promo-15-16 collage and
    // must not be mislabeled as Promo-15.gif. Once Promo-15.gif is on disk
    // under curated (existsSync above), we never enter this branch.
    // Composite ← first installed P face among covered numbers.
    let src: string | null = null;
    if (asset.exclusive) {
      const num = asset.numbers[0]!;
      const collageLikelyOnThisPrint = assets.some(
        (a) => !a.exclusive && a.numbers[0] === num,
      );
      if (collageLikelyOnThisPrint) {
        missing.push(asset.file);
        continue;
      }
      const cardDir = packCardDir(BLEACH_SCB_PACK_ID, {
        set: "p",
        lang: "fr",
        card: num,
      });
      const candidate = path.join(cardDir, "art.carddass.jpg");
      if (existsSync(candidate)) src = candidate;
    } else {
      for (const num of asset.numbers) {
        const cardDir = packCardDir(BLEACH_SCB_PACK_ID, {
          set: "p",
          lang: "fr",
          card: num,
        });
        const candidate = path.join(cardDir, "art.carddass.jpg");
        if (!existsSync(candidate)) continue;
        src = candidate;
        break;
      }
    }
    if (!src) {
      missing.push(asset.file);
      continue;
    }
    copyFileSync(src, dest);
    asset.localRel = `sources/wayback/promos/${asset.file}`;
    copied += 1;
  }

  writeJsonFile(PROMOS_LEDGER, {
    source: "carddass.fr/bleach Wayback — promos + carddass/",
    lang: "fr",
    observed: new Date().toISOString().slice(0, 10),
    note: "Exclusive Promo-N.gif preferred as P### faces. Dual Promo-N-M.gif kept as durable extras (not preferred faces).",
    assets,
  });

  return { assets, copied, missing, outPath: PROMOS_LEDGER };
}

/**
 * Prefer curated exclusive Promo-N.gif as the pack face (`art.carddass.jpg`).
 * Overwrites collage fallbacks (ex. P015 held Promo-15-16 until Wayback
 * returned Promo-15.gif). Dual Promo-N-M files stay curated extras only.
 */
export function applyBleachExclusivePromoFacesFromCurated(): {
  applied: string[];
  unchanged: string[];
  missing: string[];
} {
  const applied: string[] = [];
  const unchanged: string[] = [];
  const missing: string[] = [];
  for (const asset of listBleachCarddassFrPromoAssets()) {
    if (!asset.exclusive) continue;
    const src = path.join(PROMOS_DIR, asset.file);
    if (!existsSync(src)) {
      missing.push(asset.file);
      continue;
    }
    const num = asset.numbers[0];
    if (!num) {
      missing.push(asset.file);
      continue;
    }
    const destDir = packCardDir(BLEACH_SCB_PACK_ID, {
      set: "p",
      lang: "fr",
      card: num,
    });
    mkdirSync(destDir, { recursive: true });
    const dest = path.join(destDir, "art.carddass.jpg");
    if (filesIdentical(src, dest)) {
      unchanged.push(asset.file);
      continue;
    }
    copyFileSync(src, dest);
    applied.push(asset.file);
  }
  return { applied, unchanged, missing };
}

export type BleachCarddassFrListeRow = {
  /** `A001`, `P001`. */
  code: string;
  nameFr: string;
  /** Troisième colonne ; absente si la ligne ne la donne pas. */
  finish?: BleachFinish;
  /** Code en lien vers la face (séries) ; en texte pour les promos. */
  linked: boolean;
};

const LISTE_CODE = /^([ACEZP])-(\d{3})$/i;

/**
 * Lignes de `liste-cartes` : le code dans la première cellule, le nom dans
 * la cellule `titre` qui suit, puis la finition.
 */
export function parseBleachCarddassFrListe(
  html: string,
): BleachCarddassFrListeRow[] {
  const $ = load(html);
  const rows: BleachCarddassFrListeRow[] = [];
  $("tr").each((_, tr) => {
    const cells = $(tr).children("td");
    const codeCell = cells.eq(0);
    const nameCell = cells.eq(1);
    const m = LISTE_CODE.exec(codeCell.text().trim());
    if (!m || !nameCell.hasClass("titre")) return;
    const printed = elementLine(cells.eq(2));
    const finish = FINISHES.find((known) => known === printed);
    rows.push({
      ...(finish ? { finish } : {}),
      code: `${m[1]!.toUpperCase()}${m[2]!}`,
      nameFr: elementLine(nameCell) ?? "",
      linked: codeCell.find("a").length > 0,
    });
  });
  return rows;
}

/** Build FR ledger from CDX image paths + optional liste HTML. */
export function buildBleachFrLedger(): {
  cards: BleachScbCard[];
  outPath: string;
  promos: ReturnType<typeof materializeBleachCarddassFrPromos>;
} {
  const outPath = bleachScbSyncedSourcePath("carddass-fr-bleach.json");
  mkdirSync(path.dirname(outPath), { recursive: true });

  const byPrinted = new Map<string, BleachScbCard>();
  const faceScore = new Map<string, FaceMeta>();

  if (existsSync(SCOUT_BLEACH)) {
    const rows = readJsonFile<
      Array<{
        timestamp: string;
        original: string;
      }>
    >(SCOUT_BLEACH);
    for (const row of rows) {
      let pathname = "";
      try {
        pathname = decodeURIComponent(new URL(row.original).pathname);
      } catch {
        continue;
      }
      // …/cartes Bleach/JPEG Bleach S1/Ames+logo/A001l.jpg
      const m = pathname.match(
        /\/bleach\/images\/cartes[^/]*\/(?:[^/]+\/)?([^/]+)\/([A-Z]\d{3})l?\.(jpe?g|png|gif)$/i,
      );
      if (m) {
        const dir = m[1]!.toLowerCase();
        const code = m[2]!.toUpperCase();
        const parsed = parseBleachScbPrinted(code);
        if (!parsed) continue;
        const type = TYPE_FROM_DIR[dir] ?? dir;
        const prev = byPrinted.get(parsed.printed);
        const faceUrlFr = waybackIdUrl(row.timestamp, row.original);
        if (!prev) {
          byPrinted.set(parsed.printed, {
            printed: parsed.printed,
            set: parsed.set,
            number: parsed.number,
            type,
            faceUrlFr,
            note: "carddass.fr Wayback",
          });
        } else if (!prev.faceUrlFr) {
          prev.faceUrlFr = faceUrlFr;
        }
        continue;
      }
      // …/cartes Bleach/promos + carddass/Promo-1.gif
      const promoPath = pathname.match(
        /\/bleach\/images\/cartes[^/]*\/promos[^/]*\/(Promo-[^/]+\.(?:jpe?g|png|gif))$/i,
      );
      if (!promoPath) continue;
      const promo = parseBleachCarddassFrPromoFile(promoPath[1]!);
      if (!promo) continue;
      const faceUrlFr = waybackIdUrl(row.timestamp, row.original);
      for (const num of promo.numbers) {
        assignPromoFace(byPrinted, faceScore, num, faceUrlFr, promo.exclusive);
      }
    }
  }

  const finishes = new Map<string, BleachFinish>();
  if (existsSync(LISTE_HTML)) {
    const html = readFileSync(LISTE_HTML, "latin1");
    const liste = parseBleachCarddassFrListe(html);
    for (const { code, finish } of liste)
      if (finish) finishes.set(code, finish);
    // Séries d'abord (code en lien), puis promos (code en texte).
    for (const row of liste.filter((r) => r.linked)) {
      const parsed = parseBleachScbPrinted(row.code);
      if (!parsed) continue;
      const prev = byPrinted.get(parsed.printed);
      if (!prev) {
        byPrinted.set(parsed.printed, {
          printed: parsed.printed,
          set: parsed.set,
          number: parsed.number,
          nameFr: row.nameFr || undefined,
          note: "carddass.fr liste-cartes",
        });
      } else if (row.nameFr && !prev.nameFr) {
        prev.nameFr = row.nameFr;
      }
    }
    for (const row of liste.filter((r) => !r.linked)) {
      const parsed = parseBleachScbPrinted(row.code);
      if (!parsed) continue;
      const prev = byPrinted.get(parsed.printed);
      if (!prev) {
        byPrinted.set(parsed.printed, {
          printed: parsed.printed,
          set: parsed.set,
          number: parsed.number,
          type: parsed.set === "p" ? "promo" : undefined,
          nameFr: row.nameFr || undefined,
          note: "carddass.fr liste-cartes promo",
        });
      } else if (row.nameFr && !prev.nameFr) {
        prev.nameFr = row.nameFr;
      }
    }
    for (const m of html.matchAll(/\b([ACEZP])-?(\d{3})\b/gi)) {
      const code = `${m[1]!.toUpperCase()}${m[2]!}`;
      const parsed = parseBleachScbPrinted(code);
      if (!parsed) continue;
      if (!byPrinted.has(parsed.printed)) {
        byPrinted.set(parsed.printed, {
          printed: parsed.printed,
          set: parsed.set,
          number: parsed.number,
          note: "carddass.fr liste-cartes",
        });
      }
    }
  }

  const cards = [...byPrinted.values()]
    .map((card) => {
      const finish = finishes.get(card.printed);
      return finish ? { ...card, finish } : card;
    })
    .sort((a, b) => a.printed.localeCompare(b.printed));
  writeJsonFile(outPath, {
    source: "carddass.fr/bleach Wayback",
    lang: "fr",
    observed: new Date().toISOString().slice(0, 10),
    url: "http://www.carddass.fr/bleach/",
    cards,
  });

  const promos = materializeBleachCarddassFrPromos();
  return { cards, outPath, promos };
}
