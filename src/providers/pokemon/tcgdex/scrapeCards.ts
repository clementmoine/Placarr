/**
 * Moisson tcgdex → catalogue Pokémon local.
 *
 * Le pack Pokémon a été bâti pour extraire le foil du client TCG Live : son
 * stockage local dit *comment une carte brille*, pas *comment elle s'appelle*.
 * Mesuré le 2026-08-20 — `cards-index.json` tient 93 777 entrées et **zéro nom,
 * zéro rareté** ; ce sont des faces et des masques. L'identité des cartes venait
 * de l'API, en distant, si bien qu'une recherche par nom devait sortir sur le
 * réseau : 327 ms, contre 42 à 56 ms pour les packs qui lisent leur base.
 *
 * **Une requête par set**, pas une par carte. `/sets/{id}` rend la liste
 * complète de ses cartes avec leurs noms — deux cents sets par langue au lieu
 * de vingt mille fiches. C'est ce qui rend la moisson tenable, et poliment
 * courte pour l'hôte.
 *
 * Ce que ça ramène : identité, nom, image, nom de set/série, `releaseDate`
 * set. Pas la rareté (absente du brief) — voir `enrichCardDetails.ts`
 * (passe budgétée `/cards/{id}` au Sync).
 */
import { httpGet } from "@/lib/http/httpClient";

import {
  fillMissingImageBasesFromCdnProbe,
  backfillTcgdexMissingImageBasesFromCdn,
} from "./backfillCdnImageBases";
import {
  patchTcgdexSetCounts,
  tcgdexHarvestedSets,
  tcgdexSetIdsNeedingFrImageRefresh,
  tcgdexSetIdsNeedingJaImageRefresh,
  writeTcgdexSet,
  correctStoredTitles,
  removeUnpublishedTitles,
  type TcgdexPrintRow,
  type TcgdexTitleRow,
} from "./indexStore";
import { unpublishedTitleCount } from "./unpublishedTitles";
import { digitalOnlySetIds } from "./digitalOnly";
import { printKeyFromTcgdexIds, tcgdexCardDisplayName } from "./fetch";
import { adoptPublishedTcgdexSet, discoveredLocalId } from "./discoveredSets";
import { canonicalTcgdexSetId, normalizeTcgdexLocalId } from "./localSetIds";
import { sleep } from "@/lib/async";

const API_BASE = "https://api.tcgdex.net/v2";

/** Catalogue Dex : original JA + FR si existe + EN si dispo. */
export const TCGDEX_HARVEST_LANGUAGES = ["ja", "fr", "en"] as const;

type RawSetBrief = {
  id?: string;
  name?: string;
  cardCount?: { total?: number; official?: number };
};

type RawSetDetail = {
  id?: string;
  name?: string;
  releaseDate?: string;
  serie?: { id?: string; name?: string };
  cardCount?: { total?: number; official?: number };
  cards?: { id?: string; localId?: string; name?: string; image?: string }[];
};

export type HarvestTcgdexOptions = {
  languages?: readonly string[];
  /** Refait les sets déjà complets. Sans ça, seul le manquant est demandé. */
  force?: boolean;
  /** Politesse envers l'hôte, entre deux sets. */
  delayMs?: number;
  /** S'arrête après ce nombre de sets — pour une première passe de preuve. */
  limit?: number;
  onProgress?: (message: string) => void;
};

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const response = await httpGet<T>(url, { timeout: 30_000 });
    return (response.data ?? null) as T | null;
  } catch {
    return null;
  }
}

export async function harvestTcgdexCatalogue(
  opts: HarvestTcgdexOptions = {},
): Promise<{
  sets: number;
  skipped: number;
  prints: number;
  titles: number;
  /** Ce que l'API annonce mais ne rend pas. */
  emptyAtSource: string[];
  /** Sets dont l'identifiant interdit une clé de tirage. */
  unkeyable: string[];
  /** Sets numériques gardés avec `printed: false` (admin + filtre). */
  digitalOnly: string[];
  /** Bases CDN synthétisées (API sans `image`, asset présent). */
  cdnImageBackfill: number;
}> {
  const languages = opts.languages ?? TCGDEX_HARVEST_LANGUAGES;
  const delayMs = opts.delayMs ?? 200;
  const held = opts.force ? new Map<string, number>() : tcgdexHarvestedSets();
  const report = opts.onProgress ?? (() => {});

  let sets = 0;
  let skipped = 0;
  let cdnImageBackfill = 0;
  let prints = 0;
  let titles = 0;
  const emptyAtSource: string[] = [];
  const unkeyable: string[] = [];
  const digitalOnlyKept: string[] = [];

  /*
    Pocket / misc : garder en sqlite avec `printed: false`. Checklist / search
    les ignorent ; l'admin Catalogue les voit + filtre « Non imprimées ».
  */
  const digital = await digitalOnlySetIds();

  const needFrImages = new Set(tcgdexSetIdsNeedingFrImageRefresh());
  if (needFrImages.size > 0) {
    report(
      `${needFrImages.size} sets FR à re-moissonner (images encore EN/vides)`,
    );
  }
  const needJaImages = new Set(tcgdexSetIdsNeedingJaImageRefresh());
  if (needJaImages.size > 0) {
    report(
      `${needJaImages.size} sets JA à re-moissonner (aucun image_base_url)`,
    );
  }

  for (const language of languages) {
    const index = await fetchJson<RawSetBrief[]>(
      `${API_BASE}/${language}/sets`,
    );
    if (!index?.length) {
      emptyAtSource.push(`${language}:index`);
      continue;
    }
    report(`${language} : ${index.length} sets annoncés`);

    /*
      Les briefs `/sets` portent déjà `cardCount.official`. Une moisson ancienne
      a pu laisser `official_count` NULL : les labels retombaient sur `total`
      (158/158 au lieu de 158/128). On resynchronise les tailles sans retélécharger
      les cartes.
    */
    const countPatches = index.flatMap((brief) => {
      const remoteSetId = brief.id?.trim();
      if (!remoteSetId) return [];
      const setId = canonicalTcgdexSetId(remoteSetId) ?? remoteSetId;
      const official = brief.cardCount?.official;
      const total = brief.cardCount?.total;
      if (official == null && total == null) return [];
      return [
        {
          setId,
          lang: language,
          officialCount:
            typeof official === "number" && Number.isFinite(official)
              ? official
              : null,
          totalCount:
            typeof total === "number" && Number.isFinite(total) ? total : null,
        },
      ];
    });
    const patched = patchTcgdexSetCounts(countPatches);
    if (patched > 0) {
      report(`${language} : ${patched} tailles official/total à jour`);
    }

    let seen = 0;
    for (const brief of index) {
      const remoteSetId = brief.id?.trim();
      if (!remoteSetId) continue;
      let setId = canonicalTcgdexSetId(remoteSetId) ?? remoteSetId;
      if (opts.limit && seen >= opts.limit) break;
      seen += 1;

      /*
        Le compte annoncé sert de critère de complétude. Un set dont on tient
        déjà toutes les cartes n'est pas redemandé — c'est ce qui fait la
        différence entre un rattrapage et un recommencement. Un jeu qui sort
        encore ajoute des sets ; les anciens, eux, ne bougent plus.

        Exception FR : l'API gagne parfois les `image` après coup. Si le set FR
        n'a encore aucune URL `/fr/` alors que l'EN est rempli, on re-télécharge
        pour promouvoir les faces FR (upsert préfère déjà `/fr/`).
      */
      const isDigital =
        digital.has(remoteSetId.toLowerCase()) || digital.has(setId);
      if (isDigital) {
        digitalOnlyKept.push(`${language}:${remoteSetId}`);
      }

      const announced = brief.cardCount?.total ?? 0;
      const kept =
        held.get(`${setId}|${language}`) ??
        held.get(`${remoteSetId}|${language}`) ??
        0;
      // Les titres écartés à dessein ne sont pas un manque.
      const already =
        kept > 0 ? kept + unpublishedTitleCount(setId, language) : 0;
      const refreshFrImages =
        language === "fr" && needFrImages.has(setId.toLowerCase());
      const refreshJaImages =
        language === "ja" && needJaImages.has(setId.toLowerCase());
      if (
        !opts.force &&
        announced > 0 &&
        already >= announced &&
        !refreshFrImages &&
        !refreshJaImages
      ) {
        skipped += 1;
        continue;
      }

      if (delayMs > 0) await sleep(delayMs);
      const detail = await fetchJson<RawSetDetail>(
        `${API_BASE}/${language}/sets/${encodeURIComponent(remoteSetId)}`,
      );
      const cards = detail?.cards ?? [];
      if (cards.length === 0) {
        // L'API annonce un compte et ne rend rien : trou côté source, pas ici.
        emptyAtSource.push(`${language}:${remoteSetId}`);
        continue;
      }

      // Série entrée au catalogue avant que TCGdex la publie : même identifiant.
      if (already === 0) {
        const adopted = adoptPublishedTcgdexSet({
          remoteSetId,
          lang: language,
          cards: cards.map((card) => ({
            number: normalizeTcgdexLocalId(card.localId),
            title: card.name ?? "",
          })),
        });
        if (adopted) {
          report(`${language} : ${remoteSetId} rattaché à la série ${adopted}`);
          setId = adopted;
        }
      }

      const setName = detail?.name?.trim() || setId;
      const serieName = detail?.serie?.name?.trim() || null;
      const serieId = detail?.serie?.id?.trim() || null;
      const remoteCasedSetId = detail?.id?.trim() || remoteSetId;
      const printRows: TcgdexPrintRow[] = [];
      const titleRows: TcgdexTitleRow[] = [];

      for (const card of cards) {
        const providerId = card.id?.trim();
        const localId = discoveredLocalId(
          setId,
          normalizeTcgdexLocalId(card.localId),
        );
        const name = card.name?.trim();
        if (!providerId || !localId || !name) continue;
        const printKey = printKeyFromTcgdexIds(setId, localId);
        if (!printKey) continue;
        printRows.push({
          printKey,
          setId,
          localId,
          providerId,
          imageBaseUrl: card.image?.trim() || null,
          ...(isDigital ? { printed: false } : {}),
        });
        titleRows.push({
          printKey,
          lang: language,
          name: tcgdexCardDisplayName(name, localId),
          setName,
          serieName,
        });
      }

      /*
        JA (and other locales) often omit `card.image` while assets.tcgdex.net
        already hosts `/lang/{serie}/{Set}/{num}`. Probe once per set — never
        invent a base that 404s.
      */
      const filledFromCdn = await fillMissingImageBasesFromCdnProbe({
        lang: language,
        serieId,
        remoteSetId: remoteCasedSetId,
        prints: printRows,
      });
      cdnImageBackfill += filledFromCdn;

      if (printRows.length === 0) {
        /*
          Aucune clé constructible. Le tiret sépare le set du numéro dans une
          `printKey`, si bien qu'un identifiant qui en contient — `tk-ex-latia`,
          `P-A`, `2018sm-fr` — ne peut pas en produire. Ces cartes n'étaient pas
          davantage adressables par le chemin distant : c'est une limite du
          modèle d'identité, pas de cette moisson.
        */
        unkeyable.push(`${language}:${remoteSetId}`);
        continue;
      }

      const written = writeTcgdexSet({
        set: {
          setId,
          lang: language,
          name: setName,
          serieName,
          releasedAt: detail?.releaseDate?.trim() || null,
          totalCount: detail?.cardCount?.total ?? printRows.length,
          officialCount: detail?.cardCount?.official ?? null,
        },
        prints: printRows,
        titles: titleRows,
      });
      sets += 1;
      prints += written.prints;
      titles += written.titles;
      if (sets % 20 === 0) report(`   ${sets} sets moissonnés…`);
    }
  }

  const corrected = correctStoredTitles();
  if (corrected > 0) report(`${corrected} titres corrigés`);
  const removed = removeUnpublishedTitles();
  if (removed > 0) {
    report(`${removed} titres retirés : carte jamais publiée dans la langue`);
  }

  /*
    Sets skipped as « already complete » still need CDN bases when the API
    never published `image`. Catch those without re-downloading every set.
    JA-only: FR/EN briefs almost always ship `image` when the CDN has art.
  */
  if (languages.some((lang) => lang.trim().toLowerCase() === "ja")) {
    report("Pokémon : rattrapage CDN pour tirages JA sans image_base_url…");
    const backfill = await backfillTcgdexMissingImageBasesFromCdn({
      delayMs: Math.min(delayMs, 120),
      onProgress: report,
    });
    cdnImageBackfill += backfill.printsPatched;
  }

  report(
    `Pokémon : ${sets} sets écrits, ${skipped} déjà complets, ${titles} titres` +
      ` — ${emptyAtSource.length} vides à la source, ${unkeyable.length} sans clé possible,` +
      ` ${digitalOnlyKept.length} numériques (printed=false),` +
      ` ${cdnImageBackfill} bases CDN synthétisées`,
  );
  return {
    sets,
    skipped,
    prints,
    titles,
    emptyAtSource,
    unkeyable,
    digitalOnly: digitalOnlyKept,
    cdnImageBackfill,
  };
}
