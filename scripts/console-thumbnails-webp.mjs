// Miniatures des consoles : PNG rendus par render-console-thumbnails.gd →
// WebP détourés, dans public/models/consoles/thumbnails.
//
//   node scripts/console-thumbnails-webp.mjs <dossier-png> [dossier-cible]
import { mkdir, readdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const [source, target = "public/models/consoles/thumbnails"] =
  process.argv.slice(2);
if (!source) {
  console.error(
    "usage : node scripts/console-thumbnails-webp.mjs <dossier-png> [dossier-cible]",
  );
  process.exit(2);
}
await mkdir(target, { recursive: true });
for (const file of (await readdir(source)).filter((name) =>
  name.endsWith(".png"),
)) {
  const output = path.join(target, file.replace(/\.png$/, ".webp"));
  // Bords transparents retirés, une marge égale autour du modèle.
  await sharp(path.join(source, file))
    .trim()
    .extend({
      top: 12,
      bottom: 12,
      left: 12,
      right: 12,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .webp({ quality: 88, alphaQuality: 100 })
    .toFile(output);
  console.log(output);
}
