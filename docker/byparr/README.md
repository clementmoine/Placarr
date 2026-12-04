# Placarr Byparr

[Byparr](https://github.com/ThePhaseless/Byparr) (Camoufox) as the FlareSolverr-compatible challenge sidecar, plus Placarr patches:

- Shared provider HTTP requests use it as a fallback for bot challenges; a
  challenge or `robots.txt` alone is not a reason to omit a provider.
- Read-only POST searches opt in through the dedicated helper; mutating POSTs
  are not blindly replayed.
- `download` / `downloadUrls` — browser-fetch image bytes after challenge (Booknode CDN)
- `sessions.*` — no-op (Byparr uses a fresh context per request)
- Cookies d'un site gardés 20 min d'une requête à l'autre (cf_clearance,
  Anubis…) : le navigateur neuf de la requête suivante ne repasse pas le
  challenge (≈ 7,5 s → 3,6 s par page, mesuré le 2026-12-04). Un cookie
  refusé ne coûte rien : le challenge est résolu comme avant. Générique, aucun
  site nommé.

```bash
docker compose up -d --build byparr
```

Point the app at it with `BYPARR_URL` (or legacy `FLARESOLVERR_URL`).

Corporate MITM (Zscaler): the image sets `ignore_https_errors=True` on the
Camoufox context so intercepted TLS still loads inside Docker.
