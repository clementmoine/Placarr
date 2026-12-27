/**
 * `frame.db`, la base SQLite du client : place de chaque illustration dans la
 * carte, masques d'illustration publiés, calques de cadre disponibles.
 */
import { DatabaseSync } from "node:sqlite";

/** Gauche, haut, largeur, hauteur, dans une carte de 744 × 1039. */
export type CardBox = readonly [number, number, number, number];
export type LayerKind = "border" | "frame" | "bump" | "plate";

export type FrameCatalogue = {
  /** Style de cadre → dossier. */
  roots: Map<number, string>;
  arts: { style: number; type: number; file: string; box: CardBox }[];
  /** Fichier d'illustration → empreinte de son masque. */
  underprints: Map<string, string>;
  layers: {
    get(kind: LayerKind, style: number, key: number): string | null;
  };
};

/** Mise en page ordinaire, la seule prise en charge. */
const BASE_LAYOUT = 1;
/** Numéro de chaque sorte de calque dans la base. */
const LAYER_KINDS: Record<LayerKind, number> = {
  border: 0,
  frame: 1,
  bump: 2,
  plate: 3,
};

export const artFileName = (art: number, file: string) =>
  `${String(art).padStart(5, "0")}${file}`;

export function readFrameCatalogue(databasePath: string): FrameCatalogue {
  const db = new DatabaseSync(databasePath);
  try {
    const all = <T>(sql: string) => db.prepare(sql).all() as T[];
    const layers = new Map<string, string>();
    const id = (kind: number, style: number, key: number) =>
      `${kind}|${style}|${key}`;
    for (const row of all<{
      kind: number;
      style: number;
      key: number;
      hash: string | null;
    }>(
      `SELECT CacheKey AS kind, StyleType AS style, AssetKey AS key, FileMD5Hash AS hash
         FROM LayoutFrameAssets WHERE LayoutType = ${BASE_LAYOUT}
       UNION ALL
       SELECT CacheKey, StyleType, AssetKey, FileMD5Hash FROM StyleFrameAssets`,
    )) {
      if (row.hash) layers.set(id(row.kind, row.style, row.key), row.hash);
    }
    return {
      roots: new Map(
        all<{ style: number; root: string | null }>(
          "SELECT StyleType AS style, RootDirectory AS root FROM FrameStyles",
        ).flatMap(({ style, root }) => (root ? [[style, root] as const] : [])),
      ),
      arts: all<{
        style: number;
        type: number;
        file: string;
        x: number;
        y: number;
        w: number;
        h: number;
      }>(
        `SELECT StyleType AS style, ArtType AS type, FileName AS file,
                X AS x, Y AS y, Width AS w, Height AS h
           FROM CardArts WHERE LayoutType = ${BASE_LAYOUT}`,
      ).map(({ style, type, file, x, y, w, h }) => ({
        style,
        type,
        file,
        box: [x, y, w, h] as const,
      })),
      underprints: new Map(
        all<{ art: number; file: string; hash: string }>(
          `SELECT ArtID AS art, FileName AS file, WUPHash AS hash
             FROM CardArtAssets WHERE WUPHash <> ''`,
        ).map(({ art, file, hash }) => [artFileName(art, file), hash]),
      ),
      layers: {
        get: (kind, style, key) =>
          layers.get(id(LAYER_KINDS[kind], style, key)) ?? null,
      },
    };
  } finally {
    db.close();
  }
}
