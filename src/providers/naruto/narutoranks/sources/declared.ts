/**
 * Ninja Ranks — ce que les moissons du pack ont à lire et où, déclaré ici.
 *
 * Rien de tout cela ne se « refait » : ce sont les adresses des sources, la
 * description des produits que ces pages montrent et les photos écartées. Les
 * listes de cartes, elles, sont relues par la Sync (`lists.ts`).
 */
import type {
  BloggerPackRipLedger,
  ColekaNinjaRanksLedger,
  EbayNinjaRanksLedger,
  InkworksProductsLedger,
} from "./faces";
import type { PaniniEuProductsLedger } from "../sealed";

export const COLEKA_NINJA_RANKS: ColekaNinjaRanksLedger = {
  source:
    "coleka.com — Naruto: Ninja Ranks (Panini/Inkworks 2006), branche `_r25928`",
  url: "https://www.coleka.com/en/trading-cards/panini-cards/naruto-ninja-ranks_r25928",
  lang: "fr",
  sourceId: "coleka",
  backOnly: [
    {
      setCode: "nr",
      number: "0003",
      colekaRef: 3,
      colekaId: "1188740",
      pageUrl:
        "https://www.coleka.com/fr/cartes-de-collection/cartes-panini/naruto-ninja-ranks/groupe-7-kakashi-sasuke_i1188740",
      backUrl:
        "https://www.coleka.com/media/item/202205/23/coleka-carte-panini-naruto.webp",
    },
  ],
  rejectedFaces: [
    {
      setCode: "nr",
      number: "0026",
      reason:
        "Photo Coleka avec reflet (Shikamaru) — hors affichage. Affichage → `art.animecollection.jpg` (attesté 2026-10-22).",
    },
    {
      setCode: "nr",
      number: "0039",
      reason:
        "Photo Coleka avec gros reflet caméra (Rock Lee) — hors affichage. Affichage → `art.animecollection.jpg` (attesté 2026-10-22).",
    },
    {
      setCode: "nr",
      number: "0044",
      reason:
        "Photo Coleka avec reflet (Gaï) — hors affichage. Affichage → `art.animecollection.jpg` (attesté 2026-10-22).",
    },
    {
      setCode: "ff",
      number: "0002",
      reason:
        "Photo Coleka très reflétée (holo FF) — hors affichage ; dump conservé à côté de `art.reconstructed`. Texte FR language-specific (« DEMON-RENARD »).",
    },
    {
      setCode: "nw",
      number: "0005",
      reason:
        "Photo Coleka très reflétée (foil NW) — le catalogue emprunte le scan Imadoki IT en attendant un `art.reconstructed` FR propre.",
    },
    {
      setCode: "bl",
      number: "0003",
      reason:
        "Fiche Coleka i1188740 = carte de base 3 (pièce puzzle GROUPE 7), pas GS03. Recto FR GS3 emprunte Imadoki EN/IT (`art.imadoki`).",
    },
    {
      setCode: "nr",
      number: "0068",
      reason:
        "Remplacé par `art.reconstructed` curé — texte FR language-specific (« SECOND EXAMEN DES SURVIVANTS »).",
    },
  ],
};

/** Titre du vendeur qui décrit la carte 1 au lieu de la nommer « Title Card ». */
export const ARCADE_VENDOR_TITLE_ALIASES = [
  {
    setCode: "nr",
    number: "0001",
    vendorTitles: ["The Ninja Are Here"],
  },
];

/**
 * Notice revendeur Inkworks (mars 2006), recto et verso : elle atteste les UPC
 * et les tailles de sets, ce n'est pas une face de carte.
 */
export const EBAY_NINJA_RANKS: EbayNinjaRanksLedger = {
  marketplaceId: "EBAY_US",
  listings: [
    {
      legacyItemId: "403984180609",
      listing: "https://www.ebay.com/itm/403984180609",
      role: "dealer-sell-sheet",
      state: "live",
      ingest: "staging",
      stagingPrefix: "sell-sheet",
    },
  ],
};

/**
 * Photos d'un rip de 2010 : pochette verte, SD-4 recto et verso. Restent
 * dehors la grille 3×3 du sachet ouvert et la boîte métal, un mélange Ninja
 * Ranks et Way of the Ninja qui n'est pas un produit de cette ligne.
 */
export const BLOGGER_PACK_RIP: BloggerPackRipLedger = {
  sourceId: "blogger",
  lang: "en",
  referer:
    "http://apacktobenamedlater.blogspot.com/2010/10/2006-paniniinkworks-naruto-ninja-ranks.html",
  url: "http://apacktobenamedlater.blogspot.com/2010/10/2006-paniniinkworks-naruto-ninja-ranks.html",
  assets: [
    {
      file: "wrap-green.jpg",
      url: "https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEhXdAh7dzeUJEOapT5iBRIcbn24nYIAeGHzwmxnuY7Mbyi3_gBnsMTnUmDGJT11JU-rRyGSCgqsfOiAlkcLStm2xjN0IEiJ5C3cYvF_6cl8jJqg7o3bDFb5UX_4nr3J_TcUYaa1nJN2Zg/s1600/",
      role: "product-art",
      slug: "booster",
    },
    {
      file: "sd-0004.jpg",
      url: "https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEgi7NMXqiXOuqEhHKPw3vGiHK_dBBLEAprkBugyZ_HlXJPYhPDhxw-SKhXLGLq0eTlAK4XJiaIL36Q_QEYqMSSu5MIM8zseM2CgQJFeIXgD536G7pNg4E7RrnpbN_v_jBmNSGwj9IHF4g/s1600/",
      role: "card-art",
      printed: "SD-4",
      setCode: "sd",
      number: "0004",
    },
    {
      file: "sd-0004-back.jpg",
      url: "https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEj17v4QwyJFIG73oBrRY7owV8mAx9OF31kX3TxqgOa14ERNTW3TKKeis4YLnQQyk1MGyh8J36-j_VeHImkksxn-d7XYQsX5OoAGcL43mE5ENdrzvjWnd4DPT33JtPz01asSDb98F1dC-A/s1600/",
      role: "card-back",
      printed: "SD-4",
      setCode: "sd",
      number: "0004",
    },
  ],
};

/** Dossier des visuels officiels, servi par le Wayback. */
export const INKWORKS_IMAGE_DIR =
  "http://inkworks.com/images/productsimg/naruto/ninjaranks/";

/** Produits de la page officielle ; UPC de la notice revendeur. */
export const INKWORKS_PRODUCTS: InkworksProductsLedger = {
  sourceId: "inkworks",
  lang: "EN",
  released: "2006-03",
  setCode: "nr",
  productPage: "http://www.inkworks.com/products/naruto/ninjaranks/naruto.html",
  skus: [
    {
      slug: "booster",
      kind: "booster",
      category: "boosters",
      name: "Naruto: Ninja Ranks booster pack",
      art: "nnrwrapmed.jpg",
      declaredCardCount: 9,
    },
    {
      slug: "display",
      kind: "display",
      category: "displays",
      name: "Naruto: Ninja Ranks display box",
      art: "nnrboxsmed2.jpg",
      declaredCardCount: null,
    },
    {
      slug: "collector-album",
      kind: "coffret",
      category: "albums",
      name: "Naruto: Ninja Ranks collector album",
      art: "nnralbumssm.jpg",
      declaredCardCount: null,
    },
  ],
  logo: {
    file: "narutosjlogomed.jpg",
  },
  sampleCards: [
    {
      file: "nnrsd1med2.jpg",
      printed: "SD-1",
      setCode: "sd",
      number: "0001",
    },
    {
      file: "nnrg71med2.jpg",
      printed: "BL-1",
      setCode: "bl",
      number: "0001",
    },
  ],
  sellSheet: {
    upc: {
      pack: "080557205523",
      display: "080557205530",
      album: "080557205516",
    },
  },
};

/** Édition européenne (Panini, janvier 2007) : fiche Paninimania et annonces. */
export const PANINI_EU_PRODUCTS: PaniniEuProductsLedger = {
  sourceId: "panini-eu",
  lang: "fr",
  released: "2007-01",
  setCode: "nr",
  skus: [
    {
      slug: "booster-eu",
      kind: "booster",
      category: "boosters",
      name: "Naruto: Ninja Ranks booster pack (EU)",
      art: "art.paninimania.jpg",
      declaredCardCount: 5,
      priceCents: 150,
      attestedBy: [
        "https://www.paninimania.com/?pag=cid508_alb&idf=15&idm=121",
        "https://www.kleinanzeigen.de/s-anzeige/panini-naruto-ninja-ranks-trading-card-pack-aus-dem-jahr-2002/3476392079-234-15597",
        "https://www.vinted.fr/items/7639665862",
      ],
    },
    {
      slug: "display-eu",
      kind: "display",
      category: "displays",
      name: "Naruto: Ninja Ranks display box (EU)",
      art: "art.kleinanzeigen.jpg",
      back: "back.kleinanzeigen.jpg",
      declaredCardCount: null,
      packsContained: 24,
      priceCents: null,
      attestedBy: [
        "https://www.kleinanzeigen.de/s-anzeige/naruto-24-jahre-alte-deutsche-ovp-displays-vintage-tcg-panini/3427355129-234-23202",
        "https://www.vinted.fr/items/6996085747",
        "https://www.ebay.de/itm/396389830589",
      ],
    },
    {
      slug: "collector-album-eu",
      kind: "coffret",
      category: "albums",
      name: "Naruto: Ninja Ranks collector album (EU)",
      art: "art.paninimania.jpg",
      back: "back.paninimania.jpg",
      declaredCardCount: null,
      priceCents: 260,
      attestedBy: [
        "https://www.paninimania.com/?pag=cid508_alb&idf=15&idm=121",
        "https://www.leboncoin.fr/ad/collection/3226348708",
      ],
    },
  ],
};
