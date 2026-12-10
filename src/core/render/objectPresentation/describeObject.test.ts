/**
 * Description des objets (ADR-048, étape 1) : ce que montrent la miniature et
 * la fiche, lus dans une seule description (`describeObject`), sur des objets
 * réels de la collection (`__fixtures__/collectionObjects.json`, réécrit par
 * `pnpm tsx scripts/surveyObjectPresentation.ts --fixtures`). Les écarts
 * relevés à l'étape 0 et tranchés par le propriétaire y sont les réponses
 * attendues.
 */
import { describe, expect, it } from "vitest";
import fixtures from "./__fixtures__/collectionObjects.json";
import {
  describeObject,
  presentedSupport,
  tileView,
} from "@/core/render/objectPresentation/describeObject";
import {
  changedFaces,
  gapKind,
  gridRowFromDetail,
  reverseAttachments,
  shownOnFiche,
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

describe("écarts de l'étape 0, tels que tranchés le 9 décembre", () => {
  it("E1 — jeu loose sans image : le modèle du support, visuel indisponible, sur les deux écrans", () => {
    for (const [label, support] of [
      ["Micro Machines 96", "cartridge"],
      ["Démo 11", "disc"],
    ] as const) {
      const pair = survey(witness(label));
      expect(pair.tile).toMatchObject({ support, front: null });
      expect(pair.fiche).toMatchObject({ support, front: null });
    }
    const description = describeObject({
      item: witness("Micro Machines 96").detailRow as never,
      shelf: witness("Micro Machines 96").shelf,
      coverImage: null,
    });
    expect(description.faces.front.fallback).toBe("unavailable");
  });

  it("E4 — jeu loose dont l'image n'est pas une face du support : le support, pas la jaquette", () => {
    for (const [label, support] of [
      ["Smurf", "cartridge"],
      ["Titi et Grominet", "cartridge"],
      ["Shadow Ops Red Mercury", "disc"],
      ["FIFA 17", "disc"],
    ] as const) {
      const pair = survey(witness(label));
      expect(pair.tile).toMatchObject({ support, front: null });
      expect(pair.fiche).toMatchObject({ support, front: null });
    }
  });

  it("E2 — disque loose de film : un disque des deux côtés, jamais l'affiche peinte dessus", () => {
    // Pas de film loose dans la collection : un Blu-ray réel passé en loose.
    const entry = witness("Akira");
    const loose = { ...entry.detailRow, condition: "loose" };
    const pair = survey(entry, loose);
    expect(pair.tile).toMatchObject({ support: "disc", front: null });
    expect(pair.fiche).toMatchObject({ support: "disc", front: null });
    // L'image affichée est la face du disque : elle est peinte dessus.
    const withDisc = describeObject({
      item: { condition: "loose", coverIsDisc: true },
      shelf: { type: "movies", name: "Films" },
      coverImage: "/uploads/disque.webp",
    });
    expect(tileView(withDisc)).toEqual({
      support: "disc",
      front: "/uploads/disque.webp",
    });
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

  it("E5 — la miniature est l'aplati : face avant seule", () => {
    for (const entry of witnesses) {
      const { tile } = survey(entry);
      expect([tile.back, tile.spine, tile.end]).toEqual([null, null, null]);
    }
    expect(survey(witness("Arc the Lad")).fiche.back).not.toBeNull();
  });

  it("plus aucun écart entre miniature et fiche sur les témoins", () => {
    const gaps = witnesses.flatMap((entry) => {
      const gap = gapKind(survey(entry));
      return gap ? [`${entry.label} : ${gap}`] : [];
    });
    expect(gaps).toEqual([]);
  });
});

describe("branches que la collection n'atteint pas", () => {
  /** Un boîtier : face et dos connus (dos posé par l'utilisateur). */
  const describeBox = (extra: { foilMasked?: boolean; finish?: string } = {}) =>
    describeObject({
      item: {
        condition: "used",
        faces: { back: { url: "/uploads/dos.webp" } },
      },
      shelf: { type: "games", name: "PlayStation" },
      coverImage: "/uploads/face.webp",
      preferredRegion: "fr",
      ...extra,
    });

  it("le boîtier témoin de ces branches est bien un boîtier", () => {
    expect(describeBox().support).toBe("case");
  });

  it("un masque foil ramène tout objet à la carte à plat", () => {
    expect(describeBox({ foilMasked: true }).support).toBe("flat");
  });

  it("un boîtier dont une image échoue retombe à plat, sur l'image de l'aplati", () => {
    const description = describeBox();
    expect(presentedSupport(description, { box: true })).toBe("flat");
    expect(shownOnFiche(description, { box: true })).toMatchObject({
      support: "flat",
      front: description.flat,
    });
  });

  it("un disque dont l'image échoue garde son modèle", () => {
    const description = describeObject({
      item: { condition: "loose", coverIsDisc: true },
      shelf: { type: "movies", name: "Films" },
      coverImage: "/uploads/disque.webp",
    });
    expect(presentedSupport(description, { disc: true })).toBe("disc");
  });

  it("la face du tirage passe avant l'image de l'objet, sur les deux écrans", () => {
    const description = describeObject({
      item: { condition: "used" },
      shelf: { type: "tcg", name: "Cartes" },
      coverImage: "/uploads/objet.webp",
      variantImageUrl: "/prints/tirage/face.webp",
    });
    expect(tileView(description)).toEqual({
      support: "flat",
      front: "/prints/tirage/face.webp",
    });
    expect(shownOnFiche(description).front).toBe("/prints/tirage/face.webp");
  });
});

describe("finitions et emballage dans la description (étape 5)", () => {
  it("disque : dessous optique ; carte brillante : foil sur la face avant", () => {
    const disc = describeObject({
      item: { condition: "loose", coverIsDisc: true },
      shelf: { type: "movies", name: "Films" },
      coverImage: "/uploads/disque.webp",
    });
    expect(disc.faces.back?.finish).toMatchObject({ kind: "optical" });
    const card = describeObject({
      item: { condition: "used" },
      shelf: { type: "tcg", name: "Cartes" },
      coverImage: "/cartes/face.webp",
      finish: "Holo",
    });
    expect(card.faces.front.finish).toEqual({ kind: "foil", finish: "Holo" });
    expect(card.wrapping).toBeNull();
  });

  it("boîtier d'une édition brillante : brillant maison sur la face avant", () => {
    const description = describeObject({
      item: {
        condition: "used",
        faces: { back: { url: "/uploads/dos.webp" } },
      },
      shelf: { type: "games", name: "PlayStation" },
      coverImage: "/uploads/face.webp",
      finish: "Holographique",
    });
    expect(description.support).toBe("case");
    expect(description.faces.front.finish).toEqual({ kind: "house" });
    expect(description.faces.back?.finish).toBeNull();
  });

  it("un tirage scellé s'enveloppe dans son sachet", () => {
    const description = describeObject({
      item: { condition: "new" },
      shelf: { type: "tcg", name: "Cartes" },
      coverImage: "/cartes/face.webp",
      finish: "sealed",
    });
    expect(description.wrapping).toBe("sealed-bag");
    expect(description.faces.front.finish).toBeNull();
  });
});

describe("coque du boîtier (étape 7)", () => {
  const caseOf = (type: string, name: string) =>
    describeObject({
      item: {
        condition: "used",
        faces: { back: { url: "/uploads/dos.webp" } },
      },
      shelf: { type, name },
      coverImage: "/uploads/face.webp",
    });

  it("film ou album : la coque de son format, lu sur l'étagère faute de fait", () => {
    expect(caseOf("movies", "Blu-ray 4K").caseShell).toBe("bluray");
    expect(caseOf("movies", "DVD").caseShell).toBe("dvd");
    expect(caseOf("musics", "CD").caseShell).toBe("audio-cd");
    expect(caseOf("musics", "Vinyles").caseShell).toBeNull();
  });

  it("le format nommé par l'étagère passe avant celui d'une source", () => {
    const description = describeObject({
      item: {
        condition: "used",
        faces: { back: { url: "/uploads/dos.webp" } },
        metadata: {
          facts: [
            { kind: "media-format", label: "Support", value: "LaserDisc" },
          ],
        },
      },
      shelf: { type: "movies", name: "DVD" },
      coverImage: "/uploads/face.webp",
    });
    expect(description.caseShell).toBe("dvd");
  });

  it("jeu : la coque de sa plateforme", () => {
    const description = describeObject({
      item: {
        condition: "used",
        faces: { back: { url: "/uploads/dos.webp" } },
        metadata: { platformKey: "ps2" },
      },
      shelf: { type: "games", name: "PlayStation 2" },
      coverImage: "/uploads/face.webp",
    });
    expect(description.caseShell).toBe("ps2");
  });
});

describe("faces enregistrées sur l'objet (étape 6, `Item.faces`)", () => {
  it("livre : la tranche haute posée, sinon le papier dessiné", () => {
    const book = (faces: unknown) =>
      describeObject({
        item: { condition: "used", faces },
        shelf: { type: "books", name: "Mangas" },
        coverImage: "/uploads/couverture.webp",
      });
    expect(book({ top: { url: "/uploads/tete.webp" } }).faces.top).toEqual({
      url: "/uploads/tete.webp",
      fallback: "drawn",
      finish: null,
    });
    expect(book({}).faces.top?.url).toBeNull();
    expect(book({}).faces.top?.fallback).toBe("drawn");
  });

  /** Deux variantes d'étiquette, chacune avec sa tranche ; la face affichée n'est pas mesurée. */
  const variant = (id: string, region: string, hash: string) => [
    {
      type: "image",
      url: `https://ex/${id}-front.jpg`,
      role: `cart-${region}`,
      title: `River Raid — ${id}`,
      source: "atariage",
      platformKey: "atari2600",
      perceptualHash: hash,
    },
    {
      type: "image",
      url: `https://ex/${id}-end.jpg`,
      role: `cart-end-${region}`,
      title: `River Raid — ${id}`,
      source: "atariage",
      platformKey: "atari2600",
    },
  ];
  const cartridge = (faces: unknown) =>
    describeObject({
      item: {
        condition: "loose",
        coverFaceFit: "label",
        faces,
        metadata: {
          platformKey: "atari2600",
          attachments: [
            {
              type: "image",
              url: "https://hdjv/52.jpg",
              role: "fr-support",
            },
            ...variant("standard", "us", "0".repeat(64)),
            ...variant("blue", "eu", "1".repeat(64)),
          ],
        },
      },
      shelf: { type: "games", name: "Atari 2600" },
      coverImage: "https://hdjv/52.jpg",
      preferredRegion: "us",
    });

  it("E7 — l'empreinte enregistrée de la face apparie la tranche, sans lecture dans le navigateur", () => {
    const fingerprint = { url: "https://hdjv/52.jpg", hash: "1".repeat(64) };
    expect(cartridge({ front: { fingerprint } }).faces.end?.url).toBe(
      "https://ex/blue-end.jpg",
    );
    expect(cartridge({}).faces.end?.url).toBe("https://ex/standard-end.jpg");
  });

  it("E7 — l'empreinte d'une autre image que la face affichée est ignorée", () => {
    const fingerprint = { url: "/uploads/ancienne.jpg", hash: "1".repeat(64) };
    expect(cartridge({ front: { fingerprint } }).faces.end?.url).toBe(
      "https://ex/standard-end.jpg",
    );
  });

  it("le dessus posé par l'utilisateur passe avant l'appariement", () => {
    expect(
      cartridge({ end: { url: "/uploads/dessus.webp" } }).faces.end?.url,
    ).toBe("/uploads/dessus.webp");
  });
});

describe("édition brillante enregistrée sur l'objet", () => {
  it("le boîtier d'une édition brillante reçoit le brillant maison", () => {
    const description = describeObject({
      item: {
        condition: "used",
        faces: {
          back: { url: "/uploads/dos.webp" },
          front: { finish: "shiny" },
        },
      },
      shelf: { type: "movies", name: "Blu-ray" },
      coverImage: "/uploads/face.webp",
    });
    expect(description.support).toBe("case");
    expect(description.faces.front.finish).toEqual({ kind: "house" });
  });

  it("sans édition brillante, pas de finition", () => {
    const description = describeObject({
      item: {
        condition: "used",
        faces: { back: { url: "/uploads/dos.webp" } },
      },
      shelf: { type: "movies", name: "Blu-ray" },
      coverImage: "/uploads/face.webp",
    });
    expect(description.faces.front.finish).toBeNull();
  });
});

describe("console nue (support `console`)", () => {
  const hardware = (item: Record<string, unknown>, shelfName = "Consoles") =>
    describeObject({
      item: { condition: "loose", ...item },
      shelf: { type: "hardware", name: shelfName },
      coverImage: "/uploads/console-photo.webp",
    });

  it("une console loose d'une étagère Matériel est son modèle 3D", () => {
    const description = hardware({ metadata: { platformKey: "gamecube" } });
    expect(description.support).toBe("console");
    expect(description.console).toEqual({
      platformKey: "gamecube",
      model: "/models/consoles/gamecube.glb",
      thumbnail: "/models/consoles/thumbnails/gamecube.webp",
    });
    expect(description.faces.front.fallback).toBe("drawn");
  });

  it("la plateforme se lit sur le nom de l'objet quand la fiche n'en a pas", () => {
    expect(hardware({ name: "PlayStation 2 Slim" }).console?.platformKey).toBe(
      "ps2",
    );
  });

  it("la miniature est la vue fixe du même modèle", () => {
    expect(tileView(hardware({ metadata: { platformKey: "n64" } }))).toEqual({
      support: "console",
      front: "/models/consoles/thumbnails/n64.webp",
    });
  });

  it("sans modèle pour la plateforme, ou en boîte, pas de console", () => {
    expect(hardware({ metadata: { platformKey: "ps5" } }).support).not.toBe(
      "console",
    );
    expect(
      hardware({ condition: "used", metadata: { platformKey: "gamecube" } })
        .support,
    ).not.toBe("console");
  });

  it("une console sur une étagère de jeux reste hors du support (pas pour le moment)", () => {
    const description = describeObject({
      item: { condition: "loose", metadata: { platformKey: "gamecube" } },
      shelf: { type: "games", name: "GameCube" },
      coverImage: null,
    });
    expect(description.support).not.toBe("console");
  });
});
