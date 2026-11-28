import { describe, expect, it } from "vitest";

import { METADATA_OBSERVATION_SCHEMA_VERSION } from "@/core/enrich/observations";

import type {
  MobyGamesCoverGroup,
  MobyGamesGame,
  MobyGamesGamePlatform,
  MobyGamesImage,
  MobyGamesPlatformRef,
} from "./fetch";
import covers from "./fixtures/covers.json";
import gamePlatform from "./fixtures/game-platform.json";
import gamesNormal from "./fixtures/games-normal.json";
import platforms from "./fixtures/platforms.json";
import screenshots from "./fixtures/screenshots.json";
import {
  buildMobyGamesCoverAttachments,
  buildMobyGamesRegionalTitles,
  mapMobyGamesGame,
  matchMobyGamesPlatform,
  mobyHttps,
  pickBestMobyGamesGame,
} from "./parse";

const game = gamesNormal.games[0] as MobyGamesGame;
const coverGroups = covers.cover_groups as MobyGamesCoverGroup[];
const OBSERVED_AT = "2026-11-28T10:00:00.000Z";

describe("mobyHttps", () => {
  it("upgrades MobyGames http links and leaves other hosts alone", () => {
    expect(mobyHttps("http://www.mobygames.com/game/x-files-game")).toBe(
      "https://www.mobygames.com/game/x-files-game",
    );
    expect(mobyHttps("http://example.com/a")).toBe("http://example.com/a");
    expect(mobyHttps("  ")).toBeUndefined();
  });
});

describe("matchMobyGamesPlatform", () => {
  const list = platforms.platforms as MobyGamesPlatformRef[];

  it("matches the requested console by platform key, not by id table", () => {
    expect(matchMobyGamesPlatform(list, "Sony PlayStation")?.platform_id).toBe(
      6,
    );
  });

  it("stays empty for an unknown platform", () => {
    expect(matchMobyGamesPlatform(list, "Rien du tout")).toBeNull();
    expect(matchMobyGamesPlatform(list, null)).toBeNull();
  });
});

describe("pickBestMobyGamesGame", () => {
  it("accepts a match on an alternate title", () => {
    expect(pickBestMobyGamesGame([game], "The X-Files: Le Jeu")?.game_id).toBe(
      1,
    );
  });

  it("returns nothing rather than a confident wrong game", () => {
    expect(pickBestMobyGamesGame([game], "Super Mario 64")).toBeNull();
  });
});

describe("buildMobyGamesCoverAttachments", () => {
  const attachments = buildMobyGamesCoverAttachments(
    coverGroups,
    "https://www.mobygames.com/game/x",
  );

  it("keeps every scan with its country region and face", () => {
    expect(attachments).toHaveLength(9);
    const de = attachments.filter((entry) => entry.title?.includes("Germany"));
    expect(de.map((entry) => [entry.type, entry.role])).toEqual([
      ["image", "disc-eu"],
      ["image", "back-eu"],
      ["cover", "eu"],
    ]);
    const uk = attachments.find(
      (entry) =>
        entry.type === "cover" && entry.title?.includes("United Kingdom"),
    );
    expect(uk?.role).toBe("uk");
  });

  it("delegates country → region to the core (Brazil folds into us)", () => {
    const brazilFront = attachments.find(
      (entry) => entry.type === "cover" && entry.title?.includes("Brazil"),
    );
    expect(brazilFront?.role).toBe("us");
    expect(brazilFront?.url.startsWith("https://www.mobygames.com/")).toBe(
      true,
    );
    expect(brazilFront?.width).toBe(800);
    expect(brazilFront?.sourceUrl).toBe("https://www.mobygames.com/game/x");
  });

  it("leaves the region empty when no country resolves", () => {
    const [front, back] = buildMobyGamesCoverAttachments([
      {
        countries: ["Atlantis"],
        covers: [
          { image: "https://cdn.mobygames.com/a.jpg", scan_of: "Front Cover" },
          { image: "https://cdn.mobygames.com/b.jpg", scan_of: "Back Cover" },
        ],
      },
    ]);
    expect(front.role).toBeUndefined();
    expect(back.role).toBe("back");
  });
});

describe("buildMobyGamesRegionalTitles", () => {
  it("keeps language-tagged titles only", () => {
    expect(buildMobyGamesRegionalTitles(game)).toEqual([
      { region: "fr", text: "The X-Files: Le Jeu" },
    ]);
  });
});

describe("mapMobyGamesGame", () => {
  const result = mapMobyGamesGame({
    game,
    platform: gamePlatform as MobyGamesGamePlatform,
    coverGroups,
    screenshots: screenshots.screenshots as MobyGamesImage[],
    platformMatched: true,
    observedAt: OBSERVED_AT,
  });

  it("maps the reference record fields", () => {
    expect(result?.title).toBe("The X-Files Game");
    expect(result?.description).toBe(
      "As an extension of one of the most long-running...",
    );
    expect(result?.releaseDate).toBe("1995");
    expect(result?.publishers).toEqual([{ name: "MakeItSo Software" }]);
    expect(result?.externalIds).toEqual({ mobygames: "1" });
    expect(result?.aliases).toEqual(
      expect.arrayContaining(["Salaiset Kansiot", "The X-Files: Le Jeu"]),
    );
    expect(result?.imageUrl).toContain("90499-sid-meier");
  });

  it("emits screenshots from the platform endpoint", () => {
    const shots = result?.attachments?.filter(
      (entry) => entry.type === "screenshot",
    );
    expect(shots?.map((entry) => entry.title)).toEqual([
      "Opening Screen",
      "When creating a character, the race, alignment, and...",
    ]);
  });

  it("cites the game page on every fact", () => {
    const facts = result?.facts ?? [];
    expect(facts.map((fact) => fact.kind)).toEqual([
      "external-link",
      "genre",
      "tag",
      "rating",
      "players",
    ]);
    for (const fact of facts) {
      expect(fact.source).toBe("mobygames");
      expect(fact.url).toBe("https://www.mobygames.com/game/x-files-game");
      expect(fact.confidence).toBeGreaterThan(0);
    }
    expect(facts.find((fact) => fact.kind === "genre")?.value).toBe(
      "Adventure",
    );
    expect(facts.find((fact) => fact.kind === "rating")?.value).toBe("3.8/10");
    expect(facts.find((fact) => fact.kind === "players")?.value).toBe(
      "1 Player",
    );
  });

  it("stamps provider, date, deep link and evidence on observations", () => {
    expect(result?.observationSchemaVersion).toBe(
      METADATA_OBSERVATION_SCHEMA_VERSION,
    );
    const observations = result?.observations ?? [];
    expect(observations.length).toBeGreaterThan(0);
    for (const observation of observations) {
      expect(observation.provenance).toMatchObject({
        providerId: "mobygames",
        sourceUrl: "https://www.mobygames.com/game/x-files-game",
        observedAt: OBSERVED_AT,
      });
      expect(observation.provenance.evidenceSignals).toContain(
        "platform_match",
      );
    }
    expect(observations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "image",
          role: "cover_back",
          region: "eu",
        }),
        expect.objectContaining({ kind: "image", role: "screenshot" }),
        expect.objectContaining({ kind: "title", value: "The X-Files Game" }),
      ]),
    );
  });

  it("falls back to the sample cover and screenshots without a platform", () => {
    const bare = mapMobyGamesGame({ game, observedAt: OBSERVED_AT });
    expect(bare?.imageUrl).toBe(
      "https://www.mobygames.com/images/covers/l/3-the-x-files-game...",
    );
    expect(bare?.platformKey).toBeUndefined();
    expect(bare?.releaseDate).toBeUndefined();
    expect(bare?.publishers).toBeUndefined();
    expect(
      bare?.attachments?.filter((entry) => entry.type === "screenshot"),
    ).toHaveLength(2);
    expect(
      bare?.observations?.every(
        (observation) =>
          !observation.provenance.evidenceSignals.includes("platform_match"),
      ),
    ).toBe(true);
  });
});
