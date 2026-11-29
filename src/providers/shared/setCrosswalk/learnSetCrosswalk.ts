/**
 * Table de correspondance apprise entre les sets d'un pack et ceux d'une
 * source de faces / métadonnées (ADR-029).
 *
 * Chaque source publie son propre index (code de set, cartes avec numéro
 * imprimé et titre, clé propre à la source : fichier scan, slug de tuile…).
 * On rattache un set source à un set catalogue **par le contenu attesté** :
 * des cartes au même numéro et au même titre dans la même langue. Jamais par
 * l'abréviation seule ni par le nom du set — `sv` chez pkmcards couvre deux
 * sets, et 129 séries PokéCardex sur 251 seulement portent le nom TCGdex.
 *
 * Aucune I/O ici : le provider construit les deux index, ce module décide.
 * Une carte n'est posée que si l'association est univoque ; sinon elle reste
 * vide (absence honnête plutôt que faux positif).
 */

export type CrosswalkCatalogueCard = {
  localId: string;
  /** Titre dans la langue du crosswalk. */
  title: string;
};

export type CrosswalkCatalogueSet = {
  setId: string;
  cards: readonly CrosswalkCatalogueCard[];
};

export type CrosswalkSourceCard = {
  /** Numéro tel que la source l'imprime (`144/147`, `SM01`, `50a`). */
  number: string;
  title: string;
  /** Clé propre à la source pour cette carte (fichier scan, slug…). */
  key: string;
  /** Lien profond vers la carte chez la source. */
  url?: string | null;
};

export type CrosswalkSourceSet = {
  /** Code de set chez la source (`AQ`, `PRDP`, `sv|platine-…`). */
  code: string;
  name?: string | null;
  /** Autres codes sous lesquels la source connaît ce set (abréviation). */
  aliases?: readonly string[];
  /** Lien profond vers la page du set chez la source. */
  url: string;
  cards: readonly CrosswalkSourceCard[];
};

export type SetCrosswalkLink = {
  setId: string;
  code: string;
  /** Cartes catalogue distinctes confirmées (numéro + titre). */
  agreed: number;
  sourceCards: number;
  catalogueCards: number;
  /** `agreed / min(sourceCards, catalogueCards)`. */
  score: number;
  /** `content` : seuils atteints ; `hint` : repêché par un indice. */
  basis: "content" | "hint";
  url: string;
};

export type SetCrosswalkCard = {
  setId: string;
  localId: string;
  code: string;
  key: string;
  url: string | null;
};

export type SetCrosswalk = {
  version: 1;
  sourceId: string;
  lang: string;
  observedAt: string;
  links: SetCrosswalkLink[];
  cards: SetCrosswalkCard[];
};

/** Seuils par défaut : au moins 3 cartes et la moitié du plus petit set. */
export const CROSSWALK_MIN_AGREEMENT = 3;
export const CROSSWALK_MIN_SHARE = 0.5;

/**
 * Numéro comparable : avant le `/total`, majuscules, sans espaces, zéros de
 * tête retirés dans chaque groupe de chiffres. Le préfixe est gardé (`H1` ≠ `1`).
 */
export function crosswalkNumberKey(raw: string): string {
  const head = raw.split("/")[0] ?? "";
  return head
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/\d+/g, (digits) => String(Number.parseInt(digits, 10)));
}

/**
 * Titre comparable : sans parenthèses (variantes d'orthographe notées par la
 * source), sans accents, sans casse ni ponctuation.
 */
export function crosswalkTitleKey(raw: string): string {
  return raw
    .replace(/\([^)]*\)/g, " ")
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

/** Mots du titre comparables (même normalisation que {@link crosswalkTitleKey}). */
function titleTokens(raw: string): string[] {
  return raw
    .replace(/\([^)]*\)/g, " ")
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

function tokensAgree(a: readonly string[], b: readonly string[]): boolean {
  if (a.length === 0 || b.length === 0) return false;
  if (a.join("") === b.join("")) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.every((token, i) => long[i] === token);
}

/**
 * Deux titres désignent la même carte : égaux une fois normalisés, ou l'un
 * prolonge l'autre **par mots entiers** (`Arcanin` / `Arcanin Niv. 53`,
 * `Darkrai Niv.X` / `Darkrai`). Jamais une sous-chaîne : `Mew` ≠ `Mewtwo`.
 */
export function crosswalkTitlesAgree(a: string, b: string): boolean {
  return tokensAgree(titleTokens(a), titleTokens(b));
}

/**
 * Indice fourni par le provider (alias curé, abréviation officielle du set).
 * Un indice n'est **jamais une preuve** : il ne rattache un set que si au
 * moins une carte concorde, et ne sert sinon qu'à départager.
 */
export type CrosswalkHint = { setId: string; code: string };

type CatalogueEntry = {
  setId: string;
  localId: string;
  tokens: string[];
  /** Titre complet normalisé, parenthèses comprises. */
  fullKey: string;
};

type Claim = SetCrosswalkCard & {
  hinted: boolean;
  exact: boolean;
  strict: boolean;
};

/** Titre normalisé **avec** son contenu entre parenthèses. */
function fullTitleKey(raw: string): string {
  return crosswalkTitleKey(raw.replace(/[()]/g, " "));
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function lower(value: string): string {
  return value.trim().toLowerCase();
}

/** Garde les candidats qui ont `flag` quand il départage, sinon tous. */
function prefer<T>(list: readonly T[], flag: (item: T) => boolean): T[] {
  const kept = list.filter(flag);
  return kept.length > 0 ? kept : [...list];
}

export function learnSetCrosswalk(opts: {
  sourceId: string;
  lang: string;
  observedAt: string;
  sourceSets: readonly CrosswalkSourceSet[];
  catalogueSets: readonly CrosswalkCatalogueSet[];
  hints?: readonly CrosswalkHint[];
  minAgreement?: number;
  minShare?: number;
}): SetCrosswalk {
  const minAgreement = opts.minAgreement ?? CROSSWALK_MIN_AGREEMENT;
  const minShare = opts.minShare ?? CROSSWALK_MIN_SHARE;

  const hintCodesBySet = new Map<string, Set<string>>();
  for (const hint of opts.hints ?? []) {
    const codes = hintCodesBySet.get(lower(hint.setId)) ?? new Set<string>();
    codes.add(lower(hint.code));
    hintCodesBySet.set(lower(hint.setId), codes);
  }

  const byNumber = new Map<string, CatalogueEntry[]>();
  const catalogueSize = new Map<string, number>();
  for (const set of opts.catalogueSets) {
    catalogueSize.set(set.setId, set.cards.length);
    for (const card of set.cards) {
      const number = crosswalkNumberKey(card.localId);
      const tokens = titleTokens(card.title);
      if (!number || tokens.length === 0) continue;
      const list = byNumber.get(number) ?? [];
      list.push({
        setId: set.setId,
        localId: card.localId,
        tokens,
        fullKey: fullTitleKey(card.title),
      });
      byNumber.set(number, list);
    }
  }

  type Candidate = {
    link: SetCrosswalkLink;
    hinted: boolean;
    /** Part du set source expliquée par ce set catalogue. */
    sourceShare: number;
  };
  type SourceMatch = {
    source: CrosswalkSourceSet;
    hitsPerCard: CatalogueEntry[][];
    /** Même numéro, même premier mot : ne sert que dans un set déjà prouvé. */
    nearPerCard: CatalogueEntry[][];
    candidates: Map<string, Candidate>;
  };

  // 1. Candidats : recouvrement numéro + titre de chaque set source.
  const matches: SourceMatch[] = [];
  for (const source of opts.sourceSets) {
    const sourceNames = new Set(
      [source.code, ...(source.aliases ?? [])].map(lower),
    );
    const isHinted = (setId: string) => {
      const codes = hintCodesBySet.get(lower(setId));
      return codes ? [...codes].some((code) => sourceNames.has(code)) : false;
    };

    const hitsPerCard: CatalogueEntry[][] = [];
    const nearPerCard: CatalogueEntry[][] = [];
    for (const card of source.cards) {
      const tokens = titleTokens(card.title);
      const sameNumber = byNumber.get(crosswalkNumberKey(card.number)) ?? [];
      hitsPerCard.push(
        sameNumber.filter((entry) => tokensAgree(tokens, entry.tokens)),
      );
      nearPerCard.push(
        tokens.length > 0
          ? sameNumber.filter((entry) => entry.tokens[0] === tokens[0])
          : [],
      );
    }

    const agreedPerSet = new Map<string, Set<string>>();
    for (const hits of hitsPerCard) {
      for (const hit of hits) {
        const seen = agreedPerSet.get(hit.setId) ?? new Set<string>();
        seen.add(hit.localId);
        agreedPerSet.set(hit.setId, seen);
      }
    }

    const candidates = new Map<string, Candidate>();
    for (const [setId, agreedIds] of agreedPerSet) {
      const catalogueCards = catalogueSize.get(setId) ?? 0;
      const agreed = agreedIds.size;
      const denominator = Math.min(source.cards.length, catalogueCards);
      if (denominator === 0) continue;
      const score = agreed / denominator;
      const hinted = isHinted(setId);
      const byContent = agreed >= minAgreement && score >= minShare;
      if (!byContent && !hinted) continue;
      candidates.set(setId, {
        hinted,
        sourceShare: agreed / source.cards.length,
        link: {
          setId,
          code: source.code,
          agreed,
          sourceCards: source.cards.length,
          catalogueCards,
          score: round(score),
          basis: byContent ? "content" : "hint",
          url: source.url,
        },
      });
    }
    matches.push({ source, hitsPerCard, nearPerCard, candidates });
  }

  // 2. Concurrence : un set source surtout fait d'autre chose (pack de
  //    réimpressions) cède le set catalogue à celui qui en est fait.
  const bestShareBySet = new Map<string, number>();
  for (const match of matches) {
    for (const [setId, candidate] of match.candidates) {
      bestShareBySet.set(
        setId,
        Math.max(bestShareBySet.get(setId) ?? 0, candidate.sourceShare),
      );
    }
  }
  for (const match of matches) {
    for (const [setId, candidate] of [...match.candidates]) {
      const best = bestShareBySet.get(setId) ?? 0;
      if (
        !candidate.hinted &&
        candidate.sourceShare < minShare &&
        candidate.sourceShare < best
      ) {
        match.candidates.delete(setId);
      }
    }
  }

  // 3. Cartes : une carte source → un tirage, sans ambiguïté.
  const links: SetCrosswalkLink[] = [];
  /** `setId\0localId` → cartes source candidates. */
  const claims = new Map<string, Claim[]>();
  for (const match of matches) {
    const { source, hitsPerCard, nearPerCard, candidates: linked } = match;
    for (const candidate of linked.values()) links.push(candidate.link);
    if (linked.size === 0) continue;

    source.cards.forEach((card, index) => {
      const strict = hitsPerCard[index]!.filter((hit) => linked.has(hit.setId));
      // Set prouvé par le contenu : le numéro fait foi, un premier mot commun
      // suffit (`Malvalame Téracristal EX` / `Malvalame-ex`).
      const pool =
        strict.length > 0
          ? strict
          : nearPerCard[index]!.filter(
              (hit) => linked.get(hit.setId)?.link.basis === "content",
            );
      const hits = prefer(
        pool.map((hit) => ({ ...hit, hinted: linked.get(hit.setId)!.hinted })),
        (hit) => hit.hinted,
      );
      // Concorde avec deux tirages rattachés, sans indice pour trancher.
      if (hits.length !== 1) return;
      const hit = hits[0]!;
      const claimKey = `${hit.setId}\u0000${hit.localId}`;
      const list = claims.get(claimKey) ?? [];
      list.push({
        setId: hit.setId,
        localId: hit.localId,
        code: source.code,
        key: card.key,
        url: card.url ?? null,
        hinted: hit.hinted,
        exact: fullTitleKey(card.title) === hit.fullKey,
        strict: strict.length > 0,
      });
      claims.set(claimKey, list);
    });
  }

  const cards: SetCrosswalkCard[] = [];
  for (const list of claims.values()) {
    // Deux cartes source pour le même tirage : l'indice tranche, puis le
    // titre exact (la variante « (Reverse Holo) » cède), sinon rien.
    const kept = prefer(
      prefer(
        prefer(list, (claim) => claim.hinted),
        (claim) => claim.strict,
      ),
      (claim) => claim.exact,
    );
    if (kept.length !== 1) continue;
    const {
      hinted: _hinted,
      exact: _exact,
      strict: _strict,
      ...card
    } = kept[0]!;
    cards.push(card);
  }

  links.sort(
    (a, b) =>
      a.setId.localeCompare(b.setId) ||
      b.score - a.score ||
      b.agreed - a.agreed ||
      a.code.localeCompare(b.code),
  );
  cards.sort(
    (a, b) =>
      a.setId.localeCompare(b.setId) ||
      a.localId.localeCompare(b.localId, undefined, { numeric: true }),
  );

  return {
    version: 1,
    sourceId: opts.sourceId,
    lang: opts.lang,
    observedAt: opts.observedAt,
    links,
    cards,
  };
}

function sameSet(a: string, b: string): boolean {
  return lower(a) === lower(b);
}

/** Liens d'un set catalogue, meilleur score d'abord. */
export function crosswalkLinksForSet(
  crosswalk: SetCrosswalk,
  setId: string,
): SetCrosswalkLink[] {
  return crosswalk.links
    .filter((link) => sameSet(link.setId, setId))
    .sort((a, b) => b.score - a.score || b.agreed - a.agreed);
}

/** Carte source attestée pour un tirage catalogue, sinon `null`. */
export function crosswalkCardForPrint(
  crosswalk: SetCrosswalk,
  setId: string,
  localId: string,
): SetCrosswalkCard | null {
  const inSet = crosswalk.cards.filter((card) => sameSet(card.setId, setId));
  const exact = inSet.find((card) => lower(card.localId) === lower(localId));
  if (exact) return exact;
  const wanted = crosswalkNumberKey(localId);
  return (
    inSet.find((card) => crosswalkNumberKey(card.localId) === wanted) ?? null
  );
}

/** Tirage catalogue attesté pour une carte source, sinon `null`. */
export function crosswalkCardForSourceKey(
  crosswalk: SetCrosswalk,
  code: string,
  key: string,
): SetCrosswalkCard | null {
  return (
    crosswalk.cards.find((card) => card.code === code && card.key === key) ??
    null
  );
}

export type CuratedCodeReconciliation = {
  /** L'alias curé est retrouvé par le contenu : il devient redondant. */
  confirmed: { setId: string; code: string }[];
  /** Le contenu rattache le set ailleurs : à trancher (le curé gagne). */
  contradicted: { setId: string; curated: string; learned: string[] }[];
  /** Le contenu ne dit rien : l'alias reste une exception justifiée. */
  unattested: { setId: string; curated: string }[];
};

/**
 * Confronte des alias curés `setId → code` au crosswalk appris. Comparaison
 * de codes insensible à la casse.
 */
export function reconcileCuratedCodes(
  crosswalk: SetCrosswalk,
  curated: Readonly<Record<string, string>>,
): CuratedCodeReconciliation {
  const report: CuratedCodeReconciliation = {
    confirmed: [],
    contradicted: [],
    unattested: [],
  };
  for (const [setId, code] of Object.entries(curated)) {
    const learned = crosswalkLinksForSet(crosswalk, setId).map((l) => l.code);
    const match = learned.find(
      (candidate) => candidate.toLowerCase() === code.trim().toLowerCase(),
    );
    if (match) report.confirmed.push({ setId, code: match });
    else if (learned.length > 0)
      report.contradicted.push({ setId, curated: code, learned });
    else report.unattested.push({ setId, curated: code });
  }
  return report;
}
