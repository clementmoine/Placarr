/**
 * Enchaînement « relire la preuve, sinon chercher puis la promouvoir », figé
 * pour chaque source : ce que rend la source, ce qui est écrit et la ligne de
 * journal. Le chemin « recherche réussie puis promue » est couvert par le
 * `fetch.test.ts` de chacune.
 */
import axios from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock("@/lib/http/flareSolverr", () => ({
  flareSolverrRequestGet: vi.fn().mockResolvedValue(null),
}));

const readEvidence = vi.fn();
const promoteEvidence = vi.fn();

vi.mock("@/core/enrich/providerEvidenceStore", async () =>
  (await import("./searchEvidenceStoreMock")).searchEvidenceStoreMock({
    read: (url, providerId) => readEvidence(url, providerId),
    promote: (url, hits, providerId) => promoteEvidence(url, hits, providerId),
  }),
);

import { searchBabelioHits } from "@/providers/babelio/fetch";
import { fetchFromBackMarket } from "@/providers/backmarket/fetch";
import { searchBdFugueHits } from "@/providers/bdfugue/fetch";
import { searchBdovoreSeries } from "@/providers/bdovore/fetch";
import { searchBedethequeSeries } from "@/providers/bedetheque/fetch";
import { fetchBooknodeMetadata } from "@/providers/booknode/fetch";
import { searchCanalbdHits } from "@/providers/canalbd/fetch";
import { searchDecitreHits } from "@/providers/decitre/fetch";
import { searchEspritJeuHits } from "@/providers/espritjeu/fetch";
import { fetchFromFreakxy } from "@/providers/freakxy/fetch";
import { searchFullSet } from "@/providers/fullset/fetch";
import { searchFuretHits } from "@/providers/furet/fetch";
import { searchGeedieProducts } from "@/providers/geedie/fetch";
import { searchGibertHits } from "@/providers/gibert/fetch";
import { searchHdjv } from "@/providers/hdjv/fetch";
import { searchIzneoSeries } from "@/providers/izneo/fetch";
import { fetchPricesFromLeDenicheur } from "@/providers/ledenicheur/fetch";
import { searchMyLudoHits } from "@/providers/myludo/fetch";
import { searchOkkazeoHits } from "@/providers/okkazeo/fetch";
import { searchPhilibertHits } from "@/providers/philibert/fetch";
import { searchPlanetebdHits } from "@/providers/planetebd/fetch";
import {
  searchPlayInCardHits,
  searchPlayInHits,
} from "@/providers/playin/fetch";
import { MONSIEURDE_CONFIG } from "@/providers/prestashop/configs";
import { searchPrestashopHits } from "@/providers/prestashop/fetch";
import { searchSensCritique } from "@/providers/senscritique/fetch";
import { fetchPricesFromSmartoys } from "@/providers/smartoys/fetch";
import { searchVivlioHits } from "@/providers/vivlio/fetch";

const mockedGet = vi.mocked(axios.get);
const mockedPost = vi.mocked(axios.post);

type Source = {
  name: string;
  providerId: string;
  run: () => Promise<unknown>;
  /** Lignes stockées, de la forme que la source accepte. */
  stored: unknown[];
  /** Début de la ligne de journal quand la preuve sert. */
  logLine: string;
  /** Ce que rend la source depuis la preuve (défaut : les lignes stockées). */
  fromEvidence?: unknown;
  /** La source transforme les hits : seule la ligne de journal est vérifiée. */
  resolvesFurther?: boolean;
  /** Une annulation est avalée (défaut : elle remonte à l'appelant). */
  swallowsAbort?: boolean;
  /** Ce que rend la source quand la recherche ne donne rien (défaut : `[]`). */
  empty?: null;
};

const book = { title: "Naruto", productUrl: "https://shop.example/p/1" };
const link = { url: "https://shop.example/p/1", title: "Naruto" };

const SOURCES: Source[] = [
  {
    name: "babelio",
    providerId: "babelio",
    run: () => searchBabelioHits("naruto"),
    stored: [{ id: "1", ...link }],
    logLine: "[Babelio] Search evidence hit for https://",
  },
  {
    name: "backmarket",
    providerId: "backmarket",
    run: () => fetchFromBackMarket("naruto"),
    stored: [{ title: "x", priceCents: 1, currency: "EUR", sourceUrl: "/p" }],
    logLine: "[Back Market] Search evidence hit for https://",
    resolvesFurther: true,
    empty: null,
  },
  {
    name: "bdfugue",
    providerId: "bdfugue",
    run: () => searchBdFugueHits("naruto"),
    stored: [book],
    logLine: "[BD Fugue] Search evidence hit for https://",
  },
  {
    name: "bdovore",
    providerId: "bdovore",
    run: () => searchBdovoreSeries("naruto"),
    stored: [{ id: "1", label: "Naruto" }],
    logLine: "[Bdovore] Series evidence hit for https://",
    swallowsAbort: true,
  },
  {
    name: "bedetheque",
    providerId: "bedetheque",
    run: () => searchBedethequeSeries("naruto"),
    stored: [{ id: 1, label: "Naruto" }],
    logLine: "[Bedetheque] Series evidence hit for https://",
    swallowsAbort: true,
  },
  {
    name: "booknode",
    providerId: "booknode",
    run: () => fetchBooknodeMetadata("naruto"),
    stored: [link],
    logLine: "[Booknode] Search evidence hit for https://",
    resolvesFurther: true,
    empty: null,
  },
  {
    name: "canalbd",
    providerId: "canalbd",
    run: () => searchCanalbdHits("naruto"),
    stored: [{ id: "1", ...link }],
    logLine: "[Canal BD] Search evidence hit for https://",
  },
  {
    name: "decitre",
    providerId: "decitre",
    run: () => searchDecitreHits("naruto"),
    stored: [book],
    logLine: "[Decitre] Search evidence hit for https://",
  },
  {
    name: "espritjeu",
    providerId: "espritjeu",
    run: () => searchEspritJeuHits("naruto", null, 2),
    stored: [link, link, link],
    fromEvidence: [link, link],
    logLine: "[Esprit Jeu] Search evidence hit for https://",
    swallowsAbort: true,
  },
  {
    name: "freakxy",
    providerId: "freakxy",
    run: () => fetchFromFreakxy("3558380126133"),
    stored: [{ name: "Naruto" }],
    logLine: "[Freakxy] Search evidence hit for https://",
    swallowsAbort: true,
  },
  {
    name: "fullset",
    providerId: "fullset",
    run: () => searchFullSet("naruto", { limit: 2 }),
    stored: [link, link, link],
    fromEvidence: [link, link],
    logLine: "[FullSet] Search evidence hit for https://",
    swallowsAbort: true,
  },
  {
    name: "furet",
    providerId: "furet",
    run: () => searchFuretHits("naruto"),
    stored: [book],
    logLine: "[Furet] Search evidence hit for https://",
  },
  {
    name: "geedie",
    providerId: "geedie",
    run: () => searchGeedieProducts("naruto", "Nintendo DS"),
    stored: [{ ...book, thumbnailUrl: "" }],
    logLine: "[Geedie] Search evidence hit for https://",
  },
  {
    name: "gibert",
    providerId: "gibert",
    run: () => searchGibertHits("naruto"),
    stored: [book],
    logLine: "[Gibert] Search evidence hit for https://",
  },
  {
    name: "hdjv",
    providerId: "hdjv",
    run: () => searchHdjv("naruto", "5"),
    stored: [
      { label: "", title: "", support: "", ficheUrl: "/f", gameCode: "1" },
    ],
    logLine: "[HDJV] Search evidence hit for https://",
  },
  {
    name: "izneo",
    providerId: "izneo",
    run: () => searchIzneoSeries("naruto"),
    stored: [{ id: "1", title: "Naruto" }],
    logLine: "[Izneo] Search evidence hit for https://",
  },
  {
    name: "ledenicheur",
    providerId: "ledenicheur",
    run: () => fetchPricesFromLeDenicheur("naruto"),
    stored: [{ __typename: "Offer", name: "Zelda", externalUri: "/o" }],
    logLine: "[LeDenicheur] Search evidence hit for https://",
    fromEvidence: null,
    empty: null,
    swallowsAbort: true,
  },
  {
    name: "myludo (titre)",
    providerId: "myludo",
    run: () => searchMyLudoHits("naruto", null, 2),
    stored: [1, 2, 3].map((id) => ({ gameId: String(id), ...link })),
    fromEvidence: [1, 2].map((id) => ({ gameId: String(id), ...link })),
    logLine: "[MyLudo] Search evidence hit for https://",
    swallowsAbort: true,
  },
  {
    name: "myludo (code-barres)",
    providerId: "myludo",
    run: () => searchMyLudoHits("", "3558380126133", 2),
    stored: [1, 2, 3].map((id) => ({ gameId: String(id), ...link })),
    fromEvidence: [1, 2].map((id) => ({ gameId: String(id), ...link })),
    logLine: "[MyLudo] Search evidence hit for https://",
    swallowsAbort: true,
  },
  {
    name: "okkazeo",
    providerId: "okkazeo",
    run: () => searchOkkazeoHits("naruto", null, 2),
    stored: ["1", "2", "3"].map((gameId) => ({ url: "/j", gameId })),
    fromEvidence: ["1", "2"].map((gameId) => ({ url: "/j", gameId })),
    logLine: "[Okkazeo] Search evidence hit for https://",
    swallowsAbort: true,
  },
  {
    name: "philibert",
    providerId: "philibert",
    run: () => searchPhilibertHits("naruto", null, 2),
    stored: [link, link, link],
    fromEvidence: [link, link],
    logLine: "[Philibert] Search evidence hit for https://",
    swallowsAbort: true,
  },
  {
    name: "planetebd",
    providerId: "planetebd",
    run: () => searchPlanetebdHits("naruto"),
    stored: [{ id: "1", ...link, ...book }],
    logLine: "[Planète BD] Search evidence hit for https://",
  },
  {
    name: "playin",
    providerId: "playin",
    run: () => searchPlayInHits("naruto", null, 2),
    stored: ["1", "2", "3"].map((productId) => ({ url: "/p", productId })),
    fromEvidence: ["1", "2"].map((productId) => ({ url: "/p", productId })),
    logLine: "[Play-In] Search evidence hit for https://",
    swallowsAbort: true,
  },
  {
    name: "playin (cartes)",
    providerId: "playin",
    run: () => searchPlayInCardHits("naruto", 2),
    stored: [
      { url: "https://www.play-in.com/fr/produit/9/pas-une-carte" },
      { url: "https://www.play-in.com/fr/carte/1/a" },
      { url: "https://www.play-in.com/fr/carte/2/b" },
      { url: "https://www.play-in.com/fr/carte/3/c" },
    ],
    fromEvidence: [
      { url: "https://www.play-in.com/fr/carte/1/a", productId: "1" },
      { url: "https://www.play-in.com/fr/carte/2/b", productId: "2" },
    ],
    logLine: "[Play-In] Card search evidence hit for https://",
    swallowsAbort: true,
  },
  {
    name: "prestashop",
    providerId: MONSIEURDE_CONFIG.id,
    run: () => searchPrestashopHits(MONSIEURDE_CONFIG, "naruto"),
    stored: [{ name: "Naruto", link: "/p/1" }],
    logLine: `[${MONSIEURDE_CONFIG.label}] Search evidence hit for https://`,
  },
  {
    name: "senscritique",
    providerId: "senscritique",
    run: () => searchSensCritique("naruto", { limit: 2 }),
    stored: [1, 2, 3].map((id) => ({ id, ...link })),
    fromEvidence: [1, 2].map((id) => ({ id, ...link })),
    logLine: "[SensCritique] Search evidence hit for https://",
    swallowsAbort: true,
  },
  {
    name: "smartoys",
    providerId: "smartoys",
    run: () => fetchPricesFromSmartoys("naruto"),
    stored: [link],
    logLine: "[Smartoys] Search evidence hit for https://",
    resolvesFurther: true,
    empty: null,
    swallowsAbort: true,
  },
  {
    name: "vivlio",
    providerId: "vivlio",
    run: () => searchVivlioHits("naruto"),
    stored: [book],
    logLine: "[Vivlio] Search evidence hit for https://",
  },
];

describe.each(SOURCES)("preuve de recherche : $name", (source) => {
  let info: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    mockedGet.mockReset();
    mockedPost.mockReset();
    readEvidence.mockReset();
    promoteEvidence.mockReset();
    info = vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("une preuve fraîche sert sans relancer la recherche ni réécrire", async () => {
    readEvidence.mockResolvedValue(source.stored);
    mockedGet.mockRejectedValue(new Error("hors preuve"));
    mockedPost.mockRejectedValue(new Error("hors preuve"));

    const result = await source.run().catch((error: unknown) => {
      if (!source.resolvesFurther) throw error;
    });
    if (!source.resolvesFurther) {
      expect(result).toEqual(
        source.fromEvidence === undefined ? source.stored : source.fromEvidence,
      );
      expect(mockedGet).not.toHaveBeenCalled();
      expect(mockedPost).not.toHaveBeenCalled();
    }

    const [searchUrl, providerId] = readEvidence.mock.calls[0] ?? [];
    expect(providerId).toBe(source.providerId);
    const line = info.mock.calls.map(([message]: unknown[]) => message);
    expect(line).toContain(
      source.logLine.replace(/https:\/\/$/, String(searchUrl)),
    );
    expect(promoteEvidence).not.toHaveBeenCalled();
  });

  it("une recherche en erreur ne promeut rien", async () => {
    readEvidence.mockResolvedValue(null);
    const failure = new Error("recherche en erreur");
    mockedGet.mockRejectedValue(failure);
    mockedPost.mockRejectedValue(failure);

    await expect(source.run()).resolves.toEqual(
      source.empty === null ? null : [],
    );
    expect(promoteEvidence).not.toHaveBeenCalled();
  });

  it("une annulation ne promeut rien", async () => {
    readEvidence.mockResolvedValue(null);
    const abort = Object.assign(new Error("annulé"), { name: "AbortError" });
    mockedGet.mockRejectedValue(abort);
    mockedPost.mockRejectedValue(abort);

    if (source.swallowsAbort) {
      await expect(source.run()).resolves.toEqual(
        source.empty === null ? null : [],
      );
    } else {
      await expect(source.run()).rejects.toThrow("annulé");
    }
    expect(promoteEvidence).not.toHaveBeenCalled();
  });

  it("une page sans résultat rend vide et n'est pas gardée", async () => {
    readEvidence.mockResolvedValue(null);
    const page = { status: 200, data: "<html><body>rien</body></html>" };
    mockedGet.mockResolvedValue(page);
    mockedPost.mockResolvedValue(page);

    await expect(source.run()).resolves.toEqual(
      source.empty === null ? null : [],
    );
    expect(promoteEvidence).not.toHaveBeenCalled();
  });
});

describe("preuve de recherche : promotion des formes secondaires", () => {
  beforeEach(() => {
    mockedGet.mockReset();
    readEvidence.mockReset().mockResolvedValue(null);
    promoteEvidence.mockReset();
    vi.spyOn(console, "info").mockImplementation(() => {});
  });

  it("playin (cartes) : garde l'URL et l'id, rend aussi le titre", async () => {
    mockedGet.mockResolvedValue({
      status: 200,
      data: '<a href="/fr/carte/12/naruto">Naruto Uzumaki</a>',
    });
    const url = "https://www.play-in.com/fr/carte/12/naruto";
    await expect(searchPlayInCardHits("naruto")).resolves.toEqual([
      { url, productId: "12", title: "Naruto Uzumaki" },
    ]);
    expect(promoteEvidence).toHaveBeenCalledTimes(1);
    expect(promoteEvidence).toHaveBeenCalledWith(
      expect.stringContaining("searchType=CARDS"),
      [{ url, productId: "12" }],
      "playin",
    );
  });

  it("philibert : garde toute la liste, ne rend que la limite demandée", async () => {
    const page = (id: number) =>
      `<a href="/fr/jeux/${id}-naruto.html">Naruto</a>`;
    mockedGet.mockResolvedValue({
      status: 200,
      data: [1001, 1002, 1003].map(page).join("\n"),
    });
    const hits = await searchPhilibertHits("naruto", null, 2);
    expect(hits).toHaveLength(2);
    expect(promoteEvidence).toHaveBeenCalledTimes(1);
    const promoted = promoteEvidence.mock.calls[0][1] as unknown[];
    expect(promoted).toHaveLength(3);
    expect(promoted.slice(0, 2)).toEqual(hits);
  });

  it("myludo : interroge par titre avec les paramètres de la clé", async () => {
    mockedGet.mockResolvedValue({
      status: 200,
      headers: { "set-cookie": ["MYLUDO_SESSID=x"] },
      data: '<meta name="csrf-token" content="t">',
    });
    await searchMyLudoHits("naruto");
    const last = mockedGet.mock.calls.at(-1);
    expect(readEvidence).toHaveBeenCalledWith(
      "https://www.myludo.fr/views/search/datas.php?type=search&words=naruto",
      "myludo",
    );
    expect(last?.[1]?.params).toEqual({ type: "search", words: "naruto" });
  });
});
