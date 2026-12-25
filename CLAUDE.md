# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Placarr is a personal, mobile-first collection manager (books, comics/manga, video games, films, music, TCG, board games, toys): Next.js 16 (App Router) + TypeScript 7 + Prisma 7 / PostgreSQL, ~70 metadata/price providers, and a foil rendering engine for trading cards. Browsing is public, writes need the admin. Docs, comments, ADRs and commit bodies are mostly in **French** — keep new docs in French.

## Commands

Package manager is **pnpm** (pinned in `packageManager`).

```bash
docker compose up -d db          # Postgres on 127.0.0.1:5432 (+ db-backup service)
pnpm prisma migrate deploy       # apply migrations
pnpm prisma db seed              # owner account (first run only)
pnpm dev                         # Next (turbopack) + interactive worker + catalog worker
pnpm dev:app                     # Next only
pnpm build                       # prisma generate + next build --webpack (16 GB heap)

pnpm lint                        # eslint . (flat config; no `next lint` in Next 16)
pnpm format:check                # prettier (pnpm format to write)
pnpm exec tsc --noEmit           # typecheck
pnpm check                       # typecheck + lint + format, before committing
pnpm health                      # jscpd (duplicates) + knip (dead files, exports, deps) — reports, never fails

pnpm test                                        # vitest run (all)
pnpm vitest run path/to/file.test.ts             # one file
pnpm vitest run path/to/file.test.ts -t "name"   # one test
```

- Tests sit next to sources (`src/**/*.test.ts`) plus `tests/` and `scripts/`. `@` aliases `src/`, `server-only` is stubbed. `maxWorkers: 4` is deliberate (Postgres pool limits).
- Prisma client is generated into `src/generated/prisma` (never edit; `postinstall` regenerates).
- `eslint-ts6-alias.cjs` must stay the first import of `eslint.config.mjs` (typescript-eslint needs the TS 6 API; `tsc`/`next build` use TS 7).
- Preview server: `.claude/launch.json` → `placarr-dev` (`pnpm dev`, port 3000), `placarr-dev-ssl`, `placarr-testdb` (`pnpm dev:testdb`, port 3001, database `placarr_test` restored by `pnpm db:restore latest placarr_test`, no workers — use it for anything that writes). The owner usually has `pnpm dev` running on :3000 already: reuse it, never start a second one. `next.config.js` sets `agentRules: false` so Next does not write its own AGENTS.md/CLAUDE.md.
- **Hooks** (`.claude/hooks/`, wired in `.claude/settings.json`): every Edit/Write runs Prettier on the file and ESLint on code, and ESLint errors come back to you at once; writes to `src/generated/**`, `*.generated.ts`, `data/**` and `.env*` (except `.env.example`) are refused with what to do instead. Fix the generator, not its output.
- `.env` (copy of `.env.example`): only `DATABASE_URL` and `NEXTAUTH_SECRET` are mandatory; a missing provider key just marks that provider `blocked`.

## Skills (`.claude/skills/`)

| Skill                 | Use for                                                                     |
| --------------------- | --------------------------------------------------------------------------- |
| `add-provider`        | New or under-exploited metadata / price / retailer source                   |
| `add-tcg-line`        | New card game line, growing a pack's sets / cards / faces / sealed          |
| `foil-finish`         | Foil CSS/WebGL, effect packs, new upstream finish                           |
| `barcode-regression`  | Wrong scan result, golden-master tests, recording fixtures                  |
| `catalogue-sync`      | Admin Sync / Extract, job queue, workers, stale `data/`                     |
| `source-research`     | Probing a site, archive or app before writing code                          |
| `db-ops`              | Prisma migrations, backups, restores, Docker volumes                        |
| `write-adr`           | Recording or checking an architecture decision                              |
| `object-presentation` | Shelf tile / idle 3D / zoom, media mockups, cartridge and console 3D models |
| `code-health`         | Audit, factorisation, dead or duplicate code, locking a rule, profiling     |

Folder-scoped rules load automatically from `src/core/CLAUDE.md`, `src/providers/CLAUDE.md`, `src/effects/CLAUDE.md`, `src/app/CLAUDE.md`, `src/components/CLAUDE.md`.

## Architecture

Reading path (`ARCHITECTURE.md`): `src/core/schemas/content-types.ts` (item contract, persisted in `prisma/schema.prisma`) → `src/types/providerRegistry.ts` + `src/types/providerModule.ts` (provider contract) → `src/providers/shared/defineProvider.ts` (factory) → `src/core/catalog/registry.ts` (every provider registered here) → a minimal provider (`src/providers/bedetheque/`, or `src/providers/naruto/narutoranks/` for a local TCG line).

- **`src/core/`** — source-blind business logic in five pillars: `identify` (barcode / `printKey` → what is it; cards use `printKey`, ADR-001), `enrich` (multi-provider consensus, covers, titles, persistence), `collect` (item lifecycle, background jobs), `commerce` (prices, retailer URLs), `catalog` (registry, `MatchContext`) — plus `locale`, `render` (foil), `schemas`.
- **`src/providers/<id>/`** — declarative `ProviderModule`: `info` (capabilities, supplyMode, auth) + optional hooks (metadata, price, print catalogue, local corpus). The provider declares, the core decides. Shared factories in `providers/shared/`.
- **`MatchContext`** — one shared bag (barcodes, titles, aliases, external ids…) that every provider reads and writes; what one provider finds, all others reuse.
- **`src/effects/`** foil packs per game; **`src/lib/`** infra (`http/` with retry + persisted circuit breaker + Byparr, `db/prisma.ts`, `admin/`, `client/` hooks and scan, `unity/`).
- **Background jobs** — separate worker process (`scripts/backgroundWorker.ts`), Postgres queue `BackgroundWorkJob` with `SKIP LOCKED` (ADR-003), kinds in `core/collect/jobs/workQueue.ts`.
- **Catalogue** — admin Sync → job `catalogProviderSync` → `ProviderModule.catalog.refresh`. Admin web + worker is the only product surface; `scripts/` are dev-only.
- **Data** — `data/<pack>/` is gitignored and re-derivable, served at `/assets/<pack>/…` via `src/lib/packPaths.ts`; hand-assembled data lives in committed `src/providers/<id>/curated/` (ADR-006).
- **App** — routes in `src/app/` (admin under `app/admin/`, APIs in `app/api/`); `src/proxy.ts` is the middleware (next-auth, admin gating, `/_next/image` host allowlist). i18n: `src/messages/{en,fr}.json` through `useLocale()` (`TRANSLATIONS.md`) — add every key to both files.

## Working rules

- **No hardcoding, data first.** Providers are plug-and-play; the core never names a source, game or host (guard tests in `src/effects/blindnessGuard.test.ts`, `src/lib/guards/`). No per-provider weights, no app-global word lists, no `providerId === …` branches — extend the declarative contract instead. Keep it simple: the smallest change that fits the existing contract.
- **TDD, zero regression.** Write or extend the failing test first, run the targeted file, then `pnpm test` before calling work done. Never weaken, skip or allowlist a guard or contract test to get green; if one fails, the change is wrong or the contract needs an ADR.
- **Barcode golden rule**: an honest empty result is fine, a confident false positive is not. Changing matching/resolution ⇒ bump `BARCODE_CACHE_VERSION` (`src/core/identify/titleUtils.ts`).
- **Provenance everywhere**: each fact carries provider + date + confidence + an openable deep link (or its Wayback copy, never a homepage). Unattested values stay `null` — never fill numbers from guesses or another AI's suggestions.
- **Challenges aren't a provider exclusion**: use the shared HTTP layer and Byparr/FlareSolverr when a source presents a bot challenge; `robots.txt` alone is not a reason to skip it. For read-only POST, use `fetchPostTextWithFlareFallback` explicitly; never replay mutating requests blindly. If the challenge still fails, record `recheck` and investigate a supported request path. Rights, licensing, data quality and genuinely unavailable content remain separate reasons.
- **One way to do a thing**: HTTP via `src/lib/http/` (bare `fetch`/`axios` are lint errors in providers), data paths via `src/lib/packPaths.ts`, jobs via `workQueue.ts`. Shared channels, not local cousins — text: `lib/text/fold.ts` (accents, search keys), `lib/text/html.ts` (entities, HTML → line / paragraphs), `lib/text/editDistance.ts` (Levenshtein; titles compare through `core/enrich/titles/titleSimilarity.ts`); HTTP: `lib/http/htmlPage.ts` (`fetchHtmlPage`, `fetchHtmlDocument`, anti-bot fallback), `userAgents.ts` (`browserHeaders("html" | "json", "fr" | "en")`), `bodyText.ts`, `assetExists.ts`; logs: `lib/log.ts` (`createLog("Scope")`, `LOG_LEVEL`; writes through `console` so Extract job logs keep their lines — `no-console` is an error in all of `src/`; `createLog()` without scope prints a line as is); env: `lib/env.ts` (`readEnv`, `readEnvFlag`, `readEnvNumber`, `hasEnv` — `process.env` is a lint error elsewhere in `src/`; every name must be in `.env.example`, checked by `envExampleGuard`); values: `lib/shared/coerce.ts`, `lib/money/parsePrice.ts`, `lib/url/query.ts`; files: `lib/fs/jsonFile.ts` (`readJsonFile`, `writeJsonFile`), `dirs.ts`, `fileExists.ts`, `packPaths.ts` (`packCacheDir`, `listPackIdsContaining`); memory caches: `lib/cache.ts` (`createTtlCache({ ttlMs, max })` — never an unbounded module `Map` keyed by URL / item / query); API quotas: `lib/http/quotaBlock.ts` (shared across Next and workers); async: `lib/async.ts` (`runWithConcurrency`, `settleWithin`, `sleep(ms, signal?)` — a hand-rolled `setTimeout` promise is a lint error); browser: `lib/client/idbStore.ts`, `imagePixels.ts`, `urlQuery.ts`, `scan/barcodeStream.ts`; providers: `shared/stagedPage.ts` (staging page cache), `shared/algolia.ts` (a site's Algolia search, key re-read from what the site publishes — never hardcoded), `cardCatalogue/printInstallBatch.ts` (prints + faces → index), `shared/jsonLdHtml.ts` (JSON-LD, `metaContent`), `zipArchive.ts`, `sqliteIndexHandle.ts`, `catalogCorpus.ts` (`indexFileCatalogStatus`); image margins `core/enrich/media/imageMargins.ts`, crop placement `core/render/cropPlacement.ts`; card folders `printCardFolder` (`core/identify/printKey.ts`); scan responses `barcodeLookupTitle` / `barcodeShelfSearchNames` (`core/identify/query.ts`). Before writing a helper, search for the existing one; when two places do the same thing, extend the common one and migrate both.
- `@typescript-eslint/no-explicit-any` and `no-unused-vars` are errors (`_` prefix for intentionally unused).
- `html-entities`, `fast-levenshtein` and `p-queue` are importable only from their shared module (`SHARED_CHANNEL_IMPORTS` in `eslint.config.mjs`). To lock another "one way" rule, add it there rather than to this file alone: a rule nothing checks gets bypassed.
- **Object presentation is the same for every shelf type (ADR-033)**: shelf tile = app-drawn mockup of the medium when the copy is loose (like the DS cartridge), else the cover; detail = idle 3D view on open; click on it = fullscreen zoom. One geometry per medium shared by tile and 3D. A new type/medium/platform is done only with all three states.
- Read `docs/ADR.md` before structural refactors; add an ADR after deciding (`write-adr` skill).
- Commits: Conventional Commits with a scope — `fix(dbsfw): …`, `feat(identify): …`, `docs: …`.

## Working with the owner

One owner, one user, private use; the target is a self-managing, Plex-like container on a NAS. They write French (often dictated, with typos — read by context) and answer in one word.

- **Reply in French**, simply. « go », « continue », « oui » mean: do the whole proposed plan, in the order you judge best, and finish it.
- **Decide when asked to** (« fais le mieux ») and say what you chose. Hand back only real product choices, as one clear question.
- **Final report, every time**: what is in place and verified (and how: tests, browser, real source), what is only proposed, what is left, and exactly what the owner should click. No self-praise.
- **Verify before saying it works**: tests, then the running app for anything visible; a 403/404 or an empty answer is checked for a wrong path or a challenge page before concluding the data does not exist.
- **Leave touched files clean**: fix lint, format and test problems in files you touch even if they predate you; fix the defects you report instead of listing them.
- **Root cause over guard**: explain which evidence produced a wrong result, fix that, then add the guard.
- **Everything the product needs runs from the admin + worker.** Never hand the owner a terminal command to densify, repair or link data; what you did by hand or by script must be replayed by the Sync.
- **Research exhaustively** (indexes, archives, community repos) before declaring a gap, and give completeness as counts. Findings from other AIs are leads to verify, never facts.
- **Not done now → `docs/backlog.md`**, dated. At the end of a session, list what was raised and not treated.
- **Git**: commit and push only when asked; then work goes straight to `main` (or a branch merged with `git merge --no-ff`), no pull request offered. The owner checks « arbre propre ? » at the end. Another Claude session may be editing the same checkout: commit by explicit paths and never stash or revert files you did not change.
- **Long Syncs**: fix everything first, launch once on a clean base, let them run; report their state unprompted.

## Environment traps

- The working copy lives in the Synology Drive folder (`~/Library/CloudStorage/SynologyDrive-Clément/Projets/Personnel/Web/Placarr`) by the user's decision (2026-12-16): do not move it or propose moving it. Known risk: in Nov 2026 a Synology Drive sync of the whole project (including the constantly rewritten `data/`) crawled for days, then wiped most tracked files and `.git`. Never put the live Postgres volume in a synced folder; GitHub is the code backup, dumps are the DB backup. `.env` is local-only (keep a copy in a password manager).
- If tracked files suddenly vanish or `git` reports no commits, stop writing and tell the user — recover from GitHub, never by "fixing" files one by one.
- Live Postgres is the Docker volume `placarr-db`; dumps go to `./backups/postgres/`. Never run `docker compose down -v`, volume removal/prunes or a forced restore without a fresh `pnpm db:backup` and the user's OK (`db-ops` skill, `docs/database.md`).
- `data/` holds ~120 GB of runtime data: never `rm -rf` it or a pack folder; prefer narrow re-Syncs.
- Worktrees (`.claude/worktrees/`) sit in the synced folder and weigh ~2.5 GB each with their own `node_modules`: remove one as soon as its branch is merged. Synology flips files to mode 755 there — a `git status` full of mode-only changes is that, not work. Never run `pnpm` in a worktree whose `node_modules` is a symlink to the main one (it relinks the main checkout); call `./node_modules/.bin/<tool>` instead.
- `pnpm dev` supervises the workers and restarts them on a source change: editing `src/` or `scripts/` during a long Sync restarts that Sync. Wait for it, or run it on `pnpm worker:catalog`.

## Docs

`docs/README.md` indexes the living docs; `docs/archive/` is history, not a runbook. `docs/backlog.md` + `docs/backlog/` hold open work (dated). When a session learns something durable about a source or a contract, update the matching doc in `docs/` rather than leaving it in chat.
