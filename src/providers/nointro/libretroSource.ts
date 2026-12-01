/**
 * Source par défaut des DAT No-Intro : le dépôt `libretro/libretro-database`
 * (`metadat/no-intro/*.dat`, format clrmamepro, région + langues + numéro de
 * série), plus les clone lists Retool (même jeu entre régions). URLs git
 * stables, contrairement à DAT-o-MATIC. Un pack ou un chemin configuré
 * (`NOINTRO_DAT_PACK*`, `NOINTRO_DAT_PATH`) reste prioritaire.
 *
 * `NOINTRO_LIBRETRO=off` coupe cette source.
 */
import path from "node:path";

import { mirrorGithubDirectory } from "@/providers/shared/githubDirectoryMirror";

const LIBRETRO_NOINTRO_API =
  "https://api.github.com/repos/libretro/libretro-database/contents/metadat/no-intro";
const RETOOL_CLONELISTS_API =
  "https://api.github.com/repos/unexpectedpanda/retool-clonelists-metadata/contents/clonelists";

function cacheDir(): string {
  return (
    process.env.NOINTRO_CACHE_DIR?.trim() ||
    path.join(process.cwd(), "data", "nointro")
  );
}

export function libretroDatDir(): string {
  return path.join(cacheDir(), "libretro");
}

export function retoolCloneListDir(): string {
  return path.join(cacheDir(), "retool");
}

export function isLibretroNoIntroSourceEnabled(): boolean {
  const raw = process.env.NOINTRO_LIBRETRO?.trim().toLowerCase();
  return !(raw === "0" || raw === "false" || raw === "off");
}

/** Clone lists No-Intro seulement (les listes Redump portent d'autres noms). */
export const RETOOL_NOINTRO_LIST_RE = /\(No-Intro\)\.json$/i;

export async function syncLibretroNoIntroSources(): Promise<{
  datDir: string;
  datFiles: string[];
  cloneListFiles: string[];
  changed: boolean;
}> {
  const dats = await mirrorGithubDirectory({
    apiUrl:
      process.env.NOINTRO_LIBRETRO_INDEX_URL?.trim() || LIBRETRO_NOINTRO_API,
    destDir: libretroDatDir(),
    accept: /\.dat$/i,
    label: "No-Intro libretro",
  });
  const cloneLists = await mirrorGithubDirectory({
    apiUrl:
      process.env.NOINTRO_RETOOL_INDEX_URL?.trim() || RETOOL_CLONELISTS_API,
    destDir: retoolCloneListDir(),
    accept: RETOOL_NOINTRO_LIST_RE,
    label: "No-Intro Retool",
  });
  return {
    datDir: libretroDatDir(),
    datFiles: dats.files,
    cloneListFiles: cloneLists.files,
    changed: dats.downloaded + cloneLists.downloaded > 0,
  };
}
