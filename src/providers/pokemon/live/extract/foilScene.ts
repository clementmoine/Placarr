/**
 * Scène du client Live (ADR-053) : ce que l'extraction écrit dans
 * `data/<pack>/foil/scene.json` pour le rendu. Une valeur n'y entre qu'avec
 * le fichier et le symbole du client qui la portent.
 */

import path from "node:path";

import { basisFacingCamera, type CardBasis } from "@/core/render/foil/cardPose";
import {
  FOIL_SCENE_VERSION,
  type FoilAttested,
  type FoilSceneFile,
} from "@/core/render/foil/scene";
import { POKEMON_CLIENT_CARD_VIEW } from "@/effects/pokemon/clientView";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import type { CardQuadPayload } from "@/lib/unity/cardQuad";
import {
  readClientShaderState,
  type CardRectRecipe,
  type ClientShaderState,
} from "@/lib/unity/clientShaderState";
import type { CardContext } from "@/lib/unity/serializedInstances";
import { pokemonClientDataDir } from "@/providers/pokemon/live/cdn/desktopClient";

export const FOIL_SCENE_FILE = "scene.json";

type SceneQuad = Pick<
  CardQuadPayload,
  "mesh" | "uvRect" | "size" | "face" | "source"
>;

/** Scripts du client Live qui posent une carte dans un rectangle d'interface. */
const CARD_RECTS: CardRectRecipe = {
  baseClass: "CardRectTransformMover",
  sizeType: "Card3D",
  width: "cardWidth",
  height: "cardHeight",
};

const sameRotation = (a: readonly number[], b: readonly number[]) =>
  a.every((value, i) => Math.abs(value - (b[i] ?? 0)) < 1e-4);

/** Composantes arrondies au millionième, sans zéro négatif. */
const clean = (axis: readonly number[]) =>
  axis.map((value) => Math.round(value * 1e6) / 1e6 + 0) as unknown as [
    number,
    number,
    number,
  ];

/** Une vue du client, par le nom de son canevas et de son rectangle de carte. */
type ViewDeclaration = { canvas: string; rect: string };

const NOT_FOUND = { value: null, source: null } as const;

/**
 * La vue déclarée par le pack, telle que le client la sérialise. Un rectangle
 * à l'échelle est écarté : c'est une animation, pas la taille à l'affichage.
 * Rien quand la vue n'est pas lue, ou quand ses rectangles ne s'accordent pas :
 * une autre vue ne la remplace pas.
 */
export function viewFromDeclaration(
  views: readonly CardContext[],
  declared: ViewDeclaration,
): CardContext | null {
  const found = views.filter(
    ({ canvas, rect, view }) =>
      canvas === declared.canvas && rect === declared.rect && !view.scaled,
  );
  const [first] = found;
  const agree = found.every(
    (other) =>
      sameRotation(other.cameraRotation, first!.cameraRotation) &&
      Math.abs(other.fovDeg - first!.fovDeg) < 1e-4 &&
      Math.abs(other.view.distance - first!.view.distance) < 1e-4,
  );
  return first && agree ? first : null;
}

const place = ({ file, canvas, rect, camera }: CardContext) =>
  `${file}, ${canvas} / ${rect}, caméra ${camera}`;

/** Pose au repos : la carte fait face à la caméra de sa vue. */
function restPose(
  view: CardContext,
  views: readonly CardContext[],
): FoilAttested<CardBasis> {
  const rotation = view.cameraRotation;
  const shared = views.filter((other) =>
    sameRotation(other.cameraRotation, rotation),
  ).length;
  const basis = basisFacingCamera(rotation);
  return {
    value: {
      tangent: clean(basis.tangent),
      bitangent: clean(basis.bitangent),
      normal: clean(basis.normal),
    },
    source: `${place(view)} de rotation (${clean(rotation).join(", ")}) : la carte lui fait face ; même pose pour ${shared} vues sur ${views.length}`,
  };
}

/** Caméra de la vue, sa distance ramenée aux unités d'objet du mesh. */
function viewCamera(
  view: CardContext,
  cardHeight: ClientShaderState["cardHeight"],
): FoilSceneFile["camera"] {
  const heights = Math.round(view.view.distance * 1e4) / 1e4;
  return {
    distance:
      cardHeight.value === null
        ? NOT_FOUND
        : {
            value: view.view.distance * cardHeight.value,
            source: `${place(view)} : ${heights} hauteurs de carte (écran 16:9) × ${Math.round(cardHeight.value * 1e4) / 1e4} (${cardHeight.source})`,
          },
    fovDeg: { value: view.fovDeg, source: place(view) },
  };
}

/**
 * La scène lue dans le client. Ce qui n'a pas été lu cette fois (mesh ou code
 * managé absent de la machine) garde ce que `previous` portait déjà.
 */
export function buildFoilScene(
  read: { quad: SceneQuad | null; client: ClientShaderState | null },
  previous: Partial<FoilSceneFile> | null = null,
  declared: ViewDeclaration = POKEMON_CLIENT_CARD_VIEW,
): FoilSceneFile {
  const { quad, client } = read;
  const view = client && viewFromDeclaration(client.cardViews, declared);
  const meshSource = quad
    ? [quad.source, `mesh ${quad.mesh}`].filter(Boolean).join(", ")
    : null;
  return {
    version: FOIL_SCENE_VERSION,
    mesh: {
      uvRect: quad
        ? {
            value: {
              u0: quad.uvRect.u0,
              u1: quad.uvRect.u1,
              v0: quad.uvRect.v0,
              v1: quad.uvRect.v1,
            },
            source: meshSource,
          }
        : (previous?.mesh?.uvRect ?? NOT_FOUND),
      size: quad?.size
        ? {
            value: { width: quad.size.width, height: quad.size.height },
            source: meshSource,
          }
        : (previous?.mesh?.size ?? NOT_FOUND),
      face: quad?.face
        ? { value: quad.face, source: meshSource }
        : (previous?.mesh?.face ?? NOT_FOUND),
    },
    pose: client
      ? { rest: view ? restPose(view, client.cardViews) : NOT_FOUND }
      : (previous?.pose ?? { rest: NOT_FOUND }),
    camera: client
      ? view
        ? viewCamera(view, client.cardHeight)
        : { distance: NOT_FOUND, fovDeg: NOT_FOUND }
      : (previous?.camera ?? { distance: NOT_FOUND, fovDeg: NOT_FOUND }),
    propertyBlock: client?.propertyBlock ?? previous?.propertyBlock ?? {},
    globals: client?.globals ?? previous?.globals ?? {},
    // Écrit après la scène, une fois les fragments choisis (`shaderVersions.ts`).
    speedFactors: previous?.speedFactors ?? {},
  };
}

function previousScene(file: string): Partial<FoilSceneFile> | null {
  try {
    return readJsonFileIfExists<Partial<FoilSceneFile>>(file);
  } catch {
    // Illisible : réécrit.
    return null;
  }
}

/**
 * Écrit `scene.json` : le mesh déjà lu, plus ce que le code du client posé
 * sous staging donne. À appeler une fois les fragments extraits, dont les
 * uniformes disent quoi chercher. Ne réécrit pas un fichier déjà à jour.
 */
export async function syncFoilSceneFile(opts: {
  foilDir: string;
  stagingDir: string;
  quad: SceneQuad | null;
}): Promise<FoilSceneFile> {
  const file = path.join(opts.foilDir, FOIL_SCENE_FILE);
  const dataDir = pokemonClientDataDir(opts.stagingDir);
  const client = dataDir
    ? await readClientShaderState(
        dataDir,
        path.join(opts.foilDir, "shaders"),
        CARD_RECTS,
      )
    : null;
  const previous = previousScene(file);
  const next = buildFoilScene({ quad: opts.quad, client }, previous);
  if (JSON.stringify(previous) !== JSON.stringify(next)) {
    writeJsonFile(file, next);
  }
  return next;
}

/** Range les facteurs de vitesse des fragments servis dans `scene.json`. */
export function writeSceneSpeedFactors(
  foilDir: string,
  scene: FoilSceneFile,
  speedFactors: NonNullable<FoilSceneFile["speedFactors"]>,
): void {
  if (JSON.stringify(scene.speedFactors) === JSON.stringify(speedFactors)) {
    return;
  }
  writeJsonFile(path.join(foilDir, FOIL_SCENE_FILE), {
    ...scene,
    speedFactors,
  });
}
