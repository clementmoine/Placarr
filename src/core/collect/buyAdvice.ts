/**
 * Produits achetables pour compléter un set : le modèle {@link BuyProduct} et
 * ses projections, que le planificateur (`./buyPlan`) reçoit en entrée.
 *
 * Ce module ne recommande rien. Il dit ce qu'un produit scellé apporte à un
 * set donné (projection par set, tailles et compositions de sachets héritées
 * du contenant), quels produits contiennent une carte, et ce que coûtent les
 * cartes manquantes à l'unité. Le choix entre scellé et unité, et son calcul
 * d'espérance, vivent dans `./buyPlan`.
 *
 * **Deux familles de produits**, que les projections gardent distinctes : un
 * contenu connu (deck, coffret) donne une liste exacte de cartes ; un contenu
 * aléatoire (booster, display, trove…) ne donne qu'un nombre de sachets.
 */
import {
  isSkuPackComposition,
  type PackCompositionField,
} from "@/providers/shared/sealedProducts/packCompositionTypes";
import { sealedProductDisplayName } from "@/providers/shared/sealedProducts/kinds";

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

/**
 * Complète un display : `packSize` (cartes/sachet) et `packsInContainer`
 * depuis les scellés **du même set** — jamais un booster d'une autre série,
 * jamais `packs × cartes` fusionnés.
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
