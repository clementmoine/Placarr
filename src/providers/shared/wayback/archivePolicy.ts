/**
 * Quelles adresses du catalogue envoyer à la Wayback Machine, et dans quel
 * ordre (ADR-068). Les sites sont déclarés par les providers qui les citent
 * (`ProviderInfo.archiveSites`) ; un site que personne ne déclare est un petit
 * site, archivé après les annonces et avant les boutiques.
 */
import { unwrapWaybackUrl } from "@/core/enrich/citations/publicCitationUrl";
import type { ArchiveSites } from "@/types/providerRegistry";

/** Réseaux derrière un compte, outils et dépôts : jamais une source. */
const NEVER_SITES = [
  "archive.org",
  "facebook.com",
  "instagram.com",
  "linkedin.com",
  "discord.com",
  "x.com",
  "github.com",
  "github.io",
  "githubusercontent.com",
  "google",
  "googleapis.com",
  "gstatic.com",
  "w3.org",
  "schema.org",
  "creativecommons.org",
] as const;

export type ArchiveKind = "image" | "pdf" | "page" | "file";

export type ArchiveTarget = {
  url: string;
  host: string;
  kind: ArchiveKind;
  /** Ordre d'envoi : famille du site, puis images, PDF, pages, fichiers. */
  priority: number;
};

const KIND_RANK: Record<ArchiveKind, number> = {
  image: 0,
  pdf: 1,
  page: 2,
  file: 3,
};

/** Paramètre qui ressemble à une clé, une session ou une signature. */
const SECRET_PARAM =
  /pass|token|secret|signature|^(?:s|sig|key|auth|sid|ssid|user|login|session|expires|policy)$|api_?key|access_?key|session_?id|credential|^x-amz-/i;
const SEARCH_PARAM =
  /^(?:q|query|search|keywords?|_nkw|searchstring|search_query|search_word)$/i;
const SEARCH_PATH = /\/(?:search|recherche|sch|find)(?:[/.]|$)/i;
const API_PLACE = /^api\d*\.|\.api\.|\/api\//i;
const CODE_FILE = /\.(?:js|mjs|css|map|apk|bin|glb|wasm|woff2?)$/i;
const LOCAL_NAME =
  /(?:^|\.)(?:localhost|local|lan|internal|home|test|invalid)$/i;

function siteMatches(host: string, site: string): boolean {
  return site.includes(".")
    ? host === site || host.endsWith(`.${site}`)
    : host.split(".").includes(site);
}

type SiteRank = (host: string) => number | null;

/** Rang d'un hôte d'après les déclarations ; `null` : ne pas l'envoyer. */
function siteRankOf(declared: readonly ArchiveSites[]): SiteRank {
  const all = (order: keyof ArchiveSites) =>
    declared.flatMap((sites) => sites[order] ?? []);
  const skipped = [...NEVER_SITES, ...all("never"), ...all("later")];
  const first = all("first");
  const last = all("last");
  const inSites = (host: string, sites: readonly string[]) =>
    sites.some((site) => siteMatches(host, site));
  return (host) => {
    if (inSites(host, skipped)) return null;
    if (inSites(host, first)) return 0;
    return inSites(host, last) ? 2 : 1;
  };
}

function kindOf(pathname: string): ArchiveKind {
  if (/\.(?:jpe?g|png|gif|webp|avif|bmp|svg)$/i.test(pathname)) return "image";
  if (/\.pdf$/i.test(pathname)) return "pdf";
  if (/\.(?:json|xml|txt|csv|zip)$/i.test(pathname)) return "file";
  return "page";
}

/** Une adresse publique qui ne porte ni compte, ni clé, ni machine locale. */
function publicUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const isPublic =
    /^https?:$/.test(url.protocol) &&
    !url.username &&
    !url.password &&
    !url.port &&
    host.includes(".") &&
    !/^[\d.]+$/.test(host) &&
    !host.startsWith("[") &&
    !LOCAL_NAME.test(host);
  if (!isPublic) return null;
  for (const name of url.searchParams.keys()) {
    if (SECRET_PARAM.test(name)) return null;
  }
  return url;
}

/** Forme sous laquelle une adresse est rangée au registre. */
export function archivedUrlKey(raw: string): string | null {
  const url = publicUrl(raw);
  if (!url) return null;
  url.hash = "";
  return url.toString();
}

/** Ce qu'il faut envoyer pour une adresse, ou `null` : ne pas l'envoyer. */
export type ArchivePolicy = (raw: string) => ArchiveTarget | null;

export function createArchivePolicy(
  declared: readonly ArchiveSites[],
): ArchivePolicy {
  const siteRank = siteRankOf(declared);
  return (raw) => archiveTargetOf(raw, siteRank);
}

function archiveTargetOf(
  raw: string,
  siteRank: SiteRank,
): ArchiveTarget | null {
  const url = publicUrl(raw);
  if (!url) return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const rank = siteRank(host);
  if (rank == null) return null;
  if (url.pathname === "/" && !url.search) return null;
  if (API_PLACE.test(host) || API_PLACE.test(url.pathname)) return null;
  if (CODE_FILE.test(url.pathname) || SEARCH_PATH.test(url.pathname)) {
    return null;
  }
  // Gabarit d'adresse (`{id}`, `*`), pas une adresse.
  if (/[{}*]|%7B|%7D/i.test(url.pathname)) return null;
  for (const name of url.searchParams.keys()) {
    if (SEARCH_PARAM.test(name)) return null;
  }
  url.hash = "";
  const kind = kindOf(url.pathname);
  return {
    url: url.toString(),
    host,
    kind,
    priority: rank * 10 + KIND_RANK[kind],
  };
}

export type KnownCopy = ArchiveTarget & { timestamp: string };

/** Copie déjà citée par le catalogue : rien à envoyer, on la garde. */
export function knownCopyOf(raw: string): KnownCopy | null {
  const wrapped = unwrapWaybackUrl(raw);
  if (!wrapped || wrapped.timestamp.length !== 14) return null;
  const url = publicUrl(wrapped.originalUrl);
  if (!url) return null;
  url.hash = "";
  return {
    url: url.toString(),
    host: url.hostname.toLowerCase().replace(/^www\./, ""),
    kind: kindOf(url.pathname),
    priority: 0,
    timestamp: wrapped.timestamp,
  };
}

const URL_IN_TEXT = /https?:\/\/[^\s"'<>\\`|]+/gi;

/** Adresses écrites dans un texte, sans la ponctuation qui les suit. */
export function urlsInText(text: string): string[] {
  return (text.match(URL_IN_TEXT) ?? []).map((found) => {
    let url = found.replace(/[.,;:!?*\]]+$/, "");
    while (url.endsWith(")") && url.split(")").length > url.split("(").length) {
      url = url.slice(0, -1).replace(/[.,;:!?*\]]+$/, "");
    }
    return url;
  });
}
