import { describe, expect, it } from "vitest";

import {
  animeCollectionBackImageUrl,
  animeCollectionCardImageUrl,
  parseAnimeCollectionBackImageId,
  parseAnimeCollectionGrid,
} from "./site";

/** Deux blocs d'une page de série réelle (`cartes.php?…&ids=200`). */
function card(label: string, acId: string): string {
  return `<td class="bloc_carte"><a name="c${acId}"></a>
<div class="bc_cadre" style="padding-bottom:1px;">
<div class="bc_cadre_numero" title="Regular"><div class="bc_texte_numero">${label}</div></div>
<div class="bc_cadre_carte"><table><tr><td class="bc_zone_carte"><div class="cadre_carte2">
<table class="table_carte"><tr><td class="cadre_carte1"><img id="img_${acId}"
 onclick="afficher_detail('${acId}','87/200/h400_${acId}');"
 src="cartes/87/200/h100_${acId}_carte.jpg" class="cadre_carte" /></td></tr></table>
</div></td></tr></table></div></div></td>`;
}

/** Bloc « Dos de la carte » de la page détail (`get_infos_detail_carte.php`). */
const DETAIL = `<div class="bc_cadre_numero"><div class="bc_texte_numero">Dos de la carte</div></div>
<div class="bc_cadre_carte"><table><tr><td class="bc_zone_carte"><div class="cadre_carte2">
<table class="table_carte"><tr><td class="cadre_carte1"><img id="img_carte_365"
 onclick="masquer_detail(); afficher_detail_img('365','87/200/7841/h400_365','7841');"
 src="cartes/87/200/7841/h100_365_carte_image.jpg" class="cadre_carte" /></td></tr></table>
</div></td></tr></table></div>`;

describe("parseAnimeCollectionGrid", () => {
  it("rend le libellé imprimé et l'id de chaque carte, dans l'ordre de la page", () => {
    const html = `<table><tr>${card("Album", "7838")}${card("3", "7841")}${card("SD4", "7940")}</tr></table>`;
    expect(parseAnimeCollectionGrid(html)).toEqual([
      { label: "Album", acId: "7838" },
      { label: "3", acId: "7841" },
      { label: "SD4", acId: "7940" },
    ]);
  });
});

describe("parseAnimeCollectionBackImageId", () => {
  it("lit l'id de l'image du dos sur la page détail", () => {
    expect(parseAnimeCollectionBackImageId(DETAIL)).toBe("365");
  });

  it("rend null sans bloc de dos", () => {
    expect(parseAnimeCollectionBackImageId(card("3", "7841"))).toBeNull();
  });
});

describe("URL d'images", () => {
  it("construit face et dos par taille", () => {
    expect(animeCollectionCardImageUrl("87/200", "7841", "h3000")).toBe(
      "http://www.animecollection.fr/cartes/87/200/h3000_7841_carte.jpg",
    );
    expect(animeCollectionBackImageUrl("87/200", "7841", "365", "h400")).toBe(
      "http://www.animecollection.fr/cartes/87/200/7841/h400_365_carte_image.jpg",
    );
  });
});
