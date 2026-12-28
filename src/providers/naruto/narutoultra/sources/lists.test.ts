import { describe, expect, it } from "vitest";

import { refreshAnimeCollectionUltra } from "./lists";

const cell = (id: string, label: string): string =>
  `<div class="bc_cadre"><div class="bc_cadre_numero"><div class="bc_texte_numero">${label}</div></div>
  <div class="bc_cadre_carte"><img src="cartes/113/254/h100_${id}_carte.jpg" /></div></div>`;

describe("grille AnimeCollection d'Ultra Challenge", () => {
  it("relit les numéros et leur scan, sans la checklist ni les boîtes", async () => {
    const list = await refreshAnimeCollectionUltra(null, async () =>
      [cell("9771", "1"), cell("9877", "Checklist"), cell("9772", "2")].join(
        "",
      ),
    );
    expect(list?.faces).toEqual([
      { printed: "1", number: "0001", acId: "9771" },
      { printed: "2", number: "0002", acId: "9772" },
    ]);
  });

  it("garde les cartes connues et refuse une page sans carte", async () => {
    const known = await refreshAnimeCollectionUltra(null, async () =>
      [cell("9771", "1"), cell("9772", "2")].join(""),
    );
    const again = await refreshAnimeCollectionUltra(known, async () =>
      cell("9771", "1"),
    );
    expect(again?.faces).toHaveLength(2);
    expect(await refreshAnimeCollectionUltra(known, async () => "")).toBeNull();
  });
});
