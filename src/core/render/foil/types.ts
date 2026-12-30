import type { FoilScene } from "./scene";
import type { FoilShaderDefaults } from "./shaderDefaults";

export type FoilBackend = "webgl" | "css";
export type FoilBackendPreference = "auto" | "webgl" | "css";

export type FoilTextureRole =
  | "art"
  | "foilMask"
  /** Client `_HoloMask` coverage (may differ from stamped `_FoilMask`). */
  | "holoMask"
  | "varnishMask"
  | "secondVarnishMask"
  | "normals"
  /** Illustration under the shine. Missing → transparent, the face shows through. */
  | "front"
  /** Client `_MiddleTex` (character / FX over frame). Missing → transparent. */
  | "middle"
  /** Chrome around the illustration. Missing → transparent. */
  | "frame"
  /** Part of the chrome painted above the middle plate. Missing → transparent. */
  | "frameTop"
  /** Text and UI painted above the shine. Missing → transparent. */
  | "ink";

export type FoilWrap = "repeat" | "clamp" | "mirror" | "mirrorOnce";
export type FoilFilter = "point" | "bilinear" | "trilinear";

export type FoilAstcBinding = {
  file: string;
  width: number;
  height: number;
  /** GL compressed format constant name, e.g. "COMPRESSED_RGBA_ASTC_4x4_KHR" */
  format: string;
  /** Niveaux de mip rangés dans le fichier, du plus grand au plus petit (1 par défaut). */
  levels?: number;
};

/** Desktop Unity DXT1/DXT5 dump for `compressedTexImage2D` (S3TC). */
export type FoilS3tcBinding = {
  file: string;
  width: number;
  height: number;
  /**
   * GL compressed format constant name, e.g.
   * `COMPRESSED_SRGB_ALPHA_S3TC_DXT5_EXT` or `COMPRESSED_RGBA_S3TC_DXT5_EXT`.
   */
  format: string;
  /** Niveaux de mip rangés dans le fichier, du plus grand au plus petit (1 par défaut). */
  levels?: number;
};

export type FoilTextureBinding = {
  file?: string;
  role?: FoilTextureRole;
  wrap?: FoilWrap;
  /** Axe vertical, seulement quand il diffère de `wrap`. */
  wrapV?: FoilWrap;
  filter?: FoilFilter;
  mipmaps?: boolean;
  aniso?: number;
  astc?: FoilAstcBinding;
  /** Mac/desktop DXT dump — preferred over raster when S3TC is available. */
  s3tc?: FoilS3tcBinding;
  /** Unity property name from the dump (Pocket / SPIR-V remaps). */
  unity?: string;
  /**
   * Unity `m_ColorSpace = sRGB`: sample through hardware sRGB→linear decode
   * (`SRGB8_ALPHA8`), the way the app's Linear pipeline reads it. Data maps
   * (normals / direction / noise) stay raw.
   */
  srgb?: boolean;
  /**
   * Masque de foil d'une finition sans plaque officielle : part de lumière que
   * le foil prend à la carte, au plus. Les plaques du client portent la leur.
   */
  dose?: number;
  /** Avec `dose` : l'encre noire de la face reste opaque, sans foil. */
  opaqueInk?: boolean;
  /**
   * WebGL2 `TEXTURE_2D_ARRAY` layers (several client layers in one unit). When set,
   * the renderer uploads each entry as one array slice; `file` / `role` on
   * the parent binding are ignored.
   */
  arrayLayers?: readonly FoilTextureBinding[];
};

/**
 * Declared Unity shader properties (order matters for SPIR-V UBO rebound).
 * Pocket dumps lose OpNames; this list restores authored floats/vectors.
 */
export type FoilUnityProps = {
  scalars: readonly { name: string; range: boolean }[];
  vectors: readonly string[];
};

export type FoilMaterial = {
  graph: string;
  keywords: string[];
  fragment: string;
  fragmentTime?: string;
  /** Pocket: companion vertex stage (Vulkan → GLSL). */
  vertex?: string;
  /**
   * The source app renders in Unity's Linear colour space: its fragments emit
   * linear values and rely on an sRGB framebuffer for encoding. WebGL2's
   * default framebuffer is raw, so the renderer appends the encode to `main`.
   * Pair with `srgb` texture bindings — linear math on sRGB samples is what
   * made the render dark and oversaturated.
   */
  linearOutput?: boolean;
  /**
   * When `false`, stay on the CSS plain-art path even if the preference is
   * `webgl` / `auto`. Live Standard/NonFoil has no foil layers — running its
   * dump frag next to CSS invented a fake Unity↔web gap in the playroom.
   * Omit or `true` = WebGL-eligible.
   */
  webgl?: boolean;
  textures: Record<string, FoilTextureBinding>;
  floats: Record<string, number>;
  colors: Record<string, number[]>;
  /**
   * Scène du client (ADR-053), lue par le pack dans son `scene.json`. Absente :
   * le renderer garde son comportement neutre (UV du mesh `0..1`, fiche du
   * matériau telle quelle, globaux du client à 0).
   */
  scene?: FoilScene | null;
  /**
   * Défauts des propriétés du shader (ADR-053), lus par le pack dans son
   * `shaderProps.json` : ce que vaut une propriété que ni le bloc, ni la fiche
   * ne donnent, textures comprises. Absents : 0, et une texture transparente.
   */
  shaderDefaults?: FoilShaderDefaults | null;
  /** Pocket: property list for UBO rebound. */
  unityProps?: FoilUnityProps;
  /**
   * Pocket: DesignSettings draw stack (base + hologram / kira / …).
   * When set, the WebGL path runs {@link planPocketPasses}.
   */
  pocketStack?: FoilMaterial[];
  /** Pocket: design stencil mask filename under textures/. */
  stencilMaskFile?: string | null;
  /** Pocket: stencil cut-off (Unity `_AlphaThreshold`). */
  stencilThreshold?: number;
};

/**
 * Style servi par la feuille d'une source : la carte n'en porte que la classe et
 * les attributs, le navigateur fait la cascade. Rien n'en est recopié.
 */
export type FoilSheetStyle = {
  /** Adresse de la feuille. */
  href: string;
  /** Classe qui isole la feuille du reste de la page. */
  scope: string;
  /** Couches brillantes, du fond vers le dessus. */
  layers: readonly string[];
  /** Attributs que lisent ses sélecteurs. */
  attributes: Readonly<Record<string, string>>;
  /** Comment la feuille lit ses masques. */
  maskMode: "alpha" | "luminance";
  /**
   * Gravure attendue : traits clairs sur noir, celle du client telle quelle, ou
   * aucune. Un tirage partage sa gravure entre ses finitions : `none` l'écarte de
   * celles qui ne la portent pas.
   */
  engraving: "lightOnDark" | "asIs" | "none";
  /** La brillance entoure l'illustration (reverse) au lieu de la couvrir. */
  aroundArt?: boolean;
  /** La source n'a pas cette carte : c'est le style le plus proche. */
  nearest?: boolean;
  /**
   * Images officielles de l'effet, là où la feuille n'a qu'un style générique.
   * Dessinées à la place de {@link FOIL_ACCENT_LAYER} dans `layers`.
   */
  accent?: FoilAccent;
};

/** Emplacement de l'accent parmi les couches d'une feuille. */
export const FOIL_ACCENT_LAYER = "foil-accent";

export type FoilAccentLook = {
  /** Mode de fusion CSS sur la carte. */
  blend: string;
  /** De 0 à 1. */
  opacity: number;
  /** Largeur de l'arc-en-ciel, en pour cent de la carte (hors rayons). */
  spread: number;
  /** Course des couleurs quand la carte penche. */
  travel: number;
};

export type FoilAccent = {
  /** Arc-en-ciel de l'effet, qui défile avec la lumière. */
  spectrum: string;
  /** Motif qui le découpe ; sans lui, il couvre toute la zone brillante. */
  motif?: { url: string; size: string };
  /** Rayons : l'arc-en-ciel répété en bandes penchées. */
  beams?: { angle: string; width: string };
  /** Réglages mesurés face au rendu du client. */
  look: FoilAccentLook;
};

export type FoilCssRecipe = {
  finishShaderId: string | null;
  varnishShaderId: string | null;
  /** Kayou HR sprite sheet — one panel visible at a time. */
  lenticularGrid?: { cols: number; rows: number } | null;
  /** Attested per-panel crop profile — skips auto detection in the browser. */
  lenticularCropProfile?: string | null;
  /** Wide TCG frame when each lenticular panel is landscape (hr-2x1…). */
  landscapeFace?: boolean;
};

/** Origine d'un foil : un nom, et sa page (`null` = rien à ouvrir). */
export type FoilSource = { name: string; url: string | null };

export type EffectPackModule = {
  id: string;
  /** Human label for admin UI (tabs, pickers). Falls back to `id`. */
  label?: string;
  /** Short subtitle under the label when space allows. */
  blurb?: string;
  /** Base URL for pack assets, e.g. `/assets/lorcana` */
  assetBase: string;
  /**
   * Default card back for the whole game (dump APK/CDN). Required contract —
   * packs without a known back still declare the URL the dump must fill.
   */
  cardBackUrl: string;
  /**
   * Optional set- (or dump-) scoped back. Return null to fall through to
   * {@link cardBackUrl}. Print-specific alt faces belong on the provider
   * candidate (`PrintCandidate.cardBackUrl`), not here.
   */
  resolveCardBack?(ctx: {
    setCode?: string | null;
    printKey?: string | null;
  }): string | null;
  /** When catalogue prints have no foil mask (Pocket). */
  fallbackFoilMaskUrl?: string | null;
  /**
   * Per-card layers that sit with the face (illustration, chrome, text).
   * A pack returns null when this image has none. Missing files stay
   * transparent so the face underneath remains the card.
   */
  layerSurfaces?(imageUrl: string): {
    frontUrl?: string | null;
    frameUrl?: string | null;
    inkUrl?: string | null;
    /** Client `_MiddleTex` plate when the print uses `_ShowMiddleTex`. */
    middleUrl?: string | null;
    /** FrameTex array z=2 (footer over Middle). */
    frameTopUrl?: string | null;
    /**
     * Cost disc plate — WebGL composites onto `inkUrl` (above Middle).
     */
    costRingUrl?: string | null;
    /**
     * CostNumber gem — WebGL composites onto `inkUrl` (after Chara / Middle).
     */
    badgeUrl?: string | null;
    /** Optional denser plate for `_HoloMask` when foil stamp is sparse. */
    holoMaskUrl?: string | null;
    /**
     * Absolute `/assets/…/layer.picture.dxt5` (+ dims/format). Preferred for
     * Front when the GPU exposes S3TC; raster `frontUrl` remains the fallback.
     */
    frontS3tc?: FoilS3tcBinding | null;
  } | null;
  /**
   * When true for a mask URL, keep CSS and refuse WebGL. Unity MotifMask often
   * expects a structured facsimile (Lorcana Glitter), not a solid plate or an
   * art greyscale stand-in.
   */
  isCssOnlyFoilMask?(maskUrl: string): boolean;
  resolveMaterial(
    finish: string,
    varnish: string | null | undefined,
  ): FoilMaterial | null;
  /**
   * Material with USESECONDTOPLAYER sibling when second varnish mask is present.
   */
  resolveMaterialForPrint(
    finish: string,
    varnish: string | null | undefined,
    options?: {
      secondVarnishMaskUrl?: string | null;
      /** Provider-neutral print anchor — packs may map it to a dumped recipe. */
      printKey?: string | null;
      /** Catalogue title — Live name join when set+num misses. */
      title?: string | null;
      /**
       * Live foil mask enum (CastAndCure, ReverseLaminate*, …) when the
       * caller already resolved it — packs may toggle CC layers from it.
       */
      foilMask?: string | null;
    },
  ): FoilMaterial | null;
  /**
   * Optional: map catalogue signals to a dumped design / material name.
   */
  resolveEffectName?(signals: {
    finish?: string | null;
    rarity?: string | null;
    category?: string | null;
  }): string | null;
  resolveCss(
    finish: string,
    varnish: string | null | undefined,
    /**
     * Live `foil_mask` / print join — packs may swap CSS looks the same way
     * WebGL toggles CC / laminate plates.
     */
    opts?: {
      foilMask?: string | null;
      printKey?: string | null;
      title?: string | null;
    },
  ): FoilCssRecipe;
  /**
   * Qui a fait ce rendu. À lire par `foilSourceOf`, qui répond déjà pour les
   * rendus CSS maison.
   */
  foilSource(
    name: string,
    rendering: { backend: "css" | "webgl"; sheet: FoilSheetStyle | null },
  ): FoilSource;
  /** Autres noms du même foil, chacun avec la page qui l'emploie. */
  foilAliases?(name: string): readonly FoilSource[];
  /** All dumped material names (playroom). */
  listMaterials(): string[];
  material(name: string): FoilMaterial | null;
  /**
   * Named dumped material, with USESECONDTOPLAYER sibling when needed.
   * Playroom uses this so each tile runs the exact material, not a finish→name guess.
   */
  materialForPrint?(
    name: string,
    options?: {
      secondVarnishMaskUrl?: string | null;
      /** Live foil mask enum — toggles Cast-and-Cure / laminate CC plates. */
      foilMask?: string | null;
      /**
       * When `foilMask` is omitted (product UI), packs may join printKey →
       * Live `foil_mask` the same way {@link resolveMaterialForPrint} does.
       */
      printKey?: string | null;
      title?: string | null;
      finish?: string | null;
    },
  ): FoilMaterial | null;
  /** Parse a dumped material name into catalogue finish / varnish (playroom). */
  parseMaterialName?(name: string): {
    finish: string | null;
    varnish: string | null;
  };
  /** Pocket playroom: per-design art URL when TCGdex seeds are shared. */
  playroomArtForMaterial?(name: string): {
    imageUrl: string;
    maskUrl?: string | null;
    /** Per-card plates riding the generic mask surfaces (e.g. Live etch). */
    varnishMaskUrl?: string | null;
    secondVarnishMaskUrl?: string | null;
    /** Live `foil_mask` for the dumped seed (CastAndCure, …). */
    foilMask?: string | null;
    /** Live bundle stem when pack art comes from the CDN dump. */
    bundleId?: string | null;
    /** What to caption the bench tile with — the card the art came from. */
    label?: string | null;
    /** Quarters of a turn when the seed sits on its side (BREAK → 1). */
    faceQuarterTurns?: 0 | 1 | 2 | 3;
    cardGlow?: string | null;
    sheet?: FoilSheetStyle | null;
  } | null;
  /**
   * Several Live faces for one material (seed + other sets). Focus/compare
   * stacks these so a look is checked generically, not on one print only.
   */
  playroomArtsForMaterial?(
    name: string,
    limit?: number,
  ): Array<{
    imageUrl: string;
    maskUrl?: string | null;
    varnishMaskUrl?: string | null;
    secondVarnishMaskUrl?: string | null;
    foilMask?: string | null;
    bundleId?: string | null;
    label?: string | null;
    faceQuarterTurns?: 0 | 1 | 2 | 3;
    cardGlow?: string | null;
    sheet?: FoilSheetStyle | null;
  }>;
};
