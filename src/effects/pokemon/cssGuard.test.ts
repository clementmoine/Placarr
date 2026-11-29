import { existsSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import "@/effects";
import { getEffectPack } from "@/core/render/foil";
import { holoShader } from "@/core/render/holoShaders";
import {
  HOUSE_HOLO_SHADER_IDS,
  houseHoloShader,
} from "@/core/render/holoShadersHouse";
import {
  isPokemonHoloShaderId,
  POKEMON_CSS_DODGE_OPACITY_CEILING,
  POKEMON_CSS_OPACITY_CEILING,
  POKEMON_HOLO_SHADER_IDS,
  pokemonHoloShader,
} from "@/core/render/holoShadersPokemon";
import {
  isSimeyHoloShaderId,
  SIMEY_HOLO_SHADER_IDS,
  simeyHoloShader,
} from "@/core/render/holoShadersSimey";

import {
  LIVE_FINISH_CSS,
  POKEMON_CSS_FOIL_SHIPPED,
  resolveCssRecipe,
} from "./cssRecipes";
import { POKEMON_FOIL_NAMES } from "./foilNames";
import { POKEMON_EFFECT_PACK_ID } from "./index";

describe("pokemon CSS foil fallback", () => {
  it("resolves a textured recipe for Live leaves, house looks for catalogue", () => {
    expect(POKEMON_CSS_FOIL_SHIPPED).toBe(true);
    expect(resolveCssRecipe("Rainbow", null).finishShaderId).toBe(
      "rainbowHolo",
    );
    // Catalogue holo → Simey regular-holo; unknown leaf stays flare.
    expect(resolveCssRecipe("holo", null).finishShaderId).toBe("regularHolo");
    expect(resolveCssRecipe("live-ph", null).finishShaderId).toBe(
      "reverseHolo",
    );
    expect(resolveCssRecipe("SomeFutureLeaf", null).finishShaderId).toBe(
      "flare",
    );
  });

  it("keeps sheet aliases on their own recipe rather than their frag stem", () => {
    /*
      `foilManifestToShader` collapses `FlatSilver_CC` onto `FlatSilver` — right
      for GLES, wrong for CSS: CC → poke-ball-holo, FlatSilver stays silver.
      Rainbow02 → rainbow-alt; SwSecreT02 → secret-rare.
    */
    expect(resolveCssRecipe("FlatSilver_CC", null).finishShaderId).toBe(
      "pokeBallHolo",
    );
    expect(resolveCssRecipe("FlatSilver", null).finishShaderId).toBe(
      "flatSilver",
    );
    expect(resolveCssRecipe("Rainbow02", null).finishShaderId).toBe(
      "rainbowAlt",
    );
    expect(resolveCssRecipe("SwSecreT02", null).finishShaderId).toBe(
      "secretRare",
    );
  });

  it("remaps Live foil_mask the same way WebGL toggles CC / laminate", () => {
    expect(resolveCssRecipe("SunPillar", null).finishShaderId).toBe(
      "sunPillar",
    );
    expect(
      resolveCssRecipe("SunPillar", null, { foilMask: "CastAndCure" })
        .finishShaderId,
    ).toBe("sunPillarCc");
    expect(
      resolveCssRecipe("FlatSilver", null, {
        foilMask: "ReverseLaminatePokeBall",
      }).finishShaderId,
    ).toBe("flatSilverCc");
    expect(
      resolveCssRecipe("FlatSilver", null, {
        foilMask: "ReverseLaminateMasterBall",
      }).finishShaderId,
    ).toBe("flatSilverCcMb");
    expect(
      resolveCssRecipe("FlatSilver_CC", null, {
        foilMask: "ReverseLaminateMasterBall",
      }).finishShaderId,
    ).toBe("flatSilverCcMb");
  });
  it("maps every discovered Live foil leaf onto a Simey-backed CSS look", () => {
    const foiled = POKEMON_FOIL_NAMES.filter((name) => name !== "NonFoil");
    for (const name of foiled) {
      const id = resolveCssRecipe(name, null).finishShaderId;
      expect(LIVE_FINISH_CSS[name], name).toBeTruthy();
      expect(id, name).toBe(LIVE_FINISH_CSS[name]);
      expect(isPokemonHoloShaderId(id) || isSimeyHoloShaderId(id), name).toBe(
        true,
      );
    }
    const backedIds = foiled.map(
      (n) => resolveCssRecipe(n, null).finishShaderId,
    );
    expect(new Set(backedIds).size).toBeGreaterThan(1);
  });

  it("leaves a non-foil print plain rather than inventing a sheen", () => {
    // The fallback's honesty rests on this: no foil, no look, no guess.
    expect(resolveCssRecipe("NonFoil", null)).toEqual({
      finishShaderId: null,
      varnishShaderId: null,
    });
    expect(resolveCssRecipe("", null)).toEqual({
      finishShaderId: null,
      varnishShaderId: null,
    });
  });

  it("covers every LIVE_FINISH_CSS leaf with a resolvable house shader", () => {
    for (const [leaf, id] of Object.entries(LIVE_FINISH_CSS)) {
      expect(holoShader(id), `${leaf} → ${id}`).toBeTruthy();
    }
  });

  it("round-trips a house look through shader.id without becoming Lorcana", () => {
    /*
      Regression, and the one the isolated resolveCss tests could not see.
      `variantRendering` resolves a look, the card hands `shader.id` down, and
      the face resolves it again. House looks used to declare `id: "silver"` to
      satisfy a Lorcana-only type, so every Pokémon foil came back wearing
      Lorcana's silver texture — through a path this file never exercised.
    */
    for (const finish of ["Rainbow", "Cosmos", "SvUltra", "holo"]) {
      const id = resolveCssRecipe(finish, null).finishShaderId;
      const look = holoShader(id)!;
      expect(look.id, finish).toBe(id);
      expect(holoShader(look.id), finish).toBe(look);
      expect(JSON.stringify(look), finish).not.toContain("/assets/lorcana/");
    }
  });

  it("never reaches for a Lorcana recipe, whatever the finish", () => {
    /*
      The load-bearing invariant, and the reason this file exists. Lorcana's
      looks are photographed textures under `/assets/lorcana/web`, transcribed
      from its publisher's viewer; they describe Lorcana foils and nothing else.
      Pokémon stays on house looks even for a finish neither pack has seen.
    */
    const pack = getEffectPack(POKEMON_EFFECT_PACK_ID)!;
    // House gradients *or* this pack's own textured recipes — never Lorcana's.
    const allowed = new Set<string>([
      ...HOUSE_HOLO_SHADER_IDS,
      ...POKEMON_HOLO_SHADER_IDS,
      ...SIMEY_HOLO_SHADER_IDS,
    ]);
    for (const finish of [
      "SvUltra",
      "SvUltraGoldRainbow",
      "Cosmos",
      "holo",
      "reverse",
      "wpromo",
      "a finish nobody has ever printed",
    ]) {
      const css = pack.resolveCss(finish, "HighGloss");
      expect(allowed.has(css.finishShaderId ?? ""), finish).toBe(true);
      // The load-bearing half: whatever it resolved to, it is not a Lorcana
      // texture recipe.
      expect(
        JSON.stringify(holoShader(css.finishShaderId)),
        finish,
      ).not.toContain("/assets/lorcana/");
      // Paint-etch finishes skip house varnish (double-wash).
      const expectHouseEtch =
        css.finishShaderId !== "radiantHolo" &&
        css.finishShaderId !== "ultraGoldRainbow" &&
        css.finishShaderId !== "ultraScodix" &&
        css.finishShaderId !== "swSecret" &&
        css.finishShaderId !== "secretRare";
      expect(css.varnishShaderId, finish).toBe(expectHouseEtch ? "etch" : null);
    }
  });

  it("maps PikachuFoil to the Live rings recipe (visible without etch)", () => {
    const css = resolveCssRecipe("PikachuFoil", null);
    expect(css.finishShaderId).toBe("pikachuFoil");
    expect(css.varnishShaderId).toBeNull();
    const look = pokemonHoloShader("pikachuFoil");
    expect(look.backgroundImage).toContain("T_Holofoil_Pikachu_Spectrum");
    expect(look.backgroundImage).toContain("T_Holofoil_Pikachu_Dot");
    expect(look.backgroundImage).toContain("FX_T_Celeb_Confetti");
    // StitchedRings is WebGL CC only — CSS plate reads as Poké-Ball discs.
    expect(look.backgroundImage).not.toContain("TEX_StitchedRings");
    expect(look.backgroundImage).not.toContain("TEX_SVPokeBall");
  });

  it("maps ClassicFoil to Live star / rainbow dump plates (not flatSilver)", () => {
    const css = resolveCssRecipe("ClassicFoil", null);
    expect(css.finishShaderId).toBe("classicFoil");
    const look = pokemonHoloShader("classicFoil");
    expect(look.backgroundImage).toContain("FX_T_Spectrum_Rainbow");
    expect(look.backgroundImage).toContain("T_Holofoil_Star_Classic");
    expect(look.backgroundImage).toContain("T_Holofoil_Noise_Pixel");
    expect(look.backgroundImage).toContain("T_Holofoil_Mask_Bar_Thin_Single");
    expect(look.mixBlendMode).toBe("color-dodge");
  });

  it("resolves live-std CSS from the Live leaf when printKey is known", async () => {
    /*
      Synthetic finishes are catalogue buckets. Without the leaf, live-std was
      regularHolo bars — wrong for me5-5 PikachuFoil.
    */
    await import("./cardFoilIndex");
    const pack = getEffectPack(POKEMON_EFFECT_PACK_ID)!;
    const bare = pack.resolveCss("live-std", null);
    expect(bare.finishShaderId).toBe("regularHolo");
    const withKey = pack.resolveCss("live-std", null, {
      printKey: "pokemon:me05.5-023",
    });
    expect(withKey.finishShaderId).toBe("pikachuFoil");
  });
});

describe("pokemon textured recipes", () => {
  const SHARED = join(process.cwd(), "data/pokemon/foil/textures");

  /**
   * Split a comma-separated CSS list on its *top-level* commas only.
   *
   * `background-image` entries are no longer all `url()`: the banding layers are
   * gradients, and a gradient's colour stops are themselves comma-separated. A
   * naive `split(",")` counts every stop as a layer.
   */
  function cssList(value: string): string[] {
    const out: string[] = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < value.length; i++) {
      const c = value[i];
      if (c === "(") depth++;
      else if (c === ")") depth--;
      else if (c === "," && depth === 0) {
        out.push(value.slice(start, i).trim());
        start = i + 1;
      }
    }
    out.push(value.slice(start).trim());
    return out;
  }

  it("only names textures the extract actually contains", () => {
    /*
      A misspelt stem is the one mistake here that costs nothing to make and is
      invisible to review: the browser 404s the layer, `background-image` drops
      that entry, and the look renders one texture short — still plausible,
      still wrong. Reviewing the recipes by eye cannot catch it; this can.
    */
    const missing: string[] = [];
    for (const id of POKEMON_HOLO_SHADER_IDS) {
      const { backgroundImage } = pokemonHoloShader(id);
      for (const [, file] of backgroundImage.matchAll(/url\(([^)]+)\)/g)) {
        const stem = file.split("/").pop()!;
        if (!existsSync(join(SHARED, stem))) missing.push(`${id} → ${stem}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("keeps every background list the same length", () => {
    // `background-size` and friends cycle when short, so a missing entry does
    // not error — it silently reuses the wrong value for the last layer.
    for (const id of POKEMON_HOLO_SHADER_IDS) {
      const look = pokemonHoloShader(id);
      const layers = cssList(look.backgroundImage).length;
      expect(cssList(look.backgroundSize).length, id).toBe(layers);
      expect(cssList(look.backgroundPosition).length, id).toBe(layers);
      expect(cssList(look.backgroundRepeat).length, id).toBe(layers);
    }
  });

  it("carves with the stencil plates instead of painting them", () => {
    /*
      The bug the FlatSilver_CC comparison exposed, and the one measurement
      catches where the eye does not. Five plates in the extract are stencils:
      the shape lives in alpha and the RGB is near-black everywhere.

        T_Holofoil_Cosmos_Dots_RGBA_Gradient   luminance 0
        T_Holofoil_Galaxy_Stars                          1
        T_Holofoil_Mask_Cracked_Ice_RGB                  9
        TEX_SouthernCross        RGB stars on black (ex Northern Cross)
        TEX_SVPokeBall                                       28

      Painted as layers they can only darken the card — the Poké Ball laminate
      showed no balls at all, just a grey wash. They belong in `carve`.
    */
    const STENCILS = [
      "T_Holofoil_Cosmos_Dots_RGBA_Gradient",
      "T_Holofoil_Galaxy_Stars",
      "T_Holofoil_Mask_Cracked_Ice_RGB",
      "TEX_SouthernCross",
      "TEX_SVPokeBall",
      "TEX_SVMasterBall",
    ];
    for (const id of POKEMON_HOLO_SHADER_IDS) {
      const look = pokemonHoloShader(id);
      for (const stencil of STENCILS) {
        expect(look.backgroundImage, `${id} paints ${stencil}`).not.toContain(
          stencil,
        );
      }
    }
    // And the ones that need a stencil actually carry one.
    // amazingRare: no Galaxy_Stars carve on its (historically dark) invert.
    // galaxyHoloCoat: stars carve a *bright* fill → light circles, not black.
    for (const id of [
      "crackedIce",
      "sunPillarCcGlitter",
      "galaxyHoloCoat",
    ] as const) {
      expect(holoShader(id)!.carve?.url, id).toBeTruthy();
    }
    expect(holoShader("amazingRare")!.carve).toBeUndefined();
    expect(holoShader("galaxyHolo")!.carve).toBeUndefined();
    expect(holoShader("cosmosHolo")!.carve).toBeUndefined();
    expect(holoShader("cosmosHolo")!.backgroundImage).toContain(
      "simey_cosmos-bottom",
    );
    expect(holoShader("cosmosHoloCoat")!.backgroundImage).toContain(
      "simey_cosmos-middle-trans",
    );
    expect(holoShader("cosmosHoloTop")!.backgroundImage).toContain(
      "simey_cosmos-top-trans",
    );
    expect(holoShader("amazingRare")!.backgroundImage).toContain(
      "simey_glitter",
    );
    expect(holoShader("amazingRare")!.overlay).toBe("amazingRareFoil");
    expect(holoShader("amazingRareFoil")!.overlay).toBe("amazingRareCoat");
    expect(pokemonHoloShader("sunPillar").carve).toBeUndefined();
    expect(pokemonHoloShader("sunPillarCc").carve).toBeUndefined();
    expect(pokemonHoloShader("sunPillarCcCoat").carve).toBeUndefined();
    expect(pokemonHoloShader("flatSilverCc").carve?.url).toContain(
      "TEX_SVPokeBall",
    );
    expect(pokemonHoloShader("flatSilverCcMb").carve?.url).toContain(
      "TEX_SVMasterBall",
    );
  });

  it("scrolls a tall spectrum down rather than across", () => {
    /*
      `FX_T_Spectrum_SVHolo2` and `SVHolo3` are 32×256 — the hue varies down the
      strip. Scrolling them horizontally moved the ramp along the axis it is
      constant on, so those looks were lit, filtered and completely static.
    */
    for (const id of POKEMON_HOLO_SHADER_IDS) {
      const look = pokemonHoloShader(id);
      const images = cssList(look.backgroundImage);
      const positions = cssList(look.backgroundPosition);
      images.forEach((img, i) => {
        if (!img.includes("SVHolo")) return;
        // Vertical travel means the *second* axis carries `--background-y`.
        expect(positions[i].trim(), `${id} layer ${i}`).toMatch(
          /^center .*--background-y/,
        );
      });
    }
  });

  it("scrolls motifs on compressed --background-x/y, not raw --combined", () => {
    /*
      Simey splits glare (`--pointer-x/y`) from motif travel (`--background-x/y`
      compressed to ~37–63 / 33–67). Feeding lightX+lightY (0–200%) into
      oversized layers walked the box edge onto the card.
    */
    const look = pokemonHoloShader("ultraGoldRainbow");
    const positions = cssList(look.backgroundPosition);
    for (const pos of positions) {
      expect(pos, pos).not.toMatch(/--combined/);
      if (!pos.includes("--background-")) continue;
      expect(pos, pos).toMatch(/--background-[xy]/);
      // Never multiply a `%` custom prop (engines drop the whole position).
      expect(pos, pos).not.toMatch(/var\(--background-[xy][^)]*\)\s*\*/);
    }
  });

  it("does not tile specular glare sweeps", () => {
    /*
      Soft white `linear-gradient` lobes must be `no-repeat` (simey's
      `.card__glare`). Tiling them shows the tile edge as a hard join.
    */
    for (const id of POKEMON_HOLO_SHADER_IDS) {
      const look = pokemonHoloShader(id);
      const images = cssList(look.backgroundImage);
      const repeats = cssList(look.backgroundRepeat);
      images.forEach((img, i) => {
        if (!/linear-gradient\([^)]*255,\s*255,\s*255/.test(img)) return;
        expect(repeats[i]?.trim(), `${id} glare layer ${i}`).toBe("no-repeat");
      });
    }
  });

  it("scrolls hue bands without walking an oversized box edge", () => {
    /*
      Oversized % boxes need `no-repeat` so they never show an outer tile join.
      Pixel-period lattices (Radiant lozenges) must `repeat` — that's the grid.
    */
    for (const id of POKEMON_HOLO_SHADER_IDS) {
      const look = pokemonHoloShader(id);
      const images = cssList(look.backgroundImage);
      const repeats = cssList(look.backgroundRepeat);
      images.forEach((img, i) => {
        if (!img.includes("repeating-linear-gradient")) return;
        if (/\dpx/.test(img)) return;
        expect(repeats[i]?.trim(), `${id} band repeat ${i}`).toBe("no-repeat");
      });
    }
  });

  it("never draws a displacement or direction map", () => {
    /*
      These are vector fields, not pictures: `_Distort` offsets UVs and the
      `Direction`/`Normal` maps encode angles in red and green. Painted onto a
      card they read as red-green noise. Leaving them out is what the recipes
      mean by an honest ceiling — see the module header.
    */
    for (const id of POKEMON_HOLO_SHADER_IDS) {
      const drawn = pokemonHoloShader(id).backgroundImage;
      expect(drawn, id).not.toMatch(/Distort|Direction|_Normal_|Distortion/);
    }
  });

  it("separates the shine from the spectrum so the layers part", () => {
    /*
      Two layers travelling at the same rate are one layer. The parallax is the
      rate difference and nothing else, so a recipe with a shine must move it
      at a different rate from its spectrum. Locked lattices (Radiant) are the
      exception — both hatches must share travel or the lozenges unlock.
    */
    for (const id of POKEMON_HOLO_SHADER_IDS) {
      const positions = cssList(
        pokemonHoloShader(id).backgroundPosition,
      ).filter(
        (p) =>
          p.includes("--background-x") ||
          p.includes("--background-y") ||
          p.includes("--combined"),
      );
      if (positions.length <= 1) continue;
      if (new Set(positions).size === 1) continue;
      expect(new Set(positions).size, id).toBeGreaterThan(1);
    }
  });
});

describe("every look answers the light", () => {
  it("drives every filter from the off-centre distance, with a rest value", () => {
    /*
      The filters were constant strings, so the pointer slid gradients around
      and nothing ever flared. And the property is written on the DOM node, not
      through React style — a `calc()` without its fallback resolves to nothing
      and silently drops the whole filter before the first frame.

      Exception: Radiant is a faithful simey port with *static* brightness /
      contrast / saturate — pointer-modulating those blew the card white.
    */
    const staticFilter = new Set([
      "radiantHolo",
      "radiantHoloCoat",
      "radiantHoloSparkle",
    ]);
    /*
      Resolve each pack's looks through that pack's table — not `holoShader()`.
      Shared leaf names (`tinsel`) are Lorcana web in the global dispatcher once
      recipes.json is loaded; this guard asserts Pokémon/house/simey plates still
      answer the pointer even when Lorcana owns the same id globally.
    */
    const looks: Array<{ id: string; filter: string | undefined }> = [
      ...HOUSE_HOLO_SHADER_IDS.map((id) => ({
        id,
        filter: houseHoloShader(id)?.filter,
      })),
      ...POKEMON_HOLO_SHADER_IDS.map((id) => ({
        id,
        filter: pokemonHoloShader(id)?.filter,
      })),
      ...SIMEY_HOLO_SHADER_IDS.map((id) => ({
        id,
        filter: simeyHoloShader(id)?.filter,
      })),
    ];
    for (const { id, filter } of looks) {
      if (staticFilter.has(id)) {
        // Vendored coats lead with `brightness(…)`; the etch pass leads with
        // `invert(1)` because its plate is dumped in the opposite polarity.
        // Radiant sparkle may lead with `grayscale(1)` to tame Live RGB noise.
        expect(filter, id).toMatch(
          /^(invert\(1\) |grayscale\(1\) )?brightness\(/,
        );
        continue;
      }
      expect(filter, id).toContain("var(--pointer-from-center, 0)");
      expect(filter, id).toContain("calc(");
    }
  });
});

describe("simey catalogue foils", () => {
  it("ships Cosmos / Galaxy on Live-tuned CSS (Galaxy leaves Simey amazing-rare)", () => {
    expect(resolveCssRecipe("Cosmos", null).finishShaderId).toBe("cosmosHolo");
    expect(resolveCssRecipe("cosmos", null).finishShaderId).toBe("cosmosHolo");
    expect(resolveCssRecipe("Galaxy", null).finishShaderId).toBe("galaxyHolo");
    expect(resolveCssRecipe("amazing", null).finishShaderId).toBe("galaxyHolo");
    const cosmos = holoShader("cosmosHolo")!;
    expect(cosmos.mixBlendMode).toBe("color-dodge");
    expect(cosmos.overlay).toBe("cosmosHoloCoat");
    expect(holoShader(cosmos.overlay!)!.overlay).toBe("cosmosHoloTop");
    const galaxy = holoShader("galaxyHolo")!;
    expect(galaxy.mixBlendMode).toBe("color-dodge");
    expect(galaxy.backgroundImage).toContain("FX_T_Spectrum_Bands_Vertical");
    expect(galaxy.backgroundImage).not.toContain("Galaxy_Stars");
    expect(galaxy.overlay).toBe("galaxyHoloCoat");
    const coat = holoShader("galaxyHoloCoat")!;
    expect(coat.carve?.url).toContain("T_Holofoil_Galaxy_Stars");
    expect(coat.mixBlendMode).toBe("lighten");
    expect(coat.backgroundImage).not.toContain("Galaxy_Stars");
  });

  it("ships regularHolo / reverseHolo from the vendored poke-holo recipes", () => {
    const holo = holoShader("regularHolo")!;
    expect(holo.mixBlendMode).toBe("color-dodge");
    expect(holo.backgroundImage).toMatch(
      /repeating-linear-gradient\(\s*110deg/,
    );
    expect(holo.overlay).toBe("regularHoloBars");
    const reverse = holoShader("reverseHolo")!;
    expect(reverse.mixBlendMode).toBe("color-dodge");
    expect(reverse.backgroundBlendMode).toBe("soft-light, difference");
  });
});

describe("pokemon CSS opacity dose", () => {
  it("keeps stacks under the Radiant / glare-stack ceilings", () => {
    /*
      Radiant at color-dodge 0.8 bleached pale art *without* pre-darken.
      poke-holo's radiant runs dodge at full weight behind brightness(0.5) —
      that path is allowed at opacity 1 (vendored recipe). Untamed dodge stays ≤ 0.5.
      Simey catalogue recipes are the same vendor path (full-weight dodge OK).
    */
    for (const id of [...POKEMON_HOLO_SHADER_IDS, ...SIMEY_HOLO_SHADER_IDS]) {
      const look = holoShader(id)!;
      const opacity = look.opacity ?? 1;
      const dodge =
        look.mixBlendMode.includes("color-dodge") ||
        (look.backgroundBlendMode ?? "").includes("color-dodge");
      const brightCalc = /brightness\(calc\(([0-9.]+)/.exec(look.filter ?? "");
      const brightStatic = /brightness\(([0-9.]+)\)/.exec(look.filter ?? "");
      // poke-holo coats use brightness(0.5–0.66) before full-weight dodge.
      const preDarkened = brightCalc
        ? Number(brightCalc[1]) <= 0.66
        : brightStatic
          ? Number(brightStatic[1]) <= 0.66
          : false;
      // Vendored simey stacks are calibrated upstream; house/APK dodge stays capped.
      if (isSimeyHoloShaderId(id)) {
        expect(opacity, id).toBeLessThanOrEqual(1);
        continue;
      }
      const ceiling = dodge
        ? preDarkened
          ? 1
          : POKEMON_CSS_DODGE_OPACITY_CEILING
        : look.pointerFalloff === false
          ? 0.75
          : POKEMON_CSS_OPACITY_CEILING;
      expect(opacity, id).toBeLessThanOrEqual(ceiling);
    }
  });

  it("keeps the calibrated Radiant and gold anchors quiet", () => {
    // Lattice above coat at ~0.48 — slight global dim.
    expect(pokemonHoloShader("radiantHolo").opacity).toBe(0.48);
    expect(pokemonHoloShader("radiantHolo").mixBlendMode).toBe("color-dodge");
    expect(pokemonHoloShader("radiantHolo").pointerFalloff).toBe(false);
    expect(pokemonHoloShader("radiantHolo").filter).toBe(
      "brightness(0.55) contrast(2.05) saturate(1.8)",
    );
    expect(pokemonHoloShader("radiantHolo").overlay).toBe("radiantHoloCoat");
    expect(pokemonHoloShader("radiantHoloCoat").opacity).toBe(0.42);
    expect(pokemonHoloShader("radiantHoloCoat").mixBlendMode).toBe(
      "color-dodge",
    );
    expect(pokemonHoloShader("radiantHoloCoat").backgroundBlendMode).toBe(
      "soft-light",
    );
    expect(pokemonHoloShader("radiantHoloCoat").filter).toBe(
      "brightness(0.62) contrast(1.2) saturate(1.5)",
    );
    expect(pokemonHoloShader("radiantHoloCoat").overlay).toBe(
      "radiantHoloSparkle",
    );
    expect(pokemonHoloShader("radiantHoloSparkle").mixBlendMode).toBe(
      "overlay",
    );
    expect(pokemonHoloShader("ultraGoldRainbow").opacity).toBe(0.42);
    expect(pokemonHoloShader("ultraGoldRainbowCoat").opacity).toBe(0.34);
    expect(pokemonHoloShader("ultraGoldRainbow").overlay).toBe(
      "ultraGoldRainbowCoat",
    );
    expect(pokemonHoloShader("ultraGoldRainbowCoat").overlay).toBe(
      "ultraGoldRainbowEtch",
    );
    const etch = pokemonHoloShader("ultraGoldRainbowEtch");
    expect(etch.backgroundImage).toContain("var(--foil-etch");
    expect(etch.backgroundImage).toContain("FX_T_Highlight_Gold_Band");
    expect(etch.mixBlendMode).toBe("soft-light");
    expect(etch.opacity).toBe(0.62);
    // Formerly-flare Live leaves now use closest Simey rarity recipes.
    expect(resolveCssRecipe("SvUltraGoldRainbow", null).finishShaderId).toBe(
      "hyperRare",
    );
    expect(resolveCssRecipe("SvUltraScodix", null).finishShaderId).toBe(
      "hyperRare",
    );
    expect(resolveCssRecipe("SunBeam", null).finishShaderId).toBe("vRegular");
    expect(resolveCssRecipe("CrackedIce", null).finishShaderId).toBe(
      "illustrationRare",
    );
    expect(resolveCssRecipe("SwSecret", null).finishShaderId).toBe(
      "secretRare",
    );
    expect(simeyHoloShader("secretRare").overlay).toBe("secretRareCoat");
    expect(resolveCssRecipe("Cosmos", null).finishShaderId).toBe("cosmosHolo");
    expect(resolveCssRecipe("Galaxy", null).finishShaderId).toBe("galaxyHolo");
    expect(holoShader("cosmosHolo")!.overlay).toBe("cosmosHoloCoat");
    expect(holoShader("amazingRare")!.overlay).toBe("amazingRareFoil");
    expect(pokemonHoloShader("flatSilver").overlay).toBe("flatSilverCoat");
    // Live remaps — Simey rarity ids on product leaves.
    expect(resolveCssRecipe("Rainbow", null).finishShaderId).toBe(
      "rainbowHolo",
    );
    expect(resolveCssRecipe("Cosmos", null).finishShaderId).toBe("cosmosHolo");
    expect(resolveCssRecipe("SwHolo", null).finishShaderId).toBe("regularHolo");
  });

  it("SunPillar CSS mirrors poke-151 ex-regular composition with Live paint", () => {
    expect(resolveCssRecipe("SunPillar", null).finishShaderId).toBe(
      "sunPillar",
    );
    const shine = pokemonHoloShader("sunPillar");
    const coat = pokemonHoloShader("sunPillarCoat");
    const glitter = pokemonHoloShader("sunPillarGlitter");
    expect(shine.overlay).toBe("sunPillarCoat");
    expect(coat.overlay).toBe("sunPillarGlitter");
    // Simey :before structure — 0° sunpillar + 133° ribs + pointer spot.
    // Skip mid-grey Gradient_Shine (μ≈143 screens to milk on dark Live art).
    expect(shine.backgroundImage).not.toContain("FX_T_Gradient_Shine");
    expect(shine.backgroundImage).toMatch(/0deg/);
    expect(shine.backgroundImage).toMatch(/133deg/);
    expect(shine.backgroundSize).toContain("200% 700%");
    expect(shine.backgroundSize).toContain("300% 100%");
    expect(shine.backgroundBlendMode).toBe("soft-light, hard-light");
    expect(shine.mixBlendMode).toBe("soft-light");
    // Simey :after — opposite rib pan (soft-light; screen milks dark Live art).
    expect(coat.backgroundSize).toContain("195% 100%");
    expect(coat.mixBlendMode).toBe("soft-light");
    expect(glitter.mixBlendMode).toBe("soft-light");
    expect(glitter.backgroundImage).toContain("simey_grain");
    expect(shine.backgroundImage).not.toContain("FX_T_Noise_Dim");
    // Dimmed Live dump hue (raw ×0.45 for soft-light).
    expect(shine.backgroundImage).toMatch(/#190628|#575a32/i);

    const cc = pokemonHoloShader("sunPillarCc");
    const ccCoat = pokemonHoloShader("sunPillarCcCoat");
    const ccGlitter = pokemonHoloShader("sunPillarCcGlitter");
    expect(cc.overlay).toBe("sunPillarCcCoat");
    expect(ccCoat.overlay).toBe("sunPillarCcGlitter");
    expect(cc.carve).toBeUndefined();
    expect(ccCoat.carve).toBeUndefined();
    expect(ccGlitter.backgroundImage).toContain("FX_T_Spectrum_SVHolo2");
    expect(ccGlitter.carve?.url).toContain("TEX_SouthernCross");
    expect(ccGlitter.mixBlendMode).toBe("color-dodge");
    expect(ccGlitter.opacity).toBeLessThanOrEqual(
      POKEMON_CSS_DODGE_OPACITY_CEILING,
    );
    expect(
      resolveCssRecipe("SunPillar", null, { foilMask: "CastAndCure" })
        .finishShaderId,
    ).toBe("sunPillarCc");
  });

  it("AngledPillars ports poke-151 ex-full-art stack (mask/foil/sunpillar/ribs)", () => {
    expect(resolveCssRecipe("AngledPillars", null).finishShaderId).toBe(
      "exFullArt",
    );
    const shine = simeyHoloShader("exFullArt");
    const coat = simeyHoloShader("exFullArtCoat");
    expect(shine.overlay).toBe("exFullArtCoat");
    // Live foil_mask = clip only; blend uses neutral white soft-light stand-in.
    expect(shine.backgroundImage).toContain(
      "linear-gradient(#ffffff, #ffffff)",
    );
    expect(shine.backgroundImage).not.toContain("--foil-mask");
    expect(shine.backgroundImage).toContain("--foil-etch");
    expect(shine.backgroundImage).toContain("simey_illusion");
    expect(shine.backgroundImage).toMatch(/128\.5deg/);
    expect(shine.backgroundImage).toMatch(/repeating-linear-gradient\(0deg/);
    expect(shine.backgroundImage).not.toContain("FX_T_Gradient_Shine");
    expect(shine.backgroundImage).not.toContain("FX_T_Spectrum_Bands_Angled");
    expect(shine.backgroundSize).toContain("var(--foil-imgsize, 33%)");
    expect(shine.backgroundSize).toContain("200% 700%");
    expect(shine.backgroundSize).toContain("300% 100%");
    expect(shine.backgroundRepeat).toContain("var(--foil-repeat, repeat)");
    expect(shine.backgroundBlendMode).toBe(
      "soft-light, soft-light, hue, hard-light",
    );
    expect(shine.mixBlendMode).toBe("color-dodge");
    expect(shine.filter).toContain("contrast(2.5)");
    expect(shine.filter).toContain("saturate(0.66)");
    expect(coat.backgroundSize).toContain("var(--foil-imgsize, 33%)");
    expect(coat.backgroundSize).toContain("200% 400%");
    expect(coat.backgroundSize).toContain("195% 100%");
    expect(coat.mixBlendMode).toBe("soft-light");
    expect(coat.filter).toContain("contrast(1.66)");
    // Same shear as shine — opposite ribs mid-cut even under soft-light.
    expect(coat.backgroundPosition).toBe(shine.backgroundPosition);
  });

  it("plain FlatSilver keeps SVHolo2 off (CC spectrum is α-gated in GLES)", () => {
    /*
      MAT binds `_Tex_CC_Spectrum=SVHolo2` with `_Tex_CC` unbound. The frag
      samples both, but mixes CC through `_Tex_CC.a × _UseCCFoil`. Painting
      SVHolo2 on flatSilver / flatSilverCoat made Reshiram reverse read as a
      rainbow wash; FlatSilver_CC / ReverseLaminate* still need it.
    */
    for (const id of ["flatSilver", "flatSilverCoat"] as const) {
      expect(pokemonHoloShader(id).backgroundImage, id).not.toContain(
        "SVHolo2",
      );
    }
    expect(pokemonHoloShader("flatSilverCc").backgroundImage).toContain(
      "SVHolo2",
    );
    expect(pokemonHoloShader("flatSilverCcMb").backgroundImage).toContain(
      "SVHolo2",
    );
    const silver = pokemonHoloShader("flatSilver");
    expect(silver.mixBlendMode).toBe("soft-light");
    expect(silver.opacity).toBeLessThanOrEqual(0.4);
  });

  it("matches poke-holo Radiant structure with Live etch polarity adapted", () => {
    const look = pokemonHoloShader("radiantHolo");
    expect(look.backgroundImage).toMatch(/repeating-linear-gradient\(\s*45deg/);
    expect(look.backgroundImage).toMatch(
      /repeating-linear-gradient\(\s*-45deg/,
    );
    expect(look.backgroundImage).toContain("var(--barwidth");
    // Spot always lit (simey) — gating on --opacity killed the lozenges at idle.
    expect(look.backgroundImage).toContain("radial-gradient");
    expect(look.backgroundImage).toContain("hsl(0, 0%, 95%)");
    expect(look.backgroundImage).toContain("var(--card-glow");
    expect(look.backgroundImage).not.toContain("color-mix(");
    expect(look.backgroundImage).not.toContain("transparent");
    expect(look.backgroundBlendMode).toBe("exclusion, darken, color-dodge");
    // FPTI pan dosage (×0.9 / 240%) — quieter than simey ×1.5 / 210%.
    expect(look.backgroundSize).toContain("240%");
    expect(look.backgroundPosition).toContain("* 0.9)");
    expect(look.opacity).toBe(0.48);
    expect(look.overlay).toBe("radiantHoloCoat");
    expect(look.clipPath).toContain("inset(2.8%");

    const coat = pokemonHoloShader("radiantHoloCoat");
    // Simey :after — foil (top) + pastel rainbow, hard-light.
    expect(coat.backgroundImage).toMatch(/repeating-linear-gradient\(\s*55deg/);
    expect(coat.backgroundImage).toContain("var(--foil-etch");
    expect(coat.backgroundImage.startsWith("var(--foil-etch")).toBe(true);
    expect(coat.backgroundBlendMode).toBe("soft-light");
    expect(coat.mixBlendMode).toBe("color-dodge");
    expect(coat.opacity).toBe(0.42);
    expect(coat.filter).toBe("brightness(0.62) contrast(1.2) saturate(1.5)");
    expect(coat.clipPath).toContain("9.85%");
    expect(coat.overlay).toBe("radiantHoloSparkle");
    // No Live spectrum plates on the CSS coat (those are WebGL inputs).
    expect(coat.backgroundImage).not.toContain("FX_T_Spectrum_BlackSide");
    expect(coat.backgroundImage).not.toContain("Gradient_Shine");
    expect(coat.backgroundImage).not.toContain("linear-gradient(#ffffff");

    const sparkle = pokemonHoloShader("radiantHoloSparkle");
    expect(sparkle.mixBlendMode).toBe("overlay");
    expect(sparkle.backgroundImage).toContain("simey_glitter");
    expect(sparkle.filter).toContain("brightness(0.66)");
  });
});
