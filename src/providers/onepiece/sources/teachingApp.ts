/**
 * Faces de l'application officielle « ONE PIECE Teaching » japonaise
 * (`com.bandai.onepiece.card.gameteaching`) : nettes et sans SAMPLE.
 *
 * Le dossier dit la langue. Le coréen et le chinois ne sont pas lus : nous
 * n'avons pas ces langues, et le dossier coréen contient des images japonaises.
 */
import { existsSync } from "node:fs";
import path from "node:path";

import { createLog } from "@/lib/log";
import { cardDiskIdFromPrintKey } from "@/lib/packAssetUrls";
import { packCardDir } from "@/lib/packPaths";
import type { LocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import { createSourceAttempts } from "@/providers/shared/sourceAttempts";
import {
  heldCardFace,
  installAppCardFaces,
  type AppCardTexture,
} from "@/providers/shared/unityApp/cardFaces";

import { hubPack } from "../cataloguePack";
import { ONEPIECE_PACK_ID } from "../pack";

const rawLog = createLog();

const ONEPIECE_TEACHING_SOURCE = "teaching-app";
const FACE_FILE = `art.${ONEPIECE_TEACHING_SOURCE}.webp`;

const LANG_FOLDERS: Record<string, string> = { images: "ja", images_en: "en" };
const CARD_PATH = /^(images(?:_en)?)\/cards\/([a-z]+)(\d+)-(\d+)$/;

/** `images_en/cards/st1-001` → `en st01-001`. */
export function onepieceTeachingTexture(
  resourcePath: string,
): AppCardTexture | null {
  const match = CARD_PATH.exec(resourcePath);
  if (!match) return null;
  const [, folder, family, set, number] = match;
  return {
    key: `${LANG_FOLDERS[folder!]} ${family}${set!.padStart(2, "0")}-${number}`,
    role: "art",
  };
}

/** Rien d'affiché, ou une image SAMPLE de l'éditeur. */
export function yieldsToTeachingFace(
  shown: string | null | undefined,
): boolean {
  return !shown || /^art\.(bandai|tcgplus-sample)\./.test(shown);
}

export async function installOnepieceTeachingFaces(
  index: LocalPrintsIndex,
): Promise<void> {
  const rows = Object.values(LANG_FOLDERS).flatMap((lang) =>
    index.listRowsForLanguage(lang).flatMap((row) => {
      const disk = cardDiskIdFromPrintKey(row.printKey, lang);
      // Tirage de base seulement : le haut de la carte ne distingue pas une
      // parallèle qui reprend la même illustration.
      if (!disk || row.lang !== lang || row.grouping) return [];
      return [
        {
          printKey: row.printKey,
          lang,
          shown: row.art,
          key: `${lang} ${row.setCode}-${row.number}`.toLowerCase(),
          cardDir: packCardDir(ONEPIECE_PACK_ID, disk),
        },
      ];
    }),
  );
  const byKey = Map.groupBy(rows, (row) => row.key);
  const done = await createSourceAttempts().attempt(
    "ONE PIECE Teaching (app)",
    () =>
      installAppCardFaces({
        packId: ONEPIECE_PACK_ID,
        signer: hubPack.androidSignerSha256,
        source: ONEPIECE_TEACHING_SOURCE,
        proof: "above-stamp",
        textureOf: onepieceTeachingTexture,
        targets: ({ key, role }) =>
          (byKey.get(key) ?? []).flatMap(({ cardDir }) => {
            const reference = heldCardFace(cardDir, role, ["bandai"]);
            return reference ? [{ cardDir, reference }] : [];
          }),
      }),
  );
  if (done) {
    rawLog.info(
      `── ONE PIECE Teaching — ${done.written} faces posées pour ${done.textures} images${done.unlinked.length ? `, non reliées : ${done.unlinked.join(", ")}` : ""}`,
    );
  }
  // La passe Bandai vient de réinscrire ses faces SAMPLE : la propre repasse
  // devant, que l'application ait été relue ou non. Un scan propre reste.
  const assets = rows
    .filter(
      (row) =>
        yieldsToTeachingFace(row.shown) &&
        existsSync(path.join(row.cardDir, FACE_FILE)),
    )
    .map(({ printKey, lang }) => ({ printKey, lang, art: FACE_FILE }));
  if (assets.length) index.writeAssets(assets);
}
