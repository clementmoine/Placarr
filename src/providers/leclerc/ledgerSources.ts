/**
 * Sources publiques des ledgers Leclerc, déclarées par opération (comme
 * `COLLEX_LECLERC_COLLECTIONS`) : la Sync (étape `ledgers`) relit ces pages
 * et (re)produit `data/leclerc/sources/` — rien de ce qui se relit ne vit en
 * `curated/`. Les seules valeurs posées ici sont structurelles (libellés de
 * SKU, contenu d'une pochette) et chacune porte sa citation.
 */
import type { SealedKind } from "@/providers/shared/sealedProducts/kinds";
import type { PackCompositionField } from "@/providers/shared/sealedProducts/packCompositionTypes";

export type LeclercSealedSourceSku = {
  slug: string;
  kind: SealedKind;
  category: string;
  name: string;
  /** Fiche Coleka du SKU : exclue de la checklist ; prix / date lus dessus. */
  colekaItem?: string;
  /** Lire « Prix dans le commerce » sur la fiche (sinon `null`). */
  priceFromColeka?: boolean;
  /** Prix = celui de l'album lu sur la fiche de l'opération. */
  priceFromAlbum?: boolean;
  /** Prix relevé sur l'annonce citée par `packComposition` ou l'opération. */
  listedPriceCents?: number;
  /** Fichiers posés sous `curated/products/` et leur hôte. */
  source?: string;
  art?: string;
  back?: string;
  packsContained?: number;
  /** `"checklist"` = nombre d'objets de la checklist produite. */
  declaredCardCount: number | "checklist" | null;
  cardsPerPack?: number;
  packComposition?: PackCompositionField;
  /** Citations des valeurs structurelles déclarées ci-dessus. */
  citations?: Record<string, string>;
};

export type LeclercLedgerSourceSpec = {
  /**
   * `ref` : n° = « Ref. » Coleka. `colekaItemOrder` : rien d'imprimé, n° =
   * ordre des fiches Coleka (contrôlé contre la source de `numbering`).
   */
  numbering: "ref" | "colekaItemOrder";
  numberingSource?: { url: string; note: string };
  /** Compte attendu (`colekaItemOrder`) — sinon rien n'est écrit. */
  expectedCount?: number;
  expectedCountSource?: string;
  /** Fiche album Paninimania ou Bibelotmania (finitions, période, prix). */
  paninimania?: string;
  /** Article public d'annonce (période, seuil) quand Paninimania n'a pas l'op. */
  announcement?: string;
  /** Écrire `coleka-cdn-faces.json` → `sets.<set>` (fiches sans « Ref. »). */
  cdnFaces?: boolean;
  sealed?: { sourceId: string; products: readonly LeclercSealedSourceSku[] };
};

const COLEKA_MICROPOPZ =
  "https://www.coleka.com/fr/figurines-de-collection/petites-figurines/stikeez-popz/micropopz-star-wars-leclerc";
/** Article reprenant les visuels officiels E.Leclerc (modalités + planche). */
const MINTINBOX_OFFICIAL =
  "https://www.mintinbox.net/2017/10/23/leclerc-star-wars-micropopz-devoilent-officielement/";
/** Article d'annonce (scan catalogue) : période, 1 figurine / 30 €, 25 figurines. */
const MINTINBOX_ANNOUNCE =
  "https://www.mintinbox.net/2017/10/16/leclerc-star-wars-micropopz/";

export const LECLERC_LEDGER_SOURCES: Readonly<
  Record<string, LeclercLedgerSourceSpec>
> = {
  sw17: {
    numbering: "colekaItemOrder",
    numberingSource: {
      url: MINTINBOX_OFFICIAL,
      note: "Aucun numéro imprimé : 001–025 = ordre de la planche officielle (visuel « pres-micropopz-v5 » de l'article ; rangées de gauche à droite), identique à l'ordre des fiches Coleka i153671→i153695 (contrôle visuel 2026-11-22).",
    },
    expectedCount: 25,
    expectedCountSource: MINTINBOX_ANNOUNCE,
    announcement: MINTINBOX_ANNOUNCE,
    cdnFaces: true,
    sealed: {
      sourceId: "leclerc",
      products: [
        {
          slug: "collector-album",
          kind: "coffret",
          category: "albums",
          name: "Coffret Collector Faucon Millenium — Star Wars MicroPopz",
          colekaItem: `${COLEKA_MICROPOPZ}/coffret-collector_i153696`,
          priceFromColeka: true,
          declaredCardCount: "checklist",
          packComposition: "none",
        },
        {
          slug: "pochette",
          kind: "booster",
          category: "boosters",
          name: "Pochette — Star Wars MicroPopz",
          // Fiche Coleka = packshot ; son « prix » (2 €) contredit l'offre
          // (pochette offerte par tranche de 30 €) → non repris.
          colekaItem: `${COLEKA_MICROPOPZ}/pochette_i761758`,
          declaredCardCount: 1,
          cardsPerPack: 1,
          packComposition: {
            provenance: "structural",
            source:
              "visuel modalités E.Leclerc 2017 (article Mintinbox du 23/10/2017) — « une pochette contenant 1 MicroPopz »",
            verifiedAt: "2026-11-22",
            cardsPerPack: 1,
            slots: [
              {
                id: "figurine",
                count: 1,
                kind: "dedicated",
                rarities: ["figurine"],
              },
            ],
            rarityHits: {},
          },
          citations: {
            cardsPerPack: MINTINBOX_OFFICIAL,
          },
        },
        {
          slug: "lunettes-vr",
          kind: "ephemera",
          category: "accessories",
          name: "Lunettes de réalité virtuelle (cardbox) — Star Wars MicroPopz",
          colekaItem: `${COLEKA_MICROPOPZ}/cardbox-lunettes-vr_i153697`,
          priceFromColeka: true,
          declaredCardCount: 0,
          packComposition: "none",
        },
      ],
    },
  },
  disney25: {
    numbering: "ref",
    paninimania: "https://www.paninimania.com/?pag=cid508_alb&idf=15&idm=7872",
    sealed: {
      sourceId: "paninimania",
      products: [
        {
          slug: "collector-album",
          kind: "coffret",
          category: "albums",
          name: "Album — Découvre la magie de Disney",
          art: "art.paninimania.jpg",
          back: "back.paninimania.jpg",
          declaredCardCount: null,
          packComposition: "none",
          priceFromAlbum: true,
        },
        {
          slug: "pochette",
          kind: "booster",
          category: "boosters",
          name: "Pochette — Découvre la magie de Disney",
          art: "art.paninimania.jpg",
          declaredCardCount: 4,
          cardsPerPack: 4,
          packComposition: {
            provenance: "structural",
            source:
              "paninimania idm=7872 — 4 cartes / pochette ; un Fixeez peut s’ajouter (aléatoire, non garanti, hors des 4) — pas de taux inventé",
            verifiedAt: "2026-10-24",
            cardsPerPack: 4,
            slots: [
              {
                id: "card",
                count: 4,
                kind: "dedicated",
                rarities: ["card"],
              },
            ],
            rarityHits: {},
            possibleChase: ["Fixeez"],
          },
        },
        {
          slug: "display",
          kind: "display",
          category: "displays",
          source: "packshot",
          art: "art.packshot.png",
          declaredCardCount: null,
          cardsPerPack: 4,
          name: "Display — Découvre la magie de Disney",
        },
      ],
    },
  },
  disney26: {
    numbering: "ref",
    sealed: {
      sourceId: "packshot",
      products: [
        {
          slug: "collector-album",
          kind: "coffret",
          category: "albums",
          name: "Album — En route pour l'aventure !",
          source: "vinted",
          art: "art.vinted.jpg",
          back: "back.vinted.jpg",
          declaredCardCount: null,
          packComposition: "none",
          listedPriceCents: 199,
        },
        {
          slug: "pochette",
          kind: "booster",
          category: "boosters",
          name: "Pochette — En route pour l'aventure !",
          declaredCardCount: 4,
          cardsPerPack: 4,
          packComposition: {
            provenance: "structural",
            source:
              "ColleX / règlement — 4 cartes ; Fixeez additionnel ~10 % des pochettes (hors slots)",
            verifiedAt: "2026-11-04",
            cardsPerPack: 4,
            slots: [
              {
                id: "card",
                count: 4,
                kind: "dedicated",
                rarities: ["card"],
              },
            ],
            possibleChase: ["Fixeez"],
            rarityHits: {},
          },
        },
        {
          slug: "display",
          kind: "display",
          category: "displays",
          source: "packshot",
          art: "art.packshot.png",
          declaredCardCount: null,
          cardsPerPack: 4,
          name: "Display — Le Monde avec Disney",
        },
        {
          slug: "fixeez-integrale",
          kind: "collector_box",
          category: "collector-boxes",
          source: "vinted",
          art: "art.vinted.png",
          name: "L'intégrale des 24 Fixeez — Le Monde avec Disney",
          declaredCardCount: 24,
          cardsPerPack: 24,
          packComposition: {
            provenance: "structural",
            source:
              "Packshot carton « L'INTÉGRALE DES 24 FIXEEZ » (EAN 8718973125386) + annonces Vinted set complet 24 — contenu connu, pas aléatoire",
            verifiedAt: "2026-11-04",
            cardsPerPack: 24,
            slots: [
              {
                id: "fixeez",
                count: 24,
                kind: "dedicated",
                rarities: ["Fixeez"],
              },
            ],
            rarityHits: {},
          },
        },
      ],
    },
  },
  marvel20: {
    numbering: "ref",
    paninimania: "https://www.paninimania.com/?pag=cid508_alb&idf=15&idm=7013",
    sealed: {
      sourceId: "paninimania",
      products: [
        {
          slug: "collector-album",
          kind: "coffret",
          category: "albums",
          name: "Album — Deviens un Héros",
          art: "art.paninimania.jpg",
          back: "back.paninimania.jpg",
          declaredCardCount: null,
          packComposition: "none",
          priceFromAlbum: true,
        },
        {
          slug: "pochette",
          kind: "booster",
          category: "boosters",
          name: "Pochette — Deviens un Héros",
          art: "art.paninimania.jpg",
          back: "back.paninimania.jpg",
          declaredCardCount: 6,
          cardsPerPack: 6,
          packComposition: {
            provenance: "structural",
            source: "paninimania idm=7013 — pochette de 4 images et 2 cartes",
            verifiedAt: "2026-10-24",
            cardsPerPack: 6,
            slots: [
              {
                id: "sticker",
                count: 4,
                kind: "dedicated",
                rarities: ["sticker"],
              },
              {
                id: "card",
                count: 2,
                kind: "dedicated",
                rarities: ["card"],
              },
            ],
            rarityHits: {},
          },
        },
        {
          slug: "display",
          kind: "display",
          category: "displays",
          source: "packshot",
          art: "art.packshot.png",
          declaredCardCount: null,
          cardsPerPack: 4,
          name: "Display — Deviens un Héros",
        },
      ],
    },
  },
  marvel21: {
    numbering: "ref",
    paninimania: "https://www.paninimania.com/?pag=cid508_alb&idf=15&idm=7251",
    sealed: {
      sourceId: "cartesetstickers",
      products: [
        {
          slug: "collector-album",
          kind: "coffret",
          category: "albums",
          name: "Album — Révèle ton Pouvoir",
          art: "art.paninimania.jpg",
          back: "back.paninimania.jpg",
          declaredCardCount: null,
          packComposition: "none",
          priceFromAlbum: true,
        },
        {
          slug: "pochette",
          kind: "booster",
          category: "boosters",
          name: "Pochette — Révèle ton Pouvoir",
          art: "art.paninimania.jpg",
          declaredCardCount: 4,
          cardsPerPack: 4,
          packComposition: {
            provenance: "structural",
            source:
              "cartesetstickers 2021-11-06 + paninimania idm=7251 — pochette de 4 cartes",
            verifiedAt: "2026-10-24",
            cardsPerPack: 4,
            slots: [
              {
                id: "card",
                count: 4,
                kind: "dedicated",
                rarities: ["card"],
              },
            ],
            rarityHits: {},
          },
        },
        {
          slug: "display",
          kind: "display",
          category: "displays",
          source: "packshot",
          art: "art.packshot.png",
          declaredCardCount: null,
          cardsPerPack: 4,
          name: "Display — Révèle ton Pouvoir",
        },
      ],
    },
  },
  marvel22: {
    numbering: "ref",
    paninimania: "https://www.paninimania.com/?pag=cid508_alb&idf=15&idm=7429",
    sealed: {
      sourceId: "cartesetstickers",
      products: [
        {
          slug: "collector-album",
          kind: "coffret",
          category: "albums",
          name: "Album — Pars en Mission",
          art: "art.paninimania.jpg",
          back: "back.paninimania.jpg",
          declaredCardCount: null,
          packComposition: "none",
          priceFromAlbum: true,
        },
        {
          slug: "pochette",
          kind: "booster",
          category: "boosters",
          name: "Pochette — Pars en Mission",
          art: "art.paninimania.jpg",
          declaredCardCount: 4,
          cardsPerPack: 4,
          packComposition: {
            provenance: "structural",
            source:
              "cartesetstickers 2022-11-01 + paninimania idm=7429 — pochette de 4 cartes",
            verifiedAt: "2026-10-24",
            cardsPerPack: 4,
            slots: [
              {
                id: "card",
                count: 4,
                kind: "dedicated",
                rarities: ["card"],
              },
            ],
            rarityHits: {},
          },
        },
        {
          slug: "display",
          kind: "display",
          category: "displays",
          source: "packshot",
          art: "art.packshot.png",
          declaredCardCount: null,
          cardsPerPack: 4,
          name: "Display — Pars en Mission",
        },
      ],
    },
  },
  marvel23: {
    numbering: "ref",
    paninimania: "https://www.paninimania.com/?pag=cid508_alb&idf=15&idm=7561",
    sealed: {
      sourceId: "paninimania",
      products: [
        {
          slug: "collector-album",
          kind: "coffret",
          category: "albums",
          name: "Album — Défie tes Héros",
          art: "art.paninimania.jpg",
          back: "back.paninimania.jpg",
          declaredCardCount: null,
          packComposition: "none",
          priceFromAlbum: true,
        },
        {
          slug: "pochette",
          kind: "booster",
          category: "boosters",
          name: "Pochette — Défie tes Héros",
          art: "art.paninimania.jpg",
          declaredCardCount: 4,
          cardsPerPack: 4,
          packComposition: {
            provenance: "structural",
            source:
              "paninimania idm=7561 — pochette de 4 cartes (SKU distinct de la pochette Fixeez)",
            verifiedAt: "2026-10-24",
            cardsPerPack: 4,
            slots: [
              {
                id: "card",
                count: 4,
                kind: "dedicated",
                rarities: ["card"],
              },
            ],
            rarityHits: {},
          },
        },
        {
          slug: "pochette-fixeez",
          kind: "booster",
          category: "boosters",
          name: "Pochette Fixeez — Défie tes Héros",
          art: "art.paninimania.jpg",
          back: "back.paninimania.jpg",
          declaredCardCount: 1,
          cardsPerPack: 1,
          packComposition: {
            provenance: "structural",
            source: "paninimania idm=7561 — pochette de 1 Fixeez",
            verifiedAt: "2026-10-24",
            cardsPerPack: 1,
            slots: [
              {
                id: "fixeez",
                count: 1,
                kind: "dedicated",
                rarities: ["Fixeez"],
              },
            ],
            rarityHits: {},
          },
        },
        {
          slug: "display",
          kind: "display",
          category: "displays",
          source: "packshot",
          art: "art.packshot.png",
          declaredCardCount: 1680,
          cardsPerPack: 4,
          packsContained: 420,
          name: "Display — Défie tes Héros",
          packComposition: "none",
        },
      ],
    },
  },
  marvel24: {
    numbering: "ref",
    paninimania: "https://www.paninimania.com/?pag=cid508_alb&idf=15&idm=7726",
    sealed: {
      sourceId: "cartesetstickers",
      products: [
        {
          slug: "collector-album",
          kind: "coffret",
          category: "albums",
          name: "Album — Explore L'Univers Marvel avec Groot",
          art: "art.paninimania.jpg",
          back: "back.paninimania.jpg",
          declaredCardCount: null,
          packComposition: "none",
          priceFromAlbum: true,
        },
        {
          slug: "pochette",
          kind: "booster",
          category: "boosters",
          name: "Pochette — Explore L'Univers Marvel avec Groot",
          art: "art.crop.jpg",
          declaredCardCount: 4,
          cardsPerPack: 4,
          packComposition: {
            provenance: "structural",
            source:
              "cartesetstickers 2024-10-29 + paninimania idm=7726 — 4 cartes ; Fixeez au centre des pochettes (aléatoire, hors des 4) — pas de taux inventé",
            verifiedAt: "2026-10-24",
            cardsPerPack: 4,
            slots: [
              {
                id: "card",
                count: 4,
                kind: "dedicated",
                rarities: ["card"],
              },
            ],
            rarityHits: {},
            possibleChase: ["Fixeez"],
          },
        },
        {
          slug: "display",
          kind: "display",
          category: "displays",
          source: "packshot",
          art: "art.packshot.png",
          declaredCardCount: null,
          cardsPerPack: 4,
          name: "Display — Explore L'Univers Marvel avec Groot",
        },
      ],
    },
  },
  sw15: {
    numbering: "ref",
    paninimania: "https://www.bibelotmania.com/?pag=cid508_alb&idf=3&idm=6150",
    sealed: {
      sourceId: "bibelotmania",
      products: [
        {
          slug: "collector-album",
          kind: "coffret",
          category: "albums",
          name: "Album — Star Wars Cosmic Shells",
          art: "art.bibelotmania.jpg",
          back: "back.bibelotmania.jpg",
          declaredCardCount: null,
          packComposition: "none",
          priceFromAlbum: true,
        },
        {
          slug: "pochette",
          kind: "booster",
          category: "boosters",
          name: "Pochette — Star Wars Cosmic Shells",
          art: "art.bibelotmania.jpg",
          back: "back.bibelotmania.jpg",
          declaredCardCount: 2,
          cardsPerPack: 2,
          packComposition: {
            provenance: "structural",
            source:
              "bibelotmania idm=6150 — pochette de 2 jetons Cosmic Shells",
            verifiedAt: "2026-10-24",
            cardsPerPack: 2,
            slots: [
              {
                id: "jeton",
                count: 2,
                kind: "dedicated",
                rarities: ["jeton"],
              },
            ],
            rarityHits: {},
          },
        },
      ],
    },
  },
  sw16: {
    numbering: "ref",
    paninimania: "https://www.bibelotmania.com/?pag=cid508_alb&idf=3&idm=7174",
    sealed: {
      sourceId: "bibelotmania",
      products: [
        {
          slug: "collector-album",
          kind: "coffret",
          category: "albums",
          name: "Album — Star Wars Cosmic Shells II",
          art: "art.bibelotmania.jpg",
          back: "back.bibelotmania.jpg",
          declaredCardCount: null,
          packComposition: "none",
          priceFromAlbum: true,
        },
        {
          slug: "pochette",
          kind: "booster",
          category: "boosters",
          name: "Pochette — Star Wars Cosmic Shells II",
          art: "art.bibelotmania.jpg",
          declaredCardCount: 2,
          cardsPerPack: 2,
          packComposition: {
            provenance: "structural",
            source:
              "bibelotmania idm=7174 — pochette de 2 jetons Cosmic Shells",
            verifiedAt: "2026-10-24",
            cardsPerPack: 2,
            slots: [
              {
                id: "jeton",
                count: 2,
                kind: "dedicated",
                rarities: ["jeton"],
              },
            ],
            rarityHits: {},
          },
        },
      ],
    },
  },
  sw18: {
    numbering: "ref",
    paninimania: "https://www.paninimania.com/?pag=cid508_alb&idf=15&idm=6421",
    sealed: {
      sourceId: "paninimania",
      products: [
        {
          slug: "collector-album",
          kind: "coffret",
          category: "albums",
          name: "Album — Star Wars",
          art: "art.paninimania.jpg",
          back: "back.paninimania.jpg",
          declaredCardCount: null,
          packComposition: "none",
          priceFromAlbum: true,
        },
        {
          slug: "pochette",
          kind: "booster",
          category: "boosters",
          name: "Pochette — Star Wars",
          art: "art.paninimania.jpg",
          back: "back.paninimania.jpg",
          declaredCardCount: 4,
          cardsPerPack: 4,
          packComposition: {
            provenance: "structural",
            source: "paninimania idm=6421 — pochette de 4 cartes",
            verifiedAt: "2026-10-24",
            cardsPerPack: 4,
            slots: [
              {
                id: "card",
                count: 4,
                kind: "dedicated",
                rarities: ["card"],
              },
            ],
            rarityHits: {},
          },
        },
        {
          slug: "display",
          kind: "display",
          category: "displays",
          source: "packshot",
          art: "art.packshot.png",
          declaredCardCount: null,
          cardsPerPack: 4,
          name: "Display — Star Wars",
        },
      ],
    },
  },
  sw19: {
    numbering: "ref",
    paninimania: "https://www.paninimania.com/?pag=cid508_alb&idf=15&idm=6809",
    sealed: {
      sourceId: "paninimania",
      products: [
        {
          slug: "collector-album",
          kind: "coffret",
          category: "albums",
          name: "Album — Maîtriser la Force",
          art: "art.paninimania.jpg",
          back: "back.scan.jpg",
          declaredCardCount: null,
          packComposition: "none",
          priceFromAlbum: true,
        },
        {
          slug: "pochette",
          kind: "booster",
          category: "boosters",
          name: "Pochette — Maîtriser la Force",
          art: "art.paninimania.jpg",
          back: "back.paninimania.jpg",
          declaredCardCount: 4,
          cardsPerPack: 4,
          packComposition: {
            provenance: "structural",
            source: "paninimania idm=6809 — pochette de 4 images",
            verifiedAt: "2026-10-24",
            cardsPerPack: 4,
            slots: [
              {
                id: "sticker",
                count: 4,
                kind: "dedicated",
                rarities: ["sticker"],
              },
            ],
            rarityHits: {},
          },
        },
        {
          slug: "display",
          kind: "display",
          category: "displays",
          source: "packshot",
          art: "art.packshot.png",
          declaredCardCount: 976,
          cardsPerPack: 4,
          packsContained: 244,
          name: "Display — Maîtriser la Force",
          packComposition: "none",
        },
      ],
    },
  },
};

export function leclercLedgerSourceSpec(
  setCode: string,
): LeclercLedgerSourceSpec | null {
  return LECLERC_LEDGER_SOURCES[setCode.trim().toLowerCase()] ?? null;
}
