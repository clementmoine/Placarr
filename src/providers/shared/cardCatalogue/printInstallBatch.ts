/**
 * Lot d'installation d'une source de cartes : les impressions (titres,
 * rareté, lien) et les faces téléchargées s'accumulent, puis s'écrivent en
 * une fois dans l'index local. Le boilerplate que chaque installeur
 * recopiait (`printRows` / `assets` / compteur / `writePrints` +
 * `writeAssets`) vit ici ; l'identité (ledger → printKey) reste au provider.
 */
import {
  installCardFace,
  type InstallCardFaceOptions,
  type InstallCardFaceOutcome,
} from "./faceInstall";
import type {
  LocalPrintAssetWrite,
  LocalPrintsIndex,
  LocalPrintWrite,
} from "./localPrintsIndex";

export type PrintFaceInstall = InstallCardFaceOptions & {
  printKey: string;
  lang: string;
  /** Lien cité pour la face (défaut : l'URL téléchargée). */
  sourceUrl?: string;
};

export type PrintInstallBatch = {
  addPrint(row: LocalPrintWrite): void;
  /** Installe la face et la rattache à l'impression ; `null` = échec. */
  installFace(face: PrintFaceInstall): Promise<InstallCardFaceOutcome | null>;
  /** Écrit impressions puis faces ; `faces` = faces téléchargées. */
  commit(): { prints: number; titles: number; faces: number };
};

export function createPrintInstallBatch(
  index: LocalPrintsIndex,
): PrintInstallBatch {
  const printRows: LocalPrintWrite[] = [];
  const assets: LocalPrintAssetWrite[] = [];
  let faces = 0;

  return {
    addPrint(row) {
      printRows.push(row);
    },
    async installFace({ printKey, lang, sourceUrl, ...opts }) {
      const installed = await installCardFace(opts);
      if (!installed) return null;
      if (installed.downloaded) faces += 1;
      assets.push({
        printKey,
        lang,
        art: installed.art,
        sourceUrl: sourceUrl ?? opts.url,
      });
      return installed;
    },
    commit() {
      const written = printRows.length
        ? index.writePrints(printRows)
        : { prints: 0, titles: 0 };
      if (assets.length) index.writeAssets(assets);
      return { prints: written.prints, titles: written.titles, faces };
    },
  };
}
