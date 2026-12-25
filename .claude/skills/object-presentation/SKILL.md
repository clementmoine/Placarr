---
name: object-presentation
description: Work on how a Placarr item is drawn — shelf tile, idle 3D view on the detail page, fullscreen zoom — and on the media mockups behind it (cartridge, disc, case, book, console, flat). Use to add or fix a medium / platform mockup, a cartridge or console 3D model (GLB), a label window or crop, a loose-vs-boxed display bug, or anything under src/core/render/objectPresentation, cartridge*.ts, consoleModels.ts and the *3D components.
---

# Object presentation engine

Decisions: ADR-033 (same presentation on every shelf), ADR-035 (disc under a shell), ADR-048 (one engine). Open work and owner choices: `docs/backlog/2026-12-09-moteur-presentation-objets.md`, `docs/backlog/2026-12-10-consoles-3d.md`, `docs/backlog/2026-12-21-modeles-3d-vita-neogeo.md`. Image natures: `docs/image_roles.md`.

## Model

```
describeObject (pure)  src/core/render/objectPresentation/describeObject.ts
  → support            objectPresentation/supports.ts   (cartridge, disc, case, book, console, flat, placeholder)
  → finish / wrapping  objectPresentation/finishes.ts   (foil, optical, shine, sealed bag = wrapping)
  → geometry           cartridgeGeometry.ts (SHAPES, PHOTO_LABEL_FRAMES), bookGeometry.ts
  → models             cartridgeModels.ts (MODELS), consoleModels.ts (CONSOLE_MODELS)
<PhysicalObject>       src/components/PhysicalObject.tsx — the only entry for screens
  miniature (tile)     src/components/ItemCard.tsx
  repos (idle 3D)      src/app/shelves/[shelfId]/[itemId]/page.tsx + _parts/useItemObjectPresentation.tsx
  zoom (fullscreen)    src/app/shelves/[shelfId]/[itemId]/_parts/ItemZoomDialog.tsx
```

- No screen picks a support or a render level: it asks `describeObject` / `tileView()` and renders `<PhysicalObject>`. Importing `Cartridge3D`, `Disc3D`, `CaseBox3D`, `Book3D`, `Console3D`… elsewhere is an ESLint error (`SUPPORT_RENDER_IMPORTS` in `eslint.config.mjs`).
- Platform medium is data: `cartridgeMedia`, `opticalDiscMedia`, `discInShell` in `src/core/identify/platforms/platformList.ts`. Absent = unknown, never "the other one". A type with its own object form declares `CONTENT_TYPE_PROFILES[type].objectForm` in `src/core/schemas/content-types.ts`.
- `Item.faces` is read and written only through `src/core/collect/itemFaces.ts`. `backImageUrl`, `spineImageUrl`, `cartTopImageUrl` are frozen columns: do not read or write them (dropping them needs the owner's OK).

## Rules

- **Three states or not done**: loose copy → app-drawn mockup of the medium; otherwise the cover; detail opens on the idle 3D view; a click gives the fullscreen zoom. Tile and 3D share one geometry (the tile is the 2D face of the 3D object). No WebGL in tiles.
- Never show a raw source image on a support: crop it to the art area (`cropPlacement.ts`, `cartridgeLabelCrop.ts`). A `cart-end` image is never a face nor a box spine.
- Loose without a support image → the model with the "unavailable" visual, never the poster pasted on a disc. Missing back or spine → not invented; rotation is limited instead. Face / spine / back tabs stay visible when empty so the owner can upload.
- Bare discs stay CSS (`Disc3D`); a disc under a shell (UMD) is shown as its shell. Discs have no spine.
- Every advanced render keeps a light CSS version; `renderScheduler.ts` and the shared WebGL pool decide, not the screen.
- Owner's choices to keep: consoles only on a `hardware` shelf, loose, with a model; board-game boxes stay flat; real 3D models replace code-built ones whenever a usable source exists.
- Before setting `cartridgeMedia` on a platform key, check the key does not mix media (Neo Geo CD had to be split from `neogeo`). If a scanned code's platform can change, bump `BARCODE_CACHE_VERSION`.

## Add a medium or platform drawn by the app

1. Medium flag in `platformList.ts` (without it no cartridge model is ever shown).
2. `SHAPES` entry in `cartridgeGeometry.ts` (else a generic 5/4 shape); `PHOTO_LABEL_FRAMES` when whole-cartridge photos frame the label differently.
3. Disc under a shell: `discInShell` + a `MODELS` entry + credits.
4. New support kind: `SUPPORTS`, `describeObject` / `tileView`, the three modes in `PhysicalObject`, and the ESLint `SUPPORT_RENDERS` list.
5. Tests (`describeObject.test.ts` uses real witnesses in `__fixtures__/collectionObjects.json`), then check tile, idle and zoom in the browser.

## Add a 3D model

Sources are not in the repo; build scripts take a local path. Accepted licences: CC0, CC BY, GPL-3.0 (Cartouche's own models) or the author's written permission — NC / ND are rejected. Downloading a model is the owner's call: ask first.

**Cartridge** → `public/models/cartridges/<key>.glb`

- `node scripts/build-neogeo-cartridge.mjs <file.stl>` (checks SHA-256, prints measurements) · `node scripts/build-psvita-cartridge.mjs <source.glb>` · Godot: `godot --headless --path <cartouche>/app --script <placarr>/scripts/export-cartouche-cartridges.gd -- <output-dir>`.
- Register in `MODELS` (`cartridgeModels.ts`) and `SHAPES`; add the key to `PLATFORMS` in `cartridgeModels.test.ts` and to the key list in `cartridgeGeometry.test.ts` (the test checks the GLB exists, is credited and that the 2D shape matches the measured mesh).
- Credit row in `public/models/cartridges/ATTRIBUTION.md`.
- `/models` is served immutable: regenerating under the same name ⇒ bump `revision` (adds `?v=`).

**Console** → `public/models/consoles/<key>.glb` + `thumbnails/<key>.webp`

- `node scripts/pack-console-models.mjs <source-dir> [target]` (Sketchfab sources, embeds textures) or `scripts/export-cartouche-consoles.gd` (Godot 4.7, after `--import`). Each script has its own `CONSOLES` map.
- Thumbnails: `scripts/render-console-thumbnails.gd` (needs a window, not `--headless`) then `node scripts/console-thumbnails-webp.mjs <png-dir>`.
- Register in `CONSOLE_MODELS` (`consoleModels.ts`, no `revision` field: change the file name to bust the cache) and `public/models/consoles/ATTRIBUTION.md`.
- Strip baked vertex colours: three.js multiplies them into the material.

Godot is at `/opt/homebrew/bin/godot`; Blender is not installed.

## Done when

- `pnpm vitest run src/core/render` green, then `pnpm test`.
- Tile, idle 3D and fullscreen seen in the running app (owner's `pnpm dev` on :3000, or `pnpm dev:testdb` on :3001 when it needs writes).
- What stays open (missing face source, variant choice) is dated in the matching `docs/backlog/` note.
