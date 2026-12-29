import { narutoDiskCardId } from "../identity";
import { readNarutoCarddassSyncedSource } from "../syncedSources";
import vintageNarutoCcgCurated from "../curated/sources/vintage-naruto-ccg.json";
import { decodeHtmlEntities } from "@/lib/text/html";
import { foldCompatMarks } from "@/lib/text/fold";

const vintageNarutoCcg = readNarutoCarddassSyncedSource(
  "vintage-naruto-ccg.json",
);

// ─── parseVintageNarutoCcg ──────────────────────────────────────────────────────────

/**
 * Vintage Naruto browse bundle: Bandai USA CCG checklists whose faces are
 * CCG Trader images. The bundle still cites the Directus 8 asset host, dead
 * since CCG Trader moved to api2 (2026-12-19): faces come from api2 through
 * the legacy card id (`ccg-NNNNNN` = CCG Trader `old_id`). Display numbers
 * are 1/122 — collector ids come from our checklists (narutocards.ca / Goat
 * / Bandai lists).
 */
export const VINTAGE_NARUTO_BROWSE_URL = vintageNarutoCcg.urls.browse;
/**
 * Jeu CCG Trader dont Vintage Naruto reprend les cartes. Lu dans le registre
 * versionné : la copie `data/…/sources/` de ce registre n'est réécrite par
 * aucune Sync et peut dater d'avant ce champ.
 */
export const VINTAGE_NARUTO_CCGTRADER_GAME =
  vintageNarutoCcgCurated.ccgtraderGame;
export const VINTAGE_NARUTO_CCG_LANG = "en";

const SKIP = new Set(vintageNarutoCcg.skip);

/** Vintage slug → our setCode. Shinobi's Dream is omitted on purpose. */
export const VINTAGE_NARUTO_SET_SLUGS: Readonly<Record<string, string>> = {
  "the-path-to-hokage": "s1",
  "coils-of-the-snake": "s2",
  "curse-of-the-sand": "s3",
  "revenge-and-rebirth": "s4",
  "dream-legacy": "s5",
  "eternal-rivalry": "s6",
  "quest-for-power": "s7",
  "battle-of-destiny": "s8",
  "the-chosen": "s9",
  "lineage-of-the-legends": "s10",
  "approaching-wind": "s11",
  "a-new-chronicle": "s12",
  "fateful-reunion": "s13",
  "emerging-alliance": "s14",
  "foretold-prophecy": "s15",
  "broken-promises": "s16",
  "will-of-fire": "s17",
  "fangs-of-the-snake": "s18",
  "path-of-pain": "s19",
  "tales-of-the-gallant-sage": "s20",
  "shattered-truths": "s21",
  "weapons-of-war": "s22",
  invasion: "s23",
  "sages-legacy": "s24",
  "kages-summit": "s25",
  "avengers-wrath": "s26",
  "heros-ascension": "s27",
  "ultimate-ninja-storm-3": "s28",
  "tournament-pack-1": "tp1",
  "tournament-pack-2": "tp2",
  "tournament-pack-3": "tp3",
  "tournament-pack-4": "tp4",
  "fierce-ambitions": "tin1",
  untouchables: "tin2",
  "ultimate-battle": "tin3",
  rebirth: "tin4",
  "naruto-ccg-promos": "promo",
};

export type VintageNarutoTitleHint = {
  number: string;
  setCode: string;
  name: string;
};

export type VintageNarutoCcgCard = {
  vintageId: string;
  setCode: string;
  slug: string;
  name: string;
  rarity: string;
  displayNumber: string;
  assetId: string;
  /** Image api2 de la carte ; `null` tant qu'elle n'y est pas reliée. */
  faceUrl: string | null;
  number: string | null;
};

const CARD_RE =
  /\{"id":"(ccg-\d+)","displayNumber":"([^"]+)","name":"([^"]+)","rarity":"([^"]+)","thumbnail":"[^"]+","image":"(https:\/\/api2?\.ccgtrader\.co\.uk\/(?:_\/)?assets\/[^"?]+)/g;

const ASSET_ID_RE = /\/assets\/([a-z0-9-]+)/i;

/** Ancien identifiant de carte CCG Trader derrière `ccg-NNNNNN`. */
export function vintageNarutoOldCardId(vintageId: string): number | null {
  const hit = /^ccg-(\d+)$/.exec(vintageId);
  return hit ? Number(hit[1]) : null;
}

/**
 * Relie chaque carte à l'image api2 de la même carte CCG Trader (par
 * `old_id`) ; une carte absente de l'index reste sans face.
 */
export function withCcgtraderFaces(
  cards: readonly VintageNarutoCcgCard[],
  imageByOldId: ReadonlyMap<number, string>,
): VintageNarutoCcgCard[] {
  return cards.map((card) => {
    const oldId = vintageNarutoOldCardId(card.vintageId);
    const faceUrl = oldId == null ? null : (imageByOldId.get(oldId) ?? null);
    if (!faceUrl) return { ...card, faceUrl: null };
    const assetId = ASSET_ID_RE.exec(faceUrl)?.[1] ?? card.assetId;
    return { ...card, assetId, faceUrl };
  });
}

export function normalizeVintageNarutoName(name: string): string {
  return foldCompatMarks(decodeHtmlEntities(name))
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(
      /\b(super rare|ultra rare|rare|uncommon|common|fixed|promo|foil|version \d+)\b/g,
      "",
    )
    .replace(/\s+/g, " ")
    .trim();
}

function sliceSeriesCards(js: string, slug: string): string | null {
  const needle = `"id":"ccg-${slug}"`;
  const start = js.indexOf(needle);
  if (start < 0) return null;
  const cardsAt = js.indexOf('"cards":[', start);
  if (cardsAt < 0 || cardsAt - start > 8_000) return null;
  let i = cardsAt + '"cards":['.length;
  let depth = 1;
  while (i < js.length && depth > 0) {
    const ch = js[i];
    if (ch === "[") depth += 1;
    else if (ch === "]") depth -= 1;
    i += 1;
  }
  return js.slice(cardsAt + '"cards":['.length, i - 1);
}

export function parseVintageNarutoCcgBundle(
  js: string,
): VintageNarutoCcgCard[] {
  const out: VintageNarutoCcgCard[] = [];
  for (const [slug, setCode] of Object.entries(VINTAGE_NARUTO_SET_SLUGS)) {
    if (SKIP.has(slug)) continue;
    const chunk = sliceSeriesCards(js, slug);
    if (!chunk) continue;
    for (const card of chunk.matchAll(CARD_RE)) {
      const image = card[5]!;
      const assetId = ASSET_ID_RE.exec(image)?.[1];
      if (!assetId) continue;
      out.push({
        vintageId: card[1]!,
        setCode,
        slug,
        name: card[3]!,
        rarity: card[4]!,
        displayNumber: card[2]!,
        assetId,
        faceUrl: null,
        number: null,
      });
    }
  }
  return out;
}

/** Rang dans la série : `71/120` → 71. */
const displayRank = (card: Pick<VintageNarutoCcgCard, "displayNumber">) =>
  Number(/\d+/.exec(card.displayNumber)?.[0] ?? Infinity);

/** Packs de tournoi et tins : leurs cartes gardent le numéro d'origine. */
const isReprintSet = (setCode: string) => !/^s\d+$/.test(setCode);

/** `nus0122` → `nus` + 122 : deux numérotations distinctes ne se comparent pas. */
function splitDiskId(diskId: string): { family: string; rank: number } {
  const [, family = diskId, digits = "0"] = /^([a-z]+)(\d+)/.exec(diskId) ?? [];
  return { family, rank: Number(digits) };
}

/**
 * Donne à chaque carte son numéro imprimé, lu dans nos listes par série et par
 * nom. Un nom qui revient dans la série s'apparie dans l'ordre du site, si les
 * deux listes en comptent autant et si le numéro tombe entre ceux des voisines
 * au nom unique : le site s'écarte parfois de l'ordre (série 19, relevé du
 * 2026-12-28). Sinon la carte reste sans numéro.
 */
export function assignVintageNarutoDiskIds(
  cards: readonly VintageNarutoCcgCard[],
  hints: readonly VintageNarutoTitleHint[],
): VintageNarutoCcgCard[] {
  const bySetName = new Map<string, Set<string>>();
  const byName = new Map<string, Set<string>>();
  const add = (index: Map<string, Set<string>>, key: string, id: string) =>
    index.set(key, (index.get(key) ?? new Set()).add(id));
  const setNameKey = (row: { setCode: string; name: string }) =>
    `${row.setCode}\0${normalizeVintageNarutoName(row.name)}`;
  for (const hint of hints) {
    const diskId = narutoDiskCardId(hint.number) ?? hint.number.toLowerCase();
    add(bySetName, setNameKey(hint), diskId);
    add(byName, normalizeVintageNarutoName(hint.name), diskId);
  }

  const twins = new Map<string, VintageNarutoCcgCard[]>();
  for (const card of cards) {
    const key = setNameKey(card);
    twins.set(key, [...(twins.get(key) ?? []), card]);
  }
  const knownFor = (card: VintageNarutoCcgCard): string[] => {
    const inSet = bySetName.get(setNameKey(card));
    const found =
      inSet ??
      (isReprintSet(card.setCode)
        ? byName.get(normalizeVintageNarutoName(card.name))
        : undefined);
    return [...(found ?? [])].sort();
  };

  const numbers = new Map<VintageNarutoCcgCard, string>();
  const anchors = new Map<string, { at: number; rank: number }[]>();
  for (const same of twins.values()) {
    const [card] = same;
    const known = knownFor(card!);
    if (same.length !== 1 || known.length !== 1) continue;
    numbers.set(card!, known[0]!);
    const { family, rank } = splitDiskId(known[0]!);
    const key = `${card!.setCode}\0${family}`;
    const anchor = { at: displayRank(card!), rank };
    anchors.set(key, [...(anchors.get(key) ?? []), anchor]);
  }
  const fitsNeighbours = (card: VintageNarutoCcgCard, diskId: string) => {
    const { family, rank } = splitDiskId(diskId);
    const at = displayRank(card);
    const around = anchors.get(`${card.setCode}\0${family}`) ?? [];
    const before = around.filter((a) => a.at < at).sort((a, b) => b.at - a.at);
    const after = around.filter((a) => a.at > at).sort((a, b) => a.at - b.at);
    return (
      (before[0]?.rank ?? -Infinity) < rank &&
      rank < (after[0]?.rank ?? Infinity)
    );
  };
  for (const same of twins.values()) {
    const known = knownFor(same[0]!);
    if (same.length === 1 || known.length !== same.length) continue;
    if (isReprintSet(same[0]!.setCode)) continue;
    const ranked = [...same].sort((a, b) => displayRank(a) - displayRank(b));
    if (!ranked.every((card, i) => fitsNeighbours(card, known[i]!))) continue;
    ranked.forEach((card, i) => numbers.set(card, known[i]!));
  }
  return cards.map((card) => ({ ...card, number: numbers.get(card) ?? null }));
}
