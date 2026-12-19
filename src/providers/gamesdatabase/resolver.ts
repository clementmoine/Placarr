import { withMetadataPlatformKeys } from "@/core/enrich/media/platformKeyStamp";
import {
  METADATA_OBSERVATION_SCHEMA_VERSION,
  observationsFromMetadataResult,
} from "@/core/enrich/observations";
import { metadataTitleSimilarity } from "@/core/enrich/titles/titleSimilarity";
import { detectPlatformKey } from "@/core/identify/query";
import * as cheerio from "cheerio";
import type { CheerioAPI } from "cheerio";

import { cleanHtmlText, elementLine } from "@/providers/shared/jsonLdHtml";
import type {
  MetadataAttachment,
  MetadataFact,
  MetadataResult,
} from "@/types/metadataProvider";

import { fetchGamePage, siteUrl, type SearchCandidate } from "./fetch";

export const GAMESDATABASE_ID = "gamesdatabase";
export const GAMESDATABASE_LABEL = "Games Database";

const MIN_TITLE_SCORE = 0.9;

function platformMatches(actual: string, requested?: string | null): boolean {
  if (!requested) return true;
  const key = detectPlatformKey(requested);
  return key
    ? detectPlatformKey(actual) === key
    : actual.toLowerCase() === requested.toLowerCase();
}

type Page = CheerioAPI;

/** Cellule de valeur d'une ligne « <b>Label:</b> » du tableau de la fiche. */
function metadataCell($: Page, label: string) {
  const labelCell = $("td")
    .filter((_, td) => {
      const cell = $(td);
      return (
        cell.children("b").length > 0 &&
        cell.text().trim().toLowerCase() === `${label}:`.toLowerCase()
      );
    })
    .first();
  const value = labelCell.next("td");
  return value.length ? value : undefined;
}

function fieldText(value?: string) {
  const text = cleanHtmlText(value);
  return text && !/^(unknown|n\/a)$/i.test(text) ? text : undefined;
}

function cellText($: Page, label: string) {
  const cell = metadataCell($, label);
  return fieldText(cell ? (elementLine(cell) ?? "") : undefined);
}

function companyName($: Page, label: string) {
  const link = metadataCell($, label)?.find("a.gd-company-text-link").first();
  return fieldText(link?.length ? (elementLine(link) ?? "") : undefined);
}

function parseAttachments($: Page): MetadataAttachment[] {
  const attachments: MetadataAttachment[] = [];
  $('a[href^="/media/"] > img[alt][src]').each((_, element) => {
    const img = $(element);
    const proof = siteUrl(img.parent().attr("href"));
    const image = siteUrl(img.attr("src"));
    if (!proof || !image || !/^\/media\/system\//i.test(image.pathname)) return;
    // The artwork pages use the same filename in the full-size gallery.
    image.pathname = image.pathname.replace(/\/Thumb\/Thumb_/i, "/big/");
    const mediaKind = proof.pathname.split("/")[3];
    const type =
      mediaKind === "artwork-box"
        ? "cover"
        : ["artwork-in-game", "artwork-title-screen"].includes(mediaKind)
          ? "screenshot"
          : mediaKind === "artwork-box-back"
            ? "image"
            : "artwork";
    const role =
      mediaKind === "artwork-box-back"
        ? "back"
        : mediaKind === "artwork-cartridge"
          ? "cart"
          : undefined;
    attachments.push({
      type,
      role,
      title: cleanHtmlText(img.attr("alt")),
      url: image.href,
      sourceUrl: proof.href,
      source: GAMESDATABASE_ID,
    });
  });
  return attachments;
}

/** « Titre - <a href="/system-…">Plateforme</a> » du `h1`. */
function heading($: Page) {
  const h1 = $("h1")
    .filter((_, el) => $(el).children('a[href^="/system-"]').length > 0)
    .first();
  const system = h1.children('a[href^="/system-"]').last();
  const platform = elementLine(system);
  const rest = h1.clone();
  rest.children('a[href^="/system-"]').last().remove();
  const title = elementLine(rest)?.replace(/\s+-$/, "").trim();
  return { title, platform };
}

export function parseGamePage(
  html: string,
  url: URL,
  requestedTitle: string,
  requestedPlatform?: string | null,
): MetadataResult | null {
  const $ = cheerio.load(html);
  const { title, platform } = heading($);
  if (
    !title ||
    !platform ||
    !platformMatches(platform, requestedPlatform) ||
    metadataTitleSimilarity(title, requestedTitle) < MIN_TITLE_SCORE
  )
    return null;

  const publisher = companyName($, "Publisher");
  const developer = companyName($, "Developer");
  const genre = cellText($, "Category");
  const year = cellText($, "Year");
  const description = elementLine(
    $("table.gd-game-description-table td").first(),
  );

  const facts: MetadataFact[] = [];
  const addFact = (
    kind: string,
    label: string,
    value?: string,
    href = url.href,
  ) => {
    if (value)
      facts.push({ kind, label, value, url: href, source: GAMESDATABASE_ID });
  };
  addFact("genre", "Genre", genre);
  addFact("developer", "Développeur", developer);
  addFact("publisher", "Éditeur", publisher);
  for (const [field, label, extension] of [
    ["Game Manual", "Manuel", ".pdf"],
    ["Game Music", "Musique", ".mp3"],
  ]) {
    const resource = siteUrl(
      metadataCell($, field)?.find("[href]").first().attr("href"),
    );
    if (resource?.pathname.toLowerCase().endsWith(extension)) {
      addFact("link", label, label, resource.href);
    }
  }
  for (const source of $('source[src$=".mp4"]').toArray()) {
    const video = siteUrl($(source).attr("src"));
    if (!video) continue;
    const label = /\/video_advert_mp4\//i.test(video.pathname)
      ? "Spot TV"
      : "Vidéo du jeu";
    addFact("video", label, label, video.href);
  }

  const attachments = parseAttachments($);
  const sourceId = url.pathname.replace(/^\/game\//i, "");
  const metadata = withMetadataPlatformKeys({
    title,
    platformKey: detectPlatformKey(platform) ?? undefined,
    description,
    releaseDate: /^\d{4}$/.test(year ?? "") ? year : undefined,
    publishers: publisher ? [{ name: publisher }] : undefined,
    imageUrl: attachments.find((attachment) => attachment.type === "cover")
      ?.url,
    attachments,
    facts,
    externalIds: { [GAMESDATABASE_ID]: sourceId },
  });

  const provenance = {
    providerId: GAMESDATABASE_ID,
    providerLabel: GAMESDATABASE_LABEL,
    sourceDocumentRole: "reference_record" as const,
    sourceUrl: url.href,
    sourceId,
    observedAt: new Date().toISOString(),
    evidenceSignals: requestedPlatform
      ? (["title_match", "platform_match"] as const)
      : (["title_match"] as const),
    titleRole: "object_title" as const,
    aliasRole: "provider_grouped_alias" as const,
    imageRole: "cover_front" as const,
    factRole: "structured_fact" as const,
    externalIdRole: "provider_record_id" as const,
    language: "en",
  };
  const observations = observationsFromMetadataResult(
    { ...metadata, imageUrl: undefined, attachments: undefined },
    { ...provenance, evidenceSignals: [...provenance.evidenceSignals] },
  );
  for (const attachment of attachments) {
    observations.push(
      ...observationsFromMetadataResult(
        { attachments: [attachment] },
        {
          ...provenance,
          sourceUrl: attachment.sourceUrl ?? url.href,
          evidenceSignals: [...provenance.evidenceSignals],
          imageRole:
            attachment.type === "cover"
              ? "cover_front"
              : attachment.role === "back"
                ? "cover_back"
                : attachment.type === "screenshot"
                  ? "screenshot"
                  : "gallery_image",
        },
      ),
    );
  }
  return {
    ...metadata,
    observations,
    observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
  };
}

export async function fetchFromGamesDatabase(
  name: string,
  platform?: string | null,
): Promise<MetadataResult | null> {
  const query = name.trim();
  if (!query) return null;

  const select = (candidates: SearchCandidate[]) => {
    let best: { event: string; score: number } | undefined;
    for (const candidate of candidates) {
      if (!platformMatches(candidate.platform, platform)) continue;
      const score = metadataTitleSimilarity(query, candidate.title);
      if (score >= MIN_TITLE_SCORE && (!best || score > best.score)) {
        best = { event: candidate.event, score };
      }
    }
    return best?.event;
  };
  // The site may return an empty search for titles containing a literal plus.
  const prefix = query.split("+", 1)[0].trim();
  const page =
    (await fetchGamePage(query, select)) ??
    (prefix && prefix !== query ? await fetchGamePage(prefix, select) : null);
  return page ? parseGamePage(page.html, page.url, query, platform) : null;
}
