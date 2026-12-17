import { httpGet } from "@/lib/http/httpClient";
import { defineProvider } from "@/providers/shared/defineProvider";
import {
  localLogoCatalogue,
  shelfArtMappingProbe,
} from "@/providers/shared/shelfArtCatalogue";
import { WIKIDATA_USER_AGENT } from "@/providers/shared/wikimediaUserAgent";
import { COMMONS_SHELF_ART_ORIGINS } from "@/providers/wikidata/shelfArt";
import type { ShelfArtCatalogueEntry } from "@/types/providerModule";

const base = "https://commons.wikimedia.org";
const headers = { "User-Agent": WIKIDATA_USER_AGENT };
const discoveryQuery = `
  SELECT DISTINCT ?item ?logo ?fr ?en WHERE {
    VALUES ?class {
      wd:Q196600 wd:Q7058673 wd:Q141546978
      wd:Q105492305 wd:Q56682555 wd:Q115187350 wd:Q1137109
    }
    ?item wdt:P31 ?class; wdt:P154 ?logo.
    OPTIONAL { ?item rdfs:label ?fr. FILTER(LANG(?fr) = "fr") }
    OPTIONAL { ?item rdfs:label ?en. FILTER(LANG(?en) = "en") }
  }
`;

type Binding = { value: string };
type DiscoveryRow = {
  item: Binding;
  logo: Binding;
  fr?: Binding;
  en?: Binding;
};
type ImageInfo = {
  url: string;
  descriptionurl: string;
  width: number;
  height: number;
  mime: string;
  extmetadata?: { LicenseShortName?: Binding; LicenseUrl?: Binding };
};

async function loadCommonsLogos(
  signal?: AbortSignal,
): Promise<ShelfArtCatalogueEntry[]> {
  const { data } = await httpGet<{ results: { bindings: DiscoveryRow[] } }>(
    "https://query.wikidata.org/sparql",
    {
      params: { query: discoveryQuery, format: "json" },
      headers,
      signal,
      timeout: 65_000,
      challengeFallback: false,
    },
  );

  const byTitle = new Map<string, DiscoveryRow[]>();
  for (const row of data.results.bindings) {
    if (!row.fr && !row.en) continue;
    const filename = decodeURIComponent(
      new URL(row.logo.value).pathname.split("/").pop() ?? "",
    );
    if (!/\.(svg|png|webp)$/i.test(filename)) continue;
    const title = `File:${filename.replaceAll("_", " ")}`;
    const rows = byTitle.get(title) ?? [];
    rows.push(row);
    byTitle.set(title, rows);
  }

  const titles = [...byTitle.keys()];
  const entries: ShelfArtCatalogueEntry[] = [];
  for (let offset = 0; offset < titles.length; offset += 40) {
    const { data } = await httpGet<{
      query?: { pages: { title: string; imageinfo?: ImageInfo[] }[] };
    }>(`${base}/w/api.php`, {
      params: {
        action: "query",
        format: "json",
        formatversion: 2,
        prop: "imageinfo",
        iiprop: "url|size|mime|extmetadata",
        iiextmetadatafilter: "LicenseShortName|LicenseUrl",
        titles: titles.slice(offset, offset + 40).join("|"),
      },
      headers,
      signal,
      challengeFallback: false,
    });
    if (!data.query)
      throw new Error("Wikimedia Commons: réponse ImageInfo invalide");
    for (const { title, imageinfo } of data.query.pages) {
      const image = imageinfo?.[0];
      if (
        !image ||
        !["image/svg+xml", "image/png", "image/webp"].includes(image.mime)
      )
        continue;
      const licenseName = image.extmetadata?.LicenseShortName?.value;
      if (
        !licenseName ||
        !/^(?:public domain|cc0\b|cc by(?:-sa)?\b)/i.test(licenseName)
      )
        continue;
      for (const row of byTitle.get(title) ?? []) {
        const name = row.fr?.value ?? row.en!.value;
        const aliases = row.en && row.en.value !== name ? [row.en.value] : [];
        entries.push({
          name,
          aliases,
          art: {
            kind: "logo",
            label: name,
            tags: [],
            url: image.url,
            sourceUrl: image.descriptionurl,
            originUrl: row.item.value.replace(/^http:/, "https:"),
            width: image.width,
            height: image.height,
            licenseName,
            licenseUrl: image.extmetadata?.LicenseUrl?.value,
            provider: "wikimedia",
            providerLabel: "Wikimedia Commons",
          },
        });
      }
    }
  }
  return entries;
}

const shelfArt = localLogoCatalogue(
  "wikimedia",
  loadCommonsLogos,
  {},
  {
    automatic: true,
    transparentOnly: true,
    downloadBatchSize: 24,
  },
);

export const wikimediaModule = defineProvider({
  info: {
    id: "wikimedia",
    label: "Wikimedia Commons",
    types: ["games", "boardgames", "books", "movies", "hardware"],
    capabilities: ["shelfArt"],
    auth: { kind: "none" },
    supplyMode: "local_catalog",
    catalogLifecycle: "living",
    canonical: false,
    websiteUrl: base,
    shelfArtOrigins: COMMONS_SHELF_ART_ORIGINS,
  },
  ...shelfArt,
  ...shelfArtMappingProbe(shelfArt, { name: "Wii", type: "games" }),
});
