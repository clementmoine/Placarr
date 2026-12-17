"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { FoilCardImage } from "@/components/FoilCardImage";
import { fetchImageBitmap } from "@/core/render/foil/cache";
import type { EffectPackModule, FoilMaterial } from "@/core/render/foil/types";
import { listEffectPacks } from "@/effects";
import { hydrateFoilMetaFromAssets } from "@/lib/foilMetaLoad";

import {
  clientSceneRecipe,
  declaredPackIds,
  declaredViewIndex,
  foilMaterialFromClient,
  foilMaterialFromScrollClient,
  scrollClientExampleFace,
  scrollClientUrl,
  type ScrollClientMaterial,
  linearMaterial,
  rankedClientMaterials,
  sceneFromDump,
  UNATTESTED_CAMERA_DISTANCE,
  type ClientSceneRecipe,
  type SceneDump,
} from "./_engine/clientScenes";
import type { ClientMaterial } from "@/lib/unity/clientMaterials";
import {
  cssAnglesFromPointer,
  type UnityCardScene,
} from "./_engine/unityCardMath";
import {
  createUnityCardRenderer,
  type UnityCardRenderer,
  type UnityCardReport,
} from "./_engine/unityCardRenderer";

/** Une face d'exemple, telle que la sert `/api/admin/foil-playroom-samples`. */
type Face = {
  imageUrl: string;
  maskUrl?: string | null;
  varnishMaskUrl?: string | null;
  secondVarnishMaskUrl?: string | null;
  foilMask?: string | null;
  label?: string | null;
  /** Couleurs de plaque de la carte, telles que le catalogue les donne. */
  varnishColor?: string | null;
  secondVarnishColor?: string | null;
};

type PackArts = Record<string, Record<string, Face[]>>;

/** Un print du catalogue proposé par un provider pour illustrer un finish. */
type Sample = {
  name?: string | null;
  variant?: string | null;
  imageUrl?: string | null;
  foilMaskUrl?: string | null;
  varnishMaskUrl?: string | null;
  secondVarnishMaskUrl?: string | null;
  varnishType?: string | null;
  varnishColor?: string | null;
  secondVarnishColor?: string | null;
  effectPack?: string | null;
};

/** Couleur CSS hexadécimale → composantes 0..1, ou `null`. */
function hexColor(
  color: string | null | undefined,
): [number, number, number, number] | null {
  const hex = (color ?? "").trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null;
  const value = Number.parseInt(hex, 16);
  return [
    ((value >> 16) & 255) / 255,
    ((value >> 8) & 255) / 255,
    (value & 255) / 255,
    1,
  ];
}

const CARD_WIDTH = 300;

function materialFor(
  pack: EffectPackModule,
  name: string,
  face: Face | null,
): FoilMaterial | null {
  return (
    pack.materialForPrint?.(name, {
      foilMask: face?.foilMask ?? null,
      secondVarnishMaskUrl: face?.secondVarnishMaskUrl ?? null,
    }) ?? pack.material(name)
  );
}

function ProposedCard({
  pack,
  material,
  face,
  recipe,
  scene,
  fromMobileClient,
  onReport,
}: {
  /** Le fragment n'est pas dans le pack : il vient du client lui-même. */
  fromMobileClient: boolean;
  pack: EffectPackModule;
  material: FoilMaterial;
  face: Face;
  recipe: ClientSceneRecipe;
  scene: UnityCardScene;
  onReport: (report: UnityCardReport | null, error: string | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<UnityCardRenderer | null>(null);
  const height = Math.round(CARD_WIDTH / scene.aspect);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    const layers = pack.layerSurfaces?.(face.imageUrl) ?? null;
    let renderer: UnityCardRenderer;
    try {
      renderer = createUnityCardRenderer(
        canvas,
        material,
        {
          artUrl: face.imageUrl,
          foilMaskUrl: face.maskUrl ?? null,
          varnishMaskUrl: face.varnishMaskUrl ?? null,
          secondVarnishMaskUrl: face.secondVarnishMaskUrl ?? null,
          frontUrl: layers?.frontUrl ?? null,
          frameUrl: layers?.frameUrl ?? null,
          inkUrl: layers?.inkUrl ?? null,
          middleUrl: layers?.middleUrl ?? null,
          frameTopUrl: layers?.frameTopUrl ?? null,
          costRingUrl: layers?.costRingUrl ?? null,
          badgeUrl: layers?.badgeUrl ?? null,
          holoMaskUrl: layers?.holoMaskUrl ?? null,
          hotFoilColor: hexColor(face.varnishColor),
          secondHotFoilColor: hexColor(face.secondVarnishColor),
        },
        pack.assetBase,
        {
          scene,
          timeUniform: recipe.timeUniform,
          output: recipe.output,
          tiltPhase: recipe.tiltPhase,
          arraySlices: recipe.arraySlices,
          scriptedColors: recipe.scriptedColors,
          ...(recipe.fragmentSource
            ? {
                inlineUnbound: true,
                cubemapUrl: (sampler: string, fromLevel: number) =>
                  `/api/admin/foil-deltas/cubemap?pack=${encodeURIComponent(pack.id)}&sampler=${encodeURIComponent(sampler)}&from=${fromLevel}`,
                fragmentUrl: (fragment: string) =>
                  `/api/admin/foil-deltas/fragment?pack=${encodeURIComponent(pack.id)}&file=${encodeURIComponent(fragment)}`,
              }
            : {}),
          ...(fromMobileClient
            ? {
                fragmentUrl: (fragment: string) =>
                  scrollClientUrl(pack.id, "fragment", fragment),
              }
            : {}),
          patchFragment: recipe.patchFragment,
        },
      );
    } catch (err) {
      onReport(null, String(err));
      return;
    }
    rendererRef.current = renderer;
    renderer.ready.then(
      (report) => {
        if (!cancelled) onReport(report, null);
      },
      (err: unknown) => {
        if (!cancelled) onReport(null, String(err));
      },
    );
    return () => {
      cancelled = true;
      rendererRef.current = null;
      renderer.destroy();
    };
  }, [pack, material, face, recipe, scene, fromMobileClient, onReport]);

  function applyPointer(x: number, y: number, active = true) {
    rendererRef.current?.setPointer(x, y, active);
    const angles = cssAnglesFromPointer(scene.maxTiltDeg, x, y);
    frameRef.current?.style.setProperty(
      "transform",
      `perspective(1100px) rotateX(${angles.rotateXDeg}deg) rotateY(${angles.rotateYDeg}deg)`,
    );
  }

  return (
    <div
      style={{ width: CARD_WIDTH, height }}
      onPointerMove={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        applyPointer(
          ((event.clientX - box.left) / box.width) * 2 - 1,
          -(((event.clientY - box.top) / box.height) * 2 - 1),
        );
      }}
      onPointerLeave={() => applyPointer(0, 0, false)}
    >
      <div
        ref={frameRef}
        className="h-full w-full overflow-hidden rounded-lg shadow-lg transition-transform duration-150 ease-out"
      >
        <canvas
          ref={canvasRef}
          width={CARD_WIDTH * 2}
          height={height * 2}
          className="h-full w-full"
        />
      </div>
    </div>
  );
}

export function FoilDeltasBench() {
  const [metaReady, setMetaReady] = useState(false);
  const [packArts, setPackArts] = useState<PackArts>({});
  const [samples, setSamples] = useState<Sample[]>([]);
  const [samplesError, setSamplesError] = useState<string | null>(null);
  const packIds = useMemo(() => declaredPackIds(), []);
  const [packId, setPackId] = useState(packIds[0] ?? "");
  const [materialName, setMaterialName] = useState<string | null>(null);
  const [faceIndex, setFaceIndex] = useState(0);
  const [dump, setDump] = useState<{ packId: string; dump: SceneDump } | null>(
    null,
  );
  const [faceAspect, setFaceAspect] = useState<{
    url: string;
    aspect: number;
  } | null>(null);
  const [cameraDistance, setCameraDistance] = useState(
    UNATTESTED_CAMERA_DISTANCE,
  );
  /** Vue choisie dans la liste ; `null` : celle que le pack déclare. */
  const [chosenView, setChosenView] = useState<number | null>(null);
  /** Matériaux du client pour la face affichée, et celui qui est choisi. */
  const [clientMaterials, setClientMaterials] = useState<{
    face: string;
    materials: ClientMaterial[];
  } | null>(null);
  /** −1 : la recette du pack ; sinon le rang du matériau du client. */
  const [clientIndex, setClientIndex] = useState(0);
  const [mobileOnly, setMobileOnly] = useState<{
    packId: string;
    materials: ScrollClientMaterial[];
  } | null>(null);
  const [report, setReport] = useState<UnityCardReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void hydrateFoilMetaFromAssets().finally(() => {
      if (!cancelled) setMetaReady(true);
    });
    fetch("/api/admin/foil-playroom-samples")
      .then(async (response) => {
        if (!response.ok) throw new Error(`exemples : ${response.status}`);
        return (await response.json()) as {
          packArts?: PackArts;
          samples?: Sample[];
        };
      })
      .then((body) => {
        if (cancelled) return;
        setPackArts(body.packArts ?? {});
        setSamples(body.samples ?? []);
      })
      .catch((err: unknown) => {
        if (!cancelled) setSamplesError(String(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const pack = useMemo(
    () => listEffectPacks().find((entry) => entry.id === packId) ?? null,
    [packId],
  );
  const recipe = clientSceneRecipe(packId);
  const materials = useMemo(() => {
    void metaReady;
    return pack?.listMaterials() ?? [];
  }, [pack, metaReady]);
  /** Matériaux de carte que le client contient et que le pack n'a pas. */
  const missing = useMemo(
    () => (mobileOnly?.packId === packId ? mobileOnly.materials : []),
    [mobileOnly, packId],
  );
  const missingSelected =
    missing.find((entry) => entry.name === materialName) ?? null;
  const selected = missingSelected
    ? missingSelected.name
    : materialName && materials.includes(materialName)
      ? materialName
      : (materials[0] ?? null);

  const wantsMobileClient = Boolean(recipe?.scrollShaders);
  useEffect(() => {
    if (!wantsMobileClient) return;
    let cancelled = false;
    fetch(
      `/api/admin/foil-deltas/scroll-client?pack=${encodeURIComponent(packId)}`,
    )
      .then(async (response) => {
        if (!response.ok) throw new Error(`client : ${response.status}`);
        return (await response.json()) as { materials: ScrollClientMaterial[] };
      })
      .then((next) => {
        if (!cancelled) setMobileOnly({ packId, materials: next.materials });
      })
      .catch((err: unknown) => {
        if (!cancelled) setSamplesError(String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [packId, wantsMobileClient]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/admin/foil-deltas/scene?pack=${encodeURIComponent(packId)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(`scène : ${response.status}`);
        return (await response.json()) as SceneDump;
      })
      .then((next) => {
        if (!cancelled) setDump({ packId, dump: next });
      })
      .catch((err: unknown) => {
        if (!cancelled) setSamplesError(String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [packId]);

  const faces = useMemo<Face[]>(() => {
    if (!pack || !selected) return [];
    if (missingSelected && recipe) {
      // Aucune carte du catalogue ne porte ce finish : des cartes empruntées
      // qui ont un masque, puis la vignette que le client range avec lui.
      const borrowed = samples
        .filter(
          (sample) =>
            sample.imageUrl &&
            sample.foilMaskUrl &&
            (!sample.effectPack || sample.effectPack === pack.id),
        )
        .slice(0, 2)
        .map((sample) => ({
          imageUrl: sample.imageUrl!,
          maskUrl: sample.foilMaskUrl ?? null,
          varnishMaskUrl: sample.varnishMaskUrl ?? null,
          secondVarnishMaskUrl: sample.secondVarnishMaskUrl ?? null,
          label: `${sample.name ?? "carte"} (empruntée)`,
        }));
      const example = scrollClientExampleFace(pack.id, recipe, missingSelected);
      return example ? [...borrowed, example] : borrowed;
    }
    const fromServer = packArts[pack.id]?.[selected];
    if (fromServer?.length) return fromServer;
    const one = pack.playroomArtForMaterial?.(selected);
    if (one) return [one];
    // Sans face de pack : les prints du catalogue qui portent ce finish.
    const parsed = pack.parseMaterialName?.(selected);
    const finish = parsed?.finish?.toLowerCase() ?? null;
    const varnish = parsed?.varnish?.toLowerCase() ?? null;
    if (!finish && !varnish) return [];
    // Même finish et même vernis que le matériau : une carte qui le porte.
    return samples
      .filter(
        (sample) =>
          sample.imageUrl &&
          (sample.variant?.toLowerCase() ?? null) === finish &&
          (sample.varnishType?.toLowerCase() ?? null) === varnish &&
          (!sample.effectPack || sample.effectPack === pack.id),
      )
      .slice(0, 4)
      .map((sample) => ({
        imageUrl: sample.imageUrl!,
        maskUrl: sample.foilMaskUrl ?? null,
        varnishMaskUrl: sample.varnishMaskUrl ?? null,
        secondVarnishMaskUrl: sample.secondVarnishMaskUrl ?? null,
        label: sample.name ?? null,
        varnishColor: sample.varnishColor ?? null,
        secondVarnishColor: sample.secondVarnishColor ?? null,
      }));
  }, [pack, selected, packArts, samples, missingSelected, recipe]);
  const face =
    faces[Math.min(faceIndex, Math.max(faces.length - 1, 0))] ?? null;

  const material = useMemo(() => {
    void metaReady;
    if (missingSelected && recipe) {
      return foilMaterialFromScrollClient(packId, recipe, missingSelected);
    }
    return pack && selected ? materialFor(pack, selected, face) : null;
  }, [pack, selected, face, metaReady, missingSelected, recipe, packId]);
  /** Le matériau tel que le client le lie, pour le rendu proposé seulement. */
  const faceForMaterials = face?.imageUrl ?? null;
  const wantsClientMaterials = Boolean(recipe?.cardMaterials);
  useEffect(() => {
    if (!faceForMaterials || !wantsClientMaterials) return;
    let cancelled = false;
    const query = new URLSearchParams({ pack: packId, face: faceForMaterials });
    fetch(`/api/admin/foil-deltas/materials?${query.toString()}`)
      .then(async (response) =>
        response.ok
          ? ((await response.json()) as { materials?: ClientMaterial[] })
          : { materials: [] },
      )
      .then((body) => {
        if (cancelled) return;
        setClientMaterials({
          face: faceForMaterials,
          materials: body.materials ?? [],
        });
        setClientIndex(0);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [packId, faceForMaterials, wantsClientMaterials]);

  const rankedMaterials = useMemo(
    () =>
      recipe && faceForMaterials && clientMaterials?.face === faceForMaterials
        ? rankedClientMaterials(
            recipe,
            clientMaterials.materials,
            faceForMaterials,
          )
        : [],
    [recipe, clientMaterials, faceForMaterials],
  );

  const proposedMaterial = useMemo(() => {
    if (!material || !recipe) return material;
    const fromClient = rankedMaterials[clientIndex];
    if (fromClient) {
      return foilMaterialFromClient(packId, recipe, fromClient) ?? material;
    }
    const bound = recipe.patchMaterial?.(material) ?? material;
    return dump && dump.packId === packId
      ? linearMaterial(recipe, dump.dump, bound)
      : bound;
  }, [material, recipe, dump, packId, rankedMaterials, clientIndex]);

  const onReport = useMemo(
    () => (next: UnityCardReport | null, nextError: string | null) => {
      setReport(next);
      setError(nextError);
    },
    [],
  );

  const faceUrl = face?.imageUrl ?? null;
  useEffect(() => {
    if (!faceUrl) return;
    let cancelled = false;
    fetchImageBitmap(faceUrl).then(
      (bitmap) => {
        if (!cancelled) {
          setFaceAspect({ url: faceUrl, aspect: bitmap.width / bitmap.height });
        }
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [faceUrl]);

  const contexts = useMemo(
    () => (dump?.packId === packId ? dump.dump.contexts : []),
    [dump, packId],
  );
  const contextIndex = chosenView ?? declaredViewIndex(recipe, contexts);
  const built = useMemo(() => {
    if (!recipe || !dump || dump.packId !== packId) return null;
    const measured = faceAspect?.url === faceUrl ? faceAspect.aspect : null;
    const aspect = dump.dump.aspect ?? measured;
    if (!aspect) return null;
    return sceneFromDump(
      recipe,
      dump.dump,
      aspect,
      cameraDistance,
      contexts[contextIndex] ?? null,
    );
  }, [
    recipe,
    dump,
    packId,
    faceAspect,
    faceUrl,
    cameraDistance,
    contexts,
    contextIndex,
  ]);
  const height = built ? Math.round(CARD_WIDTH / built.scene.aspect) : 420;
  const distance = cameraDistance;

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 p-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">
          Foil : rendu actuel et rendu proposé
        </h1>
        <p className="text-sm text-muted-foreground">
          Même carte, même fragment extrait. À gauche le moteur WebGL actuel, à
          droite le même fragment alimenté par la scène du client. Survolez une
          carte pour l&apos;incliner.
        </p>
      </header>

      <div className="flex flex-wrap gap-2">
        {packIds.map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setPackId(id);
              setMaterialName(null);
              setFaceIndex(0);
              setChosenView(null);
              setReport(null);
              setError(null);
            }}
            className={`rounded-md border px-3 py-1 text-sm ${
              id === packId ? "bg-foreground text-background" : ""
            }`}
          >
            {listEffectPacks().find((entry) => entry.id === id)?.label ?? id}
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[14rem_1fr]">
        <nav className="flex max-h-[42rem] flex-col gap-1 overflow-y-auto pr-2">
          {materials.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => {
                setMaterialName(name);
                setFaceIndex(0);
                setReport(null);
                setError(null);
              }}
              className={`truncate rounded px-2 py-1 text-left text-sm ${
                name === selected ? "bg-muted font-medium" : ""
              }`}
              title={name}
            >
              {name}
            </button>
          ))}
          {missing.length > 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">
              Dans le client, absents du pack
            </p>
          ) : null}
          {missing.map((entry) => (
            <button
              key={entry.name}
              type="button"
              onClick={() => {
                setMaterialName(entry.name);
                setFaceIndex(0);
                setReport(null);
                setError(null);
              }}
              className={`truncate rounded px-2 py-1 text-left text-sm ${
                entry.name === selected ? "bg-muted font-medium" : ""
              }`}
              title={`${entry.name} · ${entry.graph}`}
            >
              {entry.name}
            </button>
          ))}
          {materials.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucun matériau extrait pour ce pack.
            </p>
          ) : null}
        </nav>

        <section className="flex flex-col gap-4">
          {samplesError ? (
            <p className="text-sm text-destructive">{samplesError}</p>
          ) : null}
          {faces.length > 1 ? (
            <div className="flex flex-wrap gap-2 text-sm">
              {faces.map((entry, index) => (
                <button
                  key={`${entry.imageUrl}-${index}`}
                  type="button"
                  onClick={() => setFaceIndex(index)}
                  className={`rounded border px-2 py-0.5 ${
                    index === faceIndex ? "bg-muted" : ""
                  }`}
                >
                  {entry.label ?? `Face ${index + 1}`}
                </button>
              ))}
            </div>
          ) : null}

          {pack && selected && face && material && recipe && built ? (
            <div className="flex flex-wrap gap-10">
              <figure className="flex flex-col gap-2">
                <div style={{ width: CARD_WIDTH, height }}>
                  {missingSelected ? (
                    <p className="p-4 text-sm text-muted-foreground">
                      Le moteur actuel n&apos;a pas ce matériau : son shader
                      n&apos;est pas extrait.
                    </p>
                  ) : (
                    <FoilCardImage
                      key={`${packId}-${selected}-${face.imageUrl}`}
                      effectPack={packId}
                      imageUrl={face.imageUrl}
                      alt={selected}
                      materialName={selected}
                      liveFoilMask={face.foilMask ?? null}
                      maskUrl={face.maskUrl ?? null}
                      useMaskFallback={!face.maskUrl}
                      varnishMaskUrl={face.varnishMaskUrl ?? null}
                      secondVarnishMaskUrl={face.secondVarnishMaskUrl ?? null}
                      varnishType={
                        pack.parseMaterialName?.(selected).varnish ?? null
                      }
                      varnishColor={face.varnishColor ?? null}
                      secondVarnishColor={face.secondVarnishColor ?? null}
                      backend="webgl"
                      trackPointer
                      className="rounded-lg shadow-lg"
                    />
                  )}
                </div>
                <figcaption className="text-sm font-medium">Actuel</figcaption>
              </figure>
              <figure className="flex flex-col gap-2">
                <ProposedCard
                  key={`${packId}-${selected}-${face.imageUrl}`}
                  pack={pack}
                  material={proposedMaterial ?? material}
                  face={face}
                  recipe={recipe}
                  scene={built.scene}
                  fromMobileClient={Boolean(missingSelected)}
                  onReport={onReport}
                />
                <figcaption className="text-sm font-medium">Proposé</figcaption>
              </figure>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {metaReady
                ? "Pas de face d'exemple pour ce matériau."
                : "Chargement des métadonnées foil…"}
            </p>
          )}

          {rankedMaterials.length > 0 ? (
            <label className="flex max-w-2xl flex-col gap-1 text-sm">
              <span>
                Matériau du rendu proposé ({rankedMaterials.length} livrés par
                le client pour cette carte)
              </span>
              <select
                className="rounded border bg-background px-2 py-1"
                value={clientIndex}
                onChange={(event) => setClientIndex(Number(event.target.value))}
              >
                {rankedMaterials.map((entry, index) => (
                  <option key={`${entry.name}-${index}`} value={index}>
                    {entry.name} · {entry.keywords.join(", ")} ·{" "}
                    {Object.values(entry.textures).filter(Boolean).length}{" "}
                    textures liées
                  </option>
                ))}
                <option value={-1}>Recette du pack (écrite à la main)</option>
              </select>
            </label>
          ) : null}

          {contexts.length > 0 ? (
            <label className="flex max-w-2xl flex-col gap-1 text-sm">
              <span>
                Vue du client ({contexts.length} lues dans ses scènes, de la
                carte la plus grande à l&apos;écran à la plus petite)
              </span>
              <select
                className="rounded border bg-background px-2 py-1"
                value={contextIndex}
                onChange={(event) => setChosenView(Number(event.target.value))}
              >
                {contexts.map((context, index) => (
                  <option
                    key={`${context.file}-${context.canvas}-${context.rect}-${index}`}
                    value={index}
                  >
                    {context.canvas} / {context.rect} ·{" "}
                    {(context.view.screenFraction * 100).toFixed(0)} % de
                    l&apos;écran · caméra à {context.view.distance.toFixed(2)}{" "}
                    hauteur(s), champ {context.fovDeg}°
                  </option>
                ))}
              </select>
            </label>
          ) : recipe && !dump?.dump.extracted?.camera.distance.value ? (
            <label className="flex max-w-md flex-col gap-1 text-sm">
              <span>
                Distance de la caméra : {distance.toFixed(1)} hauteurs de carte
                (non attestée, réglage de scène commun à tous les finishes)
              </span>
              <input
                type="range"
                min={1}
                max={12}
                step={0.5}
                value={distance}
                onChange={(event) =>
                  setCameraDistance(Number(event.target.value))
                }
              />
            </label>
          ) : null}

          {face ? (
            <p className="text-sm text-muted-foreground">
              Face : {face.label ?? face.imageUrl}. Masque de foil :{" "}
              {face.maskUrl ? "celui de la carte" : "absent (repli du moteur)"}.
              Plaque de gravure : {face.varnishMaskUrl ? "présente" : "absente"}
              .
            </p>
          ) : null}

          {error ? (
            <p className="text-sm text-destructive">Rendu proposé : {error}</p>
          ) : null}
          {report ? (
            <dl className="grid max-w-2xl grid-cols-[14rem_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted-foreground">Fragment</dt>
              <dd>{material?.fragment}</dd>
              <dt className="text-muted-foreground">Varyings</dt>
              <dd>
                {report.packing === "rows"
                  ? "lignes (T, B, N, position)"
                  : "vecteurs (tangente, normale, bitangente)"}
              </dd>
              <dt className="text-muted-foreground">Textures de carte</dt>
              <dd>
                {report.squareTextures
                  ? "reposées dans leur carré d'origine"
                  : "plein cadre"}
              </dd>
              <dt className="text-muted-foreground">Textures</dt>
              <dd>
                {report.textureUnits} liées sur {report.maxTextureUnits} unités
                {report.inlined.length > 0
                  ? ` ; non liées, rendues par leur constante : ${report.inlined.join(", ")}`
                  : ""}
              </dd>
              <dt className="text-muted-foreground">Fournis par la scène</dt>
              <dd>{report.fromScene.join(", ") || "aucun"}</dd>
              <dt className="text-muted-foreground">Restés sans valeur</dt>
              <dd>{report.unset.join(", ") || "aucun"}</dd>
            </dl>
          ) : null}

          {built && built.facts.length > 0 ? (
            <table className="max-w-3xl text-left text-sm">
              <thead>
                <tr className="text-muted-foreground">
                  <th className="py-1 pr-4 font-normal">Scène</th>
                  <th className="py-1 pr-4 font-normal">Valeur</th>
                  <th className="py-1 font-normal">Preuve</th>
                </tr>
              </thead>
              <tbody>
                {built.facts.map((fact) => (
                  <tr key={fact.label} className="border-t align-top">
                    <td className="py-1 pr-4">{fact.label}</td>
                    <td className="py-1 pr-4">{fact.value}</td>
                    <td className="py-1">{fact.proof ?? "non attesté"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </section>
      </div>
    </main>
  );
}
