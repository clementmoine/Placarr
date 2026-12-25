---
name: code-health
description: Audit, refactor, factorise or speed up Placarr without changing behaviour — duplicate code (jscpd), dead code (knip), a helper written twice, a "one way to do a thing" rule to lock, an oversized component or module to split, a slow path to profile. Use when asked for an audit, "harmonise", "factorise", "nettoie", "optimise", or when continuing a lot of the audits under docs/backlog/.
---

# Audits, factorisation and optimisation

Running audits (read the "Reste" of the one you continue, and compare it with the code first — entries go stale):

- `docs/backlog/2026-12-09-audit-global-fiabilite-maintenabilite.md` (lots A–H)
- `docs/backlog/2026-12-11-audit-harmonisation.md` (item « 8 bis » of `docs/backlog.md`)
- `docs/backlog/2026-12-15-audit-refacto-optimisation.md` (« 8 ter »)

## Method for one lot

1. **Measure** — `pnpm health`, grep, a CPU profile or real timings. No change without a number or a named duplicate.
2. **Freeze behaviour** with tests before touching code (parity on recorded pages, byte for byte where possible).
3. **Extend the common helper** and migrate caller by caller, checking identical output. Never a local cousin next to a shared channel (list in `CLAUDE.md`, "One way to do a thing").
4. **Lock it** with ESLint or a guard test — a rule nothing checks gets bypassed, and a rule enters `CLAUDE.md` only once something checks it.
5. **End green**: `pnpm check` and `pnpm test`; UI changes are also checked in the browser.
6. **Write the note** in the audit file: item struck through (`~~…~~`), « fait le <date> », commit id copied from `git log`, before → after figures, what was verified live, what stays apart and why, « Reste ». Summary line in `docs/backlog.md`. Commit as `docs(audit): …`.

## Tools

- `pnpm check` = `tsc --noEmit` + `eslint .` + `prettier --check .`
- `pnpm health` = `jscpd src scripts` (`.jscpd.json`: ≥ 12 lines / 85 tokens, tests, fixtures, curated and generated ignored — read "blocks / lines") then `knip` (`knip.json`: tests and scripts are entry points and `ignoreExportsUsedInFile` is on, so a reported export is used nowhere). Reports only, never fails. Last recorded: 60 blocks / 1 074 lines (2026-12-19); knip only reports `src/core/schemas/content-types.ts`, kept on purpose.
- Guard tests: `src/lib/guards/` (admin and job-queue blindness, card dir layout, client page imports, `.env.example`, private runtime data, route access, route body, untracked sources) plus the blindness guards in `src/effects/`, `src/core/catalog/`, `src/providers/shared/`, `src/lib/http/sharedClientGuard`, `src/core/enrich/media/sharedImageGuard`. Never weaken one or grow an allowlist to get green.

## Locking a "one way" rule (`eslint.config.mjs`)

- Library reserved to one module: add `{ name, message }` to `SHARED_CHANNEL_IMPORTS` and the owner file to `SHARED_CHANNEL_OWNERS`.
- Code pattern: an AST selector list (`LOCAL_SLEEP_SELECTORS`, `HTML_ENTITY_SELECTORS`, `TEXT_FOLD_SELECTORS`, `IMAGE_ROLE_SELECTORS`) under `no-restricted-syntax`.
- Trap: a rule redefined in a narrower block replaces the general one — the `src/providers/**` block must spread every shared constant again.

## Splitting a large file

One tab or section = one component; state and calls go to hooks; target under ~800 lines; check in the browser at each step. Examples already done: `src/components/modals/itemModal/` (six `useItemModal*` hooks), `src/components/scan/useScanCapture*`, `src/app/shelves/[shelfId]/[itemId]/_parts/`. Merge modules that are only ever imported together; a large cohesive data file or matcher is fine.

## When to stop (and say so)

Write the reason in the note instead of forcing it: nothing dominant left in the profile; gain within noise; a cache whose purity is unproven; a shared helper that would change contracts to save a few lines; families kept apart « pour une raison de fond ». A change that needs a migration, a backup or a product choice is left « prête, non appliquée » for the owner.

## Traps

- Cheerio drops a `<td>` outside a `<table>`; `.text()` already decodes entities; nested tables repeat rows.
- ISO-8859-1 pages are read as bytes then `responseBodyText`; solver pages are browser-serialised HTML.
- An empty result may be a challenge page, not "nothing found" — certify real empties.
- Editing `src/` or `scripts/` during a long Sync restarts the dev workers and the job: wait, or run the Sync on `pnpm worker:catalog`.
- Tests guarded by `skipIf` pass without checking anything when `data/` is missing: a green suite on an empty `data/` proves less.
- A tsx dynamic import can inflate a timing; measure in the built or warmed path.
