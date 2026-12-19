import { normalizePrintedRef } from "@/providers/naruto/narutocardgame/printedRef";
import { load, type CheerioAPI } from "cheerio";

import { absoluteUrlFromBase } from "@/providers/shared/jsonLdHtml";

export type NarutoCardGuideCard = {
  id: string;
  name: string;
  set: string;
  facePath: string;
};

export type NarutoCardGuideIdentity = {
  setCode: string;
  number: string;
  grouping?: string | null;
};

const ORIGIN = "https://narutocardguide.com";

export function absoluteNarutoCardGuideUrl(pathOrUrl: string): string {
  return absoluteUrlFromBase(ORIGIN, pathOrUrl.trim()) ?? ORIGIN;
}

export function narutoCardGuideListingUrl(): string {
  return `${ORIGIN}/cards-list/`;
}

const FACE_PATH = /^\/Cards\/.+\.webp$/i;

/** Face pleine taille : `data-image-src` d'abord, puis le `src` d'une image. */
function facePathIn(
  $: CheerioAPI,
  tile: ReturnType<CheerioAPI>,
): string | null {
  const values = [
    ...tile
      .find("[data-image-src]")
      .addBack("[data-image-src]")
      .map((_, el) => $(el).attr("data-image-src") ?? "")
      .get(),
    ...tile
      .find("[src]")
      .addBack("[src]")
      .map((_, el) => $(el).attr("src") ?? "")
      .get(),
  ];
  return values.map((v) => v.trim()).find((v) => FACE_PATH.test(v)) ?? null;
}

/** Prefers full-size `/Cards/…/*.webp` from `data-image-src` then `<img src>`. */
export function pickNarutoCardGuideFacePath(tileHtml: string): string | null {
  const $ = load(tileHtml);
  return facePathIn($, $("body").children());
}

export function parseNarutoCardGuideListing(
  html: string,
): NarutoCardGuideCard[] {
  const $ = load(html);
  const out: NarutoCardGuideCard[] = [];
  const seen = new Set<string>();
  $("article[data-card-item]").each((_, article) => {
    const tile = $(article);
    const attr = (name: string) => (tile.attr(`data-${name}`) ?? "").trim();
    const id = attr("id").toLowerCase();
    if (!id || seen.has(id)) return;
    const facePath = facePathIn($, tile);
    if (!facePath) return;
    seen.add(id);
    out.push({ id, name: attr("name") || id, set: attr("set"), facePath });
  });
  return out;
}

/**
 * `n01-001` → demo/n001 (même corpus Gen Con que narutomarket).
 * `pcc0-c-002` → premium00/c002.
 * `sample-19` → n01/sample19 (révélation sans collector).
 * `cp-001` bare → null (Gen Con / Event / Yankees sont des impressions
 * distinctes — market + hub portent le grouping ; une seule face guide
 * collée sur `event` polluait Gen Con).
 */
export function narutoCardGuideIdentity(
  card: Pick<NarutoCardGuideCard, "id" | "set">,
): NarutoCardGuideIdentity | null {
  const id = card.id.trim().toLowerCase();
  if (!id) return null;

  const pcc0 = id.match(/^pcc0-([cs])-(\d{1,4})$/);
  if (pcc0) {
    const number = normalizePrintedRef(`${pcc0[1]}-${pcc0[2]}`);
    if (!number) return null;
    return { setCode: "premium00", number, grouping: "premiumvol00" };
  }

  // Ambiguous promo face without edition — do not invent grouping.
  if (id === "cp-001" || id.startsWith("cp-001-")) {
    return null;
  }

  const n01 = id.match(/^n01-(\d{1,4})$/);
  if (n01) {
    const number = normalizePrintedRef(`N-${n01[1]}`);
    if (!number) return null;
    return { setCode: "demo", number };
  }

  const sample = id.match(/^sample-(\d{1,4})$/);
  if (sample) {
    return {
      setCode: "n01",
      number: `sample${sample[1]!.padStart(2, "0")}`,
    };
  }

  const plain = id.match(/^([ncks])-(\d{1,4})$/);
  if (plain) {
    const number = normalizePrintedRef(`${plain[1]}-${plain[2]}`);
    if (!number) return null;
    return { setCode: "demo", number };
  }

  return null;
}

export function narutoCardGuideDisplayName(card: NarutoCardGuideCard): string {
  const id = card.id.trim().toUpperCase();
  if (/^SAMPLE-\d+/i.test(id) || /^sample-\d+/i.test(card.id)) {
    return id.replace(/^SAMPLE/i, "SAMPLE");
  }
  const n01 = card.id.match(/^n01-(\d+)$/i);
  if (n01) return `N-${n01[1]!.padStart(3, "0")}`;
  const pcc0 = card.id.match(/^pcc0-([cs])-(\d+)$/i);
  if (pcc0) {
    return `PCC0-${pcc0[1]!.toUpperCase()}-${pcc0[2]!.padStart(3, "0")}`;
  }
  const plain = card.id.match(/^([ncks]|cp)-(\d+)$/i);
  if (plain) {
    return `${plain[1]!.toUpperCase()}-${plain[2]!.padStart(3, "0")}`;
  }
  return card.name || card.id;
}
