/**
 * Lecture dbzcollection.fr pour la collection Dragon Ball : Cartes À Jouer
 * Et À Collectionner (Bandai France, 2005-2009, idc=1) et Super (idc=112).
 *
 * Page série / URLs / decode : `shared/dbzcollection/site`. Ici : grammaire
 * JCC (`D-1`, `DB-001`, HD h3000) et fusion avec les fiches AJAX 2v2
 * archivées, seules à porter les stats TCG (pouvoir caché compris).
 */
import {
  parseDbzcSeriePage,
  type DbzcSiteCard,
  type DbzcSitePack,
} from "@/providers/dragonball/shared/dbzcollection/site";

export {
  dbzcAbsoluteUrl,
  dbzcSerieUrl,
  decodeDbzcEntities,
} from "@/providers/dragonball/shared/dbzcollection/site";

export type DbzcCardTile = {
  cardId: string;
  printed: string;
  rarityTile: string;
  name: string | null;
  otherInfo: string | null;
  thumbPath: string;
  facePath: string;
  hdFacePath: string;
};

export type DbzcPackTile = DbzcSitePack;

export type DbzcListingParse = {
  cards: DbzcCardTile[];
  packs: DbzcPackTile[];
};

export type DbzcCardDetail = {
  cardId: string;
  collection: string | null;
  serie: string | null;
  printed: string | null;
  rarity: string | null;
  name: string | null;
  cost: string | null;
  characteristics: string | null;
  powerCost: string | null;
  power: string | null;
  pouvoirCache: string | null;
  nature: string | null;
  otherInfo: string | null;
  hdPath: string | null;
};

function cardTile(card: DbzcSiteCard): DbzcCardTile {
  return {
    cardId: card.cardId,
    printed: card.printed,
    rarityTile: card.rarity ?? "",
    name: card.name,
    otherInfo: card.otherInfo,
    thumbPath: card.thumbPath,
    facePath: card.facePath,
    hdFacePath: card.hdFacePath,
  };
}

/** Page série → tuiles cartes et packagings, dans l'ordre du site. */
export function parseDbzcollectionListing(html: string): DbzcListingParse {
  const page = parseDbzcSeriePage(html);
  return { cards: page.cards.map(cardTile), packs: page.packs };
}

/**
 * Fiche d'une carte : la fiche AJAX 2v2 archivée quand elle existe (elle a
 * fixé numéros, raretés et groupings déjà installés ; le site a depuis
 * renommé quelques raretés, Prism → Holo), complétée par la page série pour
 * ce que l'archive n'a pas. Les images HD viennent toujours du site. Sans
 * archive, les stats TCG (que le site ne publie plus) restent `null`.
 */
export function dbzcCardDetailFromTile(
  tile: DbzcCardTile,
  archived: DbzcCardDetail | null,
): DbzcCardDetail {
  return {
    cardId: tile.cardId,
    collection: archived?.collection ?? null,
    serie: archived?.serie ?? null,
    printed: archived?.printed ?? tile.printed,
    rarity: archived?.rarity ?? (tile.rarityTile || null),
    name: archived?.name ?? tile.name,
    cost: archived?.cost ?? null,
    characteristics: archived?.characteristics ?? null,
    powerCost: archived?.powerCost ?? null,
    power: archived?.power ?? null,
    pouvoirCache: archived?.pouvoirCache ?? null,
    nature: archived?.nature ?? null,
    otherInfo: archived?.otherInfo ?? tile.otherInfo,
    hdPath: tile.hdFacePath,
  };
}
