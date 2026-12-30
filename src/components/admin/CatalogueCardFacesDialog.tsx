"use client";

import { useState } from "react";
import { ExternalLink } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { printLanguageLabel } from "@/lib/shared/printLanguages";
import type {
  CatalogueCardRow,
  CatalogueFaceFile,
  CatalogueFaceFileRole,
} from "@/lib/admin/catalogueCards";

function roleLabel(role: CatalogueFaceFileRole, fr: boolean): string {
  if (role === "back") return fr ? "Dos spécifique" : "Specific back";
  if (role === "common-back") return fr ? "Dos commun" : "Common back";
  if (role === "face-b") return fr ? "Illustration B" : "Illustration B";
  return fr ? "Recto" : "Front";
}

/** `3 faces · dos` — compact count shown on the catalogue tile. */
export function catalogueFaceBadgeLabel(
  card: Pick<
    CatalogueCardRow,
    "faceCount" | "faceCountAllLangs" | "specificBackCount" | "kind"
  >,
  fr: boolean,
): { short: string; title: string } | null {
  if (card.faceCount == null) return null;
  const tile = card.faceCount;
  if (card.kind === "set-back") {
    return {
      short: String(tile),
      title: fr ? `${tile} dos candidats` : `${tile} candidate backs`,
    };
  }
  const all = card.faceCountAllLangs ?? tile;
  const backs = card.specificBackCount ?? 0;
  const other = all - tile;
  const short = `${tile}${other > 0 ? `+${other}` : ""}${backs > 0 ? (fr ? " · dos" : " · back") : ""}`;
  const parts = [
    fr
      ? `${tile} face${tile > 1 ? "s" : ""} dans cette langue`
      : `${tile} face${tile === 1 ? "" : "s"} in this language`,
  ];
  if (other > 0) {
    parts.push(
      fr ? `${other} dans d’autres langues` : `${other} in other languages`,
    );
  }
  if (backs > 0) {
    parts.push(
      fr
        ? `${backs} dos spécifique${backs > 1 ? "s" : ""}`
        : `${backs} specific back${backs === 1 ? "" : "s"}`,
    );
  }
  return { short, title: parts.join(" · ") };
}

function FaceThumb({ face, fr }: { face: CatalogueFaceFile; fr: boolean }) {
  const [dims, setDims] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);
  return (
    <figure
      className={`flex flex-col gap-1 rounded-md p-1 ${
        face.shown ? "ring-2 ring-primary/70" : "ring-1 ring-border"
      }`}
    >
      <a
        href={face.url}
        target="_blank"
        rel="noreferrer"
        className="group relative block overflow-hidden rounded bg-muted/40"
        title={fr ? "Ouvrir l’image" : "Open image"}
      >
        {broken ? (
          <div className="flex aspect-[63/88] items-center justify-center text-[10px] text-muted-foreground">
            {fr ? "illisible" : "unreadable"}
          </div>
        ) : (
          <img
            src={face.url}
            alt={face.file}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="max-h-64 w-full object-contain"
            onLoad={(event) => {
              const img = event.currentTarget;
              if (img.naturalWidth > 0) {
                setDims(`${img.naturalWidth}×${img.naturalHeight}`);
              }
            }}
            onError={() => setBroken(true)}
          />
        )}
        <ExternalLink className="absolute right-1 top-1 h-3.5 w-3.5 text-foreground/70 opacity-0 transition-opacity group-hover:opacity-100" />
      </a>
      <figcaption className="flex flex-col text-[11px] leading-tight">
        <span className="font-medium text-foreground">
          {face.source}
          {face.shown ? (
            <span className="ml-1 text-primary">
              · {fr ? "affichée" : "shown"}
            </span>
          ) : null}
        </span>
        <span className="text-muted-foreground">
          {roleLabel(face.role, fr)}
          {dims ? ` · ${dims}` : ""}
        </span>
        {face.borrowedFrom ? (
          <span
            className="truncate text-amber-700/90 dark:text-amber-400/90"
            title={face.borrowedFrom}
          >
            {fr ? "empruntée à " : "borrowed from "}
            {face.borrowedFrom}
          </span>
        ) : null}
        {face.supplemental ? (
          <span className="truncate text-muted-foreground">
            {fr ? "image en plus" : "extra image"}
          </span>
        ) : null}
        <span className="truncate text-muted-foreground/80" title={face.file}>
          {face.file}
        </span>
      </figcaption>
    </figure>
  );
}

/** Every face on disk for one catalogue tile, grouped by locale. */
export function CatalogueCardFacesDialog({
  card,
  fr,
  onOpenChange,
}: {
  card: CatalogueCardRow | null;
  fr: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const faces = card?.faceFiles ?? [];
  const byLang = new Map<string, CatalogueFaceFile[]>();
  for (const face of faces) {
    const list = byLang.get(face.lang) ?? [];
    list.push(face);
    byLang.set(face.lang, list);
  }
  const badge = card ? catalogueFaceBadgeLabel(card, fr) : null;

  return (
    <Dialog open={card != null} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] flex-col gap-3 sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="pr-6 text-base leading-snug">
            {card?.name?.trim() || card?.label}
            {card?.lang ? (
              <span className="ml-2 text-sm font-medium uppercase text-muted-foreground">
                {card.lang}
              </span>
            ) : null}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {card?.printKey}
            {badge ? ` · ${badge.title}` : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="-mx-1 overflow-y-auto px-1">
          {faces.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {fr
                ? "Aucune face sur disque pour cette carte."
                : "No face on disk for this card."}
            </p>
          ) : (
            <div className="flex flex-col gap-4">
              {[...byLang.entries()].map(([lang, list]) => {
                const label = printLanguageLabel(lang);
                return (
                  <section key={lang} className="flex flex-col gap-2">
                    <h3 className="text-xs font-semibold text-muted-foreground">
                      {label.flag ? `${label.flag} ` : ""}
                      {label.name}
                      <span className="ml-1 font-normal tabular-nums">
                        ({list.length})
                      </span>
                    </h3>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                      {list.map((face) => (
                        <FaceThumb key={face.url} face={face} fr={fr} />
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
