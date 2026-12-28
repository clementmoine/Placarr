/**
 * Faces anglaises de l'application officielle « DB Super Card Game Tutorial »
 * (`com.bandai.dbscgapp`) : nettes et sans SAMPLE, cent vingt cartes.
 *
 * `BT1-001F` est le recto d'un Leader, `B` sa face éveillée, `S` une version
 * dorée du même numéro.
 */
import { createLog } from "@/lib/log";
import { packCardDir } from "@/lib/packPaths";
import {
  heldCardFace,
  installAppCardFaces,
  type AppCardTexture,
} from "@/providers/shared/unityApp/cardFaces";
import { createSourceAttempts } from "@/providers/shared/sourceAttempts";

import { hubPack } from "../cataloguePack";
import { parseDbsCollectorNumber } from "../identity";
import { DBS_CG_PACK_ID, dbsCgCardFolder, loadDbsCgIndex } from "../indexStore";

const rawLog = createLog();

const SOURCE = "tutorial-app";
const LANG = "en";

const CARD_PATH = /^comlang_image\/card\/([a-z]+\d*-\d+)([bfs]?)$/;

export function dbsCgTutorialTexture(
  resourcePath: string,
): AppCardTexture | null {
  const match = CARD_PATH.exec(resourcePath);
  const number = match && parseDbsCollectorNumber(match[1]!.toUpperCase());
  if (!number) return null;
  return {
    key: `${number.set}-${number.number}`.toLowerCase(),
    role: match[2] === "b" ? "back" : "art",
  };
}

export async function installDbsCgTutorialFaces(): Promise<void> {
  // Tirage de base seulement : l'application n'a ni promo ni version de tournoi,
  // et leurs petites mentions échappent à la comparaison.
  const base = (loadDbsCgIndex()?.prints ?? []).filter(
    (print) => !print.grouping,
  );
  const prints = Map.groupBy(base, (print) =>
    `${print.setCode}-${print.number}`.toLowerCase(),
  );
  const done = await createSourceAttempts().attempt("DB Tutorial (app)", () =>
    installAppCardFaces({
      packId: DBS_CG_PACK_ID,
      signer: hubPack.androidSignerSha256,
      source: SOURCE,
      proof: "whole-card",
      textureOf: dbsCgTutorialTexture,
      targets: ({ key, role }) =>
        (prints.get(key) ?? []).flatMap((print) => {
          const cardDir = packCardDir(DBS_CG_PACK_ID, {
            set: print.setCode,
            lang: LANG,
            card: dbsCgCardFolder(print),
          });
          const reference = heldCardFace(cardDir, role, [
            "bandai",
            "deckplanet",
            "dbscards",
          ]);
          return reference ? [{ cardDir, reference }] : [];
        }),
    }),
  );
  if (!done) return;
  rawLog.info(
    `── DB Tutorial — ${done.written} faces posées pour ${done.textures} images${done.unlinked.length ? `, non reliées : ${done.unlinked.join(", ")}` : ""}`,
  );
}
