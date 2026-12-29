/**
 * Remet à sa place l'image d'une source du CCG américain rangée sous une autre
 * carte : série absente à l'écriture (tout tombait dans `en/s1/`), ou numéro
 * lu dans une liste qui ne reprend pas le numéro imprimé.
 *
 * Rien n'est perdu : seul un double identique est supprimé ; une image sans
 * carte sûre part dans `asideDir`.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
} from "node:fs";
import path from "node:path";

import { existingNarutoArtForSource, type NarutoFaceSource } from "../disk";
import { isNarutoFamilyFolder } from "../identity";

const LANG = "en";

type Place = { setCode: string; diskId: string };
type Found = { dir: string; name: string; from: string; diskId: string };

const subdirs = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir).filter((name) =>
        statSync(path.join(dir, name)).isDirectory(),
      )
    : [];

function cardDirs(cardsDir: string) {
  const langFirst = subdirs(path.join(cardsDir, LANG)).flatMap((set) =>
    subdirs(path.join(cardsDir, LANG, set)).map((diskId) => ({
      dir: path.join(cardsDir, LANG, set, diskId),
      from: set,
      diskId,
    })),
  );
  const byFamily = subdirs(cardsDir)
    .filter((family) => isNarutoFamilyFolder(family))
    .flatMap((family) =>
      subdirs(path.join(cardsDir, family)).map((diskId) => ({
        dir: path.join(cardsDir, family, diskId, LANG),
        from: family,
        diskId,
      })),
    );
  return [...langFirst, ...byFamily];
}

function move(from: string, to: string): void {
  mkdirSync(path.dirname(to), { recursive: true });
  renameSync(from, to);
}

/** Un dossier où ne reste que `face.json` ne porte plus aucune carte. */
function removeIfFaceless(dir: string): void {
  const left = readdirSync(dir);
  if (left.every((name) => name === "face.json" || name.startsWith("."))) {
    rmSync(dir, { recursive: true });
  }
}

export function relocateEnCcgFaces(input: {
  cardsDir: string;
  asideDir: string;
  source: NarutoFaceSource;
  /**
   * Carte que montre l'image rangée sous ce numéro. `null` : plusieurs cartes
   * possibles. `undefined` : la source ne dit rien, l'image reste où elle est.
   */
  placeOf: (diskId: string) => Place | null | undefined;
  /**
   * Appelé quand plus aucune image n'est à son ancienne place et qu'aucune
   * n'est encore à la nouvelle : le moment de noter le rangement comme fait.
   * Coupé ensuite, il manque des images (retéléchargées), aucune n'est fausse.
   */
  beforePlacing?: () => void;
}): { moved: number; duplicates: number; aside: number } {
  const { cardsDir, asideDir, source, placeOf } = input;
  const done = { moved: 0, duplicates: 0, aside: 0 };
  const holdDir = path.join(asideDir, ".en-cours");
  // Un passage coupé en route a laissé des images : elles restent de côté.
  if (existsSync(holdDir)) {
    renameSync(holdDir, path.join(asideDir, `interrompu-${Date.now()}`));
  }
  const waiting: { held: string; place: Place; found: Found }[] = [];
  const setAside = (file: string, { from, diskId, name }: Found) => {
    move(file, path.join(asideDir, from, diskId, name));
    done.aside += 1;
  };

  // Tout sortir d'abord : deux images peuvent échanger leurs places.
  for (const { dir, from, diskId } of cardDirs(cardsDir)) {
    const name = existingNarutoArtForSource(dir, source);
    if (!name) continue;
    const place = placeOf(diskId);
    if (place === undefined) continue;
    const found = { dir, name, from, diskId };
    const file = path.join(dir, name);
    if (!place) {
      setAside(file, found);
    } else {
      const dest = path.join(cardsDir, LANG, place.setCode, place.diskId);
      if (path.resolve(dest) === path.resolve(dir)) continue;
      const held = path.join(holdDir, from, diskId, name);
      move(file, held);
      waiting.push({ held, place, found });
    }
    removeIfFaceless(dir);
  }

  input.beforePlacing?.();
  for (const { held, place, found } of waiting) {
    const dest = path.join(cardsDir, LANG, place.setCode, place.diskId);
    const there = existingNarutoArtForSource(dest, source);
    if (!there) {
      move(held, path.join(dest, found.name));
      done.moved += 1;
    } else if (
      readFileSync(held).equals(readFileSync(path.join(dest, there)))
    ) {
      unlinkSync(held);
      done.duplicates += 1;
    } else {
      setAside(held, found);
    }
  }
  rmSync(holdDir, { recursive: true, force: true });
  return done;
}
