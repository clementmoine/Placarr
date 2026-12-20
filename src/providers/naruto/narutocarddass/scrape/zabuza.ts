import path from "node:path";
import { downloadCardFaceBytes } from "@/providers/shared/cardCatalogue/faceInstall";
import {
  narutoCardAbsDir,
  existingNarutoArtForSource,
  saveNarutoFace,
} from "../disk";
import { narutoDiskCardId } from "../identity";
import { rawLog, packRoot } from "./common";
import { fileURLToPath } from "node:url";
import { readNarutoCarddassSyncedSource } from "../syncedSources";

const zabuza = readNarutoCarddassSyncedSource("narutozabuza.json");
const thisFile = fileURLToPath(import.meta.url);

// ─── scrapeNarutoZabuza ──────────────────────────────────────────────────────────
/**
 * One attested JP promo scan: PR忍-1-R from narutozabuza.centerblog.net.
 * Do not crawl the rest of the blog.
 */
const narutoZabuza_MIN_BYTES = 3000;
const narutoZabuza_LANG = "ja";

export type ScrapeNarutoZabuzaOptions = {
  force?: boolean;
  root?: string;
};

function narutoZabuza_downloadBytes(url: string): Promise<Buffer | null> {
  return downloadCardFaceBytes(url, {
    referer: zabuza.url,
    accept: "image/jpeg,image/*,*/*;q=0.8",
    minBytes: narutoZabuza_MIN_BYTES,
    requireImage: true,
    timeoutMs: 30000,
  });
}

export async function scrapeNarutoZabuzaPromo(
  opts: ScrapeNarutoZabuzaOptions = {},
): Promise<{ downloaded: number; skipped: number; failed: number }> {
  const diskId = narutoDiskCardId(zabuza.print.printedRef);
  if (!diskId) {
    rawLog.warn("── JA zabuza : PR忍-1-R ne parse pas");
    return { downloaded: 0, skipped: 0, failed: 1 };
  }
  const cardsDir = path.join(packRoot(opts.root), "cards");
  const cardDir =
    narutoCardAbsDir(cardsDir, diskId, narutoZabuza_LANG) ??
    path.join(cardsDir, "promo", diskId, narutoZabuza_LANG);
  if (!opts.force && existingNarutoArtForSource(cardDir, "zabuza")) {
    rawLog.info(`── JA zabuza ${diskId} déjà là (zabuza)`);
    return { downloaded: 0, skipped: 1, failed: 0 };
  }
  rawLog.info(`── JA zabuza PR忍-1-R → ${diskId}/ja/art.zabuza.*`);
  const buf = await narutoZabuza_downloadBytes(zabuza.image.url);
  if (!buf) {
    rawLog.info(`JA zabuza ${diskId} FAIL`);
    return { downloaded: 0, skipped: 0, failed: 1 };
  }
  const saved = await saveNarutoFace({
    cardDir,
    buf,
    source: "zabuza",
    lang: narutoZabuza_LANG,
    force: opts.force,
  });
  return saved === "skip"
    ? { downloaded: 0, skipped: 1, failed: 0 }
    : { downloaded: 1, skipped: 0, failed: 0 };
}
if (process.argv[1] && path.resolve(process.argv[1]) === thisFile) {
  scrapeNarutoZabuzaPromo().catch((error) => {
    rawLog.error(error);
    process.exit(1);
  });
}
