/**
 * Page du banc `measureFoilAccent.ts` : la même carte par le shader du client
 * (moteur WebGL de l'app) et par notre CSS, aux mêmes angles.
 */
import { leanFromPointer } from "@/core/render/deviceTilt";
import { tiltFromLight } from "@/core/render/foil/leanPolicy";
import { applyFoilPointerCss } from "@/core/render/foil/pointerCss";
import {
  FOIL_ACCENT_LAYER,
  type FoilAccentLook,
  type FoilSheetStyle,
} from "@/core/render/foil/types";
import { createWebglFoilRenderer } from "@/core/render/foil/webgl/renderer";
import { pokemonPaperEffectPack as pack } from "@/effects/pokemon";
import { projectRgbaBufferToSimeyFoil } from "@/effects/pokemon/simeyPaintSpace";
import { hydrateFoilMetaFromAssets } from "@/lib/foilMetaLoad";

export type BenchCard = {
  id: string;
  effect: string;
  art: string;
  mask: string;
  /** Gravure de la carte, si elle en a une. */
  etch: string | null;
  style: FoilSheetStyle;
};
/** `null` : la carte nue. Sans `look` : le style amont complet, sans ajout. */
export type BenchVariant = { look: FoilAccentLook | null } | null;
export type Angle = readonly [number, number];

export const TILE = { width: 120, height: 168 };
const MAX_TILT = 9;
const SHINE_LAYER = "card__shine";

export type BenchApi = {
  ready: boolean;
  client: (card: BenchCard, angles: Angle[]) => Promise<string[]>;
  css: (
    card: BenchCard,
    variants: BenchVariant[],
    angles: Angle[],
  ) => Promise<void>;
  mask: (card: BenchCard) => Promise<string>;
};
declare global {
  interface Window {
    bench: BenchApi;
    /** Horloge simulée : le moteur avance quand le banc le dit. */
    advance: (ms: number) => void;
  }
}

async function load(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

function draw(
  source: CanvasImageSource & { width: number; height: number },
  width: number,
  height = Math.round((width * source.height) / source.width),
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.drawImage(source, 0, 0, width, height);
  return canvas;
}

const cached = new Map<string, Promise<string>>();
/** Image réduite, une fois pour toutes, avec sa couverture dans l'alpha. */
function prepared(url: string, kind: "art" | "mask" | "motif" | "lines") {
  const key = `${kind}|${url}`;
  const known = cached.get(key);
  if (known) return known;
  const made = (async () => {
    const canvas = draw(await load(url), kind === "motif" ? 512 : 240);
    const context = canvas.getContext("2d")!;
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    if (kind === "lines") {
      projectRgbaBufferToSimeyFoil(image.data);
      context.putImageData(image, 0, 0);
    } else if (kind !== "art") {
      const { data } = image;
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
        data[i + 3] =
          kind === "motif"
            ? (data[i + 3]! * Math.max(r, g, b)) / 255
            : 0.299 * r + 0.587 * g + 0.114 * b;
        data.fill(255, i, i + 3);
      }
      context.putImageData(image, 0, 0);
    }
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done));
    const local = URL.createObjectURL(blob!);
    await load(local);
    return local;
  })();
  cached.set(key, made);
  return made;
}

let hydrated: Promise<unknown> | null = null;

async function client(card: BenchCard, angles: Angle[]): Promise<string[]> {
  await (hydrated ??= hydrateFoilMetaFromAssets((url) => fetch(url)));
  const material = pack.material(card.effect);
  if (!material) throw new Error(`matériau inconnu : ${card.effect}`);
  const canvas = document.createElement("canvas");
  canvas.width = TILE.width * 2;
  canvas.height = TILE.height * 2;
  // L'image doit rester lisible après le dessin.
  const context = canvas.getContext.bind(canvas);
  canvas.getContext = ((type: "webgl2", options?: WebGLContextAttributes) =>
    context(type, {
      ...options,
      preserveDrawingBuffer: true,
    })) as typeof canvas.getContext;
  const renderer = createWebglFoilRenderer(
    canvas,
    material,
    {
      artUrl: card.art,
      foilMaskUrl: card.mask,
      varnishMaskUrl: card.etch,
    },
    pack.assetBase,
  );
  await renderer.ready;
  window.advance(200);
  const images = angles.map(([x, y]) => {
    const lean = leanFromPointer(x, y, MAX_TILT);
    renderer.setTilt(...tiltFromLight(x, y));
    renderer.setLeanDegrees(lean.tiltX, lean.tiltY);
    window.advance(48);
    return draw(canvas, TILE.width, TILE.height).toDataURL();
  });
  renderer.destroy();
  return images;
}

function layer(className: string, styles: Record<string, string> = {}) {
  const element = document.createElement("div");
  element.className = className;
  for (const [name, value] of Object.entries(styles)) {
    element.style.setProperty(name, value);
  }
  return element;
}

async function css(
  card: BenchCard,
  variants: BenchVariant[],
  angles: Angle[],
): Promise<void> {
  const { style } = card;
  const { accent } = style;
  const [face, mask, motif, etch] = await Promise.all([
    prepared(card.art, "art"),
    prepared(card.mask, "mask"),
    accent?.motif ? prepared(accent.motif.url, "motif") : null,
    card.etch && style.engraving !== "none"
      ? prepared(card.etch, style.engraving === "asIs" ? "art" : "lines")
      : null,
  ]);
  if (accent) await load(accent.spectrum);
  document.body.replaceChildren();
  document.body.style.cssText = `margin:0;background:#000;display:grid;grid-template-columns:repeat(${angles.length},${TILE.width}px);grid-auto-rows:${TILE.height}px`;
  const image = (url: string) => `url("${url}")`;
  for (const variant of variants) {
    for (const [x, y] of angles) {
      const frame = layer("", {
        position: "relative",
        isolation: "isolate",
        overflow: "hidden",
        background: `${image(face)} 0 / 100% 100%`,
      });
      applyFoilPointerCss(frame, leanFromPointer(x, y, MAX_TILT), 0.66);
      document.body.append(frame);
      if (!variant) continue;
      const { look } = variant;
      const sheet = layer(`foil-sheet card interactive masked ${style.scope}`, {
        "--mask": image(mask),
        "--card-mask": image(mask),
        "--foil": image(etch ?? mask),
        "--seedx": "0.3",
        "--seedy": "0.7",
        "--cosmosbg": "10px 20px",
        "--card-scale": "1",
        ...(style.aroundArt ? { "--window": "exclude" } : {}),
        ...(accent && look
          ? {
              "--accent-spectrum": image(accent.spectrum),
              "--accent-blend": look.blend,
              "--accent-opacity": `${look.opacity}`,
              "--accent-spread": `${look.spread}%`,
              "--accent-travel": `${look.travel}`,
              "--accent-angle": accent.beams?.angle ?? "",
              "--accent-width": accent.beams?.width ?? "",
              "--accent-motif": motif ? image(motif) : "",
              "--accent-size": accent.motif?.size ?? "",
            }
          : {}),
      });
      for (const [name, value] of Object.entries(style.attributes)) {
        sheet.setAttribute(name, value);
      }
      const names = look
        ? style.layers
        : [
            SHINE_LAYER,
            ...style.layers.filter(
              (name) => name !== SHINE_LAYER && name !== FOIL_ACCENT_LAYER,
            ),
          ];
      for (const name of names) {
        const element = layer(name);
        if (name === FOIL_ACCENT_LAYER) {
          if (accent?.motif) element.dataset.motif = "";
          if (accent?.beams) element.dataset.beams = "";
        }
        sheet.append(element);
      }
      frame.append(sheet);
    }
  }
}

window.bench = {
  ready: true,
  client,
  css,
  mask: async (card) =>
    draw(await load(card.mask), TILE.width, TILE.height).toDataURL(),
};
