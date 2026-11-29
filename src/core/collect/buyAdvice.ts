/**
 * « Il me manque 47 cartes — qu'est-ce que j'achète ? »
 *
 * La question d'un collectionneur n'est pas *ce qui manque* mais *ce qu'il faut
 * acheter*, et ce sont deux réponses différentes. Ce module compare les options
 * et dit laquelle recommander, sans jamais masquer les autres.
 *
 * **Deux familles de produits, deux mathématiques.** C'est la distinction qui
 * décide de ce qu'on a le droit de promettre :
 *
 * - Un **contenu connu** — deck, coffret — donne un chiffre exact : on sait ce
 *   qu'il y a dedans, donc combien de cartes neuves il apporte.
 * - Un **contenu aléatoire** — booster, trove, display, duopack… — ne donne
 *   qu'une espérance, qui décroît à mesure que la collection se remplit
 *   (Pequignot : \(E[\mathrm{distinctes}]=s(1-(1-m/s)^k)\), d'où
 *   \(E[\mathrm{manquantes}]=u(1-m/s)^k\) sur les \(u\) trous restants).
 *
 * **Boîte Panini ≠ display TCG.** Chez Panini une boîte est un *super-sachet*
 * (700 vignettes **deux à deux distinctes** → \(m_{\mathrm{boîte}}=700\)).
 * Un display / trove TCG, lui, est \(k\) sachets **indépendants** (doublons
 * entre sachets possibles) → on ouvre via `packsOpened`, on ne gonfle pas \(m\`.
 *
 * **Plan en phases** (vidéo Exclarrogatif + note Pequignot ; Stadje cité pour
 * l'arrêt optimal prix sachet / single — chez nous : EV &lt; seuil + chase) :
 * 1. **Mercato** — EV utile : meilleur scellé en € / carte neuve (tout kind).
 * 2. **Tir cadré** — EV / sachet &lt; {@link SEALED_MIN_EXPECTED_NEW} : singles.
 *
 * L'interface doit dire laquelle des deux elle affiche. Un chiffre exact et une
 * espérance ne se comparent pas sans le préciser.
 */
import { printLanguageLabel } from "@/lib/shared/printLanguages";
import {
  isSkuPackComposition,
  type PackCompositionField,
} from "@/providers/shared/sealedProducts/packCompositionTypes";
import { sealedProductDisplayName } from "@/providers/shared/sealedProducts/kinds";

import {
  buyProductToContentsSource,
  toContentsTree,
  type SealedContentsSource,
  type SealedContentsTree,
} from "./sealedContentsTree";

export type {
  SealedContentNode,
  SealedContentsSource,
  SealedContentsTree,
} from "./sealedContentsTree";
export {
  buyProductToContentsSource,
  toContentsTree,
} from "./sealedContentsTree";

/** Ce qu'un produit fait des cartes qu'il contient. */
export type ProductBehavior =
  "known_bundle" | "mixed_bundle" | "random_pack" | "pack_container";

export type BuyProduct = {
  slug: string;
  name: string;
  kind: string;
  behavior: ProductBehavior;
  setId?: string | null;
  /** Les tirages que le produit contient, quand ils sont connus. */
  prints?: readonly string[] | null;
  /** `true` quand `prints` n'est qu'un aperçu, pas le contenu réel. */
  printsArePreview?: boolean;
  /** SKUs scellés inclus (pack découverte, …) — expand via l'arbre. */
  guaranteedProducts?: readonly { slug: string; qty?: number }[] | null;
  /** Unités taille connue sans liste (Gateway decks, …). */
  structureUnits?:
    | readonly {
        label: string;
        count: number;
        cardsEach: number;
      }[]
    | null;
  /**
   * Combien de cartes le produit annonce.
   *
   * **Attention à ce que ça veut dire selon le produit.** Sur un paquet
   * aléatoire, ce chiffre est la taille du **pool** — mesuré chez Lorcana, les
   * boosters annoncent 222 à 452, soit le set entier, pas les douze cartes du
   * sachet. Le prendre pour la taille du paquet faisait annoncer qu'un booster
   * apportait les seize cartes manquantes d'un coup.
   *
   * Sur un contenu connu, c'est bien le nombre de cartes du produit.
   */
  cardCount?: number | null;
  /**
   * Combien de cartes le paquet contient, quand on le sait.
   *
   * Le seul endroit où l'information se trouve chez Lorcana est le **nom du
   * produit** — « Booster 12 cartes Premier Chapitre ». C'est la boutique qui
   * l'écrit, pas nous qui le devinons ; absent, on ne calcule aucune espérance
   * plutôt que d'en inventer une.
   */
  packSize?: number | null;
  /**
   * Sachets dans une boîte (display), lus dans le nom / slug —
   * « display-24-boosters-… ». Sert à dire « ~24 boosters → prends le display ».
   */
  packsInContainer?: number | null;
  /**
   * Sachets **par extension** pour un coffret multi-séries (tin S1+S2+deck S4).
   *
   * Sans ça, un SKU à `setId` null n'entre dans aucun conseil d'achat, et un
   * total de sachets unique attribuait la loterie au mauvais set.
   */
  packsBySet?: Readonly<Record<string, number>> | null;
  /**
   * Extensions où les **garanties** comptent (deck Invocation → `s4`, promo →
   * `promo`). Sans ça, un printKey partagé / mal rangé au catalogue accrochait
   * le coffret à une série où il n'apporte rien (ex. NI-0049 listé S5).
   */
  guaranteeSets?: readonly string[] | null;
  priceCents?: number | null;
  /** Packshot (`/assets/…/products/…` ou CDN), quand on en a un. */
  imageUrl?: string | null;
  /**
   * Liste garantie **complète** (tous les tirages distincts connus), même si
   * `cardCount` compte des copies (playset 2×). Sans ça, 38 printKeys pour 40
   * cartes physiques lisaient « au moins » à tort.
   */
  contentsKnown?: boolean;
  /**
   * Langue du produit scellé (`fr`, `en`, …).
   *
   * Un booster d'une autre langue que les cartes de la série (ou que le filtre
   * de check-list) n'entre pas dans les options — voir `allowedLanguages`.
   */
  language?: string | null;
  /**
   * Portée du tirage aléatoire. `listed` = carte(s) parmi `randomPoolPrints`
   * (ex. avant-première manga Naruto), pas le set entier.
   */
  randomPoolScope?: "set" | "listed" | "none" | "unknown" | null;
  /** Pool listé quand `randomPoolScope === "listed"`. */
  randomPoolPrints?: readonly string[] | null;
  /**
   * Composition de sachet de **ce** SKU (slots + taux). Portée depuis
   * `SealedProductEntry.packComposition` — pas un héritage set runtime.
   */
  packComposition?: PackCompositionField;
};

function buyOptionDisplayName(
  product: Pick<
    BuyProduct,
    "name" | "kind" | "slug" | "language" | "packsInContainer"
  >,
  preferredLanguage?: string | null,
): string {
  return sealedProductDisplayName({
    name: product.name,
    kind: product.kind,
    slug: product.slug,
    packsInContainer: product.packsInContainer,
    locale: preferredLanguage ?? product.language,
  });
}

/** Espérance de neuves selon la progression (Pequignot / rendements décroissants). */
export type SealedYieldByProgress = {
  /** Album vide (`missing = poolSize`), modèle uniforme. */
  atStart: number;
  /** Trous actuels — aligné sur {@link BuyOption.newCards}. */
  atNow: number;
  /** ~90 % complété (`missing ≈ 0.1 × pool`), modèle uniforme. */
  atLate: number;
  /** Fraction possédée actuelle ∈ [0, 1] — curseur sur le graphe. */
  progressNow: number;
  /**
   * Courbe uniforme (progression → espérance) pour le graphe d'explication.
   * Pas les taux curated : lisible comme le tableau Pequignot.
   */
  samples: readonly { progress: number; expectedNew: number }[];
};

/** Niveau de rentabilité scellée (ratio maintenant / début). */
export type SealedRentability = "high" | "medium" | "low";

export function sealedRentabilityLevel(
  atNow: number,
  atStart: number,
): SealedRentability {
  if (!(atStart > 0) || !(atNow > 0)) return "low";
  const ratio = atNow / atStart;
  if (ratio >= 0.55) return "high";
  if (ratio >= 0.25) return "medium";
  return "low";
}

export type BuyOption = {
  slug: string;
  name: string;
  kind: string;
  /**
   * Cartes neuves apportées, à lire **selon `certainty`** :
   *
   * - `exact` — on connaît tout le contenu, c'est un compte.
   * - `atLeast` — contenu fixe dont on ne connaît qu'une partie : un plancher.
   * - `expected` — contenu aléatoire : une espérance.
   * - `unknown` — rien à dire, et `newCards` vaut zéro.
   */
  newCards: number;
  certainty: "exact" | "atLeast" | "expected" | "unknown";
  priceCents: number | null;
  /** Coût par carte neuve, quand on connaît le prix. Sert au classement. */
  centsPerNewCard: number | null;
  /**
   * Prix max (centimes) pour battre les mêmes sachets achetés à l'unité :
   * `packs × prix booster`. Multi-sachets seulement (display, trove…).
   */
  maxCompetitivePriceCents?: number | null;
  /** Pourquoi ce chiffre, en une phrase que l'interface peut afficher. */
  basis: string;
  /** Packshot du produit, pour l'afficher à côté du nom. */
  imageUrl?: string | null;
  language?: string | null;
  /**
   * `true` quand le produit est annoncé dans une autre langue que la
   * check-list : utile, mais ne complète pas les trous ciblés.
   */
  languageMismatch?: boolean;
  /**
   * Taille / blocs attestés (`structureUnits`) mais listes carte-à-carte
   * absentes — `newCards` reste 0 (pas d'espérance inventée), l'UI peut
   * quand même montrer le SKU.
   */
  structureAttested?: boolean;
  /**
   * Rendement estimé début / maintenant / tard — seulement pour une espérance
   * pure (`expected` via {@link expectedNewCards}). Absent sinon.
   */
  yieldByProgress?: SealedYieldByProgress | null;
};

/** Set ids checklist / boutique : toujours comparer en minuscules (`Q3` ↔ `q3`). */
export function normalizeBuySetId(
  setId: string | null | undefined,
): string | null {
  const trimmed = setId?.trim() ?? "";
  return trimmed ? trimmed.toLowerCase() : null;
}

/**
 * Produits projetés pour une extension checklist. Les clés de
 * {@link projectBuyProductsBySet} sont normalisées (`Q3` ↔ `q3`) — sans
 * cette lecture, les scellés d'extensions à code majuscule restent invisibles.
 */
export function buyProductsForSet(
  productsBySet: ReadonlyMap<string, readonly BuyProduct[]>,
  setId: string,
): BuyProduct[] {
  const key = normalizeBuySetId(setId);
  if (!key) return [];
  return [...(productsBySet.get(key) ?? [])];
}

/**
 * Rendement d'un scellé aléatoire selon la progression de la collection.
 *
 * - **atStart** / **atLate** / **samples** : uniforme (scénario générique).
 * - **atNow** : même modèle que le gain actuel (uniforme ou taux curated).
 */
export function sealedYieldByProgress(input: {
  packSize: number;
  poolSize: number;
  packsOpened: number;
  missingNow: number;
  packsPerHitByPrint?: ReadonlyMap<string, number>;
  missingKeys?: readonly string[];
}): SealedYieldByProgress {
  const lateMissing = Math.max(1, Math.ceil(0.1 * input.poolSize));
  const progressNow =
    input.poolSize <= 0
      ? 0
      : Math.min(1, Math.max(0, 1 - input.missingNow / input.poolSize));
  const sampleProgress = [0, 0.2, 0.4, 0.6, 0.8, 0.9, 1] as const;
  const samples = sampleProgress.map((progress) => {
    const missing =
      progress >= 1
        ? 0
        : Math.max(0, Math.round(input.poolSize * (1 - progress)));
    return {
      progress,
      expectedNew: expectedNewCards({
        packSize: input.packSize,
        poolSize: input.poolSize,
        missing,
        packsOpened: input.packsOpened,
      }),
    };
  });
  return {
    atStart: expectedNewCards({
      packSize: input.packSize,
      poolSize: input.poolSize,
      missing: input.poolSize,
      packsOpened: input.packsOpened,
    }),
    atNow: expectedNewCards({
      packSize: input.packSize,
      poolSize: input.poolSize,
      missing: input.missingNow,
      packsOpened: input.packsOpened,
      packsPerHitByPrint: input.packsPerHitByPrint,
      missingKeys: input.missingKeys,
    }),
    atLate: expectedNewCards({
      packSize: input.packSize,
      poolSize: input.poolSize,
      missing: lateMissing,
      packsOpened: input.packsOpened,
    }),
    progressNow,
    samples,
  };
}

/**
 * L'espérance de cartes **neuves** dans un paquet aléatoire.
 *
 * Sans taux de tirage : borne haute uniforme `m × u/s` (ignore les raretés).
 *
 * Avec `packsPerHitByPrint` (issu de la composition curated) : somme des
 * P(hit) ≈ 1/packsPerHit pour chaque manquante — honête pour les chase
 * (Enchanted ≈ 1/1152 pour un print précis sur 12).
 */

export function expectedNewCards(input: {
  packSize: number;
  poolSize: number;
  missing: number;
  /** printKey → sachets moyens pour toucher CE print. */
  packsPerHitByPrint?: ReadonlyMap<string, number>;
  missingKeys?: readonly string[];
  /**
   * Sachets ouverts d'un coup (1 booster, 24 pour un display).
   * Uniforme et curated : \(1-(1-p)^k\).
   */
  packsOpened?: number;
}): number {
  const packsOpened = Math.max(1, input.packsOpened ?? 1);
  const physicalCap =
    input.packSize > 0
      ? input.packSize * packsOpened
      : Number.POSITIVE_INFINITY;
  const rates = input.packsPerHitByPrint;
  const keys = input.missingKeys;
  if (rates && keys && keys.length > 0) {
    let sum = 0;
    let covered = 0;
    for (const key of keys) {
      const packs = rates.get(key);
      if (packs != null && packs > 0) {
        const p = 1 / packs;
        // k sachets : 1 − (1−p)^k, pas k×p (display ≠ 24 tirages indépendants du pool).
        sum += 1 - (1 - p) ** packsOpened;
        covered += 1;
      }
    }
    if (covered > 0) {
      // Manquantes sans taux : borne uniforme sur le reste du pool.
      const uncovered = keys.length - covered;
      if (uncovered > 0 && input.packSize > 0 && input.poolSize > 0) {
        const p = Math.min(1, input.packSize / input.poolSize);
        sum += uncovered * (1 - (1 - p) ** packsOpened);
      }
      // Indépendance par print peut dépasser les cartes physiquement ouvertes.
      return Math.round(Math.min(sum, keys.length, physicalCap) * 10) / 10;
    }
  }

  const { packSize, poolSize, missing } = input;
  if (packSize <= 0 || poolSize <= 0 || missing <= 0) return 0;
  /*
    Un display = k sachets, pas un sachet de `packSize` cartes. L'ancien
    modèle uniforme ignorait `packsOpened` dès que `packSize` (cartes/sachet)
    était renseigné → display et booster affichaient le même +9,3.
  */
  const p = Math.min(1, packSize / poolSize);
  const expected =
    packsOpened === 1
      ? Math.min(packSize * (missing / poolSize), missing)
      : missing * (1 - (1 - p) ** packsOpened);
  return Math.round(Math.min(expected, missing, physicalCap) * 10) / 10;
}

/**
 * Combien de boosters pour que l'**espérance** de manquantes passe sous 1.
 *
 * Sans taux : modèle Panini uniforme \(u(1-m/s)^k\).
 *
 * Avec taux hétérogènes : \(\sum_i (1-p_i)^k &lt; 1\) (recherche dichotomique).
 */
export function boostersToExpectNearComplete(input: {
  missing: number;
  poolSize: number;
  packSize: number;
  /** Sachets moyens pour chaque manquante (print précis). */
  packsPerHitForMissing?: readonly number[];
}): number | null {
  const rates = input.packsPerHitForMissing?.filter((p) => p > 0) ?? [];
  if (rates.length > 0) {
    const probs = rates.map((packs) => 1 / packs);
    const expectedAt = (k: number) =>
      probs.reduce((sum, p) => sum + (1 - p) ** k, 0);
    if (expectedAt(0) < 1) return 0;
    let lo = 1;
    let hi = 1;
    while (expectedAt(hi) >= 1 && hi < 1_000_000) hi *= 2;
    if (expectedAt(hi) >= 1) return null;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (expectedAt(mid) < 1) hi = mid;
      else lo = mid + 1;
    }
    return Math.max(1, lo);
  }

  const missing = Math.floor(input.missing);
  const { poolSize, packSize } = input;
  if (missing <= 0) return 0;
  if (poolSize <= 0 || packSize <= 0) return null;
  if (packSize >= poolSize) return 1;

  const escape = 1 - packSize / poolSize;
  if (!(escape > 0 && escape < 1)) return null;

  /*
    u * r^k < 1 ⇒ k > ln(1/u) / ln(r). Pour u = 1, ln(1) = 0 : on vise alors
    E[restant] < 1/2, sinon le premier sachet « suffit » sur le papier alors
    qu'une seule manquante demande en moyenne ~s/m essais.
  */
  const target = missing === 1 ? 0.5 : 1;
  const ratio = target / missing;
  if (!(ratio > 0 && ratio < 1)) return 1;
  const k = Math.log(ratio) / Math.log(escape);
  if (!Number.isFinite(k) || k < 0) return null;
  return Math.max(1, Math.ceil(k));
}

const RANDOM: ReadonlySet<ProductBehavior> = new Set([
  "random_pack",
  "pack_container",
]);

/**
 * Memberships catalogue d'un printKey — plusieurs sets pour les reprints
 * (Naruto NI-009 → s1+s4). Valeur scalaire encore acceptée (tests / legacy).
 */
export type PrintSetMemberships = ReadonlyMap<
  string,
  string | ReadonlySet<string>
>;

/** Le tirage appartient-il à cette extension ? */
export function printBelongsToSet(
  printSetIds: PrintSetMemberships,
  printKey: string,
  setId: string,
): boolean {
  const sid = setId.trim();
  if (!sid) return false;
  const value =
    printSetIds.get(printKey.trim().toLowerCase()) ?? printSetIds.get(printKey);
  if (value == null) return false;
  if (typeof value === "string") return value === sid;
  return value.has(sid);
}

function membershipSetIds(
  printSetIds: PrintSetMemberships,
  printKey: string,
): string[] {
  const value =
    printSetIds.get(printKey.trim().toLowerCase()) ?? printSetIds.get(printKey);
  if (value == null) return [];
  if (typeof value === "string") return value.trim() ? [value] : [];
  return [...value];
}

/**
 * Projette un scellé sur **une** extension pour le conseil d'achat.
 *
 * - `packsBySet` renseigné → sachets pour ce set (loterie seule sur ces sets).
 * - `guaranteeSets` → les garanties ne comptent que sur ces extensions
 *   (évite qu'un reprint catalogue accroche le coffret ailleurs).
 * - Sinon `setId` primaire → produit inchangé (comportement historique).
 * - Sinon garanties seules (SKU multi-set sans setId) → packs à 0 sur ce set.
 *
 * Un starter S1 **ne** se conseille **pas** pour compléter S4 : même si un
 * reprint partage le printKey (NI-009), S1 est une autre extension / un autre
 * produit. La possession set-scoped ne change pas ça.
 */
function packsInSetRecord(
  packsBySet: Readonly<Record<string, number>> | null | undefined,
  sid: string,
): number {
  if (!packsBySet) return 0;
  const direct = packsBySet[sid];
  if (typeof direct === "number") return Math.max(0, direct);
  for (const [key, value] of Object.entries(packsBySet)) {
    if (normalizeBuySetId(key) === sid) return Math.max(0, value);
  }
  return 0;
}

export function projectBuyProductForSet(
  product: BuyProduct,
  setId: string,
  printSetIds: PrintSetMemberships,
): BuyProduct | null {
  const sid = normalizeBuySetId(setId);
  if (!sid) return null;
  const productSetId = normalizeBuySetId(product.setId);

  const packsBySet = product.packsBySet;
  const hasPacksBySet =
    packsBySet != null && Object.keys(packsBySet).length > 0;
  const guaranteeSets = (product.guaranteeSets ?? [])
    .map((row) => normalizeBuySetId(row))
    .filter((row): row is string => Boolean(row));
  const hasGuaranteeSets = guaranteeSets.length > 0;
  const guaranteesHere = hasGuaranteeSets && guaranteeSets.includes(sid);

  /*
    Gift box multi-sets : `packsContained: 5` + `packComposition: "none"` sans
    `packsBySet` attesté. Sinon le catalogueSetId (ex. Elsa → 9) collait 5
    sachets de loterie sur Fabled alors que seuls les guarantees comptent.
  */
  const opaqueUnattestedPacks =
    !hasPacksBySet &&
    product.packComposition === "none" &&
    (product.packsInContainer ?? 0) > 1;

  const packsInContainer = hasPacksBySet
    ? packsInSetRecord(packsBySet, sid)
    : productSetId === sid && !opaqueUnattestedPacks
      ? (product.packsInContainer ?? null)
      : 0;

  const allPrints = product.prints ?? [];
  const printsMappedHere = allPrints.filter((key) => {
    if (printBelongsToSet(printSetIds, key, sid)) return true;
    const known = membershipSetIds(printSetIds, key).length > 0;
    if (known) return false;
    return !hasPacksBySet && !hasGuaranteeSets && productSetId === sid;
  });

  /*
    Sur un set « sachet seul » (S1 du Coffret Métal), on n'injecte pas les
    garanties : un NI du deck Invocation mal rangé en S1 au catalogue
    gonflait le conseil. Les garanties ne passent que via `guaranteeSets`.
  */
  const printsForSet =
    hasPacksBySet || hasGuaranteeSets
      ? guaranteesHere
        ? printsMappedHere
        : []
      : printsMappedHere;

  /*
    Deck borné à son `setId` : un starter S1 ne remplit pas la checklist S4,
    même pour un reprint au même printKey. Sans setId, les garanties mappées
    suffisent (SKU multi-set).
  */
  const attach =
    hasPacksBySet || hasGuaranteeSets
      ? (packsInContainer ?? 0) > 0 || printsForSet.length > 0
      : productSetId === sid || (!productSetId && printsForSet.length > 0);

  if (!attach) return null;

  if (!hasPacksBySet && !hasGuaranteeSets && productSetId === sid) {
    return { ...product, setId: sid };
  }

  return {
    ...product,
    setId: sid,
    prints: printsForSet,
    packsInContainer,
  };
}

/**
 * Index setId → produits projetés (coffrets multi-séries inclus).
 */
export function projectBuyProductsBySet(input: {
  products: readonly BuyProduct[];
  printSetIds: PrintSetMemberships;
}): Map<string, BuyProduct[]> {
  const out = new Map<string, BuyProduct[]>();
  for (const product of input.products) {
    const candidates = new Set<string>();
    const add = (raw: string | null | undefined) => {
      const id = normalizeBuySetId(raw);
      if (id) candidates.add(id);
    };
    add(product.setId);
    if (product.packsBySet) {
      for (const setId of Object.keys(product.packsBySet)) add(setId);
    }
    for (const setId of product.guaranteeSets ?? []) add(setId);
    if (!(product.guaranteeSets ?? []).length) {
      for (const key of product.prints ?? []) {
        for (const setId of membershipSetIds(input.printSetIds, key)) {
          add(setId);
        }
      }
      if (product.randomPoolScope === "listed") {
        for (const key of product.randomPoolPrints ?? []) {
          for (const setId of membershipSetIds(input.printSetIds, key)) {
            add(setId);
          }
        }
      }
    }
    for (const setId of candidates) {
      const projected = projectBuyProductForSet(
        product,
        setId,
        input.printSetIds,
      );
      if (!projected) continue;
      const rows = out.get(setId) ?? [];
      rows.push(projected);
      out.set(setId, rows);
    }
  }
  return out;
}

function normalizeLang(code: string | null | undefined): string | null {
  const trimmed = code?.trim().toLowerCase() ?? "";
  return trimmed && trimmed !== "unknown" ? trimmed : null;
}

/**
 * `true` si le scellé peut figurer dans les conseils pour ces langues de cartes.
 *
 * - Pas d'allowlist → tout passe (catalogue sans `set.languages`).
 * - Produit sans langue annoncée → on le garde (mieux que d'inventer un refus).
 * - Sinon la langue du produit doit être dans l'allowlist.
 */
export function sealedProductAllowed(
  productLanguage: string | null | undefined,
  allowedLanguages: ReadonlySet<string> | readonly string[] | null | undefined,
): boolean {
  const allowed = toLangSet(allowedLanguages);
  if (!allowed || allowed.size === 0) return true;
  const lang = normalizeLang(productLanguage);
  if (!lang) return true;
  return allowed.has(lang);
}

function toLangSet(
  languages: ReadonlySet<string> | readonly string[] | null | undefined,
): Set<string> | null {
  if (languages == null) return null;
  const out = new Set<string>();
  for (const code of languages) {
    const lang = normalizeLang(code);
    if (lang) out.add(lang);
  }
  return out;
}

/**
 * 0 = langue préférée (ou inconnue) · 1 = autre langue.
 *
 * Utile quand plusieurs langues sont **autorisées** (FR+EN) et qu'on veut
 * quand même ranger la locale de la check-list devant.
 */
export function sealedLanguageRank(
  productLanguage: string | null | undefined,
  preferredLanguage: string | null | undefined,
): number {
  const preferred = normalizeLang(preferredLanguage);
  if (!preferred) return 0;
  const lang = normalizeLang(productLanguage);
  if (!lang || lang === preferred) return 0;
  return 1;
}

/**
 * Même kind, plusieurs langues → drapeau devant le nom commun.
 *
 * Les noms de produits doivent déjà être alignés (`Booster Série 1` partout) ;
 * le drapeau ne fait que départager sans inventer un sous-titre local.
 */
export function withSealedLanguageFlags(
  options: readonly BuyOption[],
): BuyOption[] {
  const langsByKind = new Map<string, Set<string>>();
  for (const option of options) {
    const lang = normalizeLang(option.language);
    if (!lang) continue;
    const set = langsByKind.get(option.kind) ?? new Set<string>();
    set.add(lang);
    langsByKind.set(option.kind, set);
  }
  return options.map((option) => {
    const langs = langsByKind.get(option.kind);
    const lang = normalizeLang(option.language);
    if (!langs || langs.size < 2 || !lang) return option;
    const { flag } = printLanguageLabel(lang);
    const prefix = flag || lang.toUpperCase();
    if (
      option.name.startsWith(`${prefix} `) ||
      option.name.startsWith(prefix)
    ) {
      return option;
    }
    return { ...option, name: `${prefix} ${option.name}` };
  });
}

/**
 * Ce que chaque produit apporterait, du meilleur rapport au moins bon.
 *
 * Le classement se fait sur le **coût par carte neuve**, pas sur le nombre de
 * cartes : un display qui apporte trente cartes pour cent euros est un moins
 * bon achat qu'un deck qui en apporte dix pour cinq. Un produit sans prix est
 * rendu quand même, en fin de liste — l'ignorer cacherait une option, et
 * l'utilisateur connaît peut-être son prix.
 *
 * **Langue.** Seuls les scellés dont la langue est dans `allowedLanguages`
 * (langues des cartes de la série, ou filtre check-list) entrent en priorité.
 * Si **aucun** n'y passe, on replie sur les autres langues du set avec
 * `languageMismatch` — sinon Sage's Legacy FR afficherait « aucun scellé »
 * alors que booster/display EN existent.
 */
export function buyOptionsForMissing(input: {
  missing: ReadonlySet<string>;
  poolSize: number;
  products: readonly BuyProduct[];
  /**
   * Langues des cartes de la série (ou filtre UI). Absent / vide = pas de
   * filtre langue. Hors allowlist : omis **sauf** si l'allowlist ne laisse
   * aucun produit — alors repli avec `languageMismatch`.
   */
  allowedLanguages?: ReadonlySet<string> | readonly string[] | null;
  /**
   * Langue de la check-list — parmi les options autorisées, celle-ci pèse plus.
   * Si `allowedLanguages` est absent et qu'on passe seulement ceci, sert aussi
   * d'allowlist d'une seule langue (filtre check-list).
   */
  preferredLanguage?: string | null;
  /**
   * Taux de tirage par print (composition curated). Absent = uniforme.
   * printKey → sachets moyens pour toucher CE print.
   */
  packsPerHitByPrint?: ReadonlyMap<string, number>;
}): BuyOption[] {
  const preferred = normalizeLang(input.preferredLanguage);
  const allowed =
    toLangSet(input.allowedLanguages) ??
    (preferred ? new Set([preferred]) : null);

  const matching: BuyProduct[] = [];
  const otherLang: BuyProduct[] = [];
  for (const product of input.products) {
    if (sealedProductAllowed(product.language, allowed)) matching.push(product);
    else otherLang.push(product);
  }
  /*
    Filtre FR + seuls scellés EN (s24 Sage's Legacy) : mieux vaut montrer le
    booster EN avec drapeau que de prétendre qu'il n'existe pas.
  */
  const pool = matching.length > 0 ? matching : otherLang;
  const forceMismatch = matching.length === 0 && otherLang.length > 0;

  const scored = scoreBuyOptions({
    ...input,
    products: pool,
    preferredLanguage: preferred,
    forceLanguageMismatch: forceMismatch,
  });
  return attachCompetitivePriceCaps(scored, pool);
}

/** Sachet unitaire coté (booster / blister ×1) — référence « à l'unité ». */
function isUnitFillProduct(product: BuyProduct): boolean {
  if (product.behavior === "random_pack") return true;
  if (product.behavior === "pack_container") {
    return (product.packsInContainer ?? 0) === 1;
  }
  return false;
}

/**
 * Prix plafond d'un multi-sachets pour battre l'achat **des mêmes sachets
 * à l'unité** : `packs × prix_du_booster`.
 *
 * Pas `€/neuve(booster) × EV(display)` — ça comparait l'efficacité d'un
 * *premier* sachet (sans doublons) à une boîte de 24, d'où « ≤ 28 € »
 * alors que 24×2 € = 48 € (même espérance de neuves des deux côtés).
 */
export function attachCompetitivePriceCaps(
  options: readonly BuyOption[],
  products: readonly BuyProduct[] = [],
): BuyOption[] {
  const bySlug = new Map(products.map((product) => [product.slug, product]));
  let unitPrice: number | null = null;
  for (const option of options) {
    const product = bySlug.get(option.slug);
    if (
      product == null ||
      !isUnitFillProduct(product) ||
      option.languageMismatch ||
      option.priceCents == null ||
      option.priceCents <= 0 ||
      !(option.newCards > 0)
    ) {
      continue;
    }
    if (unitPrice == null || option.priceCents < unitPrice) {
      unitPrice = option.priceCents;
    }
  }
  if (unitPrice == null) {
    return options.map((option) => ({
      ...option,
      maxCompetitivePriceCents: null,
    }));
  }
  return options.map((option) => {
    const product = bySlug.get(option.slug);
    if (
      product == null ||
      !isSealedFillProduct(product) ||
      option.languageMismatch ||
      !(option.newCards > 0)
    ) {
      return { ...option, maxCompetitivePriceCents: null };
    }
    const packs = packsOpenedForProduct(product);
    if (packs == null || packs <= 1) {
      return { ...option, maxCompetitivePriceCents: null };
    }
    const cap = unitPrice * packs;
    return {
      ...option,
      maxCompetitivePriceCents: cap > 0 ? cap : null,
    };
  });
}

function structureUnitsFingerprint(
  units: BuyProduct["structureUnits"],
): string {
  if (!units?.length) return "";
  return [...units]
    .map(
      (unit) =>
        `${unit.label.trim().toLowerCase()}\t${unit.count}\t${unit.cardsEach}`,
    )
    .sort()
    .join("|");
}

/**
 * Même produit retail sous plusieurs SKU (recto/verso dbzcollection,
 * `part1-booster-1188` vs `1189`) — une seule option d'achat suffit.
 *
 * Les quêtes Illumineer ont souvent **deux** entrées boutique pour le même
 * coffret : titre quête FR (« Équipe Miel ») et titre de chapitre
 * (« Invasion Épineuse » / « Règne de Jafar »). On ignore le nom et on
 * fingerprint la structure (set × langue × unités).
 */
export function buyAdviceEquivalenceKey(product: BuyProduct): string {
  const kind = product.kind.trim().toLowerCase();
  const setId = (product.setId ?? "").trim().toLowerCase();
  const lang = normalizeLang(product.language) ?? "";
  if (kind === "quest") {
    /*
      Pas de packSize : un SKU boutique peut porter un residual (ex. 39)
      alors que le jumeau chapitre n'en a pas — ce n'est pas deux coffrets.
    */
    return [
      setId,
      kind,
      product.behavior,
      lang,
      product.cardCount ?? "",
      structureUnitsFingerprint(product.structureUnits),
    ].join("\0");
  }
  const name = product.name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[\s—–_-]+/g, " ")
    .trim();
  return [
    setId,
    kind,
    product.behavior,
    lang,
    product.packSize ?? "",
    product.packsInContainer ?? "",
    product.cardCount ?? "",
    name,
  ].join("\0");
}

function preferBuyProductForAdvice(a: BuyProduct, b: BuyProduct): BuyProduct {
  if ((a.priceCents != null) !== (b.priceCents != null)) {
    return a.priceCents != null ? a : b;
  }
  if (Boolean(a.imageUrl?.trim()) !== Boolean(b.imageUrl?.trim())) {
    return a.imageUrl?.trim() ? a : b;
  }
  const aPrints = a.prints?.length ?? 0;
  const bPrints = b.prints?.length ?? 0;
  if (aPrints !== bPrints) return aPrints > bPrints ? a : b;
  return a.slug.localeCompare(b.slug, "en") <= 0 ? a : b;
}

/** Garde un SKU par signature d'achat (set × kind × nom × taille). */
export function dedupeBuyProductsForAdvice(
  products: readonly BuyProduct[],
): BuyProduct[] {
  const best = new Map<string, BuyProduct>();
  for (const product of products) {
    const key = buyAdviceEquivalenceKey(product);
    const prev = best.get(key);
    best.set(key, prev ? preferBuyProductForAdvice(prev, product) : product);
  }
  return [...best.values()];
}

export type BuyImpact = {
  newCards: number;
  certainty: BuyOption["certainty"];
  basis: string;
};

const CERTAINTY_RANK: Record<BuyImpact["certainty"], number> = {
  exact: 0,
  atLeast: 1,
  expected: 2,
  unknown: 3,
};

function mergeCertainty(
  a: BuyImpact["certainty"],
  b: BuyImpact["certainty"],
): BuyImpact["certainty"] {
  return CERTAINTY_RANK[a] >= CERTAINTY_RANK[b] ? a : b;
}

/**
 * Évalue l'apport en cartes neuves en expandant l'arbre (SKU enfants inclus).
 *
 * Les sachets set-lottery (boosters enfants × qty, nœuds `random`) sont
 * **agrégés** puis scorés une fois : `24 × EV(1 booster)` saturait le set
 * (display → +227) alors que l'espérance d'une boîte est ~coupon-collector.
 */
export function expandBuyImpact(input: {
  tree: SealedContentsTree;
  missing: ReadonlySet<string>;
  poolSize: number;
  resolveSku?: (slug: string) => SealedContentsSource | null;
  packsPerHitByPrint?: ReadonlyMap<string, number>;
  contentsKnown?: boolean;
  cardCount?: number | null;
  maxDepth?: number;
  _depth?: number;
  _seen?: Set<string>;
  /** Multiplicateur de nœud parent (2× pack découverte → 2× garanties + 2 sachets). */
  _qty?: number;
}): BuyImpact {
  const depth = input._depth ?? 0;
  const maxDepth = input.maxDepth ?? 4;
  const seen = input._seen ?? new Set<string>();
  const qtyMul = input._qty != null && input._qty > 0 ? input._qty : 1;
  const missingKeys = [...input.missing];

  if (input.tree.length === 0) {
    return {
      newCards: 0,
      certainty: "unknown",
      basis: "Arbre de contenu vide — rien à estimer.",
    };
  }

  let newCards = 0;
  let certainty: BuyImpact["certainty"] = "exact";
  const basisParts: string[] = [];
  /** Sachets set-pool à ouvrir d'un coup (pas qty × EV unitaire). */
  let lotteryPacks = 0;
  let lotteryPackSize = 0;

  const addLotteryPacks = (
    packs: number,
    cardsPerPack: number,
    label: string,
  ) => {
    if (!(packs > 0) || !(cardsPerPack > 0)) {
      certainty = mergeCertainty(certainty, "unknown");
      basisParts.push(label);
      return;
    }
    if (lotteryPackSize > 0 && lotteryPackSize !== cardsPerPack) {
      certainty = mergeCertainty(certainty, "unknown");
      basisParts.push(
        `${label} (taille sachet ${cardsPerPack} ≠ ${lotteryPackSize})`,
      );
      return;
    }
    lotteryPackSize = cardsPerPack;
    lotteryPacks += packs;
    certainty = mergeCertainty(certainty, "expected");
    basisParts.push(label);
  };

  for (const node of input.tree) {
    if (node.kind === "fixed") {
      const hits =
        node.prints.filter((row) => input.missing.has(row.printKey)).length *
        qtyMul;
      newCards += hits;
      const declared = input.cardCount;
      const partial =
        declared != null &&
        declared > 0 &&
        node.prints.length < declared &&
        !input.contentsKnown;
      certainty = mergeCertainty(certainty, partial ? "atLeast" : "exact");
      basisParts.push(
        partial
          ? `fixe : ${hits} manquante(s) (${node.prints.length}/${declared} listées)`
          : `fixe : ${hits} manquante(s) / ${node.prints.length} garanties`,
      );
      continue;
    }

    if (node.kind === "random") {
      if (node.pool === "listed") {
        const listed = node.listed ?? [];
        const missingInPool = listed.filter((key) =>
          input.missing.has(key),
        ).length;
        if (listed.length === 0) {
          certainty = mergeCertainty(certainty, "unknown");
          basisParts.push("pool listé vide");
          continue;
        }
        const draws = (node.packs > 0 ? node.packs : 1) * qtyMul;
        const expected =
          Math.round((missingInPool / listed.length) * draws * 10) / 10;
        newCards += expected;
        certainty = mergeCertainty(certainty, "expected");
        basisParts.push(
          `listé : ${draws} tirage(s) parmi ${listed.length} (${missingInPool} manquante(s))`,
        );
        continue;
      }

      addLotteryPacks(
        node.packs * qtyMul,
        node.cardsPerPack,
        node.cardsPerPack > 0 && node.packs > 0
          ? `aléatoire : ${node.packs * qtyMul}×${node.cardsPerPack}${node.setId ? ` (${node.setId})` : ""}`
          : "aléatoire sans taille de sachet",
      );
      continue;
    }

    if (node.kind === "units") {
      // Taille connue, listes absentes — pas d'espérance inventée.
      basisParts.push(
        `${node.count}×${node.cardsEach} ${node.label} (listes absentes)`,
      );
      certainty = mergeCertainty(certainty, "unknown");
      continue;
    }

    if (depth >= maxDepth) {
      certainty = mergeCertainty(certainty, "unknown");
      basisParts.push(`sku ${node.slug} : profondeur max`);
      continue;
    }
    if (seen.has(node.slug)) {
      certainty = mergeCertainty(certainty, "unknown");
      basisParts.push(`sku ${node.slug} : cycle`);
      continue;
    }
    const childSource = input.resolveSku?.(node.slug) ?? null;
    if (!childSource) {
      certainty = mergeCertainty(certainty, "unknown");
      basisParts.push(`sku ${node.slug} : absent`);
      continue;
    }
    const childTree = toContentsTree(childSource);
    const nextSeen = new Set(seen);
    nextSeen.add(node.slug);

    /*
      Booster / blister pur : accumuler les sachets × qty plutôt que
      `qty × EV(1 sachet)` (display 24×10 → plafond set).
    */
    const childQty = qtyMul * node.qty;
    const pureLottery = pureSetLotteryPacks(childTree);
    if (pureLottery) {
      addLotteryPacks(
        pureLottery.packs * childQty,
        pureLottery.cardsPerPack,
        childQty > 1
          ? `${childQty}× ${node.slug} (sachets)`
          : `${node.slug} (sachet)`,
      );
      continue;
    }

    const childImpact = expandBuyImpact({
      ...input,
      tree: childTree,
      contentsKnown: childSource.contentsKnown,
      cardCount: childSource.cardCount,
      _depth: depth + 1,
      _seen: nextSeen,
      _qty: childQty,
    });
    newCards += childImpact.newCards;
    certainty = mergeCertainty(certainty, childImpact.certainty);
    basisParts.push(
      childQty > 1
        ? `${childQty}× ${node.slug} → ${childImpact.newCards}`
        : `${node.slug} → ${childImpact.newCards}`,
    );
  }

  if (lotteryPacks > 0 && lotteryPackSize > 0) {
    newCards += expectedNewCards({
      packSize: lotteryPackSize,
      poolSize: input.poolSize,
      missing: input.missing.size,
      packsPerHitByPrint: input.packsPerHitByPrint,
      missingKeys,
      packsOpened: lotteryPacks,
    });
  }

  const capped = Math.round(Math.min(newCards, input.missing.size) * 10) / 10;
  return {
    newCards: capped,
    certainty: capped <= 0 && certainty === "exact" ? "unknown" : certainty,
    basis: basisParts.length
      ? `Arbre : ${basisParts.join(" · ")}.`
      : "Arbre de contenu — rien à dire.",
  };
}

/** Arbre = uniquement de la loterie set (un booster / blister), même taille. */
function pureSetLotteryPacks(
  tree: SealedContentsTree,
): { packs: number; cardsPerPack: number } | null {
  if (tree.length === 0) return null;
  let packs = 0;
  let cardsPerPack = 0;
  for (const node of tree) {
    if (node.kind !== "random" || node.pool === "listed") return null;
    if (!(node.packs > 0) || !(node.cardsPerPack > 0)) return null;
    if (cardsPerPack > 0 && cardsPerPack !== node.cardsPerPack) return null;
    cardsPerPack = node.cardsPerPack;
    packs += node.packs;
  }
  return packs > 0 ? { packs, cardsPerPack } : null;
}

function scoreBuyOptions(input: {
  missing: ReadonlySet<string>;
  poolSize: number;
  products: readonly BuyProduct[];
  preferredLanguage?: string | null;
  packsPerHitByPrint?: ReadonlyMap<string, number>;
  forceLanguageMismatch?: boolean;
}): BuyOption[] {
  const options: BuyOption[] = [];
  const preferred = normalizeLang(input.preferredLanguage);
  const missingKeys = [...input.missing];
  const seenSlugs = new Set<string>();
  const products = dedupeBuyProductsForAdvice(input.products);
  const bySlug = new Map(
    products.map((product) => [product.slug.trim(), product] as const),
  );
  const resolveSku = (slug: string): SealedContentsSource | null => {
    const child = bySlug.get(slug.trim());
    return child ? buyProductToContentsSource(child) : null;
  };

  for (const product of products) {
    /*
      Détecteurs / posters / sell sheets : catalogue OK, pas une option
      d'achat pour compléter des cartes.
    */
    if (
      product.kind === "ephemera" ||
      (product.behavior as string) === "no_cards"
    ) {
      continue;
    }
    const slug = product.slug.trim();
    if (slug) {
      if (seenSlugs.has(slug)) continue;
      seenSlugs.add(slug);
    }
    const language = normalizeLang(product.language);
    const languageMismatch = Boolean(
      input.forceLanguageMismatch ||
      (preferred && language && language !== preferred),
    );

    /*
      SKUs enfants (pack découverte, …) : expand l'arbre. Sinon chemin plat
      historique (certainty exact/atLeast plus fine sur les decks).
    */
    const hasTreeChildren = Boolean(
      product.guaranteedProducts?.length || product.structureUnits?.length,
    );
    if (hasTreeChildren) {
      const impact = expandBuyImpact({
        tree: toContentsTree(buyProductToContentsSource(product)),
        missing: input.missing,
        poolSize: input.poolSize,
        resolveSku,
        packsPerHitByPrint: input.packsPerHitByPrint,
        contentsKnown: product.contentsKnown,
        cardCount: product.cardCount,
      });
      let basis = impact.basis;
      if (languageMismatch) {
        basis += ` Produit en ${language} — ne complète pas une liste ${preferred}.`;
      }
      const priceCents = product.priceCents ?? null;
      const structureAttested =
        impact.newCards <= 0 &&
        impact.certainty === "unknown" &&
        (product.structureUnits?.length ?? 0) > 0;
      options.push({
        slug: product.slug,
        name: buyOptionDisplayName(product, preferred),
        kind: product.kind,
        newCards: impact.newCards,
        certainty: impact.certainty,
        priceCents,
        centsPerNewCard:
          priceCents != null && impact.newCards > 0
            ? Math.round(priceCents / impact.newCards)
            : null,
        basis,
        imageUrl: product.imageUrl ?? null,
        language,
        languageMismatch,
        ...(structureAttested ? { structureAttested: true } : {}),
      });
      continue;
    }

    const random = RANDOM.has(product.behavior);
    /*
      Aperçu boutique (15 tuiles) : jamais un plancher, sauf `known_bundle`
      où l'aperçu est un inventaire partiel honnête (deck à moitié listé).
      Sinon trove/prerelease/blister annonçaient « +15 · au moins ».
    */
    const listed =
      product.printsArePreview && product.behavior !== "known_bundle"
        ? []
        : (product.prints ?? []);
    const hits = listed.filter((key) => input.missing.has(key)).length;

    let newCards: number;
    let certainty: BuyOption["certainty"];
    let basis: string;
    /** Courbe début/maintenant/tard — seulement espérance pure set-lottery. */
    let yieldByProgress: SealedYieldByProgress | null = null;
    const attachSetLotteryYield = (packSize: number, packsOpened: number) => {
      if (packSize <= 0 || packsOpened <= 0 || input.poolSize <= 0) return;
      yieldByProgress = sealedYieldByProgress({
        packSize,
        poolSize: input.poolSize,
        packsOpened,
        missingNow: input.missing.size,
        packsPerHitByPrint: input.packsPerHitByPrint,
        missingKeys,
      });
    };

    /*
      Pool listé (1 carte parmi N variantes connues) : espérance = part des
      manquantes dans le pool × tirages. Pas la formule set-entier des boosters.
    */
    if (random && product.randomPoolScope === "listed") {
      const pool = product.randomPoolPrints ?? [];
      const missingInPool = pool.filter((key) => input.missing.has(key)).length;
      const draws =
        product.cardCount != null && product.cardCount > 0
          ? product.cardCount
          : 1;
      if (pool.length === 0) {
        newCards = 0;
        certainty = "unknown";
        basis = "Pool listé vide — rien à estimer.";
      } else {
        newCards = Math.round((missingInPool / pool.length) * draws * 10) / 10;
        certainty = "expected";
        basis = `Pool listé : ${draws} carte(s) parmi ${pool.length} (${missingInPool} manquante(s) dans le pool).`;
      }
      if (languageMismatch) {
        basis += ` Produit en ${language} — ne complète pas une liste ${preferred}.`;
      }
    } else if (!random && listed.length > 0 && !product.printsArePreview) {
      /*
        Liste complète des **tirages distincts** → exact. `cardCount` peut être
        plus grand (copies en playset : 2× Haku) : ce n'est pas une lacune de
        liste. Liste partielle (coffret dont on ne connaît que les promos) →
        plancher — sauf si le ledger dit `contentsKnown` (tous les printKeys
        distincts sont là).
      */
      const shortOfDeclared =
        product.cardCount != null &&
        product.cardCount > 0 &&
        listed.length < product.cardCount;
      /*
        `mixed_bundle` = garanties + sachets. Les hits listés sont un plancher ;
        si on connaît `packSize` × `packsInContainer`, on ajoute l'espérance
        des boosters (sinon un Duopack 2×8 + PR affichait « +0 » dès que la
        promo était déjà possédée).
      */
      if (product.behavior === "mixed_bundle") {
        const cardsPerPack = product.packSize ?? 0;
        const packs = packsOpenedForProduct(product) ?? 0;
        let randomNew = 0;
        if (cardsPerPack > 0 && packs > 0) {
          randomNew = expectedNewCards({
            packSize: cardsPerPack,
            poolSize: input.poolSize,
            missing: input.missing.size,
            packsPerHitByPrint: input.packsPerHitByPrint,
            missingKeys,
            packsOpened: packs,
          });
        }
        newCards =
          Math.round(Math.min(hits + randomNew, input.missing.size) * 10) / 10;
        if (cardsPerPack > 0 && packs > 0) {
          certainty = "expected";
          basis =
            hits > 0
              ? `Mixte : ${hits} garantie(s) manquante(s) + ${packs}×${cardsPerPack} cartes aléatoires.`
              : `Mixte : ${packs} sachets de ${cardsPerPack} cartes aléatoires (garanties déjà possédées ou hors liste).`;
          // Courbe seulement si le gain = pure espérance (pas de garanties).
          if (hits === 0) attachSetLotteryYield(cardsPerPack, packs);
        } else {
          certainty = "atLeast";
          basis = product.cardCount
            ? `Contenu fixe, ${listed.length} des ${product.cardCount} cartes listées.`
            : `Contenu fixe, ${listed.length} cartes garanties listées (reste non inventorié).`;
        }
      } else {
        const partial = shortOfDeclared && !product.contentsKnown;
        newCards = hits;
        certainty = partial ? "atLeast" : "exact";
        basis = partial
          ? product.cardCount
            ? `Contenu fixe, ${listed.length} des ${product.cardCount} cartes listées.`
            : `Contenu fixe, ${listed.length} cartes garanties listées (reste non inventorié).`
          : product.contentsKnown && shortOfDeclared
            ? `Contenu connu : ${listed.length} tirages distincts (${product.cardCount} copies).`
            : `Contenu connu : ${listed.length} cartes listées.`;
      }
    } else if (!random && listed.length > 0) {
      /*
        **Un contenu fixe partiellement connu n'est pas un tirage au sort.**
        Un deck de démarrage contient toujours les mêmes cartes ; si nous n'en
        connaissons que quinze sur vingt-huit, l'inconnue est notre relevé, pas
        le produit. Lui appliquer la formule des paquets aléatoires affichait
        « +1,7 » — une probabilité là où il n'y en a aucune.

        On rend donc un **plancher** : ce que les cartes listées apportent, en
        disant combien manquent à l'appel.
      */
      newCards = hits;
      certainty = "atLeast";
      basis = product.cardCount
        ? `Contenu fixe, ${listed.length} des ${product.cardCount} cartes listées.`
        : `Contenu fixe, ${listed.length} cartes listées sur un total inconnu.`;
    } else if (product.behavior === "mixed_bundle") {
      /*
        Mixte sans liste de garanties (ou preview) : quand même estimer les
        sachets si la quantité est connue.
      */
      const cardsPerPack = product.packSize ?? 0;
      const packs = packsOpenedForProduct(product) ?? 0;
      if (cardsPerPack > 0 && packs > 0) {
        newCards = expectedNewCards({
          packSize: cardsPerPack,
          poolSize: input.poolSize,
          missing: input.missing.size,
          packsPerHitByPrint: input.packsPerHitByPrint,
          missingKeys,
          packsOpened: packs,
        });
        certainty = "expected";
        basis = `Mixte : ${packs} sachets de ${cardsPerPack} cartes aléatoires.`;
        attachSetLotteryYield(cardsPerPack, packs);
      } else {
        newCards = 0;
        certainty = "unknown";
        basis = "Contenu fixe, mais aucune carte listée — rien à dire.";
      }
    } else if (!random) {
      newCards = 0;
      certainty = "unknown";
      basis = "Contenu fixe, mais aucune carte listée — rien à dire.";
    } else {
      /*
        Un paquet aléatoire ne se calcule que si l'on sait combien de cartes il
        contient. `cardCount` ne le dit pas — il porte la taille du pool.

        Un display (`pack_container`) exige aussi `packsInContainer` : sans ça
        on n'estime rien — coller à 1 sachet affichait le même +N que le booster.
      */
      const packSize = product.packSize ?? 0;
      const packsOpened = packsOpenedForProduct(product);
      if (!packSize || packsOpened == null) {
        newCards = 0;
        certainty = "unknown";
        basis = !packSize
          ? "Contenu aléatoire, et la taille du paquet n'est pas connue — rien à estimer."
          : "Display sans nombre de sachets connu — rien à estimer.";
      } else {
        newCards = expectedNewCards({
          packSize,
          poolSize: input.poolSize,
          missing: input.missing.size,
          packsPerHitByPrint: input.packsPerHitByPrint,
          missingKeys,
          packsOpened,
        });
        certainty = "expected";
        basis =
          input.packsPerHitByPrint && input.packsPerHitByPrint.size > 0
            ? `Contenu aléatoire : taux de tirage curated (${packSize} cartes / pack × ${packsOpened}).`
            : `Contenu aléatoire : ${packSize} cartes / sachet × ${packsOpened} sachet(s) dans un pool de ${input.poolSize}.`;
        attachSetLotteryYield(packSize, packsOpened);
      }
      if (languageMismatch) {
        basis += ` Produit en ${language} — ne complète pas une liste ${preferred}.`;
      }
    }

    const priceCents = product.priceCents ?? null;
    options.push({
      slug: product.slug,
      name: buyOptionDisplayName(product, preferred),
      kind: product.kind,
      newCards,
      certainty,
      priceCents,
      centsPerNewCard:
        priceCents != null && newCards > 0
          ? Math.round(priceCents / newCards)
          : null,
      basis,
      imageUrl: product.imageUrl ?? null,
      language,
      languageMismatch,
      ...(yieldByProgress ? { yieldByProgress } : {}),
    });
  }

  return withSealedLanguageFlags(
    options.sort((a, b) => {
      /*
      Un produit qui n'apporte rien n'est pas une option, quel que soit son
      prix : il tombe en fin de liste avant même la comparaison des coûts.
    */
      if (a.newCards > 0 !== b.newCards > 0) return a.newCards > 0 ? -1 : 1;
      // Même set, autre langue : visible, jamais devant un produit aligné.
      if (a.languageMismatch !== b.languageMismatch) {
        return a.languageMismatch ? 1 : -1;
      }
      if (a.centsPerNewCard != null && b.centsPerNewCard != null) {
        if (a.centsPerNewCard !== b.centsPerNewCard) {
          return a.centsPerNewCard - b.centsPerNewCard;
        }
        // À € / carte égal : le plus de neuves d'abord (aligné sur
        // {@link bestValueSealedOption} — sinon un deck 0,25 € passe devant
        // le trove « Recommandé » à 0,25 €).
        return b.newCards - a.newCards;
      }
      // Sans prix des deux côtés, le plus de cartes neuves gagne.
      if (a.centsPerNewCard == null && b.centsPerNewCard == null) {
        return b.newCards - a.newCards;
      }
      // Un prix connu passe devant un prix inconnu : il est comparable.
      return a.centsPerNewCard == null ? 1 : -1;
    }),
  );
}

/**
 * Le coût d'un achat carte par carte, et **où est la falaise**.
 *
 * Mesuré sur les prix collectés : la médiane est à deux centimes et le maximum
 * à deux mille euros. Compléter 95 % d'un set ne coûte presque rien, les 5 %
 * restants coûtent tout. Annoncer « le set complet vous coûtera 2 404 € » est
 * donc inutile ; ce qu'il faut montrer, c'est la marche.
 */
export function singlesCostBreakdown(pricesCents: readonly (number | null)[]): {
  priced: number;
  unpriced: number;
  totalCents: number;
  /** Le coût des 90 % les moins chers, et ce que coûtent les 10 % restants. */
  cheapCount: number;
  cheapCents: number;
  expensiveCount: number;
  expensiveCents: number;
  medianCents: number | null;
} {
  const known = pricesCents
    .filter((price): price is number => price != null && price >= 0)
    .sort((a, b) => a - b);
  const unpriced = pricesCents.length - known.length;
  const totalCents = known.reduce((sum, price) => sum + price, 0);
  const cut = Math.floor(known.length * 0.9);
  const cheap = known.slice(0, cut);
  const expensive = known.slice(cut);
  return {
    priced: known.length,
    unpriced,
    totalCents,
    cheapCount: cheap.length,
    cheapCents: cheap.reduce((sum, price) => sum + price, 0),
    expensiveCount: expensive.length,
    expensiveCents: expensive.reduce((sum, price) => sum + price, 0),
    medianCents: known.length
      ? (known[Math.floor(known.length / 2)] ?? null)
      : null,
  };
}

import {
  cardsPerPackFromShopText,
  packsContainedFromShopText,
} from "./sealedContents";

/**
 * @deprecated Prefer `cardsPerPackFromShopText` — alias conservé pour les tests.
 */
export const packSizeFromName = cardsPerPackFromShopText;

/**
 * @deprecated Prefer `packsContainedFromShopText`.
 */
export const packsInContainerFromText = packsContainedFromShopText;

/**
 * Sachets ouverts d'un coup pour l'espérance.
 *
 * - `random_pack` → 1
 * - `pack_container` → `packsInContainer`, ou `null` si inconnu (**jamais** 1
 *   par défaut : un display sans taille de boîte ne doit pas coller au booster)
 * - `mixed_bundle` → `packsInContainer` (0 = garanties seules)
 */
export function packsOpenedForProduct(product: BuyProduct): number | null {
  if (product.behavior === "pack_container") {
    const packs = product.packsInContainer;
    return packs != null && packs > 0 ? packs : null;
  }
  if (product.behavior === "mixed_bundle") {
    const packs = product.packsInContainer;
    return packs != null && packs > 0 ? packs : 0;
  }
  return 1;
}

/**
 * Complète un display : `packSize` (cartes/sachet) et `packsInContainer`
 * depuis les scellés **du même set** — jamais un booster d'une autre série,
 * jamais `packs × cartes` fusionnés (voir {@link expectedNewCards}).
 */
/**
 * Pour les containers (display / trove) : hériter `packSize`, `packsContained`
 * et **`packComposition`** du sachet enfant du même set / langue.
 * Alias historique : les tests / call sites gardent ce nom.
 */
export function withContainerPackSizes(
  products: readonly BuyProduct[],
): BuyProduct[] {
  return withContainerPackCompositions(products);
}

/**
 * Display / trove / blister carton : composition = celle du booster frère,
 * pas une grille inventée au niveau set.
 */
export function withContainerPackCompositions(
  products: readonly BuyProduct[],
): BuyProduct[] {
  type SetHints = {
    packSizeByLang: Map<string, number>;
    anyPackSize: number | null;
    packsByLang: Map<string, number>;
    anyPacks: number | null;
    compositionByLang: Map<string, PackCompositionField>;
    anyComposition: PackCompositionField | undefined;
  };
  const bySet = new Map<string, SetHints>();

  const hint = (setId: string | null | undefined): SetHints => {
    const key = (setId ?? "").trim() || "*";
    let row = bySet.get(key);
    if (!row) {
      row = {
        packSizeByLang: new Map(),
        anyPackSize: null,
        packsByLang: new Map(),
        anyPacks: null,
        compositionByLang: new Map(),
        anyComposition: undefined,
      };
      bySet.set(key, row);
    }
    return row;
  };

  for (const product of products) {
    const row = hint(product.setId);
    const lang = normalizeLang(product.language) ?? "";
    /*
      Cartes/sachet : booster (`random_pack`) ou blister carton (`pack_container`
      ×1 avec `packSize` 12). Sans ça, un set n'ayant que des blisters ne
      renseignait jamais la display.
    */
    if (
      (product.behavior === "random_pack" ||
        product.behavior === "pack_container") &&
      product.packSize != null &&
      product.packSize > 0
    ) {
      if (!row.packSizeByLang.has(lang)) {
        row.packSizeByLang.set(lang, product.packSize);
      }
      if (row.anyPackSize == null) row.anyPackSize = product.packSize;
    }
    if (
      product.behavior === "random_pack" &&
      isSkuPackComposition(product.packComposition)
    ) {
      if (!row.compositionByLang.has(lang)) {
        row.compositionByLang.set(lang, product.packComposition);
      }
      if (row.anyComposition == null) {
        row.anyComposition = product.packComposition;
      }
    }
    /*
      Taille de boîte : ignorer les containers ×1 (blister) — sinon
      `anyPacks = 1` écrase une display 24 encore sans `packsContained`.
    */
    if (
      product.behavior === "pack_container" &&
      product.packsInContainer != null &&
      product.packsInContainer > 1
    ) {
      if (!row.packsByLang.has(lang)) {
        row.packsByLang.set(lang, product.packsInContainer);
      }
      if (row.anyPacks == null) row.anyPacks = product.packsInContainer;
    }
  }

  return products.map((product) => {
    if (product.behavior !== "pack_container") return product;
    const row = hint(product.setId);
    const lang = normalizeLang(product.language) ?? "";
    const packSize =
      product.packSize != null && product.packSize > 0
        ? product.packSize
        : (row.packSizeByLang.get(lang) ?? row.anyPackSize ?? null);
    const packsInContainer =
      product.packsInContainer != null && product.packsInContainer > 0
        ? product.packsInContainer
        : (row.packsByLang.get(lang) ?? row.anyPacks ?? null);
    const packComposition =
      isSkuPackComposition(product.packComposition) ||
      product.packComposition === "none"
        ? product.packComposition
        : (row.compositionByLang.get(lang) ?? row.anyComposition);
    if (
      (packSize == null || packSize === product.packSize) &&
      (packsInContainer == null ||
        packsInContainer === product.packsInContainer) &&
      (packComposition == null || packComposition === product.packComposition)
    ) {
      return product;
    }
    return {
      ...product,
      ...(packSize != null ? { packSize } : null),
      ...(packsInContainer != null ? { packsInContainer } : null),
      ...(packComposition != null ? { packComposition } : null),
    };
  });
}

/**
 * Sous ce seuil d'espérance (cartes neuves / booster), le scellé n'est plus
 * une stratégie d'achat : on est en fin de set. Le modèle uniforme ignore les
 * raretés chase (enchanted Lorcana ≈ 1/96) et surestime fortement le fill.
 */
export const SEALED_MIN_EXPECTED_NEW = 1;

export type CompletionPlan = {
  /**
   * Trous à prendre **à l'unité** : chase (au-dessus du €/carte neuve d'un
   * booster) toujours, et **tous** les trous cotés en fin de set.
   */
  buySinglesCount: number;
  buySinglesCents: number;
  /**
   * Identités de ligne du panier singles (`printKey|finish` via
   * `checklistRowIdentity`) — même filtre que {@link buySinglesCount}.
   * L'UI peut en afficher les miniatures sans rejouer le seuil.
   */
  buySinglesKeys: readonly string[];
  /**
   * Trous bon marché encore « fillables » en scellé (milieu de set seulement).
   * Jamais les chase cotées : le marché les vend en singles.
   */
  sealedHoles: number;
  /**
   * Identités de ligne des {@link sealedHoles} (`printKey|finish`) — pour
   * montrer lesquelles restent hors du panier singles.
   */
  sealedHoleKeys: readonly string[];
  /**
   * Sachets pour combler les **trous scellés** (après retraits singles), via
   * {@link boostersToExpectNearComplete} — info de volume Panini, pas le badge.
   */
  boostersExpected: number | null;
  /**
   * Sachets pour espérer finir **tout** le set (E[manquantes] &lt; 1).
   * `null` en fin de set / quand on préfère les singles : le chiffre Panini
   * uniforme tromperait (ex. « 46 boosters » pour 12 enchanted).
   */
  boostersToComplete: number | null;
  /**
   * Unités du scellé **multi-sachets** recommandé pour couvrir le volume en
   * sachets : \(\lceil\texttt{boostersExpected}/\texttt{packsPerUnit}\rceil\).
   * Aide d'UI (« ≈ 2 cartons »), **pas** le modèle super-sachet Panini
   * (\(m_{\mathrm{boîte}}=700\)) — un display TCG reste \(k\) packs indépendants.
   */
  sealedUnitsExpected: number | null;
  /**
   * Idem pour {@link boostersToComplete}.
   */
  sealedUnitsToComplete: number | null;
  /**
   * Option à badge « Recommandé » — meilleur € / carte neuve parmi **toutes**
   * les options utiles (deck exact, trove, booster, display… — mercado
   * Exclarrogatif / Pequignot, pas seulement le fill aléatoire).
   */
  recommendedSlug: string | null;
  /**
   * `true` quand le plan dit d'acheter les singles (fin de set / tir cadré).
   * L'UI ne doit alors pas teaser un scellé aléatoire.
   */
  preferSingles: boolean;
  /**
   * Seuil chase / bulk : meilleur € / carte neuve parmi les scellés de
   * *fill* (booster, blister, trove, display…) — un display soldé compte
   * s'il bat le booster nu. `null` si aucun fill coté.
   */
  packThreshold: {
    slug: string;
    name: string;
    centsPerNewCard: number;
  } | null;
};

/**
 * Combien d'exemplaires d'un scellé multi-sachets pour couvrir `packsNeeded`
 * sachets indépendants. Conversion d'affichage seulement — ne change pas
 * l'espérance (contrairement à une boîte Panini sans doublon interne).
 * `packsPerUnit` ≤ 1 → on renvoie `packsNeeded` (volume en sachets).
 */
export function sealedUnitsForPacks(
  packsNeeded: number | null | undefined,
  packsPerUnit: number | null | undefined,
): number | null {
  if (packsNeeded == null || packsNeeded <= 0) return null;
  const per = packsPerUnit != null && packsPerUnit > 1 ? packsPerUnit : 1;
  if (per === 1) return packsNeeded;
  return Math.max(1, Math.ceil(packsNeeded / per));
}

/** Un produit scellé qui **garantit** une carte (starter, promo de gift…). */
export type SealedPrintSource = {
  slug: string;
  name: string;
  kind: string;
  imageUrl?: string | null;
};

/**
 * Index inverse : printKey → produits scellés « Inclus dans » pour la check-list.
 *
 * - Contenu fixe / mixtes : liste **garantie** (`prints`).
 * - Pool **listé** (`randomPoolScope: listed`) : chaque clé du pool (manga
 *   avant-première, etc.).
 *
 * Un booster / display à loterie **set** n'entre **pas** ici : leur pool = le
 * set entier, pas une promesse carte par carte.
 */
export function sealedSourcesByPrint(
  products: readonly BuyProduct[],
): Map<string, SealedPrintSource[]> {
  const out = new Map<string, SealedPrintSource[]>();
  for (const product of products) {
    if (product.printsArePreview) continue;
    const source: SealedPrintSource = {
      slug: product.slug,
      name: buyOptionDisplayName(product, product.language),
      kind: product.kind,
      imageUrl: product.imageUrl ?? null,
    };
    const keys: string[] = [];
    if (product.randomPoolScope === "listed") {
      keys.push(...(product.randomPoolPrints ?? []));
    } else if (!RANDOM.has(product.behavior)) {
      keys.push(...(product.prints ?? []));
    }
    if (keys.length === 0) continue;
    for (const key of keys) {
      const list = out.get(key) ?? [];
      if (!list.some((row) => row.slug === source.slug)) list.push(source);
      out.set(key, list);
    }
  }
  return out;
}

/**
 * Plan d'achat (phases Panini / collection TCG) :
 *
 * - **Tir cadré / fin de set** (espérance &lt; {@link SEALED_MIN_EXPECTED_NEW}
 *   neuves / sachet, **quand on a un modèle de sachet**) → **singles** pour
 *   les trous **cotés**. Sans cote, on ne dit pas « préférer les singles ».
 * - **Mercato / milieu de set** → chase en singles (au-dessus du seuil fill) ;
 *   bulk via scellés. Badge = meilleur € / neuve **global** (starter inclus).
 *   Seuil chase / volume sachets = meilleur *fill* aléatoire seulement.
 * - Volume : sachets Panini **et** unités si le recommandé est multi-sachets.
 * - Sans taille de sachet connue : pas de volume inventé, pas de message
 *   fin-de-set (cas Naruto display EN seul, etc.).
 */
export function planSetCompletion(input: {
  missingPrices: ReadonlyMap<string, number | null>;
  poolSize: number;
  options: readonly BuyOption[];
  products: readonly BuyProduct[];
  /** Taux curated printKey → sachets pour ce print. */
  packsPerHitByPrint?: ReadonlyMap<string, number>;
}): CompletionPlan {
  const matching = input.options.filter((option) => !option.languageMismatch);
  const pool = matching.length > 0 ? matching : input.options;
  const packSizeOf = (slug: string): number =>
    input.products.find((product) => product.slug === slug)?.packSize ?? 0;

  /** Booster nu ou blister carton (= container ×1 autour d'un booster). */
  const isUnitPack = (option: BuyOption): boolean =>
    option.kind === "booster" || option.kind === "blister";
  const sizedBooster = pool.find(
    (option) =>
      isUnitPack(option) && option.newCards > 0 && packSizeOf(option.slug) > 0,
  );
  const pricedBooster = pool.find(
    (option) =>
      isUnitPack(option) &&
      option.newCards > 0 &&
      option.centsPerNewCard != null &&
      packSizeOf(option.slug) > 0,
  );
  const booster = pricedBooster ?? sizedBooster;
  /*
    Barre chase = meilleur € / neuve du fill (trove / display / booster…),
    pas seulement le booster à l'unité : un carton soldé (prix / 24 sachets
    implicite via l'espérance) doit abaisser le seuil.
  */
  const fillBest = bestFillSealedOption(pool, input.products);
  const thresholdOption =
    fillBest?.centsPerNewCard != null
      ? fillBest
      : pricedBooster?.centsPerNewCard != null
        ? pricedBooster
        : null;
  const threshold = thresholdOption?.centsPerNewCard ?? null;
  const packThreshold =
    thresholdOption != null && thresholdOption.centsPerNewCard != null
      ? {
          slug: thresholdOption.slug,
          name: thresholdOption.name,
          centsPerNewCard: thresholdOption.centsPerNewCard,
        }
      : null;

  /*
    Taille de sachet : d'abord le booster/blister du pool, sinon n'importe
    quel sachet unitaire du set — un display EN seul ne doit pas faire croire
    qu'on est en « fin de chase ».
  */
  const isUnitPackProduct = (product: BuyProduct): boolean =>
    product.behavior === "random_pack" ||
    (product.behavior === "pack_container" &&
      (product.packsInContainer ?? 0) === 1);
  let packSize = booster ? packSizeOf(booster.slug) : 0;
  if (packSize <= 0) {
    const fallback = input.products.find(
      (product) =>
        isUnitPackProduct(product) &&
        (product.packSize ?? 0) > 0 &&
        sealedLanguageRank(
          product.language,
          matching[0]?.language ?? pool[0]?.language,
        ) === 0,
    );
    packSize = fallback?.packSize ?? 0;
  }
  if (packSize <= 0) {
    const anyPack = input.products.find(
      (product) => isUnitPackProduct(product) && (product.packSize ?? 0) > 0,
    );
    packSize = anyPack?.packSize ?? 0;
  }

  const totalMissing = input.missingPrices.size;
  const missingKeys = [...input.missingPrices.keys()];
  const ratesFor = (keys: readonly string[]): number[] => {
    const rates = input.packsPerHitByPrint;
    if (!rates || rates.size === 0) return [];
    return keys
      .map((key) => rates.get(key))
      .filter((packs): packs is number => packs != null && packs > 0);
  };

  const hasPackModel = packSize > 0;
  const expectedNew = hasPackModel
    ? expectedNewCards({
        packSize,
        poolSize: input.poolSize,
        missing: totalMissing,
        packsPerHitByPrint: input.packsPerHitByPrint,
        missingKeys,
      })
    : 0;
  /** Vrai seulement avec un modèle de sachet et une EV trop faible. */
  const endgame = hasPackModel && expectedNew < SEALED_MIN_EXPECTED_NEW;

  const paniniComplete = hasPackModel
    ? boostersToExpectNearComplete({
        missing: totalMissing,
        poolSize: input.poolSize,
        packSize,
        packsPerHitForMissing: ratesFor(missingKeys),
      })
    : null;
  /*
    En fin de set (avec cotes) on masque le volume Panini. Sans cote, le
    volume reste une info utile (« ≈ N boosters ») — pas un « achète des
    singles ».
  */
  const anyPriced = [...input.missingPrices.values()].some(
    (price) => price != null,
  );
  const boostersToComplete = endgame && anyPriced ? null : paniniComplete;

  let buySinglesCount = 0;
  let buySinglesCents = 0;
  const buySinglesKeys: string[] = [];
  let sealedHoles = 0;
  const sealedHoleKeys: string[] = [];
  for (const [key, price] of input.missingPrices.entries()) {
    if (price == null) continue;
    /*
      Fin de set : tout ce qui est coté part en singles (même sans seuil
      booster). Milieu de set : seuil obligatoire pour séparer chase / bulk.
    */
    if (endgame) {
      buySinglesKeys.push(key);
      buySinglesCount += 1;
      buySinglesCents += price;
      continue;
    }
    if (threshold == null) continue;
    if (price > threshold) {
      buySinglesKeys.push(key);
      buySinglesCount += 1;
      buySinglesCents += price;
    } else {
      sealedHoleKeys.push(key);
      sealedHoles += 1;
    }
  }

  /** Reco singles seulement si on a des trous cotés à pousser. */
  const preferSingles = endgame && buySinglesCount > 0;

  /**
   * Sachets par unité d'un scellé — pour convertir le volume Panini en
   * « ≈ k cartons ». Un deck exact → `null` (pas une unité de fill).
   */
  const packsPerFillUnit = (slug: string | null): number | null => {
    if (!slug) return null;
    const product = input.products.find((row) => row.slug === slug);
    if (!product || !isSealedFillProduct(product)) return null;
    if (
      product.behavior === "pack_container" ||
      product.behavior === "mixed_bundle"
    ) {
      const packs = product.packsInContainer ?? 0;
      return packs > 1 ? packs : 1;
    }
    if (product.behavior === "random_pack") return 1;
    return null;
  };

  const withUnits = (
    plan: Omit<CompletionPlan, "sealedUnitsExpected" | "sealedUnitsToComplete">,
  ): CompletionPlan => {
    /*
      Unités « k boîtes » calées sur le *fill* (seuil), pas sur le badge :
      un starter Recommandé ne doit pas effacer « ≈ 2 troves ».
    */
    const per =
      packsPerFillUnit(plan.packThreshold?.slug ?? null) ??
      packsPerFillUnit(plan.recommendedSlug);
    if (per == null || per <= 1) {
      return {
        ...plan,
        sealedUnitsExpected: null,
        sealedUnitsToComplete: null,
      };
    }
    return {
      ...plan,
      sealedUnitsExpected: sealedUnitsForPacks(plan.boostersExpected, per),
      sealedUnitsToComplete: sealedUnitsForPacks(plan.boostersToComplete, per),
    };
  };

  const idle = (): CompletionPlan =>
    withUnits({
      buySinglesCount,
      buySinglesCents,
      buySinglesKeys,
      sealedHoles: 0,
      sealedHoleKeys: [],
      boostersExpected: null,
      boostersToComplete,
      recommendedSlug: null,
      preferSingles,
      packThreshold,
    });

  if (!hasPackModel) return idle();
  if (endgame || sealedHoles <= 0 || !pricedBooster) {
    return withUnits({
      buySinglesCount,
      buySinglesCents,
      buySinglesKeys,
      sealedHoles: endgame ? 0 : sealedHoles,
      sealedHoleKeys: endgame ? [] : sealedHoleKeys,
      boostersExpected: null,
      boostersToComplete,
      recommendedSlug: null,
      preferSingles,
      packThreshold,
    });
  }

  const sealedKeys = [...input.missingPrices.entries()]
    .filter(
      ([, price]) => price != null && threshold != null && price <= threshold,
    )
    .map(([key]) => key);

  const boostersExpected = boostersToExpectNearComplete({
    missing: sealedHoles,
    poolSize: input.poolSize,
    packSize,
    packsPerHitForMissing: ratesFor(sealedKeys),
  });

  return withUnits({
    buySinglesCount,
    buySinglesCents,
    buySinglesKeys,
    sealedHoles,
    sealedHoleKeys,
    boostersExpected,
    boostersToComplete,
    /*
      Badge = meilleur € / neuve (decks inclus). Le fill aléatoire reste le
      référentiel de la barre chase / du volume « ≈ N sachets » uniquement.
    */
    recommendedSlug: bestValueSealedOption(pool)?.slug ?? null,
    preferSingles: false,
    packThreshold,
  });
}

/**
 * Meilleur scellé pour le classement liste : € / carte neuve croissant,
 * puis plus de cartes neuves à coût égal. Sans prix comparable → plus de
 * neuves. Aucune préférence de kind (display / deck / trove…).
 */
export function bestValueSealedOption(
  options: readonly BuyOption[],
): BuyOption | null {
  const useful = options.filter(
    (option) => option.newCards > 0 && !option.languageMismatch,
  );
  if (useful.length === 0) return null;
  return [...useful].sort((a, b) => {
    if (a.centsPerNewCard != null && b.centsPerNewCard != null) {
      if (a.centsPerNewCard !== b.centsPerNewCard) {
        return a.centsPerNewCard - b.centsPerNewCard;
      }
      return b.newCards - a.newCards;
    }
    if (a.centsPerNewCard == null && b.centsPerNewCard == null) {
      return b.newCards - a.newCards;
    }
    return a.centsPerNewCard == null ? 1 : -1;
  })[0]!;
}

/**
 * Produit qui sert à **remplir** les trous bulk (plan ≈ N sachets) :
 * - sachet / blister / display (`random_pack`, `pack_container`) ;
 * - `mixed_bundle` **multi-sachets** (trove 8 boosters) — pas un starter
 *   « deck + 1 booster » (`packsInContainer` ≤ 1). Sert au seuil chase /
 *   volume sachets, pas au badge Recommandé.
 */
export function isSealedFillProduct(product: BuyProduct): boolean {
  if (RANDOM.has(product.behavior)) return true;
  if (product.behavior === "mixed_bundle") {
    return (product.packsInContainer ?? 0) > 1;
  }
  return false;
}

/**
 * Meilleur scellé pour le badge / volume du plan de fill.
 * Voir {@link isSealedFillProduct}.
 */
export function bestFillSealedOption(
  options: readonly BuyOption[],
  products: readonly BuyProduct[],
): BuyOption | null {
  const bySlug = new Map(products.map((product) => [product.slug, product]));
  const fill = options.filter((option) => {
    const product = bySlug.get(option.slug);
    return product != null && isSealedFillProduct(product);
  });
  return bestValueSealedOption(fill);
}
