/**
 * Type d'image d'après ses premiers octets, quand l'URL ou l'en-tête ne le
 * disent pas (faces récoltées, pages qui rendent du HTML à la place d'une
 * image). Le GIF n'est accepté que si l'appelant le demande : la plupart des
 * faces de cartes n'en sont jamais, un GIF y est un pixel ou une bannière.
 */
export function imageExtFromBytes(
  buf: Buffer,
  opts: { gif?: boolean } = {},
): ".jpg" | ".png" | ".webp" | ".gif" | null {
  if (
    buf.length >= 3 &&
    buf[0] === 0xff &&
    buf[1] === 0xd8 &&
    buf[2] === 0xff
  ) {
    return ".jpg";
  }
  if (buf.length >= 8 && buf.subarray(1, 4).toString("ascii") === "PNG") {
    return ".png";
  }
  if (buf.length >= 12 && buf.subarray(8, 12).toString("ascii") === "WEBP") {
    return ".webp";
  }
  if (
    opts.gif &&
    buf.length >= 6 &&
    buf.subarray(0, 4).toString("ascii") === "GIF8"
  ) {
    return ".gif";
  }
  return null;
}
