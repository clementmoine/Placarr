import { withMetadataPlatformKeys } from "@/core/enrich/media/platformKeyStamp";
import {
  METADATA_OBSERVATION_SCHEMA_VERSION,
  observationsFromMetadataResult,
} from "@/core/enrich/observations";
import { metadataTitleSimilarity } from "@/core/enrich/titles/titleSimilarity";
import { detectPlatformKey } from "@/core/identify/query";
import { cleanHtmlText } from "@/providers/shared/jsonLdHtml";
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

function metadataCell(html: string, label: string) {
  return html.match(
    new RegExp(
      `<td\\b[^>]*>\\s*<b>${label}:</b>\\s*</td>\\s*<td\\b[^>]*>([\\s\\S]*?)</td>`,
      "i",
    ),
  )?.[1];
}

function fieldText(value?: string) {
  const text = cleanHtmlText(value);
  return text && !/^(unknown|n\/a)$/i.test(text) ? text : undefined;
}

function companyName(html: string, label: string) {
  return fieldText(
    metadataCell(html, label)?.match(
      /<a\b[^>]*class="gd-company-text-link"[^>]*>([\s\S]*?)<\/a>/i,
    )?.[1],
  );
}

function parseAttachments(html: string): MetadataAttachment[] {
  const attachments: MetadataAttachment[] = [];
  for (const [, href, alt, src] of html.matchAll(
    /<a\s+href="(\/media\/[^"]+)"[^>]*>\s*<img\b[^>]*\balt="([^"]*)"[^>]*\bsrc="([^"]+)"/gi,
  )) {
    const proof = siteUrl(href);
    const image = siteUrl(src);
    if (!proof || !image || !/^\/media\/system\//i.test(image.pathname))
      continue;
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
      title: cleanHtmlText(alt),
      url: image.href,
      sourceUrl: proof.href,
      source: GAMESDATABASE_ID,
    });
  }
  return attachments;
}

export function parseGamePage(
  html: string,
  url: URL,
  requestedTitle: string,
  requestedPlatform?: string | null,
): MetadataResult | null {
  const heading = html.match(
    /<h1\b[^>]*>([\s\S]*?)\s+-\s+<a\b[^>]*href="\/system-[^"]+"[^>]*>([\s\S]*?)<\/a>\s*<\/h1>/i,
  );
  const title = cleanHtmlText(heading?.[1]);
  const platform = cleanHtmlText(heading?.[2]);
  if (
    !title ||
    !platform ||
    !platformMatches(platform, requestedPlatform) ||
    metadataTitleSimilarity(title, requestedTitle) < MIN_TITLE_SCORE
  )
    return null;

  const publisher = companyName(html, "Publisher");
  const developer = companyName(html, "Developer");
  const genre = fieldText(metadataCell(html, "Category"));
  const year = fieldText(metadataCell(html, "Year"));
  const description = cleanHtmlText(
    html.match(
      /<table\b[^>]*class="gd-game-description-table"[^>]*>[\s\S]*?<td\b[^>]*>([\s\S]*?)<\/td>/i,
    )?.[1],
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
      metadataCell(html, field)?.match(/href="([^"]+)"/i)?.[1],
    );
    if (resource?.pathname.toLowerCase().endsWith(extension)) {
      addFact("link", label, label, resource.href);
    }
  }
  for (const [, src] of html.matchAll(/<source\b[^>]*\bsrc="([^"]+\.mp4)"/gi)) {
    const video = siteUrl(src);
    if (!video) continue;
    const label = /\/video_advert_mp4\//i.test(video.pathname)
      ? "Spot TV"
      : "Vidéo du jeu";
    addFact("video", label, label, video.href);
  }

  const attachments = parseAttachments(html);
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
