"use client";

import {
  useDeferredValue,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2, ScanLine, Search } from "lucide-react";

import { FoilCardImage } from "@/components/FoilCardImage";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PillTabs } from "@/components/admin/PillTabs";
import { numberingLanguage } from "@/core/identify/localeNumbering";
import { intlLocale } from "@/core/locale/intl";
import { getEffectPack } from "@/core/render/foil";
import {
  effectsRegistered,
  ensureEffects,
  subscribeEffectsReady,
} from "@/effects/ensureEffects";
import type { CatalogueCardRow } from "@/lib/admin/catalogueCards";
import {
  cataloguePackInfo,
  cataloguePacks,
} from "@/lib/admin/cataloguePackQueries";
import type { MaskLabResult } from "@/lib/admin/maskLab";
import {
  usePrintVariant,
  variantRendering,
} from "@/lib/client/hooks/usePrintVariant";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { cn } from "@/lib/shared/utils";
import { localizeFinishLabel } from "@/lib/text/finishLabel";
import {
  MASK_FRAME,
  type MaskLayout,
  type PixelBox,
} from "@/providers/shared/cardFoilMask/foilMask";
import type { PackMaskLayout } from "@/types/cataloguePackHooks";

const SHELF_TYPE = "tcg";
const FOUND = 12;
const WHOLE_CARD: MaskLayout = {
  window: [0, 0, MASK_FRAME.width, MASK_FRAME.height],
};
const ZONES = ["background", "subject", "body"] as const;
type Zone = (typeof ZONES)[number];
const CUTS = ["window", "corrected"] as const;
type Cut = (typeof CUTS)[number];
const EDGES = ["left", "top", "right", "bottom"] as const;

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
  return body;
}

/** Image au format carte, avec sa légende. */
function Plate({
  caption,
  children,
}: {
  caption: ReactNode;
  children: ReactNode;
}) {
  return (
    <figure className="min-w-0 space-y-1.5">
      <div className="relative aspect-[600/825] w-full overflow-hidden rounded-lg bg-muted">
        {children}
      </div>
      <figcaption className="text-xs text-muted-foreground">
        {caption}
      </figcaption>
    </figure>
  );
}

function Picture({ src, alt }: { src: string; alt: string }) {
  return (
    // Masque en `data:` ou fichier du pack : rien à optimiser, à voir tel quel.
    <img src={src} alt={alt} className="absolute inset-0 h-full w-full" />
  );
}

/** Une carte sur le banc : cadre réglable, masque calculé, masques connus. */
function MaskBench({ pack, card }: { pack: string; card: CatalogueCardRow }) {
  const { t, locale } = useLocale();
  const info = usePrintVariant(
    card.printKey,
    SHELF_TYPE,
    numberingLanguage(cataloguePackInfo(pack)?.ownNumberingLocales, card.lang),
  );
  useSyncExternalStore(subscribeEffectsReady, effectsRegistered, () => false);
  useEffect(() => void ensureEffects(), []);

  const { data: layouts = [], isPending: measuring } = useQuery({
    queryKey: [
      "admin",
      "mask-lab",
      pack,
      card.printKey,
      card.artUrl,
      card.set,
      card.lang,
    ],
    queryFn: async () =>
      (
        await getJson<{ layouts: PackMaskLayout[] }>(
          `/api/admin/mask-lab?${new URLSearchParams({
            pack,
            printKey: card.printKey,
            face: card.artUrl,
            set: card.set,
            lang: card.lang,
          })}`,
        )
      ).layouts,
    staleTime: Infinity,
  });
  const [edited, setEdited] = useState<MaskLayout | null>(null);
  const layout = edited ?? layouts[0]?.layout ?? WHOLE_CARD;
  const zone: Zone = layout.zone ?? "background";
  const window = [...layout.window] as [number, number, number, number];

  const finishes = (info?.finishes ?? []).filter(
    (finish) => !info?.plainFinishes?.includes(finish),
  );
  // Tout foil du jeu se pose sur toute carte : c'est un banc d'essai.
  const effectPack = getEffectPack(info?.effectPack);
  const materials = (effectPack?.listMaterials() ?? []).filter(
    (name) => !finishes.includes(name),
  );
  const [cut, setCut] = useState<Cut>("window");
  const [picked, setPicked] = useState<string | null>(null);
  const finish = picked ?? finishes[0] ?? materials[0] ?? null;
  const material = finish && !finishes.includes(finish) ? finish : null;
  const view = variantRendering(finish, info, card.artUrl);

  const known = Object.entries(info?.finishFoilMaskUrls ?? {}).map(
    ([name, url]) => ({ label: localizeFinishLabel(name, t), url }),
  );
  if (info?.foilMaskUrl && !known.some(({ url }) => url === info.foilMaskUrl)) {
    known.unshift({
      label: t("admin.maskLab.cardMask"),
      url: info.foilMaskUrl,
    });
  }
  const existing = known.filter(
    ({ url }, i) => known.findIndex((other) => other.url === url) === i,
  );

  const run = useMutation({
    mutationFn: () =>
      getJson<MaskLabResult>(
        `/api/admin/mask-lab?${new URLSearchParams({ pack })}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            face: card.artUrl,
            layout,
            corrected: cut === "corrected",
            existing: existing.map(({ url }) => url),
            // Un cadre mesuré : ce qui est imprimé dessus se lit aussi sur la série.
            series: layouts[0]?.cards
              ? { set: card.set, lang: card.lang }
              : undefined,
          }),
        },
      ),
  });
  const percent = (value: number) =>
    new Intl.NumberFormat(intlLocale(locale), {
      style: "percent",
      maximumFractionDigits: 0,
    }).format(value);
  const foil = (maskUrl: string) => (
    <FoilCardImage
      effectPack={effectPack?.id}
      printKey={card.printKey}
      title={card.name}
      imageUrl={card.artUrl}
      alt=""
      finish={
        material
          ? (effectPack?.parseMaterialName?.(material).finish ?? material)
          : view.finish
      }
      materialName={material ?? view.materialName}
      varnishType={material ? null : view.varnishType}
      cssFinishShaderId={material ? null : (view.shader?.id ?? null)}
      cssSheet={material ? null : view.sheet}
      maskUrl={maskUrl}
      useMaskFallback={false}
      fit="cover"
      className="absolute inset-0 h-full w-full"
    />
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>{t("admin.maskLab.zone")}</Label>
            <PillTabs
              label={t("admin.maskLab.zone")}
              value={zone}
              onChange={(next) =>
                setEdited({
                  ...layout,
                  zone: next === "background" ? undefined : next,
                })
              }
              options={ZONES.map((value) => ({
                value,
                label: t(`admin.maskLab.zones.${value}`),
              }))}
            />
          </div>
          {zone !== "body" && !layout.depicts ? (
            <div className="space-y-1.5">
              <Label>{t("admin.maskLab.cut")}</Label>
              <PillTabs
                label={t("admin.maskLab.cut")}
                value={cut}
                onChange={setCut}
                options={CUTS.map((value) => ({
                  value,
                  label: t(`admin.maskLab.cuts.${value}`),
                }))}
              />
            </div>
          ) : null}
          {measuring || layouts[0]?.cards ? (
            <p className="text-sm text-muted-foreground">
              {measuring
                ? t("admin.maskLab.measuring")
                : t("admin.maskLab.measured", { count: layouts[0]!.cards! })}
            </p>
          ) : layouts.length > 0 ? (
            <div className="space-y-1.5">
              <Label>{t("admin.maskLab.layout")}</Label>
              <Select
                onValueChange={(value) =>
                  setEdited(layouts[Number(value)]!.layout)
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder={layouts[0]!.label} />
                </SelectTrigger>
                <SelectContent>
                  {layouts.map(({ label }, i) => (
                    <SelectItem key={label} value={String(i)}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          {finish ? (
            <div className="space-y-1.5">
              <Label>{t("admin.maskLab.finish")}</Label>
              <Select value={finish} onValueChange={setPicked}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[...finishes, ...materials].map((name) => (
                    <SelectItem key={name} value={name}>
                      {localizeFinishLabel(name, t)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
        </div>
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium">
            {t("admin.maskLab.window")}
          </legend>
          {EDGES.map((edge, i) => (
            <label
              key={edge}
              className="grid grid-cols-[4rem_1fr_2.5rem] items-center gap-2 text-sm"
            >
              <span className="text-muted-foreground">
                {t(`admin.maskLab.edges.${edge}`)}
              </span>
              <input
                type="range"
                className="accent-foreground"
                min={0}
                max={i % 2 ? MASK_FRAME.height : MASK_FRAME.width}
                value={window[i]}
                onChange={(event) => {
                  window[i] = Number(event.target.value);
                  setEdited({ ...layout, window: window as PixelBox });
                }}
              />
              <span className="text-right tabular-nums">{window[i]}</span>
            </label>
          ))}
        </fieldset>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => run.mutate()} disabled={run.isPending}>
          {run.isPending ? <Loader2 className="animate-spin" /> : <ScanLine />}
          {t(run.isPending ? "admin.maskLab.running" : "admin.maskLab.run")}
        </Button>
        <p
          role="status"
          className={cn(
            "text-sm",
            run.isError ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {run.isPending
            ? t("admin.maskLab.wait")
            : run.isError
              ? t("admin.maskLab.failed", { error: run.error.message })
              : run.data
                ? t(
                    run.data.clear
                      ? "admin.maskLab.clear"
                      : "admin.maskLab.unclear",
                  )
                : null}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <Plate caption={t("admin.maskLab.card")}>
          <Picture src={card.artUrl} alt={card.name ?? card.label} />
          <div
            className="absolute border-2 border-dashed border-primary"
            style={{
              left: `${(window[0] / MASK_FRAME.width) * 100}%`,
              top: `${(window[1] / MASK_FRAME.height) * 100}%`,
              right: `${100 - (window[2] / MASK_FRAME.width) * 100}%`,
              bottom: `${100 - (window[3] / MASK_FRAME.height) * 100}%`,
            }}
          />
        </Plate>
        {run.data ? (
          <>
            <Plate caption={t("admin.maskLab.computed")}>
              <Picture src={run.data.mask} alt="" />
            </Plate>
            {effectPack && finish ? (
              <Plate
                caption={t("admin.maskLab.computedFoil", {
                  finish: localizeFinishLabel(finish, t),
                })}
              >
                {foil(run.data.mask)}
              </Plate>
            ) : null}
          </>
        ) : null}
        {existing.map(({ label, url }, i) => {
          const score = run.data?.agreement[i];
          return (
            <Plate
              key={url}
              caption={
                score == null
                  ? t("admin.maskLab.existing", { finish: label })
                  : t("admin.maskLab.existingScore", {
                      finish: label,
                      score: percent(score),
                    })
              }
            >
              <Picture src={url} alt="" />
            </Plate>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Banc d'essai des masques de foil : n'importe quelle carte de n'importe quel
 * jeu, le masque que l'outil calculerait, et ceux qu'on lui connaît. Rien n'est
 * enregistré d'ici.
 */
export function MaskLabPanel() {
  const { t, locale } = useLocale();
  const fr = locale === "fr";
  const packs = cataloguePacks();
  const [pack, setPack] = useState<string>(packs[0]?.id ?? "");
  const [query, setQuery] = useState("");
  const [card, setCard] = useState<CatalogueCardRow | null>(null);
  const search = useDeferredValue(query.trim());
  const cards = useQuery({
    queryKey: ["admin", "mask-lab-cards", pack, search, locale],
    queryFn: async () =>
      (
        await getJson<{ cards: CatalogueCardRow[] }>(
          `/api/admin/catalogue-cards?${new URLSearchParams({
            pack,
            q: search,
            lang: locale,
            // Un tirage n'existe parfois que dans une autre langue.
            locales: "all",
            limit: String(FOUND),
          })}`,
        )
      ).cards.filter(
        ({ artUrl, kind }) =>
          artUrl.startsWith("/assets/") && !kind?.endsWith("back"),
      ),
    enabled: search.length > 1,
  });
  const packLabel = (id: string) => {
    const info = cataloguePackInfo(id);
    if (!info) return id;
    const franchise = fr ? info.franchiseLabelFr : info.franchiseLabelEn;
    const line = fr ? info.lineLabelFr : info.lineLabelEn;
    return line === franchise ? franchise : `${franchise} · ${line}`;
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ScanLine className="size-4" />
          {t("admin.maskLab.title")}
        </CardTitle>
        <CardDescription>{t("admin.maskLab.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Select
            value={pack}
            onValueChange={(next) => {
              setPack(next);
              setCard(null);
            }}
          >
            <SelectTrigger
              className="sm:w-64"
              aria-label={t("admin.catalogue.pick")}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {packs.map(({ id }) => (
                <SelectItem key={id} value={id}>
                  {packLabel(id)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="relative flex-1">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("admin.maskLab.search")}
              aria-label={t("admin.maskLab.search")}
            />
          </div>
        </div>
        {cards.data ? (
          cards.data.length > 0 ? (
            <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-12">
              {cards.data.map((row) => (
                <li key={`${row.printKey}|${row.lang}|${row.artUrl}`}>
                  <button
                    type="button"
                    onClick={() => setCard(row)}
                    aria-pressed={card === row}
                    title={row.label}
                    className={cn(
                      "relative block aspect-[600/825] w-full overflow-hidden rounded-md bg-muted",
                      card === row && "ring-2 ring-primary ring-offset-2",
                    )}
                  >
                    <Picture
                      src={row.thumbUrl ?? row.artUrl}
                      alt={row.name ?? row.label}
                    />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              {t("admin.maskLab.none")}
            </p>
          )
        ) : null}
        {card ? (
          <MaskBench
            key={`${card.printKey}|${card.artUrl}`}
            pack={pack}
            card={card}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}
