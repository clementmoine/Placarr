/**
 * Étape 0 du moteur de présentation (ADR-048) : ce que la miniature et la
 * fiche décident aujourd'hui, figé sur des objets réels de la collection
 * (`__fixtures__/collectionObjects.json`, réécrit par
 * `pnpm tsx scripts/surveyObjectPresentation.ts --fixtures`), et les écarts
 * entre les deux, un test par écart. L'étape 1 (`describeObject`) part de
 * cette table : chaque écart tranché y devient la réponse attendue.
 */
import { describe, expect, it } from "vitest";
import fixtures from "./__fixtures__/collectionObjects.json";
import {
  decideFicheObject,
  decideTileObject,
} from "@/core/render/objectPresentation/currentDecisions";
import {
  changedFaces,
  gapKind,
  gridRowFromDetail,
  reverseAttachments,
  surveyObject,
  type ShelfContext,
  type StoredRow,
  type SurveyedPair,
} from "@/core/render/objectPresentation/survey";

type Witness = {
  label: string;
  shelf: ShelfContext;
  detailRow: StoredRow;
  expected: SurveyedPair;
};

const witnesses = fixtures as unknown as Witness[];

function witness(label: string): Witness {
  const found = witnesses.find((entry) => entry.label.includes(label));
  if (!found) throw new Error(`Témoin absent : ${label}`);
  return found;
}

function survey(entry: Witness, detailRow = entry.detailRow): SurveyedPair {
  return surveyObject(entry.shelf, gridRowFromDetail(detailRow), detailRow);
}

describe("relevé miniature / fiche sur la collection", () => {
  it.each(witnesses.map((entry) => [entry.label, entry] as const))(
    "%s",
    (_label, entry) => {
      expect(survey(entry)).toEqual(entry.expected);
    },
  );

  it("couvre les objets de référence du plan", () => {
    expect(survey(witness("Pokémon Jaune")).fiche.support).toBe("cartridge");
    expect(survey(witness("Arc the Lad")).fiche.support).toBe("case");
    expect(survey(witness("Super Picsou Géant 1")).fiche.support).toBe("book");
    expect(survey(witness("Lorcana")).fiche.support).toBe("flat");
  });
});

describe("règle de l'ADR-033 respectée : tuile à plat, fiche en 3D, même face", () => {
  it.each([
    ["Arc the Lad", "case"],
    ["Super Picsou Géant 1", "book"],
    ["Akira", "case"],
  ] as const)("%s → %s", (label, support) => {
    const pair = survey(witness(label));
    expect(pair.tile.support).toBe("flat");
    expect(pair.fiche.support).toBe(support);
    expect(pair.tile.front).toBe(pair.fiche.front);
    expect(gapKind(pair)).toBeNull();
  });
});

describe("écarts relevés le 9 décembre (à trancher avant l'étape 1)", () => {
  it("E1 — jeu loose sans image : rien sur l'étagère, support dessiné sur la fiche", () => {
    const cartridge = survey(witness("Micro Machines 96"));
    expect(cartridge.tile.support).toBe("placeholder");
    expect(cartridge.fiche).toMatchObject({
      support: "cartridge",
      front: null,
    });

    const disc = survey(witness("Démo 11"));
    expect(disc.tile.support).toBe("placeholder");
    expect(disc.fiche).toMatchObject({ support: "disc", front: null });
  });

  it("E2 — disque loose de film ou de musique : la miniature prend l'affiche, la fiche cherche une face de disque", () => {
    // Pas de film loose dans la collection : un Blu-ray réel passé en loose.
    const entry = witness("Akira");
    const loose = { ...entry.detailRow, condition: "loose" };
    const pair = survey(entry, loose);
    expect(pair.tile).toMatchObject({
      support: "disc",
      front: entry.expected.tile.front,
    });
    expect(pair.fiche.support).not.toBe("disc");
    expect(gapKind(pair)).toBe(
      `support disc → ${pair.fiche.support}${pair.fiche.front === pair.tile.front ? "" : ", face avant différente"}`,
    );
  });

  it("E3 (corrigé) — l'ordre de lecture des pièces jointes ne change aucune face", () => {
    const rotate = (row: StoredRow): StoredRow => {
      const attachments = (row.metadata?.attachments as unknown[]) ?? [];
      return {
        ...row,
        metadata: {
          ...row.metadata,
          attachments: [...attachments.slice(1), ...attachments.slice(0, 1)],
        },
      };
    };
    const sensitive = witnesses.flatMap((entry) => {
      const base = survey(entry);
      return [reverseAttachments, rotate].flatMap((reorder) => {
        const changes = changedFaces(
          base,
          survey(entry, reorder(entry.detailRow)),
        );
        return changes.length ? [`${entry.label} : ${changes.join(", ")}`] : [];
      });
    });
    expect(sensitive).toEqual([]);
  });

  it("E4 — jeu loose dont l'image n'est pas une face du support : jaquette à plat des deux côtés", () => {
    for (const label of ["Smurf", "Shadow Ops Red Mercury", "FIFA 17"]) {
      const pair = survey(witness(label));
      expect(pair.tile.support).toBe("flat");
      expect(pair.fiche.support).toBe("flat");
    }
  });

  it("E5 — la miniature ne connaît que la face avant : ni dos, ni tranche, ni étiquette du haut", () => {
    for (const entry of witnesses) {
      const { tile } = survey(entry);
      expect([tile.back, tile.spine, tile.end]).toEqual([null, null, null]);
    }
    expect(survey(witness("Arc the Lad")).fiche.back).not.toBeNull();
  });
});

describe("branches de la fiche que la collection n'atteint pas", () => {
  const box = witness("Arc the Lad");

  it("un masque foil ramène tout objet à la carte à plat", () => {
    const decision = decideFicheObject({
      item: box.detailRow as never,
      shelf: box.shelf,
      coverImage: box.expected.fiche.front,
      preferredRegion: "fr",
      foilMasked: true,
    });
    expect(decision.shown.support).toBe("flat");
  });

  it("un boîtier dont une image échoue retombe à plat", () => {
    const decision = decideFicheObject({
      item: box.detailRow as never,
      shelf: box.shelf,
      coverImage: box.expected.fiche.front,
      preferredRegion: "fr",
      foilMasked: false,
      failed: { box: true },
    });
    expect(decision.shown.support).toBe("flat");
  });

  it("la face du tirage passe avant l'image de l'objet, sur les deux écrans", () => {
    const tile = decideTileObject({
      imageUrl: "/uploads/objet.webp",
      variantImageUrl: "/prints/tirage/thumb.webp",
      shelfType: "tcg",
    });
    expect(tile.shown).toMatchObject({
      support: "flat",
      front: "/prints/tirage/thumb.webp",
    });
    const fiche = decideFicheObject({
      item: { condition: "used" },
      shelf: { type: "tcg", name: "Cartes" },
      coverImage: "/uploads/objet.webp",
      variantImageUrl: "/prints/tirage/face.webp",
      preferredRegion: "fr",
      foilMasked: false,
    });
    expect(fiche.shown).toMatchObject({
      support: "flat",
      front: "/prints/tirage/face.webp",
    });
  });
});
