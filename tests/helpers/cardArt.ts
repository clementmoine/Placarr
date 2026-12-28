/** Cartes de synthèse : une illustration par graine, à toute taille. */
import sharp from "sharp";

const SHAPES = 14;

function artSvg(seed: number, text: string, stamp: boolean): string {
  let state = seed * 7919 + 13;
  const next = (max: number) => {
    state = (state * 48271) % 2147483647;
    return state % max;
  };
  const color = () => `rgb(${next(256)},${next(256)},${next(256)})`;
  const shapes = Array.from(
    { length: SHAPES },
    () =>
      `<ellipse cx="${next(300)}" cy="${next(420)}" rx="${30 + next(70)}" ry="${30 + next(90)}" fill="${color()}"/>`,
  ).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="420"><rect width="300" height="420" fill="${color()}"/>${shapes}<rect x="20" y="280" width="260" height="110" fill="#fff"/><text x="30" y="330" font-size="20">${text}</text>${stamp ? '<rect x="160" y="285" width="110" height="55" fill="#a60"/>' : ""}</svg>`;
}

export async function cardArt(
  seed: number,
  opts: {
    width?: number;
    height?: number;
    text?: string;
    /** Tampon de tournoi, posé sous l'illustration. */
    stamp?: boolean;
    turn?: number;
    /** Marge transparente autour de la carte, en pixels. */
    margin?: number;
    format?: "webp" | "png";
  } = {},
): Promise<Buffer> {
  const margin = opts.margin ?? 0;
  const card = await sharp(
    Buffer.from(artSvg(seed, opts.text ?? "", opts.stamp ?? false)),
  )
    .resize(opts.width ?? 260, opts.height ?? 364, { fit: "fill" })
    .rotate(opts.turn ?? 0)
    .png()
    .toBuffer();
  const framed = sharp(card).extend({
    top: margin,
    bottom: margin,
    left: margin,
    right: margin,
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  });
  return opts.format === "png"
    ? framed.png().toBuffer()
    : framed.webp({ quality: 90 }).toBuffer();
}
