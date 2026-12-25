# src/app — routes, pages, APIs

Pages are public, `/admin*` needs the `admin` role (`src/proxy.ts`). The proxy matcher excludes `/api`: **each API route protects itself**.

## API routes (`src/app/api/`)

- **Access per method (ADR-051)** — helpers from `@/lib/auth` (`src/lib/auth/session.ts`): `readSession()` for public GET/HEAD (never refuses, anonymous guest), `requireOwner()` for writes, `requireAdmin()` for administration; catalogue admin routes use `requireCatalogueRequest` (`src/lib/admin/catalogueRequest.ts`). Row ownership: `src/lib/auth/collectionOwner.ts`.
- **JSON body (ADR-052)** — `readJsonBody(req, schema)` from `src/lib/http/requestBody.ts` (zod; returns the body or a 400 `NextResponse`). Never `req.json()` / `.text()` / `.body`. Item write fields are described once in `src/core/collect/itemWriteBody.ts`.

```ts
const auth = await requireAdmin();
if (auth instanceof NextResponse) return auth;
const body = await readJsonBody(req, schema);
if (body instanceof NextResponse) return body;
```

- Write methods as `export async function METHOD` — `src/lib/guards/routeAccessGuard.test.ts` and `routeBodyGuard.test.ts` only see that form. Minimal real example: `api/admin/work-queue/pause/route.ts`.
- Unexpected errors: `internalServerError(log, error, { context })` (`src/lib/http/routeError.ts`).
- **Routes stay thin**: logic lives in a service (`src/lib/collect/createItem.ts`, `updateItem.ts` and their neighbours) or in `src/core/`. A long-running action is a job (`catalogue-sync` skill), not work inside the request.

## Pages and client code

- A `"use client"` page must not value-import the provider registry (it pulls native modules and breaks `pnpm build`; `clientPageImportGuard.test.ts`). Type-only imports are fine.
- A page's own hooks and sections go in its `_parts/` folder (`shelves/[shelfId]/[itemId]/_parts/`, `admin/_parts/`).
- Data: TanStack Query 5 (defaults in `src/lib/client/providers/ReactQueryProvider.tsx`); client calls in `src/lib/api/`; forms with react-hook-form + zod; toasts with sonner.
- Admin pages (`admin/`, panels in `src/components/admin/`, server logic in `src/lib/admin/`) are the only operator surface: anything the owner must be able to trigger gets a button there, never a CLI (`docs/admin_surface.md`).

## Checking a change

- The owner usually has `pnpm dev` running on :3000 — reuse it, do not start a second one on the same port.
- For anything that writes: `pnpm db:restore latest placarr_test` then `pnpm dev:testdb` (Next only, port 3001, database `placarr_test`, no workers; refuses the live database). Preview configs are in `.claude/launch.json`.
