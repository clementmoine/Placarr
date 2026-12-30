"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { RemoteImage } from "@/components/RemoteImage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatAppDate } from "@/core/locale/intl";
import { getPrintRelations } from "@/lib/api/printRelations";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { cn } from "@/lib/shared/utils";
import type {
  LocalizedText,
  RelatedPrintDto,
  RelationDeckDto,
  RelationFacetDto,
  RelationProof,
  RelationRowDto,
} from "@/types/cardRelations";

/** Rangée dépliée : le plafond de la route. */
const EXPANDED_LIMIT = 240;

type Card = { printKey: string; type: string; language?: string | null };

/** Le texte dans la langue de l'app, sinon en anglais, sinon ce qui existe. */
function localized(text: LocalizedText | null, locale: string): string {
  if (!text) return "";
  return text[locale] ?? text.en ?? Object.values(text)[0] ?? "";
}

const facetId = (facet: { kind: string; key: string }) =>
  `${facet.kind}:${facet.key}`;

function PrintTile({ print }: { print: RelatedPrintDto }) {
  const { t } = useLocale();
  const tile = (
    <>
      <div
        className={cn(
          "relative aspect-[5/7] w-full overflow-hidden rounded-lg border bg-card/50 shadow-sm",
          print.owned ? "border-primary/60" : "border-border/70",
        )}
      >
        {print.imageUrl ? (
          <RemoteImage
            src={print.imageUrl}
            alt=""
            fill
            sizes="128px"
            className={cn("object-contain", !print.owned && "opacity-60")}
          />
        ) : (
          <span className="flex h-full items-center justify-center p-2 text-center text-xs text-muted-foreground">
            {print.reference}
          </span>
        )}
        {print.quantity ? (
          <Badge variant="secondary" className="absolute right-1 top-1">
            × {print.quantity}
          </Badge>
        ) : null}
        {print.owned ? (
          <Badge className="absolute bottom-1 left-1">
            {t("items.relations.owned")}
          </Badge>
        ) : null}
      </div>
      <span className="line-clamp-2 text-xs font-medium leading-snug">
        {print.title}
      </span>
      <span className="line-clamp-2 text-xs text-muted-foreground">
        {[print.setLabel, print.reference].filter(Boolean).join(" · ")}
      </span>
      {print.proof.basis === "deduced" ? (
        <Badge variant="outline">{t("items.relations.deduced")}</Badge>
      ) : null}
    </>
  );
  const className = "flex w-28 shrink-0 flex-col gap-1 sm:w-32";
  return print.owned ? (
    <Link href={print.owned.path} className={className}>
      {tile}
    </Link>
  ) : (
    <div className={className}>{tile}</div>
  );
}

function RelationRow({
  row,
  title,
  card,
  facets,
}: {
  row: RelationRowDto;
  title: string;
  card: Card;
  /** Critères de la rangée, quand elle vient d'une recherche. */
  facets?: readonly RelationFacetDto[];
}) {
  const { t } = useLocale();
  const [expanded, setExpanded] = useState(false);
  const full = useQuery({
    queryKey: ["print-relations", card, "all", row.id, facets],
    queryFn: ({ signal }) =>
      getPrintRelations(
        {
          ...card,
          ...(facets ? { facets } : { row: row.id }),
          limit: EXPANDED_LIMIT,
        },
        signal,
      ),
    enabled: expanded,
    staleTime: 60_000,
  });
  const prints = (expanded && full.data?.rows[0]?.prints) || row.prints;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-bold tracking-tight">{title}</h3>
          <p className="text-sm text-muted-foreground">
            {t("items.relations.ownedOf", {
              owned: row.ownedTotal,
              total: row.total,
            })}
          </p>
        </div>
        {row.total > row.prints.length ? (
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={expanded}
            disabled={expanded && full.isLoading}
            onClick={() => setExpanded((open) => !open)}
          >
            {t(expanded ? "items.relations.less" : "items.viewAll")}
          </Button>
        ) : null}
      </div>
      <div
        className={cn(
          "flex gap-3",
          expanded ? "flex-wrap" : "overflow-x-auto pb-3 scrollbar-thin",
        )}
      >
        {prints.map((print) => (
          <PrintTile
            key={`${print.printKey}|${print.language ?? ""}`}
            print={print}
          />
        ))}
      </div>
      {expanded && !full.isLoading && row.total > EXPANDED_LIMIT ? (
        <p className="text-sm text-muted-foreground">
          {t("items.relations.capped", { count: EXPANDED_LIMIT })}
        </p>
      ) : null}
    </section>
  );
}

/** Encres, traits, univers… : on en coche plusieurs, on voit qui les a tous. */
function DeckFacets({
  facets,
  card,
}: {
  facets: readonly RelationFacetDto[];
  card: Card;
}) {
  const { t, locale } = useLocale();
  const [picked, setPicked] = useState<readonly string[]>([]);
  const chosen = facets.filter((facet) => picked.includes(facetId(facet)));
  const found = useQuery({
    queryKey: ["print-relations", card, "facets", chosen],
    queryFn: ({ signal }) =>
      getPrintRelations({ ...card, facets: chosen }, signal),
    enabled: chosen.length > 0,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
  const row = chosen.length > 0 ? found.data?.rows[0] : undefined;
  const byKind = new Map<string, RelationFacetDto[]>();
  for (const facet of facets) {
    byKind.set(facet.kind, [...(byKind.get(facet.kind) ?? []), facet]);
  }

  return (
    <section className="flex flex-col gap-3">
      <div>
        <h3 className="text-lg font-bold tracking-tight">
          {t("items.relations.deckTitle")}
        </h3>
        <p className="text-sm text-muted-foreground">
          {t("items.relations.deckHint")}
        </p>
      </div>
      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2">
        {[...byKind].map(([kind, entries]) => (
          <div key={kind} className="contents">
            <dt className="text-sm text-muted-foreground">
              {localized(entries[0]!.kindLabel, locale)}
            </dt>
            <dd className="flex flex-wrap gap-2">
              {entries.map((facet) => {
                const id = facetId(facet);
                const on = picked.includes(id);
                return (
                  <Button
                    key={id}
                    size="sm"
                    variant={on ? "default" : "outline"}
                    aria-pressed={on}
                    onClick={() =>
                      setPicked((now) =>
                        on ? now.filter((entry) => entry !== id) : [...now, id],
                      )
                    }
                  >
                    {localized(facet.label, locale)}
                  </Button>
                );
              })}
            </dd>
          </div>
        ))}
      </dl>
      {row ? (
        <RelationRow
          key={row.id}
          row={row}
          title={chosen
            .map((facet) => localized(facet.label, locale))
            .join(" + ")}
          card={card}
          facets={chosen}
        />
      ) : null}
    </section>
  );
}

/** Un deck : ses cartes et ce qu'il en manque, à l'ouverture. */
function DeckEntry({ deck, card }: { deck: RelationDeckDto; card: Card }) {
  const { t, locale } = useLocale();
  const [open, setOpen] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ["print-relations", card, "deck", deck.key],
    queryFn: ({ signal }) =>
      getPrintRelations(
        { ...card, deck: deck.key, limit: EXPANDED_LIMIT },
        signal,
      ),
    enabled: open,
    staleTime: 60_000,
  });
  const row = data?.rows[0];
  const details = [
    localized(deck.format, locale),
    formatAppDate(deck.publishedAt, locale),
    deck.quantity == null
      ? null
      : t("items.relations.deckCopies", { count: deck.quantity }),
  ];
  return (
    <li className="flex flex-col gap-3 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">{localized(deck.name, locale)}</p>
          <p className="text-sm text-muted-foreground">
            {details.filter(Boolean).join(" · ")}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          aria-expanded={open}
          disabled={open && isLoading}
          onClick={() => setOpen((now) => !now)}
        >
          {t(open ? "items.relations.less" : "items.relations.deckCards")}
        </Button>
      </div>
      {open && row ? (
        <>
          <p className="text-sm text-muted-foreground">
            {t("items.relations.ownedOf", {
              owned: row.ownedTotal,
              total: row.total,
            })}
          </p>
          <div className="flex flex-wrap gap-3">
            {row.prints.map((print) => (
              <PrintTile
                key={`${print.printKey}|${print.language ?? ""}`}
                print={print}
              />
            ))}
          </div>
          <a
            href={deck.url}
            target="_blank"
            rel="noreferrer"
            className="text-xs text-muted-foreground underline underline-offset-2"
          >
            {deck.proof.provider} (
            {formatAppDate(deck.proof.observedAt, locale)})
          </a>
        </>
      ) : null}
    </li>
  );
}

function Decks({
  decks: firstDecks,
  total,
  card,
}: {
  decks: readonly RelationDeckDto[];
  total: number;
  card: Card;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ["print-relations", card, "decks"],
    // Aucune rangée ne s'appelle ainsi : seuls les decks reviennent.
    queryFn: ({ signal }) =>
      getPrintRelations(
        { ...card, row: "decks", limit: EXPANDED_LIMIT },
        signal,
      ),
    enabled: open,
    staleTime: 60_000,
  });
  const decks = (open && data?.decks) || firstDecks;
  return (
    <section className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-lg font-bold tracking-tight">
          {t("items.relations.decks")} ({total})
        </h3>
        {total > firstDecks.length ? (
          <Button
            variant="outline"
            size="sm"
            aria-expanded={open}
            disabled={open && isLoading}
            onClick={() => setOpen((now) => !now)}
          >
            {t(open ? "items.relations.less" : "items.viewAll")}
          </Button>
        ) : null}
      </div>
      <ul className="flex flex-col divide-y">
        {decks.map((deck) => (
          <DeckEntry key={deck.key} deck={deck} card={card} />
        ))}
      </ul>
    </section>
  );
}

function Sources({ proofs }: { proofs: readonly RelationProof[] }) {
  const { t, locale } = useLocale();
  // Une adresse par source : chaque carte a la sienne, elles diraient pareil.
  const bySource = new Map(proofs.map((proof) => [proof.provider, proof]));
  const shown = [...bySource.values()];
  if (shown.length === 0) return null;
  const links = shown.map((proof): ReactNode => (
    <a
      key={proof.url}
      href={proof.url}
      target="_blank"
      rel="noreferrer"
      className="underline underline-offset-2"
    >
      {proof.provider} ({formatAppDate(proof.observedAt, locale)})
    </a>
  ));
  return (
    <p className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
      <span>{t("items.relations.sources")}</span>
      {links}
    </p>
  );
}

/**
 * Liens d'une carte (ADR-060). Invisible tant que la Sync de son jeu n'a rien
 * construit : l'absence de lien n'est pas une information à afficher.
 */
export function ItemCardRelations(card: Card) {
  const { t, locale } = useLocale();
  const { data } = useQuery({
    queryKey: ["print-relations", card],
    queryFn: ({ signal }) => getPrintRelations(card, signal),
    staleTime: 60_000,
  });
  if (!data) return null;
  const { rows, facets, decks, decksTotal } = data;
  if (!rows.length && !facets.length && !decks.length) return null;

  const titleOf = (row: RelationRowDto) => {
    const name = localized(row.label, locale);
    if (row.kind === "character") {
      return t("items.relations.character", { name });
    }
    if (row.kind === "link") {
      return [localized(row.linkLabel, locale), name].filter(Boolean).join(" ");
    }
    return t(`items.relations.${row.kind}`);
  };

  return (
    <div className="mt-8 flex w-full flex-col gap-8">
      {rows.map((row) => (
        <RelationRow key={row.id} row={row} title={titleOf(row)} card={card} />
      ))}
      {facets.length > 0 ? <DeckFacets facets={facets} card={card} /> : null}
      {decks.length > 0 ? (
        <Decks decks={decks} total={decksTotal} card={card} />
      ) : null}
      <Sources
        proofs={rows.flatMap((row) => row.prints.map((print) => print.proof))}
      />
    </div>
  );
}
