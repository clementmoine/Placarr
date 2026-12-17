/**
 * Règle l'ajout d'images TCG Live (`FoilAccent`) sur le shader du client.
 *
 * Rien n'est jugé à l'œil : pour chaque effet, la même carte est dessinée par le
 * moteur WebGL et par notre CSS, aux mêmes angles, et les réglages gardés sont
 * ceux du plus petit écart. Un tiers des cartes ne sert qu'à vérifier.
 *
 * À relancer quand le client ou les feuilles de Simey changent, puis reporter
 * les valeurs utiles dans `src/effects/pokemon/accentFit.json` :
 *
 *   CHROME_PATH=… NODE_OPTIONS="--conditions=react-server" \
 *     pnpm exec tsx scripts/measureFoilAccent.ts [CrackedIce Rainbow …]
 *
 * Compter deux à trois minutes par effet.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import sharp from "sharp";

import type { FoilAccentLook } from "@/core/render/foil/types";
import "@/effects/pokemon/cardFoilIndex";
import { liveCardsDbPath } from "@/effects/pokemon/liveCardsIndex";
import {
  MEASURABLE_EFFECTS,
  simeyStyleForBundle,
} from "@/effects/pokemon/simeyStyle";
import { sleep } from "@/lib/async";
import "@/lib/foilMetaLoad.server";
import { dataRoot } from "@/lib/runtimeData";

import type { Angle, BenchCard, BenchVariant } from "./measureFoilAccentPage";

const TILE = { width: 120, height: 168 };
const CARDS_PER_EFFECT = 12;
/** Au-delà, le navigateur se fige sur tant de fusions à la fois. */
const VARIANTS_PER_SHOT = 10;
const STALL_MS = 6000;
const ANGLES: Angle[] = [
  [15, 35],
  [30, 20],
  [40, 55],
  [50, 50],
  [60, 40],
  [72, 78],
  [85, 62],
];
const CHROME =
  process.env.CHROME_PATH ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const repo = path.resolve(__dirname, "..");
const work = mkdtempSync(path.join(tmpdir(), "foil-accent-"));

// --- Serveur : la page du banc, les feuilles et les images du disque.

const MIME: Record<string, string> = {
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".webp": "image/webp",
};
const PAGE = `<!doctype html>
<link rel="stylesheet" href="/assets/pokemon/web/poke-holo.css">
<link rel="stylesheet" href="/assets/pokemon/web/poke-151.css">
<style>/*app*/</style>
<body><script>
  window.process = { env: {} };
  let now = 1000, queue = [];
  performance.now = () => now;
  window.requestAnimationFrame = (f) => (queue.push(f), queue.length);
  window.cancelAnimationFrame = () => {};
  window.advance = (ms) => {
    for (const end = now + ms; now < end; now += 16) {
      const due = queue; queue = [];
      due.forEach((f) => f(now));
    }
  };
</script><script src="/page.js"></script>`;

/** Les règles de l'app pour les couches d'une feuille, sans Tailwind. */
function appRules(): string {
  const css = readFileSync(path.join(repo, "src/app/globals.css"), "utf8");
  const start = css.indexOf(":where(.foil-sheet) {");
  return css.slice(start, css.indexOf(":where([data-holo-face])", start));
}

function diskPath(url: string): string {
  if (url === "/page.js") return path.join(work, "page.js");
  const card = /^\/assets\/pokemon\/cards\/(\w+)\/([^/]+)\/(.+)$/.exec(url);
  return card
    ? path.join(dataRoot(), "pokemon/cards", card[2]!, card[1]!, card[3]!)
    : path.join(
        dataRoot(),
        "pokemon/foil",
        url.replace("/assets/pokemon/", ""),
      );
}

const server = createServer((request, response) => {
  const url = decodeURIComponent((request.url ?? "/").split("?")[0]!);
  if (url === "/") {
    response.setHeader("content-type", "text/html");
    response.end(PAGE.replace("/*app*/", appRules()));
    return;
  }
  const file = diskPath(url);
  if (url.includes("..") || !existsSync(file)) {
    response.statusCode = 404;
    response.end();
    return;
  }
  const type = MIME[path.extname(file)] ?? "text/plain";
  response.setHeader("content-type", type);
  response.end(readFileSync(file));
});

// --- Navigateur, piloté par son protocole de débogage.

type Reply = {
  id?: number;
  error?: { message: string };
  result?: Record<string, unknown>;
};

class Browser {
  private process: ChildProcess | null = null;
  private socket: WebSocket | null = null;
  private waiting = new Map<number, (reply: Reply) => void>();
  private lastId = 0;
  private starts = 0;

  constructor(private readonly url: string) {}

  async start(): Promise<void> {
    this.stop();
    this.waiting = new Map();
    const port = 9322 + (this.starts++ % 50);
    this.process = spawn(
      CHROME,
      [
        "--headless=new",
        "--enable-gpu",
        ...(process.platform === "darwin" ? ["--use-angle=metal"] : []),
        `--remote-debugging-port=${port}`,
        `--user-data-dir=${path.join(work, `profile-${this.starts}`)}`,
        "about:blank",
      ],
      { stdio: "ignore" },
    );
    let target: string | undefined;
    for (let i = 0; i < 100 && !target; i++) {
      await sleep(150);
      const pages = await fetch(`http://127.0.0.1:${port}/json`)
        .then((r) => r.json() as Promise<Record<string, string>[]>)
        .catch(() => []);
      target = pages.find((p) => p.type === "page")?.webSocketDebuggerUrl;
    }
    if (!target) throw new Error(`Chrome ne répond pas (${CHROME})`);
    const socket = new WebSocket(target);
    await new Promise((done) => socket.addEventListener("open", done));
    const waiting = this.waiting;
    socket.addEventListener("message", (event) => {
      const reply = JSON.parse(String(event.data)) as Reply;
      if (reply.id) waiting.get(reply.id)?.(reply);
    });
    this.socket = socket;
    await this.send("Page.enable");
    await this.send("Emulation.setDeviceMetricsOverride", {
      width: TILE.width * ANGLES.length,
      height: TILE.height * VARIANTS_PER_SHOT,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await this.send("Page.navigate", { url: this.url });
    for (let i = 0; i < 100; i++) {
      await sleep(150);
      if (await this.evaluate("Boolean(window.bench?.ready)")) return;
    }
    throw new Error("la page du banc ne démarre pas");
  }

  stop(): void {
    this.process?.kill("SIGKILL");
  }

  async send(method: string, params = {}): Promise<Record<string, unknown>> {
    const id = ++this.lastId;
    const reply = await new Promise<Reply>((done) => {
      this.waiting.set(id, done);
      this.socket!.send(JSON.stringify({ id, method, params }));
    });
    if (reply.error) throw new Error(`${method} : ${reply.error.message}`);
    return reply.result ?? {};
  }

  async evaluate<T>(expression: string): Promise<T> {
    const reply = (await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })) as {
      result: { value: T };
      exceptionDetails?: { exception?: { description?: string } };
    };
    if (reply.exceptionDetails) {
      throw new Error(reply.exceptionDetails.exception?.description);
    }
    return reply.result.value;
  }
}

const call = (name: string, ...args: unknown[]) =>
  `bench.${name}(${args.map((arg) => JSON.stringify(arg)).join(",")})`;

async function pixels(base64: string): Promise<Buffer> {
  const bytes = Buffer.from(base64.split(",").at(-1)!, "base64");
  return sharp(bytes).removeAlpha().raw().toBuffer();
}

/** Une image par variante et par angle. */
async function shoot(
  browser: Browser,
  card: BenchCard,
  variants: BenchVariant[],
  angles = ANGLES,
): Promise<Buffer[][]> {
  const width = TILE.width * angles.length;
  const capture = async () => {
    await browser.evaluate(call("css", card, variants, angles));
    const { data } = await browser.send("Page.captureScreenshot", {
      format: "png",
      clip: {
        x: 0,
        y: 0,
        width,
        height: TILE.height * variants.length,
        scale: 1,
      },
    });
    return pixels(String(data));
  };
  for (let attempt = 0; attempt < 4; attempt++) {
    const sheet = await Promise.race([
      capture(),
      sleep(STALL_MS).then(() => null),
    ]);
    if (!sheet) {
      await browser.start();
      if (variants.length === 1) continue;
      const half = Math.ceil(variants.length / 2);
      return [
        ...(await shoot(browser, card, variants.slice(0, half), angles)),
        ...(await shoot(browser, card, variants.slice(half), angles)),
      ];
    }
    return variants.map((_variant, row) =>
      angles.map((_angle, column) => {
        const tile = Buffer.alloc(TILE.width * TILE.height * 3);
        for (let y = 0; y < TILE.height; y++) {
          const from =
            ((row * TILE.height + y) * width + column * TILE.width) * 3;
          sheet.copy(tile, y * TILE.width * 3, from, from + TILE.width * 3);
        }
        return tile;
      }),
    );
  }
  throw new Error(`capture impossible : ${card.id}`);
}

// --- Mesure.

const linear = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

function toLab(rgb: Buffer): Float32Array {
  const lab = new Float32Array(rgb.length);
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  for (let i = 0; i < rgb.length; i += 3) {
    const [r, g, b] = [0, 1, 2].map((c) => linear[rgb[i + c]!]!) as [
      number,
      number,
      number,
    ];
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505);
    const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
    const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
    lab.set([116 * y - 16, 500 * (x - y), 200 * (y - z)], i);
  }
  return lab;
}

const QUANTILES = 21;
const NEIGHBOUR = 18;
type Signature = { colors: number[][]; overAngles: number; overCard: number };

/**
 * Ce que la brillance ajoute à la carte : répartition des couleurs, variation
 * d'un angle au suivant, variation le long de la carte. Pas de comparaison point
 * à point : les motifs n'ont pas la même phase des deux côtés, et elle
 * favoriserait toujours l'effet le plus terne.
 */
function signature(
  images: Buffer[],
  art: Float32Array,
  zone: number[],
): Signature {
  const labs = images.map(toLab);
  const added: number[][] = [[], [], []];
  const turns: number[] = [];
  const steps: number[] = [];
  const delta = (lab: Float32Array, i: number, c: number) =>
    lab[i * 3 + c]! - art[i * 3 + c]!;
  labs.forEach((lab, angle) => {
    for (const i of zone) {
      added.forEach((list, c) => list.push(delta(lab, i, c)));
      const before = labs[angle - 1];
      if (before) {
        turns.push(
          Math.hypot(
            lab[i * 3 + 1]! - before[i * 3 + 1]!,
            lab[i * 3 + 2]! - before[i * 3 + 2]!,
          ),
        );
      }
      if (i % TILE.width < TILE.width - NEIGHBOUR) {
        const j = i + NEIGHBOUR;
        steps.push(
          Math.hypot(
            delta(lab, i, 1) - delta(lab, j, 1),
            delta(lab, i, 2) - delta(lab, j, 2),
          ),
        );
      }
    }
  });
  const mean = (list: number[]) =>
    list.reduce((sum, value) => sum + value, 0) / Math.max(1, list.length);
  return {
    colors: added.map((list) => {
      const sorted = Float32Array.from(list).sort();
      return Array.from(
        { length: QUANTILES },
        (_, k) => sorted[Math.floor(((k + 0.5) / QUANTILES) * sorted.length)]!,
      );
    }),
    overAngles: mean(turns),
    overCard: mean(steps),
  };
}

/** La clarté compte moitié moins : Simey la règle, l'ajout apporte la couleur. */
const CHANNEL_WEIGHT = [0.5, 1, 1];

function gap(a: Signature, b: Signature): number {
  const colors = a.colors.reduce(
    (sum, list, c) =>
      sum +
      (CHANNEL_WEIGHT[c]! *
        list.reduce((s, v, k) => s + Math.abs(v - b.colors[c]![k]!), 0)) /
        QUANTILES,
    0,
  );
  return (
    colors +
    Math.abs(a.overAngles - b.overAngles) +
    Math.abs(a.overCard - b.overCard)
  );
}

type Subject = {
  card: BenchCard;
  art: Float32Array;
  zone: number[];
  client: Signature;
};

async function prepare(browser: Browser, card: BenchCard): Promise<Subject> {
  const images = await browser.evaluate<string[]>(call("client", card, ANGLES));
  const [[bare]] = (await shoot(browser, card, [null], [[50, 50]])) as [
    [Buffer],
  ];
  const mask = await pixels(await browser.evaluate<string>(call("mask", card)));
  const all = Array.from({ length: mask.length / 3 }, (_, i) => i).filter(
    (i) => mask[i * 3]! > 90,
  );
  const every = Math.max(1, Math.round(all.length / 2500));
  const zone = all.filter((_, i) => i % every === 0);
  const art = toLab(bare);
  const client = signature(await Promise.all(images.map(pixels)), art, zone);
  return { card, art, zone, client };
}

async function score(
  browser: Browser,
  subjects: Subject[],
  variants: BenchVariant[],
): Promise<number[]> {
  const totals = variants.map(() => 0);
  for (const { card, art, zone, client } of subjects) {
    for (let from = 0; from < variants.length; from += VARIANTS_PER_SHOT) {
      const part = variants.slice(from, from + VARIANTS_PER_SHOT);
      (await shoot(browser, card, part)).forEach((images, i) => {
        totals[from + i]! +=
          gap(signature(images, art, zone), client) / subjects.length;
      });
    }
  }
  return totals;
}

const BLENDS = [
  "overlay",
  "soft-light",
  "color-dodge",
  "hard-light",
  "screen",
  "normal",
];
const OPACITIES = [0.1, 0.2, 0.3, 0.4, 0.5, 0.65, 0.8, 1];
const SPREADS = [100, 150, 200, 300, 400, 800];
const TRAVELS = [0, 2, 4, 6, 9, 12, 16, 24];

async function fit(
  browser: Browser,
  subjects: Subject[],
  beams: boolean,
): Promise<FoilAccentLook> {
  const best = async (looks: FoilAccentLook[]) => {
    const scores = await score(
      browser,
      subjects,
      looks.map((look) => ({ look })),
    );
    return looks[scores.indexOf(Math.min(...scores))]!;
  };
  let look: FoilAccentLook = {
    blend: "screen",
    opacity: 0.6,
    spread: 300,
    travel: 6,
  };
  for (let round = 0; round < 2; round++) {
    look = await best(
      BLENDS.flatMap((blend) =>
        OPACITIES.map((opacity) => ({ ...look, blend, opacity })),
      ),
    );
    look = await best(
      (beams ? [look.spread] : SPREADS).flatMap((spread) =>
        TRAVELS.map((travel) => ({ ...look, spread, travel })),
      ),
    );
  }
  return best(
    [-0.15, -0.1, -0.05, 0, 0.05, 0.1, 0.15].map((step) => ({
      ...look,
      opacity: Number(
        Math.min(1, Math.max(0.05, look.opacity + step)).toFixed(2),
      ),
    })),
  );
}

// --- Cartes : réparties entre les séries, avec face et masque sur le disque.

function cardsOf(effect: string): BenchCard[] {
  const db = new DatabaseSync(liveCardsDbPath(), { readOnly: true });
  const rows = db
    .prepare(
      `SELECT bundle_stem AS bundle, variant, live_set AS liveSet
       FROM live_cards WHERE lang = 'fr' AND foil_effect = ?
       ORDER BY (num * 7919) % 1009`,
    )
    .all(effect) as { bundle: string; variant: string; liveSet: string }[];
  const picked = new Map<string, BenchCard>();
  const perSet = new Map<string, number>();
  for (const cap of [1, 2, 4, CARDS_PER_EFFECT]) {
    for (const { bundle, variant, liveSet } of rows) {
      const taken = perSet.get(liveSet) ?? 0;
      if (picked.size >= CARDS_PER_EFFECT) return [...picked.values()];
      if (taken >= cap || picked.has(bundle)) continue;
      const [, set, lang, num] = /^(.+)_(\w\w)_(\d+)$/.exec(bundle) ?? [];
      const base = `/assets/pokemon/cards/${lang}/${set}/${num}`;
      const art = `${base}/art.webp`;
      const mask = `${base}/${variant === "std" ? "mask" : `mask-${variant}`}.webp`;
      if (!set || !existsSync(diskPath(art)) || !existsSync(diskPath(mask))) {
        continue;
      }
      const style = simeyStyleForBundle(
        { bundleId: bundle, variant, effect },
        { blend: "normal", opacity: 1, spread: 100, travel: 0 },
      );
      if (!style?.accent) continue;
      picked.set(bundle, { id: bundle, effect, art, mask, style });
      perSet.set(liveSet, taken + 1);
    }
  }
  return [...picked.values()];
}

async function main(): Promise<void> {
  // esbuild vient avec tsx, qui lance ce script : pas de dépendance de plus.
  const fromTsx = createRequire(
    createRequire(__filename).resolve("tsx/package.json"),
  );
  const { build } = fromTsx("esbuild") as {
    build: (options: Record<string, unknown>) => Promise<unknown>;
  };
  await build({
    entryPoints: [path.join(repo, "scripts/measureFoilAccentPage.ts")],
    outfile: path.join(work, "page.js"),
    bundle: true,
    format: "iife",
    platform: "browser",
    alias: { "@": path.join(repo, "src") },
    define: { "process.env.NODE_ENV": '"production"' },
    external: ["node:*"],
    absWorkingDir: repo,
    logLevel: "error",
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as { port: number };
  const browser = new Browser(`http://127.0.0.1:${port}/`);
  await browser.start();
  const asked = process.argv.slice(2);
  try {
    for (const effect of asked.length ? asked : MEASURABLE_EFFECTS) {
      const cards = cardsOf(effect);
      const subjects: Subject[] = [];
      for (const card of cards) subjects.push(await prepare(browser, card));
      const cut = Math.ceil((subjects.length * 2) / 3);
      if (cut === subjects.length) {
        console.warn(`${effect} : trop peu de cartes (${subjects.length})`);
        continue;
      }
      const beams = Boolean(cards[0]!.style.accent?.beams);
      const look = await fit(browser, subjects.slice(0, cut), beams);
      const [without, measured] = await score(browser, subjects.slice(cut), [
        { look: null },
        { look },
      ]);
      const gaps = {
        without: Number(without!.toFixed(2)),
        with: Number(measured!.toFixed(2)),
        cards: subjects.length,
      };
      console.log(JSON.stringify({ effect, look, gaps }));
    }
  } finally {
    browser.stop();
    server.close();
  }
}

main().then(
  () => process.exit(0),
  (error: unknown) => {
    console.error(error);
    process.exit(1);
  },
);
