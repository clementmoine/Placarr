"use client";

/**
 * La check-list d'une étagère — à l'écran, et sur papier.
 *
 * Une page à part plutôt qu'un panneau : c'est ce qui la rend **imprimable**.
 * Le navigateur sait déjà faire un PDF d'une page ; la mise en page d'impression
 * vit donc dans la feuille de style, et aucune dépendance n'est ajoutée pour
 * générer un document qu'on sait déjà produire.
 *
 * Une seule liste d'extensions, ordre de sortie. Le pourcentage et les conseils
 * d'achat portent l'état — pas un découpage « en cours / terminés / pas
 * commencés ».
 */
import { useParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
} from "react";
import { flushSync } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import {
  ArrowLeft,
  ChevronRight,
  FileDown,
  Loader2,
  Package,
  Printer,
  Search,
  Settings,
} from "lucide-react";

import {
  ambiguousChecklistPrintKeys,
  checklistShouldShowFinish,
} from "@/core/collect/checklist";
import { pullRateRank, pullRateScale } from "@/core/collect/buyPlan/pullRates";
import { pricesWithoutImputed } from "@/core/collect/buyPlan/withoutImputedPrices";
import {
  checklistMarkdownPresenceVisible,
  checklistSetHasVisibleCards,
  checklistSetsForMarkdown,
  checklistTextMatches,
  formatChecklistMarkdown,
  normalizeChecklistQuery,
} from "@/core/collect/checklistMarkdown";
import {
  DEFAULT_CHECKLIST_PREFS,
  readChecklistPrefs,
  writeChecklistPrefs,
} from "@/lib/client/checklistPrefs";
import { useHydrated } from "@/lib/client/hooks/useHydrated";
import { useImageFallback } from "@/lib/client/hooks/useImageFallback";
import { remoteImageDisplaySrc } from "@/core/enrich/media/remoteImageDisplay";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { printLanguageLabel } from "@/lib/shared/printLanguages";
import { cn } from "@/lib/shared/utils";
import { localizeFinishLabel } from "@/lib/text/finishLabel";
import { findFuzzySuggestions } from "@/lib/text/rankSuggestions";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import styles from "./checklist.module.css";
import { Advice as AdvicePanel, type SetAdvice } from "./AdvicePanel";
import { ChecklistHoverThumb } from "./ChecklistHoverThumb";
import { formatEuroCents } from "@/lib/money/formatEuros";

type ChecklistCardPresence = "owned" | "away" | "virtual" | "past" | "missing";

type ChecklistPrint = {
  printKey: string;
  reference: string;
  title: string;
  thumbnailUrl?: string | null;
  owned?: boolean;
  /** owned | away | virtual | past | missing. */
  presence?: ChecklistCardPresence;
  /** Présent en mode master set — une ligne par finition. */
  finish?: string | null;
  landscapeFace?: boolean;
  faceQuarterTurns?: 0 | 1 | 2 | 3;
  landscapePrint?: boolean;
};

type ChecklistSet = {
  id: string;
  label: string;
  group?: string | null;
  iconUrl?: string | null;
  iconUrls?: string[] | null;
  total: number;
  owned: number;
  away?: number;
  virtual?: number;
  covered?: number;
  completion: number;
  coveredCompletion?: number;
  cards: ChecklistPrint[];
  missing: ChecklistPrint[];
};

type ChecklistVisibilityPrefs = {
  showOwned: boolean;
  showAway: boolean;
  showPast: boolean;
  showVirtual: boolean;
};

/**
 * Compteur :
 * - `owned` + `away` toujours (encore à toi — Afficher ne fait que la liste) ;
 * - `virtual` seulement si Afficher les virtuelles (couverture scellé) ;
 * - `past` jamais.
 */
function checklistDisplayOwned(
  counts: { owned: number; away?: number; virtual?: number },
  prefs: Pick<ChecklistVisibilityPrefs, "showVirtual">,
): number {
  return (
    counts.owned +
    (counts.away ?? 0) +
    (prefs.showVirtual ? (counts.virtual ?? 0) : 0)
  );
}

function checklistDisplayCompletion(owned: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((owned / total) * 100);
}

type ChecklistResponse = {
  shelf: { id: string; name: string | null; slug: string | null };
  language: string | null;
  languages: string[];
  masterSet?: boolean;
  /** Copies sans `variant` — ignorées en master set. */
  untaggedOwned?: number;
  /** Hors master set : suggérer d'activer (tirages multi-finition possédés). */
  suggestMasterSet?: boolean;
  multiFinishOwned?: number;
  sets: ChecklistSet[];
  setsWithoutCatalogue: { id: string; label: string }[];
  advice: SetAdvice[];
  totals: {
    total: number;
    owned: number;
    away?: number;
    virtual?: number;
    covered?: number;
    completion: number;
    coveredCompletion?: number;
  };
};

/**
 * Les centimes ne s'affichent pas à l'utilisateur ; les euros, si — dans sa
 * langue.
 */
function useEuros() {
  const { locale } = useLocale();
  return useCallback(
    (cents: number) => formatEuroCents(cents, locale, { trimRoundCents: true }),
    [locale],
  );
}

function CompletionBar({ value }: { value: number }) {
  return (
    <div className={styles.bar} role="presentation">
      <div className={styles.barFill} style={{ width: `${value}%` }} />
    </div>
  );
}

function Advice(props: {
  advice: SetAdvice;
  cards: readonly ChecklistPrint[];
  showZeroSealedExpectation: boolean;
  showImputedPrices: boolean;
  virtualCoveredCount?: number;
  t: (key: string, values?: Record<string, string | number>) => string;
}) {
  return <AdvicePanel {...props} />;
}

function SetRow({
  set,
  advice,
  showOwned,
  showAway,
  showPast,
  showVirtual,
  alwaysShowFinishLabels,
  showPrices,
  showImputedPrices,
  showZeroSealedExpectation,
  searchQuery,
  forceExpand,
  t,
}: {
  set: ChecklistSet;
  advice?: SetAdvice;
  showOwned: boolean;
  showAway: boolean;
  showPast: boolean;
  showVirtual: boolean;
  alwaysShowFinishLabels: boolean;
  showPrices: boolean;
  showImputedPrices: boolean;
  showZeroSealedExpectation: boolean;
  searchQuery: string;
  /**
   * Impression : monter toutes les cartes dans le DOM. Sinon Masters (7k+)
   * plantait la page en peignant chaque ligne repliée avec `display: none`.
   */
  forceExpand: boolean;
  t: (key: string, values?: Record<string, string | number>) => string;
}) {
  const euros = useEuros();
  const searching = Boolean(searchQuery);
  const setMatches = searching
    ? checklistTextMatches(searchQuery, set.label, set.group, set.id)
    : false;
  const [open, setOpen] = useState(false);
  /*
    Chevron seulement s'il y a une ligne visible. Un set complet (aucune
    manquante) restait dépliable dès qu'une case Afficher était cochée,
    même quand ce set n'avait aucune carte de ce type — le panneau s'ouvrait
    vide.
  */
  const expandable = useMemo(
    () =>
      checklistSetHasVisibleCards(
        set,
        { showOwned, showAway, showPast, showVirtual },
        searchQuery,
      ),
    [set, showOwned, showAway, showPast, showVirtual, searchQuery],
  );
  /*
    Ne monter la liste que si le set est ouvert, en recherche, ou à
    l'impression. Masters (~7k cartes) plantait en peignant chaque ligne
    repliée (`display: none` ne retire pas les nœuds du DOM).
  */
  const shouldMountCards = forceExpand || open || searching;
  const visibility: ChecklistVisibilityPrefs = useMemo(
    () => ({ showOwned, showAway, showPast, showVirtual }),
    [showOwned, showAway, showPast, showVirtual],
  );
  const displayOwned = checklistDisplayOwned(set, visibility);
  const displayCompletion = checklistDisplayCompletion(displayOwned, set.total);

  const rows = useMemo(() => {
    if (!shouldMountCards) return [];
    /*
      Les cases Afficher pilotent la liste. Les manquantes restent toujours
      visibles. Recherche : même pool (pas de contournement des filtres).
    */
    const asRow = (row: ChecklistPrint): ChecklistPrint => {
      const presence = row.presence ?? (row.owned ? "owned" : "missing");
      return {
        ...row,
        owned: presence === "owned",
        presence,
      };
    };
    const cards = (set.cards ?? set.missing).map(asRow);
    const pool = cards.filter((card) =>
      checklistMarkdownPresenceVisible(
        card.presence ?? (card.owned ? "owned" : "missing"),
        visibility,
      ),
    );
    if (!searching || setMatches) return pool;
    return pool.filter((card) =>
      checklistTextMatches(
        searchQuery,
        card.reference,
        card.title,
        card.printKey,
        card.finish,
      ),
    );
  }, [
    shouldMountCards,
    set.cards,
    set.missing,
    visibility,
    searching,
    searchQuery,
    setMatches,
  ]);

  /*
    Finition affichée seulement s'il y a ambiguïté (plusieurs lignes master
    set pour le même printKey). Calculé sur tout le set, pas sur le pool
    filtré — une foil manquante reste étiquetée si la normale existe aussi.
  */
  const ambiguousFinishes = useMemo(
    () => ambiguousChecklistPrintKeys(set.cards ?? set.missing),
    [set.cards, set.missing],
  );

  const listOpen = forceExpand || (searching ? rows.length > 0 : open);
  const imputedPrices = advice?.imputedPrices ?? {};
  const prices = showImputedPrices
    ? (advice?.prices ?? {})
    : pricesWithoutImputed(advice?.prices ?? {}, imputedPrices);
  const sealedSources = advice?.sealedSources ?? {};
  const packsPerHit = advice?.packsPerHit;
  /* Niveaux de rareté relatifs au set (rang parmi ses « 1 sur N »). */
  const rateScale = useMemo(
    () => pullRateScale(packsPerHit ?? {}),
    [packsPerHit],
  );
  const iconCandidates = useMemo(() => {
    const out: string[] = [];
    for (const url of set.iconUrls ?? []) {
      const trimmed = url?.trim();
      if (trimmed && !out.includes(trimmed)) out.push(trimmed);
    }
    const primary = set.iconUrl?.trim();
    if (primary && !out.includes(primary)) out.unshift(primary);
    return out;
  }, [set.iconUrl, set.iconUrls]);
  const { src: iconSrc, advance: advanceIcon } =
    useImageFallback(iconCandidates);
  return (
    <li className={styles.setRow}>
      <button
        type="button"
        className={styles.setHead}
        onClick={() => expandable && !searching && setOpen((v) => !v)}
        aria-expanded={expandable ? listOpen : undefined}
        disabled={searching ? rows.length === 0 : !expandable}
      >
        <ChevronRight
          className={cn(
            styles.chevron,
            expandable && listOpen && styles.chevronOpen,
            !expandable && styles.chevronHidden,
          )}
          aria-hidden
        />
        {iconSrc ? (
          // eslint-disable-next-line @next/next/no-img-element -- CDN set glyph; chain on 404
          <img
            key={iconSrc}
            src={remoteImageDisplaySrc(iconSrc)}
            alt=""
            className={styles.setIcon}
            width={24}
            height={24}
            loading="lazy"
            decoding="async"
            onError={advanceIcon}
          />
        ) : null}
        <span className={styles.setLabel}>{set.label}</span>
        <span className={styles.setCount}>
          {t("items.checklistOwnedOf", {
            owned: displayOwned,
            total: set.total,
          })}
        </span>
        <CompletionBar value={displayCompletion} />
        <span className={styles.setPct}>{displayCompletion}%</span>
      </button>

      {/*
        Les cartes sont dépliées à l'écran et **toujours visibles à
        l'impression** : une check-list papier qu'il faut déplier n'en est pas
        une.
      */}
      {showPrices &&
        advice &&
        set.missing.length > 0 &&
        listOpen &&
        !searching && (
          <Advice
            advice={advice}
            cards={set.missing}
            showZeroSealedExpectation={showZeroSealedExpectation}
            showImputedPrices={showImputedPrices}
            virtualCoveredCount={showVirtual ? (set.virtual ?? 0) : 0}
            t={t}
          />
        )}

      {listOpen && rows.length > 0 && (
        <ol className={cn(styles.missing, styles.missingOpen)}>
          {rows.map((row) => {
            // Cote + sources scellées aussi pour les cartes déjà possédées.
            const priceCents = showPrices
              ? (prices[row.printKey] ?? null)
              : null;
            const priceImputed =
              showImputedPrices &&
              priceCents != null &&
              imputedPrices[row.printKey] === true;
            const sources = sealedSources[row.printKey] ?? [];
            const rate = showPrices
              ? (packsPerHit?.[row.printKey] ?? null)
              : null;
            const rarity = rate != null ? pullRateRank(rate, rateScale) : null;
            const sealedLabel =
              sources.length > 0
                ? sources.map((source) => source.name).join(" · ")
                : "";
            const presence = row.presence ?? (row.owned ? "owned" : "missing");
            return (
              <li
                key={`${row.printKey}|${row.finish ?? ""}`}
                className={cn(
                  styles.missingRow,
                  presence === "owned" && styles.missingOwned,
                  (presence === "past" || presence === "away") &&
                    styles.missingPast,
                  presence === "virtual" && styles.missingVirtual,
                )}
              >
                <span
                  className={cn(
                    styles.checkbox,
                    presence === "owned" && styles.checkboxOn,
                    (presence === "past" || presence === "away") &&
                      styles.checkboxMixed,
                    presence === "virtual" && styles.checkboxVirtual,
                  )}
                  aria-hidden
                />
                {row.thumbnailUrl ? (
                  <ChecklistHoverThumb
                    src={row.thumbnailUrl}
                    className={styles.thumb}
                    landscapeFace={row.landscapeFace}
                    faceQuarterTurns={row.faceQuarterTurns}
                    landscapePrint={row.landscapePrint}
                  />
                ) : (
                  <span className={styles.thumbPlaceholder} aria-hidden />
                )}
                <span className={styles.ref}>{row.reference}</span>
                <span className={styles.name}>
                  {row.title}
                  {presence === "away" ? (
                    <span className={styles.awayBadge}>
                      {t("items.checklistAway")}
                    </span>
                  ) : null}
                  {presence === "past" ? (
                    <span className={styles.pastBadge}>
                      {t("items.checklistAlreadyHad")}
                    </span>
                  ) : null}
                  {presence === "virtual" ? (
                    <span className={styles.virtualBadge}>
                      {t("items.checklistVirtual")}
                    </span>
                  ) : null}
                </span>
                <span className={styles.cardMeta}>
                  {checklistShouldShowFinish({
                    printKey: row.printKey,
                    finish: row.finish,
                    ambiguous: ambiguousFinishes,
                    onlyWhenAmbiguous: !alwaysShowFinishLabels,
                  }) ? (
                    <span className={styles.finish}>
                      {localizeFinishLabel(row.finish!, t)}
                    </span>
                  ) : null}
                  {sources.length > 0 && (
                    <span
                      className={styles.cardSources}
                      title={t("items.checklistInSealed", {
                        products: sealedLabel,
                      })}
                      aria-label={t("items.checklistInSealed", {
                        products: sealedLabel,
                      })}
                    >
                      {sources.some((source) => source.imageUrl) ? (
                        <span className={styles.cardSourcesThumbs}>
                          {sources
                            .slice(0, 3)
                            .map((source) =>
                              source.imageUrl ? (
                                <ChecklistHoverThumb
                                  key={source.slug}
                                  src={source.imageUrl}
                                  className={styles.cardSourceThumb}
                                  variant="product"
                                />
                              ) : null,
                            )}
                        </span>
                      ) : (
                        <Package
                          className={styles.cardSourcesIcon}
                          aria-hidden
                        />
                      )}
                    </span>
                  )}
                  {rate != null && rarity != null && (
                    <span
                      className={styles.cardRarity}
                      style={
                        {
                          "--fill": `${Math.round(rarity.position * 100)}%`,
                        } as CSSProperties
                      }
                      title={t("items.checklistPullRate", {
                        rank: rarity.rank,
                        count: rarity.count,
                        packs: rate,
                      })}
                      aria-label={t("items.checklistPullRate", {
                        rank: rarity.rank,
                        count: rarity.count,
                        packs: rate,
                      })}
                    />
                  )}
                  {priceCents != null && (
                    <span
                      className={cn(
                        styles.cardPrice,
                        priceImputed && styles.cardPriceImputed,
                      )}
                      title={
                        priceImputed
                          ? t("items.checklistPriceImputedTitle")
                          : undefined
                      }
                    >
                      {priceImputed
                        ? `~${euros(priceCents)}`
                        : euros(priceCents)}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </li>
  );
}

export default function ChecklistPage() {
  const euros = useEuros();
  const params = useParams<{ shelfId: string }>();
  const shelfId = params?.shelfId ?? "";
  const { t } = useLocale();
  const [language, setLanguage] = useState<string | null>(null);
  /*
    Par défaut : toute la liste (possédées comprises) — cote et provenance
    scellée restent utiles même cochées. Décocher pour ne chasser que les
    manquantes. Préférence mémorisée par étagère (localStorage).
  */
  const [showOwned, setShowOwned] = useState(DEFAULT_CHECKLIST_PREFS.showOwned);
  const [showAway, setShowAway] = useState(DEFAULT_CHECKLIST_PREFS.showAway);
  const [showPast, setShowPast] = useState(DEFAULT_CHECKLIST_PREFS.showPast);
  const [showVirtual, setShowVirtual] = useState(
    DEFAULT_CHECKLIST_PREFS.showVirtual,
  );
  /*
    Master set : chaque finition (normale / foil / …) est une case. Posséder
    la foil ne coche pas la normale. Off par défaut en début de licence ;
    mémorisé par étagère.
  */
  const [masterSet, setMasterSet] = useState(DEFAULT_CHECKLIST_PREFS.masterSet);
  const [masterSetSuggestDismissed, setMasterSetSuggestDismissed] = useState(
    DEFAULT_CHECKLIST_PREFS.masterSetSuggestDismissed,
  );
  const [alwaysShowFinishLabels, setAlwaysShowFinishLabels] = useState(
    DEFAULT_CHECKLIST_PREFS.alwaysShowFinishLabels,
  );
  const [showPrices, setShowPrices] = useState(
    DEFAULT_CHECKLIST_PREFS.showPrices,
  );
  const [showImputedPrices, setShowImputedPrices] = useState(
    DEFAULT_CHECKLIST_PREFS.showImputedPrices,
  );
  const [showZeroSealedExpectation, setShowZeroSealedExpectation] = useState(
    DEFAULT_CHECKLIST_PREFS.showZeroSealedExpectation,
  );
  const [search, setSearch] = useState("");
  /** Déplie tous les sets le temps d'imprimer (sinon les cartes ne sont pas dans le DOM). */
  const [printing, setPrinting] = useState(false);
  const searchQuery = useMemo(() => normalizeChecklistQuery(search), [search]);

  /* Préférences relues (localStorage) après hydratation et à chaque étagère. */
  const hydrated = useHydrated();
  const [prefsLoadedFor, setPrefsLoadedFor] = useState<string | null>(null);
  if (hydrated && prefsLoadedFor !== shelfId) {
    const prefs = readChecklistPrefs(shelfId);
    setPrefsLoadedFor(shelfId);
    setShowOwned(prefs.showOwned);
    setShowAway(prefs.showAway);
    setShowPast(prefs.showPast);
    setShowVirtual(prefs.showVirtual);
    setMasterSet(prefs.masterSet);
    setMasterSetSuggestDismissed(prefs.masterSetSuggestDismissed);
    setAlwaysShowFinishLabels(prefs.alwaysShowFinishLabels);
    setShowPrices(prefs.showPrices);
    setShowImputedPrices(prefs.showImputedPrices);
    setShowZeroSealedExpectation(prefs.showZeroSealedExpectation);
  }
  const prefsReady = prefsLoadedFor === shelfId;

  useEffect(() => {
    if (!prefsReady || !shelfId) return;
    writeChecklistPrefs(shelfId, {
      showOwned,
      showAway,
      showPast,
      showVirtual,
      masterSet,
      masterSetSuggestDismissed,
      alwaysShowFinishLabels,
      showPrices,
      showImputedPrices,
      showZeroSealedExpectation,
    });
  }, [
    shelfId,
    showOwned,
    showAway,
    showPast,
    showVirtual,
    masterSet,
    masterSetSuggestDismissed,
    alwaysShowFinishLabels,
    showPrices,
    showImputedPrices,
    showZeroSealedExpectation,
    prefsReady,
  ]);

  useEffect(() => {
    const onBefore = () => {
      flushSync(() => setPrinting(true));
    };
    const onAfter = () => setPrinting(false);
    window.addEventListener("beforeprint", onBefore);
    window.addEventListener("afterprint", onAfter);
    return () => {
      window.removeEventListener("beforeprint", onBefore);
      window.removeEventListener("afterprint", onAfter);
    };
  }, []);

  const { data, isLoading } = useQuery({
    queryKey: ["checklist", shelfId, language, masterSet],
    queryFn: async (): Promise<ChecklistResponse> => {
      const params = new URLSearchParams();
      if (language) params.set("language", language);
      if (masterSet) params.set("masterSet", "1");
      const query = params.toString();
      const url = `/api/shelves/${encodeURIComponent(shelfId)}/checklist${
        query ? `?${query}` : ""
      }`;
      const response = await fetch(url);
      if (!response.ok) throw new Error(String(response.status));
      return (await response.json()) as ChecklistResponse;
    },
    enabled: Boolean(shelfId) && prefsReady,
  });

  /*
    Étagère vide : l'API n'a pas de langue dominante. On part sur la première
    annoncée (souvent `fr` pour Masters) pour ne pas mélanger les territoires.
  */
  if (language == null && data?.languages?.length) {
    setLanguage(
      data.language ??
        (data.languages.includes("fr") ? "fr" : data.languages[0]!),
    );
  }

  const advice = data?.advice;
  const adviceBySet = useMemo(
    () => new Map((advice ?? []).map((row) => [row.setId, row])),
    [advice],
  );

  const visibilityPrefs: ChecklistVisibilityPrefs = useMemo(
    () => ({ showOwned, showAway, showPast, showVirtual }),
    [showOwned, showAway, showPast, showVirtual],
  );

  const allSets = data?.sets;
  const filteredSets = useMemo(() => {
    if (!allSets?.length) return [];
    if (!searchQuery) return allSets;
    return allSets.filter((set) => {
      if (checklistTextMatches(searchQuery, set.label, set.group, set.id)) {
        return true;
      }
      const cards = set.cards?.length ? set.cards : set.missing;
      return cards.some((card) => {
        const presence = card.presence ?? (card.owned ? "owned" : "missing");
        if (!checklistMarkdownPresenceVisible(presence, visibilityPrefs))
          return false;
        return checklistTextMatches(
          searchQuery,
          card.reference,
          card.title,
          card.printKey,
          card.finish,
        );
      });
    });
  }, [allSets, searchQuery, visibilityPrefs]);
  const setsWithoutCatalogue = data?.setsWithoutCatalogue;
  const filteredSetsWithoutCatalogue = useMemo(
    () =>
      (setsWithoutCatalogue ?? []).filter((set) =>
        checklistTextMatches(searchQuery, set.label, set.id),
      ),
    [setsWithoutCatalogue, searchQuery],
  );
  const checklistSuggestions = useMemo(() => {
    if (
      searchQuery.length < 3 ||
      /\p{N}/u.test(searchQuery) ||
      filteredSets.length > 0 ||
      filteredSetsWithoutCatalogue.length > 0
    ) {
      return [];
    }

    const labels = new Set(
      (setsWithoutCatalogue ?? []).map((set) => set.label),
    );
    for (const set of allSets ?? []) {
      labels.add(set.label);
      for (const card of set.cards?.length ? set.cards : set.missing) {
        const presence = card.presence ?? (card.owned ? "owned" : "missing");
        if (
          card.title &&
          checklistMarkdownPresenceVisible(presence, visibilityPrefs)
        ) {
          labels.add(card.title);
        }
      }
    }

    return findFuzzySuggestions([...labels], search, (label) => label).slice(
      0,
      5,
    );
  }, [
    allSets,
    filteredSets.length,
    filteredSetsWithoutCatalogue.length,
    search,
    searchQuery,
    setsWithoutCatalogue,
    visibilityPrefs,
  ]);

  const downloadMarkdown = useCallback(() => {
    if (!data) return;
    const langCode = data.language?.trim().toLowerCase() || "";
    const languageLabel = langCode ? printLanguageLabel(langCode).name : null;
    const setsForMd = data.sets.map((set) => {
      if (!showPrices) return set;
      const advice = adviceBySet.get(set.id);
      const prices = advice?.prices;
      if (!prices || Object.keys(prices).length === 0) return set;
      const imputed = advice?.imputedPrices ?? {};
      const visible = showImputedPrices
        ? prices
        : pricesWithoutImputed(prices, imputed);
      const labels: Record<string, string> = {};
      for (const [printKey, cents] of Object.entries(visible)) {
        if (typeof cents === "number" && Number.isFinite(cents)) {
          labels[printKey] =
            showImputedPrices && imputed[printKey] === true
              ? `~${euros(cents)}`
              : euros(cents);
        }
      }
      return { ...set, prices: labels };
    });
    const markdown = formatChecklistMarkdown({
      shelfName: data.shelf.name,
      language: data.language,
      languageLabel,
      totals: {
        owned: data.totals.owned + (data.totals.away ?? 0),
        total: data.totals.total,
        completion: data.totals.completion,
      },
      sets: checklistSetsForMarkdown(
        setsForMd,
        { showOwned, showAway, showPast, showVirtual },
        (finish) => localizeFinishLabel(finish, t),
        !alwaysShowFinishLabels,
        (presence) => {
          if (presence === "away") return t("items.checklistAway");
          if (presence === "past") return t("items.checklistAlreadyHad");
          if (presence === "virtual") return t("items.checklistVirtual");
          return null;
        },
      ),
      setsWithoutCatalogue: data.setsWithoutCatalogue,
    });
    const slug =
      data.shelf.slug?.trim() ||
      data.shelf.name?.trim().toLowerCase().replace(/\s+/g, "-") ||
      "checklist";
    const langSuffix = langCode ? `-${langCode}` : "";
    const blob = new Blob([markdown], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${slug}${langSuffix}-checklist.md`;
    anchor.click();
    URL.revokeObjectURL(url);
  }, [
    data,
    showOwned,
    showAway,
    showPast,
    showVirtual,
    alwaysShowFinishLabels,
    showPrices,
    showImputedPrices,
    adviceBySet,
    euros,
    t,
  ]);

  return (
    <TooltipPrimitive.Provider
      delayDuration={220}
      skipDelayDuration={0}
      disableHoverableContent
    >
      <main className={styles.page}>
        <header className={styles.header}>
          <div className={styles.topBar}>
            <a
              href={`/shelves/${encodeURIComponent(shelfId)}`}
              className={styles.back}
            >
              <ArrowLeft className="size-4" aria-hidden />
              {data?.shelf.name ?? ""}
            </a>

            <div className={styles.topActions}>
              <button
                type="button"
                onClick={downloadMarkdown}
                className={styles.iconBtn}
                disabled={!data || data.totals.total === 0}
                title={t("items.checklistExportMarkdown")}
                aria-label={t("items.checklistExportMarkdown")}
              >
                <FileDown className="size-4" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => {
                  flushSync(() => setPrinting(true));
                  window.print();
                  setPrinting(false);
                }}
                className={styles.iconBtn}
                title={t("items.checklistPrint")}
                aria-label={t("items.checklistPrint")}
              >
                <Printer className="size-4" aria-hidden />
              </button>
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className={styles.settingsBtn}
                    title={t("items.checklistSettings")}
                    aria-label={t("items.checklistSettings")}
                  >
                    <Settings className="size-4" aria-hidden />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-72">
                  <DropdownMenuLabel>
                    {t("items.checklistSettings")}
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuCheckboxItem
                    checked={showOwned}
                    onCheckedChange={(checked) =>
                      setShowOwned(checked === true)
                    }
                  >
                    {t("items.checklistShowOwned")}
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuCheckboxItem
                    checked={showAway}
                    onCheckedChange={(checked) => setShowAway(checked === true)}
                  >
                    {t("items.checklistShowAway")}
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuCheckboxItem
                    checked={showPast}
                    onCheckedChange={(checked) => setShowPast(checked === true)}
                  >
                    {t("items.checklistShowPast")}
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuCheckboxItem
                    checked={showVirtual}
                    onCheckedChange={(checked) =>
                      setShowVirtual(checked === true)
                    }
                  >
                    {t("items.checklistShowVirtual")}
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuCheckboxItem
                    checked={masterSet}
                    onCheckedChange={(checked) => {
                      const on = checked === true;
                      setMasterSet(on);
                      if (on) setMasterSetSuggestDismissed(true);
                    }}
                  >
                    {t("items.checklistMasterSet")}
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuCheckboxItem
                    checked={alwaysShowFinishLabels}
                    disabled={!masterSet}
                    onCheckedChange={(checked) =>
                      setAlwaysShowFinishLabels(checked === true)
                    }
                  >
                    {t("items.checklistAlwaysShowFinishLabels")}
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuCheckboxItem
                    checked={showPrices}
                    onCheckedChange={(checked) =>
                      setShowPrices(checked === true)
                    }
                  >
                    {t("items.checklistShowPrices")}
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuCheckboxItem
                    checked={showImputedPrices}
                    disabled={!showPrices}
                    onCheckedChange={(checked) =>
                      setShowImputedPrices(checked === true)
                    }
                  >
                    {t("items.checklistShowImputedPrices")}
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuCheckboxItem
                    checked={showZeroSealedExpectation}
                    disabled={!showPrices}
                    onCheckedChange={(checked) =>
                      setShowZeroSealedExpectation(checked === true)
                    }
                  >
                    {t("items.checklistShowZeroSealedExpectation")}
                  </DropdownMenuCheckboxItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          <div className={styles.hero}>
            <div className={styles.heroText}>
              <h1 className={styles.title}>{t("items.checklistTitle")}</h1>
              <p className={styles.subtitle}>{t("items.checklistSubtitle")}</p>
            </div>
            {data && (
              <div className={styles.totals}>
                <strong>
                  {t("items.checklistOwnedOf", {
                    owned: checklistDisplayOwned(data.totals, { showVirtual }),
                    total: data.totals.total,
                  })}
                </strong>
                <CompletionBar
                  value={checklistDisplayCompletion(
                    checklistDisplayOwned(data.totals, { showVirtual }),
                    data.totals.total,
                  )}
                />
                <span className={styles.totalsPct}>
                  {checklistDisplayCompletion(
                    checklistDisplayOwned(data.totals, { showVirtual }),
                    data.totals.total,
                  )}
                  %
                </span>
              </div>
            )}
          </div>

          <div className={styles.toolbar}>
            <label className={styles.search}>
              <Search className={styles.searchIcon} aria-hidden />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t("items.checklistSearch")}
                aria-label={t("items.checklistSearch")}
                className={styles.searchInput}
              />
            </label>
            {(data?.languages.length ?? 0) > 1 && (
              <select
                value={language ?? data?.language ?? ""}
                onChange={(event) => setLanguage(event.target.value)}
                aria-label={t("items.checklistLanguage")}
                className={styles.select}
              >
                {data?.languages.map((code) => {
                  const label = printLanguageLabel(code);
                  return (
                    <option key={code} value={code}>
                      {label.flag} {label.name}
                    </option>
                  );
                })}
              </select>
            )}
          </div>

          {data && masterSet && (data.untaggedOwned ?? 0) > 0 && (
            <p className={styles.untaggedHint}>
              {t("items.checklistUntaggedOwned", {
                count: data.untaggedOwned ?? 0,
              })}
            </p>
          )}
          {data &&
            !masterSet &&
            data.suggestMasterSet &&
            !masterSetSuggestDismissed && (
              <div className={styles.suggestMasterSet} role="status">
                <p className={styles.suggestMasterSetText}>
                  {t("items.checklistMasterSetSuggest", {
                    count: data.multiFinishOwned ?? 0,
                  })}
                </p>
                <div className={styles.suggestMasterSetActions}>
                  <button
                    type="button"
                    className={styles.suggestMasterSetEnable}
                    onClick={() => {
                      setMasterSet(true);
                      setMasterSetSuggestDismissed(true);
                    }}
                  >
                    {t("items.checklistMasterSetSuggestEnable")}
                  </button>
                  <button
                    type="button"
                    className={styles.suggestMasterSetDismiss}
                    onClick={() => setMasterSetSuggestDismissed(true)}
                  >
                    {t("items.checklistMasterSetSuggestDismiss")}
                  </button>
                </div>
              </div>
            )}
        </header>

        {isLoading && (
          <p className={styles.loading}>
            <Loader2 className="size-4 animate-spin" aria-hidden />
          </p>
        )}

        {data && data.totals.total === 0 && !isLoading && (
          <p className={styles.empty}>{t("items.checklistEmpty")}</p>
        )}

        {data &&
          data.sets.length > 0 &&
          filteredSets.length === 0 &&
          filteredSetsWithoutCatalogue.length === 0 &&
          searchQuery && (
            <div className={styles.empty}>
              <p>{t("items.checklistSearchNoResults")}</p>
              {checklistSuggestions.length > 0 && (
                <ul className="mt-2 flex flex-wrap justify-center gap-2">
                  {checklistSuggestions.map((label) => (
                    <li key={label}>
                      <button
                        type="button"
                        className="rounded-md border border-border px-2 py-1 text-foreground hover:bg-accent"
                        onClick={() => setSearch(label)}
                      >
                        {label}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

        {data && filteredSets.length > 0 && (
          <section className={styles.group}>
            <ul className={styles.setList}>
              {filteredSets.map((set) => (
                <SetRow
                  key={set.id}
                  set={set}
                  advice={adviceBySet.get(set.id)}
                  showOwned={showOwned}
                  showAway={showAway}
                  showPast={showPast}
                  showVirtual={showVirtual}
                  alwaysShowFinishLabels={alwaysShowFinishLabels}
                  showPrices={showPrices}
                  showImputedPrices={showImputedPrices}
                  showZeroSealedExpectation={showZeroSealedExpectation}
                  searchQuery={searchQuery}
                  forceExpand={printing}
                  t={t}
                />
              ))}
            </ul>
          </section>
        )}

        {/*
        Ce que le catalogue ne tient pas se dit, il ne se tait pas : un set
        absent n'est pas un set complet, et la check-list ne peut pas mesurer
        ce qu'elle ignore.
      */}
        {filteredSetsWithoutCatalogue.length > 0 && (
          <section className={styles.group}>
            <h2 className={styles.groupTitle}>
              {t("items.checklistNoCatalogue")}
              <span className={styles.groupCount}>
                {filteredSetsWithoutCatalogue.length}
              </span>
            </h2>
            <p className={styles.hint}>{t("items.checklistNoCatalogueHint")}</p>
            <ul className={styles.plainList}>
              {filteredSetsWithoutCatalogue.map((set) => (
                <li key={set.id}>{set.label}</li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </TooltipPrimitive.Provider>
  );
}
