import { describe, expect, it } from "vitest";

import {
  resolveBoxFaces,
  cartridgeFaceFit,
  cartridgeRenderKey,
  resolveCartridgeEnd,
  resolveCartridgeFace,
  resolveDisplayedShellFace,
  resolveDiscFace,
  resolveSpinelessCaseFaces,
  editableBoxFaceSlots,
} from "./resolveBoxFaces";

describe("resolveBoxFaces", () => {
  it("garde la face canonique dans la boîte 3D", () => {
    const attachments = [
      {
        type: "cover",
        title: "Box - Front",
        role: "fr",
        url: "/french.jpg",
        flatCoverScansSource: true,
      },
      {
        type: "cover",
        title: "Box - Front",
        role: "eu",
        url: "/chosen.jpg",
        flatCoverScansSource: true,
      },
      {
        type: "image",
        title: "Box - Back",
        role: "back-fr",
        url: "/back.jpg",
        flatCoverScansSource: true,
      },
      {
        type: "image",
        title: "Box - Spine",
        role: "spine-fr",
        url: "/spine.jpg",
        flatCoverScansSource: true,
      },
      {
        type: "cover",
        title: "Vita Card (Front)",
        role: "fr",
        url: "/cart.jpg",
      },
    ];
    const options = { preferredRegion: "fr" as const };
    expect(
      resolveBoxFaces(attachments, {
        ...options,
        displayFrontUrl: "/chosen.jpg",
      }),
    ).toMatchObject({ complete: true, front: "/chosen.jpg" });
    expect(
      resolveBoxFaces(attachments, {
        ...options,
        displayFrontUrl: "/cart.jpg",
      }),
    ).toEqual({ complete: false, back: "/back.jpg", spine: "/spine.jpg" });
  });

  it("is incomplete until front, back and spine are all present", () => {
    expect(
      resolveBoxFaces([
        { type: "cover", role: "fr", url: "https://ex/front.jpg" },
        { type: "image", role: "back-fr", url: "https://ex/back.jpg" },
      ]),
    ).toEqual({
      complete: false,
      front: "https://ex/front.jpg",
      back: "https://ex/back.jpg",
    });
  });

  it("recto + dos sans tranche donnent un objet 3D, pour tout support", () => {
    const faces = resolveBoxFaces([
      { type: "cover", role: "fr", url: "https://ex/front.jpg" },
      { type: "image", role: "back-fr", url: "https://ex/back.jpg" },
    ]);
    // Jeu en boîtier plastique, pochette de vinyle, CD : même règle.
    expect(resolveSpinelessCaseFaces(faces)).toEqual({
      front: "https://ex/front.jpg",
      back: "https://ex/back.jpg",
    });
    expect(
      resolveSpinelessCaseFaces(faces, {
        preferredFrontUrl: "https://ex/ranked.jpg",
      }),
    ).toEqual({ front: "https://ex/ranked.jpg", back: "https://ex/back.jpg" });
  });

  it("rien sans dos, rien quand la tranche existe déjà", () => {
    const frontOnly = resolveBoxFaces([
      { type: "cover", role: "eu", url: "https://ex/front.jpg" },
    ]);
    expect(resolveSpinelessCaseFaces(frontOnly)).toBeNull();
    const scan = { flatCoverScansSource: true };
    const complete = resolveBoxFaces([
      { type: "cover", role: "fr", url: "https://ex/front.jpg", ...scan },
      { type: "image", role: "back-fr", url: "https://ex/back.jpg", ...scan },
      { type: "image", role: "spine-fr", url: "https://ex/spine.jpg", ...scan },
    ]);
    expect(complete.complete).toBe(true);
    expect(resolveSpinelessCaseFaces(complete)).toBeNull();
  });

  it("completes when ScreenScraper-style front/back/spine are present", () => {
    // Golden: the three flat SS scans ROMM RBox3D needs — box-2D, box-2D-back,
    // box-2D-side mapped to cover / back-* / spine-* roles.
    expect(
      resolveBoxFaces([
        {
          type: "cover",
          role: "eu",
          url: "https://media.screenscraper.fr/box-2D-eu.jpg",
          source: "screenscraper",
        },
        {
          type: "image",
          role: "back-eu",
          url: "https://media.screenscraper.fr/box-2D-back-eu.jpg",
          source: "screenscraper",
        },
        {
          type: "image",
          role: "spine-eu",
          url: "https://media.screenscraper.fr/box-2D-side-eu.jpg",
          source: "screenscraper",
        },
        {
          type: "cover",
          role: "3d-eu",
          url: "https://media.screenscraper.fr/box-3D-eu.jpg",
          source: "screenscraper",
        },
      ]),
    ).toEqual({
      complete: true,
      front: "https://media.screenscraper.fr/box-2D-eu.jpg",
      back: "https://media.screenscraper.fr/box-2D-back-eu.jpg",
      spine: "https://media.screenscraper.fr/box-2D-side-eu.jpg",
    });
  });

  it("ignores pre-rendered cover3d / grid faces as box sides", () => {
    const result = resolveBoxFaces([
      {
        type: "cover",
        role: "3d-fr",
        url: "https://ex/box-3d.jpg",
        title: "Box - 3D",
      },
      { type: "image", role: "back-fr", url: "https://ex/back.jpg" },
      { type: "image", role: "spine-fr", url: "https://ex/spine.jpg" },
    ]);
    expect(result.complete).toBe(false);
    expect(result).not.toHaveProperty("front");
  });

  it("entre deux faces de même région, prend la plus nette quel que soit l'ordre", () => {
    const sharp = {
      type: "cover",
      role: "fr",
      url: "/uploads/front-net.webp",
      width: 640,
      height: 900,
      flatCoverScansSource: true,
    };
    const blurry = {
      ...sharp,
      url: "/uploads/front-flou.webp",
      width: 366,
      height: 520,
    };
    const rest = [
      {
        type: "image",
        role: "back-fr",
        url: "https://ex/back-fr.jpg",
        flatCoverScansSource: true,
      },
      {
        type: "image",
        role: "spine-fr",
        url: "https://ex/spine-fr.jpg",
        flatCoverScansSource: true,
      },
    ];
    for (const fronts of [
      [sharp, blurry],
      [blurry, sharp],
    ])
      expect(
        resolveBoxFaces([...fronts, ...rest], { preferredRegion: "fr" }),
      ).toMatchObject({ complete: true, front: sharp.url });
  });

  it("prefers the requested region when several faces compete", () => {
    expect(
      resolveBoxFaces(
        [
          {
            type: "cover",
            role: "us",
            url: "https://ex/front-us.jpg",
            flatCoverScansSource: true,
          },
          {
            type: "cover",
            role: "fr",
            url: "https://ex/front-fr.jpg",
            flatCoverScansSource: true,
          },
          {
            type: "image",
            role: "back-us",
            url: "https://ex/back-us.jpg",
            flatCoverScansSource: true,
          },
          {
            type: "image",
            role: "back-fr",
            url: "https://ex/back-fr.jpg",
            flatCoverScansSource: true,
          },
          {
            type: "image",
            role: "spine-us",
            url: "https://ex/spine-us.jpg",
            flatCoverScansSource: true,
          },
          {
            type: "image",
            role: "spine-fr",
            url: "https://ex/spine-fr.jpg",
            flatCoverScansSource: true,
          },
        ],
        { preferredRegion: "fr" },
      ),
    ).toEqual({
      complete: true,
      front: "https://ex/front-fr.jpg",
      back: "https://ex/back-fr.jpg",
      spine: "https://ex/spine-fr.jpg",
    });
  });

  it("can use fallbackFrontUrl only when back and spine already exist", () => {
    expect(
      resolveBoxFaces(
        [
          {
            type: "image",
            role: "back-eu",
            url: "https://ex/back.jpg",
            flatCoverScansSource: true,
          },
          {
            type: "image",
            role: "spine-eu",
            url: "https://ex/spine.jpg",
            flatCoverScansSource: true,
          },
        ],
        { fallbackFrontUrl: "https://ex/hero.jpg" },
      ),
    ).toEqual({
      complete: true,
      front: "https://ex/hero.jpg",
      back: "https://ex/back.jpg",
      spine: "https://ex/spine.jpg",
    });

    expect(
      resolveBoxFaces(
        [
          {
            type: "image",
            role: "back-eu",
            url: "https://ex/back.jpg",
            flatCoverScansSource: true,
          },
        ],
        { fallbackFrontUrl: "https://ex/hero.jpg" },
      ).complete,
    ).toBe(false);
  });

  it("recognises LaunchBox Box - Spine titles", () => {
    expect(
      resolveBoxFaces([
        {
          type: "cover",
          title: "Box - Front",
          role: "eu",
          url: "https://ex/front.jpg",
          flatCoverScansSource: true,
          source: "launchbox",
        },
        {
          type: "image",
          title: "Box - Back",
          role: "back-eu",
          url: "https://ex/back.jpg",
          flatCoverScansSource: true,
          source: "launchbox",
        },
        {
          type: "image",
          title: "Box - Spine",
          role: "spine-eu",
          url: "https://ex/spine.jpg",
          flatCoverScansSource: true,
          source: "launchbox",
        },
      ]).complete,
    ).toBe(true);
  });

  it("prefers the shelf-platform spine over a foreign PC spine (Tomb Raider)", () => {
    // Lara Croft AoD ships on PS2 and PC — a PC spine must not dress a PS2 box.
    const faces = resolveBoxFaces(
      [
        {
          type: "cover",
          role: "fr",
          url: "https://ex/front-ps2.jpg",
          flatCoverScansSource: true,
          platformKey: "ps2",
        },
        {
          type: "image",
          role: "back-fr",
          url: "https://ex/back-ps2.jpg",
          flatCoverScansSource: true,
          platformKey: "ps2",
        },
        {
          type: "image",
          role: "spine-fr",
          title: "Box - Spine",
          url: "https://ex/spine-pc.jpg",
          flatCoverScansSource: true,
          platformKey: "pc",
        },
        {
          type: "image",
          role: "spine-fr",
          title: "Box - Spine",
          url: "https://ex/spine-ps2.jpg",
          flatCoverScansSource: true,
          platformKey: "ps2",
        },
      ],
      { preferredPlatformKey: "ps2", preferredRegion: "fr" },
    );
    expect(faces).toEqual({
      complete: true,
      front: "https://ex/front-ps2.jpg",
      back: "https://ex/back-ps2.jpg",
      spine: "https://ex/spine-ps2.jpg",
    });
  });

  it("drops a foreign-only spine rather than assembling a wrong box", () => {
    const faces = resolveBoxFaces(
      [
        {
          type: "cover",
          role: "fr",
          url: "https://ex/front-ps2.jpg",
          platformKey: "ps2",
        },
        {
          type: "image",
          role: "back-fr",
          url: "https://ex/back-ps2.jpg",
          platformKey: "ps2",
        },
        {
          type: "image",
          role: "spine-fr",
          url: "https://ex/spine-pc.jpg",
          platformKey: "pc",
        },
      ],
      { preferredPlatformKey: "ps2" },
    );
    expect(faces.complete).toBe(false);
    expect(faces).not.toHaveProperty("spine");
  });
});

describe("resolveDiscFace", () => {
  it("picks ScreenScraper / LaunchBox disc art and ignores covers", () => {
    expect(
      resolveDiscFace(
        [
          { type: "cover", role: "eu", url: "https://ex/box.jpg" },
          {
            type: "image",
            role: "disc-eu",
            url: "https://ex/disc-eu.jpg",
            source: "screenscraper",
          },
          {
            type: "image",
            title: "Disc",
            role: "disc-us",
            url: "https://ex/disc-us.jpg",
            source: "launchbox",
          },
        ],
        { preferredRegion: "eu" },
      ),
    ).toBe("https://ex/disc-eu.jpg");
  });

  it("honors preferredUrl when it matches a disc attachment", () => {
    expect(
      resolveDiscFace(
        [
          {
            type: "image",
            role: "disc-eu",
            url: "https://ex/disc-eu.jpg",
            source: "screenscraper",
          },
          {
            type: "image",
            role: "disc-us",
            url: "https://ex/disc-us.jpg",
            source: "screenscraper",
          },
        ],
        {
          preferredRegion: "eu",
          preferredUrl: "https://ex/disc-us.jpg",
        },
      ),
    ).toBe("https://ex/disc-us.jpg");
  });

  it("returns null when no disc attachment exists", () => {
    expect(
      resolveDiscFace([
        { type: "cover", role: "fr", url: "https://ex/front.jpg" },
      ]),
    ).toBeNull();
  });

  it("never builds a box from a front whose view the source does not declare", () => {
    // NetGamesRetro-like packshot: same region as the shelf, view unknown.
    const faces = resolveBoxFaces(
      [
        { type: "cover", role: "fr", url: "https://ex/shop-packshot.jpg" },
        {
          type: "cover",
          role: "eu",
          title: "Box - Front",
          url: "https://ex/lb-front.jpg",
          flatCoverScansSource: true,
        },
        {
          type: "image",
          role: "back-eu",
          url: "https://ex/back.jpg",
          flatCoverScansSource: true,
        },
        {
          type: "image",
          role: "spine-eu",
          url: "https://ex/spine.jpg",
          flatCoverScansSource: true,
        },
      ],
      { preferredRegion: "fr" },
    );
    expect(faces).toEqual({
      complete: true,
      front: "https://ex/lb-front.jpg",
      back: "https://ex/back.jpg",
      spine: "https://ex/spine.jpg",
    });
  });

  it("does not fall back to a ranked cover of unknown view", () => {
    const faces = resolveBoxFaces(
      [
        { type: "cover", role: "fr", url: "https://ex/shop-packshot.jpg" },
        {
          type: "image",
          role: "back-eu",
          url: "https://ex/back.jpg",
          flatCoverScansSource: true,
        },
        {
          type: "image",
          role: "spine-eu",
          url: "https://ex/spine.jpg",
          flatCoverScansSource: true,
        },
      ],
      { fallbackFrontUrl: "https://ex/shop-packshot.jpg" },
    );
    expect(faces.complete).toBe(false);
  });

  it("uses the user's chosen back and spine over the automatic ones", () => {
    const faces = resolveBoxFaces(
      [
        {
          type: "cover",
          role: "eu",
          url: "https://ex/front.jpg",
          flatCoverScansSource: true,
        },
        {
          type: "image",
          role: "back-eu",
          url: "https://ex/back.jpg",
          flatCoverScansSource: true,
        },
      ],
      {
        backOverrideUrl: "/uploads/my-back.webp",
        spineOverrideUrl: "/uploads/my-spine.webp",
      },
    );
    expect(faces).toEqual({
      complete: true,
      front: "https://ex/front.jpg",
      back: "/uploads/my-back.webp",
      spine: "/uploads/my-spine.webp",
    });
  });
});

describe("resolveCartridgeFace", () => {
  const ltd = [
    {
      type: "image",
      url: "https://ex/photo-eu.png",
      role: "disc-eu",
      platformKey: "ds",
    },
    {
      type: "image",
      url: "https://ex/label-eu.png",
      role: "label-eu",
      platformKey: "ds",
    },
  ];

  it("treats a label print as a cartridge face on a cartridge platform", () => {
    expect(resolveCartridgeFace([ltd[1]], { preferredPlatformKey: "ds" })).toBe(
      "https://ex/label-eu.png",
    );
  });

  it("tells the renderer whether the face is a label print or a photo", () => {
    expect(cartridgeFaceFit(ltd, "https://ex/label-eu.png")).toBe("label");
    expect(cartridgeFaceFit(ltd, "https://ex/photo-eu.png")).toBe("photo");
    expect(cartridgeFaceFit(ltd, null)).toBe("photo");
  });

  it("choisit la coque d'après la région du scan affiché", () => {
    const japanese = { url: "/label-jp.png", role: "label-jp" };
    const american = { url: "/label-us.png", role: "label-us" };
    const european = { url: "/label-eu.png", role: "label-eu" };
    const faces = [japanese, american, european];
    expect(cartridgeRenderKey("nes", faces, japanese.url)).toBe("famicom");
    expect(cartridgeRenderKey("nes", faces, american.url)).toBe("nes");
    expect(cartridgeRenderKey("snes", faces, american.url)).toBe("snes-us");
    expect(cartridgeRenderKey("snes", faces, japanese.url)).toBe("snes");
    expect(cartridgeRenderKey("snes", faces, european.url)).toBe("snes");
    expect(cartridgeRenderKey("snes", faces, "/unknown.png")).toBe("snes");
  });

  it("distingue deux médias qui ne diffèrent que par la query (même script)", () => {
    const media = "https://ex/mediaJeu.php?jeuid=1&media=";
    const faces = [
      { type: "image", url: `${media}support-2D(us)`, role: "disc-us" },
      { type: "image", url: `${media}support-texture(us)`, role: "label-us" },
    ];
    expect(cartridgeFaceFit(faces, `${media}support-texture(us)`)).toBe(
      "label",
    );
    expect(cartridgeFaceFit(faces, `${media}support-2D(us)`)).toBe("photo");
  });

  it("uses the stored cartridge scan instead of the case or top of the cartridge", () => {
    expect(
      resolveCartridgeFace(
        [
          { type: "cover", url: "/box.jpg", platformKey: "ds" },
          {
            type: "artwork",
            url: "/top.jpg",
            title: "Top of cartridge artwork for Tingle",
          },
          {
            type: "image",
            url: "/other.jpg",
            role: "cart",
            platformKey: "gba",
          },
          {
            type: "artwork",
            url: "/uploads/front.webp",
            title: "Cartridge artwork for Tingle",
            platformKey: "ds",
          },
        ],
        { preferredPlatformKey: "ds", preferredUrl: "/box.jpg" },
      ),
    ).toBe("/uploads/front.webp");
  });

  it("keeps a cartridge back out of the box faces", () => {
    expect(
      resolveBoxFaces([
        { type: "cover", url: "/front.jpg", flatCoverScansSource: true },
        {
          type: "image",
          url: "/cartridge-back.jpg",
          role: "back-eu",
          title: "Cart - Back",
          flatCoverScansSource: true,
        },
        {
          type: "image",
          url: "/spine.jpg",
          role: "spine-eu",
          flatCoverScansSource: true,
        },
      ]),
    ).toEqual({ complete: false, front: "/front.jpg", spine: "/spine.jpg" });
  });
});

describe("editableBoxFaceSlots", () => {
  it("une boîte de jeu ou de film : dos et tranche, même vides", () => {
    expect(
      editableBoxFaceSlots({ shelfType: "games", condition: "used" }),
    ).toEqual(["back", "spine"]);
    expect(
      editableBoxFaceSlots({ shelfType: "movies", condition: "new" }),
    ).toEqual(["back", "spine"]);
  });

  it("un CD ou un vinyle : un dos, pas de tranche", () => {
    expect(
      editableBoxFaceSlots({ shelfType: "musics", condition: "used" }),
    ).toEqual(["back"]);
  });

  it("un objet loose (cartouche, disque nu) n'a ni dos ni tranche de boîte", () => {
    expect(
      editableBoxFaceSlots({ shelfType: "games", condition: "loose" }),
    ).toEqual([]);
  });
});

describe("resolveCartridgeEnd", () => {
  const variant = (id: string, region: string, hash: string) => [
    {
      type: "image",
      url: `https://ex/${id}-front.jpg`,
      role: `cart-${region}`,
      title: `River Raid — ${id}`,
      source: "atariage",
      platformKey: "atari2600",
      perceptualHash: hash,
    },
    {
      type: "image",
      url: `https://ex/${id}-end.jpg`,
      role: `cart-end-${region}`,
      title: `River Raid — ${id}`,
      source: "atariage",
      platformKey: "atari2600",
    },
  ];
  const standard = variant("standard", "us", "0".repeat(64));
  const blue = variant("blue", "eu", "1".repeat(64));
  const attachments = [...standard, ...blue];

  it("never takes an end label as the cartridge face", () => {
    expect(
      resolveCartridgeFace(blue, { preferredPlatformKey: "atari2600" }),
    ).toBe("https://ex/blue-front.jpg");
  });

  it("follows the shown face's own label variant", () => {
    expect(
      resolveCartridgeEnd(attachments, {
        faceUrl: "https://ex/blue-front.jpg",
        preferredRegion: "us",
      }),
    ).toBe("https://ex/blue-end.jpg");
  });

  it("uses the chosen cover for pairing and ignores a fallback box cover", () => {
    const box = {
      type: "cover",
      title: "Box - Front",
      url: "https://ex/box.jpg",
    };
    const gallery = [box, ...attachments];
    const topForCover = (coverUrl: string) =>
      resolveCartridgeEnd(gallery, {
        faceUrl: resolveDisplayedShellFace(gallery, coverUrl, "atari2600"),
        preferredPlatformKey: "atari2600",
        preferredRegion: "us",
      });

    expect(topForCover(blue[0]!.url)).toBe(blue[1]!.url);
    expect(topForCover(standard[0]!.url)).toBe(standard[1]!.url);
    expect(resolveDisplayedShellFace(gallery, box.url, "atari2600")).toBeNull();
    expect(topForCover(box.url)).toBe(standard[1]!.url);
  });

  it("pairs another source's photo with the closest-looking variant", () => {
    const photo = {
      type: "image",
      url: "/uploads/launchbox-cart.png",
      title: "Cart - Front",
      source: "launchbox",
      perceptualHash: "1".repeat(60) + "0000",
    };
    expect(
      resolveCartridgeEnd([photo, ...attachments], {
        faceUrl: photo.url,
        preferredRegion: "us",
      }),
    ).toBe("https://ex/blue-end.jpg");
  });

  it("uses the source record when variants share the same label name", () => {
    const scans = attachments.map((attachment, index) => ({
      ...attachment,
      title: "Defender — Atari · Picture",
      sourceUrl: index < 2 ? "https://ex/record-us" : "https://ex/record-eu",
    }));

    expect(
      resolveCartridgeEnd(scans, {
        faceUrl: "https://ex/blue-front.jpg",
        preferredRegion: "us",
      }),
    ).toBe("https://ex/blue-end.jpg");
  });

  it("compares the face's own pixels when its attachment has no hash", () => {
    expect(
      resolveCartridgeEnd(
        [
          { type: "image", url: "https://hdjv/52.jpg", role: "fr-support" },
          ...attachments,
        ],
        {
          faceUrl: "https://hdjv/52.jpg",
          faceFingerprint: {
            url: "https://hdjv/52.jpg",
            hash: "0".repeat(62) + "11",
          },
          preferredRegion: "eu",
        },
      ),
    ).toBe("https://ex/standard-end.jpg");
  });

  it("ignores the fingerprint of a previously selected face", () => {
    expect(
      resolveCartridgeEnd(attachments, {
        faceUrl: "/uploads/new-face.jpg",
        faceFingerprint: {
          url: "/uploads/previous-face.jpg",
          hash: "1".repeat(64),
        },
        preferredRegion: "us",
      }),
    ).toBe(standard[1]!.url);
  });

  it("falls back to region ranking without a face to compare", () => {
    expect(
      resolveCartridgeEnd(attachments, {
        faceUrl: null,
        preferredRegion: "us",
      }),
    ).toBe("https://ex/standard-end.jpg");
    expect(resolveCartridgeEnd(standard.slice(0, 1), {})).toBeNull();
  });
});
