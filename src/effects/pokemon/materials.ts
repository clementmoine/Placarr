import { parseFoilScene } from "@/core/render/foil/scene";
import { parseShaderDefaults } from "@/core/render/foil/shaderDefaults";
import type {
  FoilMaterial,
  FoilTextureBinding,
} from "@/core/render/foil/types";
import { foilTextureFile } from "@/effects/foilTextureFile";
import { lazyLiveList } from "@/effects/lazyLiveList";
import {
  loadFoilScene,
  loadMaterialSheets,
  loadShaderProps,
  loadSharedMotifs,
  loadTextureFlags,
} from "@/lib/foilMetaLoad";

import {
  foilManifestToShader,
  listPokemonEffectFoilNames,
  listPokemonFoilNames,
  type PokemonPaperFoilName,
} from "./foilNames";
import { houseFoil, listHouseFoilNames } from "./houseFoils";
import { laminateForFoilMask } from "./laminates";

/**
 * Lorcana-style roles for TCG Live HoloFoil fragments.
 * Art = TCGdex / Live `_c`; foil mask = per-card `_w`.
 * Shared motifs = Unity `MAT_Cards3D_*` defaults from `shadersbundle`
 * (property → Texture2D under `textures/`).
 */
const BASE_TEXTURES: FoilMaterial["textures"] = {
  // Per-card plates ship `m_ColorSpace = sRGB` in the card bundles — Live's
  // Linear pipeline linearises them on sample. Gamma byte×17.5 on spectrum
  // clamps ~96% of SunLava to neon; Linear decode softens chroma toward the app.
  _CardColorDiffuse: { role: "art", srgb: true },
  _CardWhitePlateMask: { role: "foilMask", srgb: true },
  // Live per-card plates ride the generic per-print mask roles. Une plaque que
  // la carte n'a pas prend le défaut du shader (`shaderDefaults`).
  _CardEtch: { role: "varnishMask", srgb: true },
  _CardColdFoilMask: { role: "secondVarnishMask", srgb: true },
};

/** Dossier du pack sous `data/` : là où l'extraction écrit `scene.json`. */
const PACK_DATA_ID = "pokemon";

/**
 * `MAT_Cards3D_*` recorded uniforms — `data/pokemon/foil/materialSheets.json`.
 */
function materialSheets(): Record<
  string,
  | {
      floats?: Record<string, number>;
      colors?: Record<string, number[]>;
    }
  | undefined
> {
  return loadMaterialSheets() as Record<
    string,
    | {
        floats?: Record<string, number>;
        colors?: Record<string, number[]>;
      }
    | undefined
  >;
}

/** Shared motif under `/assets/pokemon/textures/`, réglée comme dans le client. */
function shared(stem: string): FoilTextureBinding {
  const flags = loadTextureFlags() as Record<
    string,
    (Partial<FoilTextureBinding> & { source?: string }) | undefined
  >;
  const { source: _source, ...settings } = flags[stem] ?? {};
  return {
    file: foilTextureFile(stem),
    // Unknown stems default to colour — the overwhelming default in the bundle.
    srgb: true,
    ...settings,
  };
}

/**
 * Le laminé comme le client le pose : un manifeste qui nomme une plaque la lie
 * et allume `_UseCCFoil` ; sans plaque, le matériau reste tel quel.
 */
export function applyLaminate(
  material: FoilMaterial,
  plate: string | null | undefined,
): FoilMaterial {
  if (!plate) return material;
  return {
    ...material,
    floats: { ...material.floats, _UseCCFoil: 1 },
    textures: { ...material.textures, _CCPatternTex: shared(plate) },
  };
}

function sheetColorsFrom(
  sheet:
    | {
        floats?: Record<string, number>;
        colors?: Record<string, number[]>;
      }
    | undefined,
): FoilMaterial["colors"] {
  return Object.fromEntries(
    Object.entries(sheet?.colors ?? {}).map(([slot, rgba]) => [
      slot,
      [rgba[0] ?? 0, rgba[1] ?? 0, rgba[2] ?? 0, rgba[3] ?? 0] as [
        number,
        number,
        number,
        number,
      ],
    ]),
  );
}

function motifsForLeaf(
  sheetName: string,
  fragStem: string,
): Record<string, string> {
  const generated = loadSharedMotifs();
  return {
    ...(generated[sheetName] ?? generated[fragStem] ?? {}),
  };
}

function materialForSheet(
  sheetName: string,
  fragStem: PokemonPaperFoilName,
): FoilMaterial {
  const textures: FoilMaterial["textures"] = { ...BASE_TEXTURES };
  const sharedSlots = motifsForLeaf(sheetName, fragStem);
  for (const [slot, stem] of Object.entries(sharedSlots)) {
    textures[slot] = shared(stem);
  }
  const sheet = materialSheets()[sheetName] ?? materialSheets()[fragStem];
  const isNonFoil = fragStem === "NonFoil";
  if (isNonFoil) {
    // Standard leaf samples art only — keep mask roles off so the playroom
    // does not pull a foiled print's finish/mask onto a plain face.
    delete textures._CardWhitePlateMask;
    delete textures._CardEtch;
    delete textures._CardColdFoilMask;
  }
  const folder = `TPCi/Cards3D/${isNonFoil ? "Standard" : "HoloFoil"}`;
  return {
    graph: `${folder}/${sheetName}`,
    keywords: [],
    fragment: `${fragStem}.frag`,
    // Linear pipeline: sRGB plates decode on sample, OETF on output.
    // (Gamma byte×17.5 clamped → neon burn on SunLava; Linear softens chroma.)
    linearOutput: true,
    // NonFoil = plain print. CSS already resolves to null shaders; WebGL would
    // only re-blit art through Standard lighting (SDL=1 noop) and fake a gap.
    ...(isNonFoil ? { webgl: false as const } : {}),
    textures,
    floats: { ...sheet?.floats },
    // Scène du client (ADR-053) : UV du mesh `Card` (il n'occupe qu'une partie
    // de sa texture carrée, `*_ST` reste l'identité de la fiche), pose de la
    // carte au repos, bloc de propriétés par-dessus la fiche, temps du foil.
    scene: parseFoilScene(loadFoilScene(PACK_DATA_ID)),
    shaderDefaults: parseShaderDefaults(
      loadShaderProps(PACK_DATA_ID),
      `${folder}/${fragStem}`,
    ),
    colors: { ...sheetColorsFrom(sheet) },
  };
}

/** Playroom / admin picker — foiled leaves (no NonFoil), then house foils. */
export function listPokemonMaterialNames(): string[] {
  const client = listPokemonEffectFoilNames();
  const house = listHouseFoilNames().filter((name) =>
    client.includes(houseFoil(name)!.base),
  );
  return [...client, ...house];
}

/**
 * Live view of material names (lazy). Prefer {@link listPokemonMaterialNames}.
 */
export const POKEMON_MATERIAL_NAMES: readonly string[] = lazyLiveList(
  listPokemonMaterialNames,
);

/** Shared motif stems declared for a foil leaf (tests / audits). */
export function sharedMotifStems(
  name: string,
): Readonly<Record<string, string>> {
  return motifsForLeaf(name, name);
}

/** Drop cached materials after foil meta hydrate (browser). */
export function resetPaperMaterialCache(): void {
  BASE_MATERIALS.clear();
  MASKED_MATERIALS.clear();
}

export type PaperMaterialOptions = {
  /** Plaque du laminé de la carte (`laminateForPrint`). */
  laminate?: string | null;
  /** État de laminé Live (CastAndCure, ReverseLaminate*, …), sans carte connue. */
  foilMask?: string | null;
};

/** Stable overrides — new object identity each call remounts WebGL (blink). */
const MASKED_MATERIALS = new Map<string, FoilMaterial>();
const BASE_MATERIALS = new Map<string, FoilMaterial>();

function baseMaterialFor(name: string): FoilMaterial | null {
  const cached = BASE_MATERIALS.get(name);
  if (cached) return cached;

  const house = houseFoil(name);
  if (house) {
    const base = baseMaterialFor(house.base);
    if (!base) return null;
    const m = { ...base, textures: { ...base.textures, ...house.textures } };
    if (house.mask) {
      const plate = m.textures._CardWhitePlateMask;
      m.textures._CardWhitePlateMask = { ...plate, ...house.mask };
    }
    BASE_MATERIALS.set(name, m);
    return m;
  }

  const names = listPokemonFoilNames();
  if (names.includes(name)) {
    const m = materialForSheet(name, name);
    BASE_MATERIALS.set(name, m);
    return m;
  }

  const mapped = foilManifestToShader(name);
  if (mapped && names.includes(mapped)) {
    const m = materialForSheet(mapped, mapped);
    BASE_MATERIALS.set(mapped, m);
    return m;
  }
  return null;
}

export function paperMaterial(
  name: string,
  opts?: PaperMaterialOptions,
): FoilMaterial | null {
  const direct = baseMaterialFor(name);
  const mapped = direct ? null : foilManifestToShader(name);
  const base = direct ?? (mapped ? baseMaterialFor(mapped) : null);
  if (!base) return null;
  const leaf = direct ? name : (mapped ?? name);
  const mask = (opts?.foilMask ?? "").trim();
  const plate =
    opts?.laminate ??
    (mask && mask !== "None"
      ? laminateForFoilMask(base.fragment.replace(/\.frag$/, ""), mask)
      : null);
  if (!plate) return base;

  const cacheKey = `${leaf}::${plate}`;
  const cached = MASKED_MATERIALS.get(cacheKey);
  if (cached) return cached;
  const next = applyLaminate(base, plate);
  MASKED_MATERIALS.set(cacheKey, next);
  return next;
}

/**
 * The finish a dumped material stands for.
 *
 * The **Live leaf**, not the catalogue bucket. Returning a flat `"holo"` for
 * every material meant anything resolving a look from it — the playroom's CSS
 * half above all — asked for the same finish 27 times and drew one look for the
 * whole pack, whatever the material under test. Lorcana's equivalent has always
 * returned the real finish (`CardFoilLava` → `Lava`); this now matches.
 *
 * `resolveCssRecipe` reads leaves first and falls back to the catalogue bucket,
 * so a leaf it has no recipe for still lands on the everyday holo.
 */
export function parsePaperMaterialName(name: string): {
  finish: string | null;
  varnish: string | null;
} {
  const shader = baseMaterialFor(name) ? name : foilManifestToShader(name);
  if (!shader) return { finish: null, varnish: null };
  // Keep "NonFoil" as the finish id so CSS resolves to plain (null shaders)
  // and the playroom does not fall through to another print's foiled finish.
  return { finish: shader, varnish: null };
}
