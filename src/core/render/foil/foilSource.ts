/**
 * D'où vient un foil : l'application du jeu, un site, ou une création maison.
 *
 * Comme toute source du projet : un nom et une page. Le même foil peut en avoir
 * deux, son rendu CSS et son rendu WebGL n'ayant pas le même auteur.
 */
import { HOUSE_FOIL_FALLBACK_CSS_ID } from "@/core/render/foil/backend";
import type {
  EffectPackModule,
  FoilSheetStyle,
  FoilSource,
} from "@/core/render/foil/types";
import { isHouseHoloShaderId } from "@/core/render/holoShadersHouse";

/** Rendu écrit dans ce projet : pas de page à ouvrir. */
export const HOUSE_FOIL_SOURCE: FoilSource = {
  name: "Placarr",
  url: null,
};

export function foilSourceOf(
  pack: EffectPackModule,
  foil: {
    materialName: string;
    backend: "css" | "webgl";
    /** Feuille de style jointe à la carte affichée. */
    sheet?: FoilSheetStyle | null;
  },
): FoilSource {
  const { materialName, backend, sheet = null } = foil;
  if (backend === "css" && !sheet) {
    const { finish, varnish } = pack.parseMaterialName?.(materialName) ?? {
      finish: null,
      varnish: null,
    };
    const css = pack.resolveCss(finish ?? materialName, varnish);
    const look = css.finishShaderId ?? css.varnishShaderId;
    if (
      !look ||
      look === HOUSE_FOIL_FALLBACK_CSS_ID ||
      isHouseHoloShaderId(look)
    ) {
      return HOUSE_FOIL_SOURCE;
    }
  }
  return pack.foilSource(materialName, { backend, sheet });
}
