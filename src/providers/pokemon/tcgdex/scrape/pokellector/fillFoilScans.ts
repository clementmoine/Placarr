/**
 * Scans Pokéllector où le foil se voit, pour les cartes que
 * `curated/set-foils.json` désigne (`foilScan`). La reconstitution des foils les
 * lit juste après ; un scan déjà rangé n'est pas redemandé.
 */
import { existsSync } from "node:fs";
import path from "node:path";

import { writeFileAtomic } from "@/lib/fs/writeFileAtomic";
import { fetchTextWithFlareFallback } from "@/lib/http/scrapeFetch";
import { CHROME_USER_AGENT } from "@/lib/http/userAgents";

import {
  pokemonFaceFilename,
  refreshPokemonFaceDecision,
} from "../../disk/faceChoice";
import { pokemonPaperCardDir } from "../../disk/paperCardDisk";
import { SET_FOILS, type SetFoil } from "../reprints/setFoils";
import {
  downloadPokellectorFace,
  parsePokellectorSetFaceUrls,
} from "./fillJaFaces";

const FILE = pokemonFaceFilename("pokellector", "art", "png");

const fetchPage = (url: string) =>
  fetchTextWithFlareFallback(url, {
    headers: { "User-Agent": CHROME_USER_AGENT, Accept: "text/html" },
    responseType: "text",
    timeout: 30_000,
  });

export async function fillPokellectorFoilScans(
  opts: {
    sets?: readonly Pick<SetFoil, "setId" | "foilScan">[];
    cardsRoot?: string;
    fetchHtml?: (url: string) => Promise<string | null>;
    downloadImage?: (url: string) => Promise<Buffer | null>;
  } = {},
): Promise<{ written: number; failed: number }> {
  const report = { written: 0, failed: 0 };
  for (const { setId, foilScan } of opts.sets ?? SET_FOILS) {
    const wanted = (foilScan?.cards ?? []).flatMap((localId) => {
      const dir = pokemonPaperCardDir({
        setId,
        lang: "en",
        localId,
        cardsRoot: opts.cardsRoot,
      });
      const file = path.join(dir, FILE);
      return existsSync(file) ? [] : [{ localId, file }];
    });
    if (!foilScan || !wanted.length) continue;
    const html = await (opts.fetchHtml ?? fetchPage)(foilScan.page);
    const urls = parsePokellectorSetFaceUrls(html ?? "", foilScan.code);
    for (const { localId, file } of wanted) {
      const url = urls.get(Number.parseInt(localId, 10));
      const image =
        url && (await (opts.downloadImage ?? downloadPokellectorFace)(url));
      if (image) {
        writeFileAtomic(file, image);
        refreshPokemonFaceDecision(path.dirname(file), "en");
        report.written += 1;
      } else report.failed += 1;
    }
  }
  return report;
}
