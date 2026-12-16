import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("axios", () => ({ default: { get: vi.fn() } }));

const readGeedieSearchEvidence = vi.fn();
const promoteGeedieSearchEvidence = vi.fn();

vi.mock("@/core/enrich/providerEvidenceStore", async () =>
  (
    await import("@/providers/shared/searchEvidenceStoreMock")
  ).searchEvidenceStoreMock({
    read: (url) => readGeedieSearchEvidence(url),
    promote: (url, hits) => promoteGeedieSearchEvidence(url, hits),
  }),
);

import axios from "axios";

import { resetHostLimiterForTests } from "@/lib/http/hostLimiter";

import {
  fetchGeedieGallery,
  inferGeedieAttachmentRole,
  parseGeedieCountryOfRelease,
  parseGeedieProductPage,
  parseGeedieSearchResults,
  pickAlignedGeedieSearchHits,
  pickBestGeedieSearchHit,
  preferGeedieHitsWithBarcode,
  searchGeedieProducts,
  upgradeGeedieImageUrl,
} from "./fetch";

const mockedGet = vi.mocked(axios.get);

beforeEach(() => {
  resetHostLimiterForTests();
  mockedGet.mockReset();
  readGeedieSearchEvidence.mockReset();
  promoteGeedieSearchEvidence.mockReset();
  readGeedieSearchEvidence.mockResolvedValue(null);
  promoteGeedieSearchEvidence.mockResolvedValue(undefined);
  delete process.env.FLARESOLVERR_URL;
});

afterEach(() => {
  delete process.env.FLARESOLVERR_URL;
});

const SEARCH_FIXTURE = `
<img src="https://imagedelivery.net/2b3D1Oo3LJTf2No6Qa-wbQ/4861c183-5bf1-4e27-85c7-e0f4a266bc00/thumbnail" alt="PS4 Trine 4: The Nightmare Prince cover" />
<a href="https://geedie.lt/en/ps4-trine-4-the-nightmare-prince" class="text-gray-700"></a>
<img src="https://imagedelivery.net/2b3D1Oo3LJTf2No6Qa-wbQ/94217910-a8e5-4eba-efaa-f03fb836ed00/thumbnail" alt="PS4 Trine: Ultimate Collection incl. Trine 1-4 cover" />
<a href="https://geedie.lt/en/ps4-trine-ultimate-collection-incl-trine-1-4" class="text-gray-700"></a>
`;

const STORAGE_SEARCH_FIXTURE = `
<div class="group relative flex flex-col justify-between">
  <img src="/storage/products/ps5-the-plucky-squire/640x480-cover.webp" alt="PS5 The Plucky Squire cover" class="w-full h-full object-contain"/>
  <a href="https://geedie.lt/en/ps5-the-plucky-squire" class="text-gray-700">
    <span aria-hidden="true" class="absolute inset-0"></span>
    PS5 The Plucky Squire
  </a>
</div>
<div class="group relative flex flex-col justify-between">
  <img src="https://imagedelivery.net/2b3D1Oo3LJTf2No6Qa-wbQ/7a9c7b6e-623b-43ec-0f0f-bb12f21e7c00/thumbnail" alt="Atari Jaguar Tiny Toon Adventures: Plucky Duck in Hollywood Hijinks cover" />
  <a href="https://geedie.lt/en/atari-jaguar-tiny-toon-adventures-plucky-duck-in-hollywood-hijinks" class="text-gray-700">
    Atari Jaguar Tiny Toon Adventures: Plucky Duck in Hollywood Hijinks
  </a>
</div>
`;

// Carte de recherche telle que servie le 2026-12-04 : le lien produit porte
// désormais plusieurs classes (le parseur exigeait `class="text-gray-700"`).
const SEARCH_FIXTURE_2026_12 = `
<div wire:key="hit-14517" class="flex">
  <div class="group relative flex flex-col justify-between w-full">
    <div class="space-y-4">
      <div class="relative aspect-[3/4] overflow-hidden rounded-xl bg-gray-50">
        <img src="https://imagedelivery.net/2b3D1Oo3LJTf2No6Qa-wbQ/bf62b67d-a746-4a91-42d9-089cd0f25b00/thumbnail" alt="PS3 Gran Turismo 5 cover" loading="lazy" class="absolute inset-0 h-full w-full object-contain p-3">
      </div>
      <div class="text-sm">
        <a href="https://geedie.lt/en/ps3-gran-turismo-5" class="block min-h-10 leading-5 text-gray-700">
          <span aria-hidden="true" class="absolute inset-0"></span>
          PS3 Gran Turismo 5
        </a>
      </div>
    </div>
    <div class="mt-4 border-b-2 pb-4">
      <a href="https://geedie.lt/en/ps3-gran-turismo-5#marketplace" class="flex items-center relative">
        <span class="text-gray-500">3 <span class="underline">offers</span> from</span>
      </a>
    </div>
  </div>
</div>
`;

const PRODUCT_FIXTURE = `
<script type="application/ld+json">
{"@context":"https://schema.org/","@type":"Product","name":"PS4 Trine 4: The Nightmare Prince","image":"https://imagedelivery.net/2b3D1Oo3LJTf2No6Qa-wbQ/4861c183-5bf1-4e27-85c7-e0f4a266bc00/thumbnail","gtin13":"5016488133142"}
</script>
<div x-data="{ currentImage: 'https://imagedelivery.net/2b3D1Oo3LJTf2No6Qa-wbQ/4861c183-5bf1-4e27-85c7-e0f4a266bc00/public' }">
`;

describe("geedie fetch", () => {
  it("parses marketplace search hits", () => {
    const hits = parseGeedieSearchResults(SEARCH_FIXTURE);
    expect(hits).toHaveLength(2);
    expect(hits[0]?.title).toBe("PS4 Trine 4: The Nightmare Prince");
    expect(hits[0]?.productUrl).toContain("ps4-trine-4-the-nightmare-prince");
  });

  it("lit les cartes dont le lien produit porte plusieurs classes", () => {
    const hits = parseGeedieSearchResults(SEARCH_FIXTURE_2026_12);
    expect(hits).toEqual([
      {
        title: "PS3 Gran Turismo 5",
        productUrl: "https://geedie.lt/en/ps3-gran-turismo-5",
        thumbnailUrl: expect.stringContaining(
          "bf62b67d-a746-4a91-42d9-089cd0f25b00",
        ),
      },
    ]);
  });

  it("parses marketplace cards that use /storage/products thumbnails", () => {
    const hits = parseGeedieSearchResults(STORAGE_SEARCH_FIXTURE);
    expect(hits.map((hit) => hit.title)).toEqual(
      expect.arrayContaining([
        "PS5 The Plucky Squire",
        "Atari Jaguar Tiny Toon Adventures: Plucky Duck in Hollywood Hijinks",
      ]),
    );
    const plucky = hits.find((hit) => hit.title === "PS5 The Plucky Squire");
    expect(plucky?.thumbnailUrl).toBe(
      "https://geedie.lt/storage/products/ps5-the-plucky-squire/640x480-cover.webp",
    );
  });

  it("keeps thumbnails within their cards and decodes each title once", () => {
    const hits = parseGeedieSearchResults(`
      <div class='group'>
        <picture><img loading='lazy' alt='PS Vita Rayman &amp; Co. cover' src='/storage/products/rayman/cover.webp'></picture>
        <a class='block text-gray-700' href='/en/rayman'>Rayman</a>
      </div>
      <div class='group'>
        <a class='block text-gray-700' href='/en/tearaway'><span>PS Vita</span> Tearaway</a>
      </div>
    `);
    expect(hits).toEqual([
      {
        title: "PS Vita Rayman & Co.",
        productUrl: "https://geedie.lt/en/rayman",
        thumbnailUrl: "https://geedie.lt/storage/products/rayman/cover.webp",
      },
      {
        title: "PS Vita Tearaway",
        productUrl: "https://geedie.lt/en/tearaway",
        thumbnailUrl: "",
      },
    ]);
  });

  it("reads a Product graph after an unrelated JSON-LD script", () => {
    const productUrl = "https://geedie.lt/en/jr-pac-man";
    const product = parseGeedieProductPage(
      `
        <script type="application/ld+json">{"@type":"WebPage","name":"Geedie"}</script>
        <script nonce='fixture' type='application/ld+json'>
          {"@graph":[{"@type":["Thing","Product"],"name":"Jr. Pac-Man &quot;Cover&quot;","image":"/storage/products/pac-man/cover.webp","gtin13":"1234567890123"}]}
        </script>
        <div><span>Country of release</span></div>
        <div><a title='Canada'>CA</a></div>
      `,
      productUrl,
    );
    expect(product).toMatchObject({
      title: 'Jr. Pac-Man "Cover"',
      coverUrl: "https://geedie.lt/storage/products/pac-man/cover.webp",
      barcode: "1234567890123",
      countryOfRelease: "Canada",
    });
  });

  it("upgrades thumbnail URLs to public size", () => {
    expect(
      upgradeGeedieImageUrl("https://imagedelivery.net/example/id/thumbnail"),
    ).toBe("https://imagedelivery.net/example/id/public");
  });

  it("parses product JSON-LD and gallery image", () => {
    const product = parseGeedieProductPage(
      PRODUCT_FIXTURE,
      "https://geedie.lt/en/ps4-trine-4-the-nightmare-prince",
    );
    expect(product?.title).toBe("PS4 Trine 4: The Nightmare Prince");
    expect(product?.barcode).toBe("5016488133142");
    expect(product?.coverUrl).toContain("/public");
  });

  it("prefers the catalog render over a seller's collectable photo", () => {
    // Real Geedie shape: a listing with both the full-res /storage/products
    // catalog cover (currentImage) and a seller-uploaded /storage/collectables
    // photo of their used copy. The catalog render must win.
    const html = `
<script type="application/ld+json">
{"@context":"https://schema.org/","@type":"Product","name":"PS4 Assassin's Creed The Ezio Collection","image":"/storage/products/ps4-assassin-s-creed-the-ezio-collection-3307215977361/640x480-8BLefyaJREyxJt58VPPwOjToIoBA7xSTIYUTCrHL.webp","gtin13":"3307215977361"}
</script>
<div x-data="{ currentImage: 'https://geedie.lt/storage/products/ps4-assassin-s-creed-the-ezio-collection-3307215977361/8BLefyaJREyxJt58VPPwOjToIoBA7xSTIYUTCrHL.jpg' }">
<img src="https://geedie.lt/storage/collectables/32736/qw9dgEgL5rQcg6HPYMdJSQxXdhWgDmcu00RsZkBU.jpg" />
`;
    const product = parseGeedieProductPage(
      html,
      "https://geedie.lt/en/ps4-assassin-s-creed-the-ezio-collection-3307215977361",
    );
    expect(product?.coverUrl).toBe(
      "https://geedie.lt/storage/products/ps4-assassin-s-creed-the-ezio-collection-3307215977361/8BLefyaJREyxJt58VPPwOjToIoBA7xSTIYUTCrHL.jpg",
    );
    expect(product?.coverUrl).not.toContain("/storage/collectables/");
  });

  it("falls back to the collectable photo only when no catalog image exists", () => {
    // No JSON-LD image and no currentImage → the seller photo is the only cover,
    // so keep it (honest fallback over nothing) rather than dropping the listing.
    const html = `
<script type="application/ld+json">
{"@context":"https://schema.org/","@type":"Product","name":"PS4 Obscure Used Game","gtin13":"1234567890123"}
</script>
<img src="https://geedie.lt/storage/collectables/99999/onlyPhoto.jpg" />
`;
    const product = parseGeedieProductPage(
      html,
      "https://geedie.lt/en/ps4-obscure-used-game",
    );
    expect(product?.coverUrl).toBe(
      "https://geedie.lt/storage/collectables/99999/onlyPhoto.jpg",
    );
  });

  it("reads the announced 'Country of release' from the product detail", () => {
    // Real Geedie shape: the attribute label sits in one div and the value is a
    // marketplace filter link carrying both a title attribute and visible text.
    const html = `
<div class="text-xs font-bold capitalize">
    Country of release
</div>
<div class="text-sm md:mt-1 md:text-base">
    <a href="https://geedie.lt/en/marketplace?Country%20of%20release%5B0%5D=1367" rel="nofollow" title="Japan">Japan</a>
</div>
`;
    expect(parseGeedieCountryOfRelease(html)).toBe("Japan");
  });

  it("derives the region role from the announced country, not the title", () => {
    // A Japanese edition whose marketplace title says nothing about region must
    // still resolve to "jp" via the declared country — so the shared regionRank
    // ordering can rank it below the PAL covers instead of mislabelling it "eu".
    const role = inferGeedieAttachmentRole(
      {
        title: "PS4 Assassin's Creed The Ezio Collection",
        productUrl:
          "https://geedie.lt/en/sony-playstation-4-assassin-s-creed-the-ezio-collection-3",
        thumbnailUrl: "https://geedie.lt/storage/products/x/cover.webp",
      },
      {
        title: "PS4 Assassin's Creed The Ezio Collection",
        productUrl:
          "https://geedie.lt/en/sony-playstation-4-assassin-s-creed-the-ezio-collection-3",
        coverUrl: "https://geedie.lt/storage/products/x/cover.webp",
        countryOfRelease: "Japan",
      },
    );
    expect(role).toBe("jp");
  });

  it("falls back to title keywords when no country is announced", () => {
    const role = inferGeedieAttachmentRole(
      {
        title: "PS4 Some Game (USA)",
        productUrl: "https://geedie.lt/en/ps4-some-game-usa",
        thumbnailUrl: "https://geedie.lt/storage/products/x/cover.webp",
      },
      {
        title: "PS4 Some Game (USA)",
        productUrl: "https://geedie.lt/en/ps4-some-game-usa",
        coverUrl: "https://geedie.lt/storage/products/x/cover.webp",
        countryOfRelease: null,
      },
    );
    expect(role).toBe("us");
  });

  it("accepts Geedie marketplace titles with platform prefix", () => {
    const hit = pickBestGeedieSearchHit(
      "Alan Wake II - Deluxe Edition",
      "ps5",
      [
        {
          title: "PS5 Alan Wake II (2) Deluxe Edition",
          productUrl: "https://geedie.lt/en/ps5-alan-wake-ii-2-deluxe-edition",
          thumbnailUrl: "https://imagedelivery.net/example/alan-wake/thumbnail",
        },
        {
          title: "Xbox Series X Alan Wake II (2) Deluxe Edition",
          productUrl:
            "https://geedie.lt/en/xbox-series-x-alan-wake-ii-2-deluxe-edition",
          thumbnailUrl:
            "https://imagedelivery.net/example/alan-wake-xbox/thumbnail",
        },
      ],
    );

    expect(hit?.productUrl).toContain("ps5-alan-wake-ii-2-deluxe-edition");
  });

  it("prefers the PS5 base game for a deluxe edition request", () => {
    const hits = parseGeedieSearchResults(STORAGE_SEARCH_FIXTURE);
    const hit = pickBestGeedieSearchHit(
      "The Plucky Squire - Deluxe Edition",
      "ps5",
      hits,
      [
        "The Plucky Squire - Deluxe Edition",
        "The Plucky Squire",
        "The Plucky Squire ps5",
      ],
    );
    expect(hit?.productUrl).toContain("ps5-the-plucky-squire");
  });

  it("collects multiple aligned marketplace listings for a gallery", () => {
    const hits = parseGeedieSearchResults(`
      <img src="https://geedie.lt/storage/products/ps5-lollipop-chainsaw-repop/640x480-cover.webp" alt="PS5 Lollipop Chainsaw RePOP cover" />
      <a href="https://geedie.lt/en/ps5-lollipop-chainsaw-repop-7350002938935" class="text-gray-700">PS5 Lollipop Chainsaw RePOP</a>
      <img src="https://geedie.lt/storage/products/ps5-lollipop-chainsaw-repop-jp/640x480-cover.webp" alt="PS5 Lollipop Chainsaw RePOP Japanese cover" />
      <a href="https://geedie.lt/en/ps5-lollipop-chainsaw-repop-japanese" class="text-gray-700">PS5 Lollipop Chainsaw RePOP Japanese</a>
      <img src="https://geedie.lt/storage/products/xbox-lollipop/640x480-cover.webp" alt="Xbox Series X Lollipop Chainsaw RePOP cover" />
      <a href="https://geedie.lt/en/xbox-series-x-lollipop-chainsaw-repop" class="text-gray-700">Xbox Series X Lollipop Chainsaw RePOP</a>
    `);

    const aligned = pickAlignedGeedieSearchHits(
      "Lollipop Chainsaw RePOP",
      "ps5",
      hits,
      ["Lollipop Chainsaw RePOP", "Lollipop Chainsaw RePOP ps5"],
    );

    expect(aligned.map((entry) => entry.productUrl)).toEqual([
      "https://geedie.lt/en/ps5-lollipop-chainsaw-repop-7350002938935",
      "https://geedie.lt/en/ps5-lollipop-chainsaw-repop-japanese",
    ]);
  });

  it("exclut The Great Ace Attorney quand Investigations Collection est demandé", () => {
    const hits = [
      {
        title: "PS4 Ace Attorney Investigations Collection",
        productUrl:
          "https://geedie.lt/en/ps4-ace-attorney-investigations-collection",
        thumbnailUrl:
          "https://geedie.lt/storage/products/ps4-ace-attorney-investigations-collection/640x480-cover.webp",
      },
      {
        title: "PS4 The Great Ace Attorney Chronicles",
        productUrl:
          "https://geedie.lt/en/sony-playstation-4-the-great-ace-attorney-chronicles",
        thumbnailUrl:
          "https://geedie.lt/storage/products/sony-playstation-4-the-great-ace-attorney-chronicles/640x480-cover.webp",
      },
    ];

    const aligned = pickAlignedGeedieSearchHits(
      "Ace Attorney Investigations Collection",
      "ps4",
      hits,
      [
        "Ace Attorney Investigations Collection",
        "Ace Attorney Investigations Collection ps4",
      ],
    );

    expect(aligned.map((entry) => entry.title)).toEqual([
      "PS4 Ace Attorney Investigations Collection",
    ]);
  });

  it("exclut les jaquettes PS5 quand la plateforme demandée est PS4", () => {
    const hits = [
      {
        title: "PS5 Metal Gear Solid: Master Collection Vol. 1",
        productUrl:
          "https://geedie.lt/en/ps5-metal-gear-solid-master-collection-vol-1",
        thumbnailUrl:
          "https://geedie.lt/storage/products/ps5-mgs/640x480-cover.webp",
      },
      {
        title: "PS4 Metal Gear Solid: Master Collection Vol. 1",
        productUrl:
          "https://geedie.lt/en/ps4-metal-gear-solid-master-collection-vol-1",
        thumbnailUrl:
          "https://geedie.lt/storage/products/ps4-mgs/640x480-cover.webp",
      },
    ];

    expect(
      pickAlignedGeedieSearchHits(
        "Metal Gear Solid: Master Collection Vol. 1",
        "ps4",
        hits,
      ).map((entry) => entry.title),
    ).toEqual(["PS4 Metal Gear Solid: Master Collection Vol. 1"]);
  });

  it("exclut les jeux Hell * voisins quand Hell Pie est demandé", () => {
    const hits = [
      {
        title: "PS5 Hell Pie",
        productUrl: "https://geedie.lt/en/ps5-hell-pie",
        thumbnailUrl:
          "https://geedie.lt/storage/products/ps5-hell-pie/640x480-cover.webp",
      },
      {
        title: "PS5 Hell is Us",
        productUrl: "https://geedie.lt/en/ps5-hell-is-us",
        thumbnailUrl:
          "https://geedie.lt/storage/products/ps5-hell-is-us/640x480-cover.webp",
      },
      {
        title: "PS5 Hell Let Loose",
        productUrl: "https://geedie.lt/en/ps5-hell-let-loose",
        thumbnailUrl:
          "https://geedie.lt/storage/products/ps5-hell-let-loose/640x480-cover.webp",
      },
    ];

    expect(
      pickAlignedGeedieSearchHits("Hell Pie", "ps5", hits, ["Hell Pie"]).map(
        (entry) => entry.title,
      ),
    ).toEqual(["PS5 Hell Pie"]);
  });

  it("preferGeedieHitsWithBarcode puts EAN-slug listings first", () => {
    const barcode = "7350002938935";
    expect(
      preferGeedieHitsWithBarcode(
        [
          {
            title: "PS5 Lollipop Chainsaw RePOP Japanese",
            productUrl:
              "https://geedie.lt/en/ps5-lollipop-chainsaw-repop-japanese",
            thumbnailUrl: "https://geedie.lt/storage/products/jp/cover.webp",
          },
          {
            title: "PS5 Lollipop Chainsaw RePOP",
            productUrl: `https://geedie.lt/en/ps5-lollipop-chainsaw-repop-${barcode}`,
            thumbnailUrl: "https://geedie.lt/storage/products/eu/cover.webp",
          },
        ],
        barcode,
      ).map((hit) => hit.productUrl),
    ).toEqual([
      `https://geedie.lt/en/ps5-lollipop-chainsaw-repop-${barcode}`,
      "https://geedie.lt/en/ps5-lollipop-chainsaw-repop-japanese",
    ]);
  });

  it("search-first: never invents barcode slug product URLs before marketplace", async () => {
    const barcode = "7350002938935";
    mockedGet.mockImplementation(async (url: string) => {
      const u = String(url);
      if (u.includes("/marketplace/") && u.includes("search=")) {
        return {
          status: 200,
          data: `
            <img src="https://geedie.lt/storage/products/ps5-lollipop/640x480-cover.webp" alt="PS5 Lollipop Chainsaw RePOP cover" />
            <a href="https://geedie.lt/en/ps5-lollipop-chainsaw-repop-${barcode}" class="text-gray-700">PS5 Lollipop Chainsaw RePOP</a>
            <img src="https://geedie.lt/storage/products/ps5-lollipop-jp/640x480-cover.webp" alt="PS5 Lollipop Chainsaw RePOP Japanese cover" />
            <a href="https://geedie.lt/en/ps5-lollipop-chainsaw-repop-japanese" class="text-gray-700">PS5 Lollipop Chainsaw RePOP Japanese</a>
          `,
        };
      }
      if (u.includes("/en/ps5-lollipop-chainsaw-repop")) {
        const isJp = u.includes("japanese");
        const cover = isJp
          ? "https://imagedelivery.net/x/jp-public"
          : "https://imagedelivery.net/x/eu-public";
        return {
          status: 200,
          data: `
            <script type="application/ld+json">
            {"@type":"Product","name":"PS5 Lollipop Chainsaw RePOP${isJp ? " Japanese" : ""}","image":"${cover}","gtin13":"${isJp ? "9999999999999" : barcode}"}
            </script>
            <div class="text-xs font-bold capitalize">Country of release</div>
            <div class="text-sm"><a title="${isJp ? "Japan" : "Europe"}">${isJp ? "Japan" : "Europe"}</a></div>
            <div x-data="{ currentImage: '${cover}' }">
          `,
        };
      }
      throw new Error(`Unexpected Geedie URL ${url}`);
    });

    const gallery = await fetchGeedieGallery(
      "Lollipop Chainsaw RePOP",
      "ps5",
      barcode,
    );

    expect(gallery?.items.length).toBeGreaterThanOrEqual(2);
    const urls = mockedGet.mock.calls.map(([url]) => String(url));
    expect(urls[0]).toContain("/marketplace/");
    expect(urls[0]).toContain("search=");
    // Old spray also guessed bare /en/ps5-{slug} without going through search.
    expect(urls.some((u) => /\/en\/ps5-lollipop-chainsaw-repop$/.test(u))).toBe(
      false,
    );
    expect(promoteGeedieSearchEvidence).toHaveBeenCalled();
  });

  // 2026-12-05 : six fiches d'un même jeu ouvertes une à une derrière Byparr
  // (5 s chacune) dépassaient le délai de la source (Colin McRae Rally 2.0).
  it("ouvre les fiches de la galerie en parallèle, dans l'ordre de la liste", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    mockedGet.mockImplementation(async (url: string) => {
      const u = String(url);
      if (u.includes("/marketplace/") && u.includes("search=")) {
        return {
          status: 200,
          data: [2, 3, 4, 5]
            .map(
              (n) => `
            <img src="https://geedie.lt/storage/products/ps1-crash-${n}/640x480-cover.webp" alt="PS1 Crash Bandicoot cover" />
            <a href="https://geedie.lt/en/ps1-crash-bandicoot-${n}" class="text-gray-700">PS1 Crash Bandicoot</a>`,
            )
            .join(""),
        };
      }
      const n = u.match(/crash-bandicoot-(\d)/)?.[1];
      if (!n) throw new Error(`Unexpected Geedie URL ${url}`);
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      // Plus lent que la cadence du host (comme Byparr), et la dernière fiche
      // répond la première : l'ordre reste celui de la liste.
      await new Promise((resolve) =>
        setTimeout(resolve, (6 - Number(n)) * 1_500),
      );
      inFlight -= 1;
      return {
        status: 200,
        data: `
          <script type="application/ld+json">
          {"@type":"Product","name":"PS1 Crash Bandicoot","image":"https://imagedelivery.net/x/crash-${n}"}
          </script>`,
      };
    });

    vi.useFakeTimers();
    let gallery: Awaited<ReturnType<typeof fetchGeedieGallery>> = null;
    try {
      const pending = fetchGeedieGallery("Crash Bandicoot", "ps1").then(
        (value) => {
          gallery = value;
        },
      );
      await vi.advanceTimersByTimeAsync(30_000);
      await pending;
    } finally {
      vi.useRealTimers();
    }

    expect(maxInFlight).toBeGreaterThan(1);
    expect(
      (gallery as Awaited<ReturnType<typeof fetchGeedieGallery>>)?.items.map(
        (item) => item.productUrl,
      ),
    ).toEqual([
      "https://geedie.lt/en/ps1-crash-bandicoot-2",
      "https://geedie.lt/en/ps1-crash-bandicoot-3",
      "https://geedie.lt/en/ps1-crash-bandicoot-4",
      "https://geedie.lt/en/ps1-crash-bandicoot-5",
    ]);
  });

  it("réutilise ProviderEvidence SearchYield sans HTTP search", async () => {
    const barcode = "4580699041234";
    readGeedieSearchEvidence.mockResolvedValueOnce([
      {
        title: "PS5 Lollipop Chainsaw RePOP",
        productUrl: `https://geedie.lt/en/ps5-lollipop-chainsaw-repop-${barcode}`,
        thumbnailUrl:
          "https://geedie.lt/storage/products/ps5-lollipop/cover.webp",
      },
    ]);
    mockedGet.mockImplementation(async (url: string) => {
      const u = String(url);
      if (u.includes("/marketplace/") && u.includes("search=")) {
        throw new Error(`Should not fetch search: ${u}`);
      }
      if (u.includes("/en/ps5-lollipop-chainsaw-repop")) {
        return {
          status: 200,
          data: `
            <script type="application/ld+json">
            {"@type":"Product","name":"PS5 Lollipop Chainsaw RePOP","image":"https://imagedelivery.net/x/eu-public","gtin13":"${barcode}"}
            </script>
            <div class="text-xs font-bold capitalize">Country of release</div>
            <div class="text-sm"><a title="Europe">Europe</a></div>
            <div x-data="{ currentImage: 'https://imagedelivery.net/x/eu-public' }">
          `,
        };
      }
      throw new Error(`Unexpected Geedie URL ${url}`);
    });

    const gallery = await fetchGeedieGallery(
      "Lollipop Chainsaw RePOP",
      "ps5",
      barcode,
    );

    expect(gallery?.title).toContain("Lollipop");
    expect(
      mockedGet.mock.calls.every(([url]) => !String(url).includes("search=")),
    ).toBe(true);
    expect(promoteGeedieSearchEvidence).not.toHaveBeenCalled();
  });

  it("ne cherche pas une plateforme absente de la place de marché (Atari 2600)", async () => {
    await expect(searchGeedieProducts("Smurf", "Atari 2600")).resolves.toEqual(
      [],
    );
    expect(mockedGet).not.toHaveBeenCalled();
    expect(readGeedieSearchEvidence).not.toHaveBeenCalled();
  });

  it("garde la rubrique PlayStation quand la plateforme est inconnue", async () => {
    mockedGet.mockResolvedValueOnce({
      status: 200,
      data: SEARCH_FIXTURE,
    } as never);
    await searchGeedieProducts("Trine 4");
    expect(String(mockedGet.mock.calls[0]?.[0])).toContain(
      "/en/marketplace/playstation?search=Trine%204",
    );
  });

  it("promotes SearchYield after a live search GET", async () => {
    mockedGet.mockResolvedValueOnce({
      status: 200,
      data: SEARCH_FIXTURE,
    } as never);

    await searchGeedieProducts("Trine 4", "ps4");

    expect(promoteGeedieSearchEvidence).toHaveBeenCalledWith(
      "https://geedie.lt/en/marketplace/playstation?search=Trine%204",
      expect.arrayContaining([
        expect.objectContaining({
          productUrl: expect.stringContaining("trine-4"),
        }),
      ]),
    );
  });
});
