/**
 * Finitions vendues, ramenées à une carte du catalogue.
 *
 * Un numéro suffit d'ordinaire. Un kit réunit deux decks numérotés pareil dans
 * une même série TCGplayer : le titre anglais départage alors, et si rien ne
 * départage la carte n'a pas de finition attestée.
 */
import { textMatchKey } from "@/lib/text/fold";
import { crosswalkNumberKey } from "@/providers/shared/setCrosswalk/learnSetCrosswalk";
import {
  tcgplayerProductUrl,
  type TcgplayerGroupCard,
} from "@/providers/shared/tcgplayerCatalogue/groupIndex";

const FINISH_OF_LISTING: Readonly<Record<string, string>> = {
  Normal: "normal",
  Holofoil: "holo",
  "Reverse Holofoil": "reverse",
};

type SoldFinishes = { finishes: string[]; sourceUrl: string };
type Card = { localId: string; titles: Readonly<Record<string, string>> };

export function finishesByCard(
  products: readonly TcgplayerGroupCard[],
  listed: ReadonlyMap<number, readonly string[]>,
): (card: Card) => SoldFinishes | null {
  const byNumber = Map.groupBy(products, ({ number }) =>
    crosswalkNumberKey(number),
  );
  const finishesOf = ({ productId }: TcgplayerGroupCard) =>
    (listed.get(productId) ?? []).flatMap(
      (name) => FINISH_OF_LISTING[name] ?? [],
    );
  return ({ localId, titles }) => {
    const numbered = byNumber.get(crosswalkNumberKey(localId)) ?? [];
    const title = textMatchKey(titles.en);
    const named =
      numbered.length < 2
        ? numbered
        : numbered.filter(
            (product) => title && textMatchKey(product.title).startsWith(title),
          );
    const [first, ...others] = named;
    if (!first) return null;
    const finishes = finishesOf(first);
    const agreed = others.every(
      (other) => finishesOf(other).join() === finishes.join(),
    );
    return finishes.length > 0 && agreed
      ? { finishes, sourceUrl: tcgplayerProductUrl(first.productId) }
      : null;
  };
}
