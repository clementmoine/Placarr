---
name: catalogue-sync
description: Run, debug or extend Placarr background work — admin Catalogue Sync / Extract, metadata and price refresh, local indexes (LaunchBox, iCollect, No-Intro), and the Postgres job queue and workers. Use when jobs sit pending, a Sync fails or does not densify, a new job step or kind is needed, or data under data/<pack>/ looks stale.
---

# Catalogue Sync and background jobs

References: `docs/admin_surface.md` (admin vs CLI), `docs/data-layout.md`, `docs/catalogue_contract.md` (lifecycle, staging, autonomy), `docs/provider_supply_modes.md`. ADR-003 (SKIP LOCKED queue), ADR-017 (extract checkpoints), ADR-018 (refresh granularity).

## Model

- Product surface is **admin web + worker only** (Plex-like). `scripts/*.ts` and `tsx src/providers/<id>/…` CLIs are dev-only debug tools; never add an npm alias for a business ingest without an admin surface, and never tell the user to run a CLI to densify a corpus.
- Queue: Postgres table `BackgroundWorkJob`, claimed with `SKIP LOCKED` — kinds and pools in `src/core/collect/jobs/workQueue.ts`, execution in `workRunner.ts`, process `scripts/backgroundWorker.ts`.
  - Interactive pool (`pnpm worker`): `metadataRefresh`, `priceRefresh`, `catalogueExtract`, `apkStoreFetch`, `catalogProviderSync`.
  - Catalog pool (`pnpm worker:catalog`, `WORKER_KINDS=catalog`): `catalogProviderSync`.
  - Old per-corpus kinds still stored in rows are aliases of `catalogProviderSync`, declared by their provider (`catalog.legacyWorkKind`) and read only by `jobs/legacyCatalogKinds.ts`. Any worker that claims `catalogProviderSync` claims them too. Never enqueue one, never declare one for a new corpus.
  - In dev, `pnpm dev` starts both through `scripts/superviseDevWorker.ts`, which restarts the child on crash or source change.
- Catalogue Sync = one job `catalogProviderSync` → `ProviderModule.catalog.refresh` (harvest + faces + embeddings), granular via `only` / `langs` / `limit`. Long extracts checkpoint into `payload.completedSteps`. Legacy `CATALOGUE_PACKS` / `catalogueExtract` still exist; the target is a single Sync path.
- Pack data under `data/<pack>/` (gitignored, re-derivable), served at `/assets/<pack>/…`; paths only through `src/lib/packPaths.ts`. Fetch only when the remote hash differs from the ledger; staging is transit and gets purged after promotion.
- `next.config.js` excludes `data/` from the webpack watcher so dumps do not thrash `next dev`. `data/` sits in the Synology Drive folder with the repo (user's decision, 2026-12-16): Syncs rewrite hundreds of thousands of files, so prefer narrow re-Syncs.

## Debugging checklist

1. Jobs stuck `pending` → is a worker for that pool running? (`pnpm dev` output, `worker`/`catalog` prefixes). Byparr configured caps `WORKER_CONCURRENCY` to 3. If a provider sync hits a bot challenge, use the shared Byparr fallback; challenge/robots alone are not reasons to skip the provider—leave it `recheck` if the fallback still fails.
2. Read the job row (status, `lockedAt`/`lockedBy`, error, `payload.completedSteps`) and the admin Catalogue logs (`/api/admin/catalogue-logs`). Local logs also land under `logs/`.
3. Network failures → `src/lib/http/` (retry, per-host limiter, persisted circuit breaker in `data/http/circuits/`). A tripped circuit is intentional politeness; fix the cause, do not bypass the layer.
   Resume is automatic (ADR-028). When a circuit opens or refuses a request during a Sync, `@/lib/http` notes the host and its cooldown (`src/lib/http/syncResume.ts`). A pack step wrapped in `withSyncStep(name, …)` narrows the resume to that step; an unwrapped one resumes the whole Sync. Providers call nothing. The worker then re-queues the same Sync (`runAfter` = reopen time, `auto`, `resumeAttempt`, at most 6 attempts, never on top of a Sync already waiting). A pending Sync with a future `runAfter` is that resume, not a stuck job. A Sync that **fails** on an unreachable or cut host is resumed too, whole and at least 15 min later, once its three tries are spent (`resumeAfterFailedSync`); any other error stays failed.
4. A Sync that succeeded but brought little → read `sources` in `data/<pack>/logs/last-run.json` (ADR-057): one row per host the network layer saw during the Sync (`ok` / `partiel` / `muet`, last error). The admin Catalogue row lists silent and partial hosts. A non-network gap (staging file missing, page read with 0 rows) can be declared with `reportSyncGap(source, reason)` from `@/lib/http/syncReport`.
5. Re-run narrowly (`only` a step, one `lang`, small `limit`) from the admin rather than a full Sync.

## Rules for changes

- New step → inside the pack's `catalog.refresh` / `selectCatalogueSteps` (`--only` / `--skip` / `--offline` contract), not a new script.
- New job kind → add to `BACKGROUND_WORK_KIND`, the right pool list and `CLAIM_RULES` (rank, cap, yields, reserved slots) in `workQueue.ts`, with a `workQueue.test.ts` case. Never edit the claim SQL: it is generated, and `workQueueClaim.db.test.ts` pins its order.
- Any write that makes a job claimable, or unblocks one, calls `notifyWorkAvailable` (`workWakeup.ts`): workers sleep up to 30 s without it.
- Growth of a living catalogue must not need code edits per set/card (`catalogLifecycle: living` auto-syncs when stale; `finished` packs never auto-sync).
