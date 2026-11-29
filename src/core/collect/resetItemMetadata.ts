/**
 * Réinitialiser la fiche d'un objet : refaire la recherche **entièrement**.
 *
 * « Rafraîchir » repart de l'ancienne fiche — elle est réinjectée comme
 * candidat, les fiches mémorisées par source (URL PriceCharting…) sont relues
 * et les liens sortants gardés. Quand la fiche s'est trompée d'objet (un
 * épisode voisin d'une série), tout ça la fait revenir. Ici on oublie tout ce
 * que les sources avaient dit, et on garde tout ce que l'utilisateur a dit :
 * nom, code-barres, identité catalogue, présence, prix d'achat, photos
 * envoyées, Face / Dos / Tranche choisis.
 *
 * Même chemin que le changement d'étagère (`shelfMoveMetadataResetData`) : la
 * fiche est détachée (`metadataId: null`), pas supprimée.
 */
import { prisma } from "@/lib/db/prisma";

type ResettableItem = {
  imageUrl: string | null;
  backgroundImageUrl: string | null;
  coverMode: string | null;
};

export type ItemMetadataResetPatch = {
  metadataId: null;
  imageUrl?: null;
  backgroundImageUrl?: null;
  coverMode?: null;
};

function isRemote(url: string | null): boolean {
  return Boolean(url?.trim().startsWith("http"));
}

/**
 * Ce que la réinitialisation écrit sur l'item. Une image distante choisie par
 * l'ancienne fiche part avec elle ; une Affiche épinglée ou une image envoyée
 * (`/uploads/…`) est un choix de l'utilisateur et reste.
 */
export function itemMetadataResetPatch(
  item: ResettableItem,
): ItemMetadataResetPatch {
  const patch: ItemMetadataResetPatch = { metadataId: null };
  const pinned = item.coverMode === "pinned";
  if (!pinned && isRemote(item.imageUrl)) {
    patch.imageUrl = null;
    patch.coverMode = null;
  }
  if (!pinned && isRemote(item.backgroundImageUrl)) {
    patch.backgroundImageUrl = null;
  }
  return patch;
}

/**
 * Détache la fiche et efface la mémoire des sources propre à l'objet
 * (preuves par champ, offres de prix) : la prochaine recherche ne relit plus
 * aucune fiche mémorisée. Le rafraîchissement est lancé par l'appelant.
 */
export async function resetItemMetadata(itemId: string): Promise<void> {
  const item = await prisma.item.findUnique({
    where: { id: itemId },
    select: { imageUrl: true, backgroundImageUrl: true, coverMode: true },
  });
  if (!item) throw new Error(`Item not found: ${itemId}`);
  await prisma.$transaction([
    prisma.fieldEvidence.deleteMany({ where: { itemId } }),
    prisma.priceOffer.deleteMany({ where: { itemId } }),
    prisma.item.update({
      where: { id: itemId },
      data: itemMetadataResetPatch(item),
    }),
  ]);
}
