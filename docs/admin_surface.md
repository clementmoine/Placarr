# Surface admin vs CLI — inventaire

> **2026-11-05**. Placarr est **Plex-like** : Sync / refresh / indexes via
> **admin web + worker**. Aucun utilisateur final ne lance de commande.
> Vision : [ARCHITECTURE.md](../ARCHITECTURE.md) § Vision.

## Les quatre onglets (2026-12-26)

- **Catalogue** (`?tab=catalogue`) : cartes, jeux, logos ; Sync et rendu des foils.
- **Collection** (`?tab=refresh`) : mise à jour des objets de l'étagère, pause de la file.
- **Sources** (`?tab=providers`) : état, configuration et audits des sources.
- **Outils** (`?tab=playground`) : diagnostic d'une fiche, index des titres,
  fichiers orphelins.

## Surface produit (admin + worker)

| Action                            | Où                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Catalogue Sync (TCG + LaunchBox…) | `/admin` Catalogue → **Sync** (catalogue affiché) ou menu « ⋮ » → **Tout synchroniser** ; job unique `catalogProviderSync` → `catalog.refresh` (harvest + faces + CLIP). Ancien `foilExtract` / Local indexes = remap ou legacy worker only.                                                                                                                                  |
| Faces d’une carte                 | `/admin` Catalogue → Cartes : pastille = rectos de la langue de la tuile (`+N` autres langues, `· dos` si verso propre à la carte) ; clic → tous les `art.<source>.*`, illustration B et `back.*` du dossier de la carte, face affichée et face empruntée signalées. `attachCatalogueFaceFiles` (`src/lib/admin/catalogueCardFaces.ts`) sur `GET /api/admin/catalogue-cards`. |
| Refresh metadata items            | Admin Collection (file `metadataRefresh`) — **libellé distinct** du Sync corpus                                                                                                                                                                                                                                                                                               |
| Worker                            | `pnpm worker` / compose — process ops, pas une CLI métier                                                                                                                                                                                                                                                                                                                     |

## `package.json` — déjà ops / dev

| Script                                         | Rôle         | Classe         |
| ---------------------------------------------- | ------------ | -------------- |
| `dev` / `build` / `start` / `lint` / `format*` | App          | ops / dev      |
| `worker` / `worker:*`                          | File de jobs | **ops** (prod) |
| `test*` / `providers:audit:mapping`            | Qualité      | **dev**        |
| `prisma:generate` / `models:ort`               | Build        | ops / CI       |
| `flare:*` / `dev:docker*`                      | Infra locale | **dev**        |

Aucun alias npm n’expose un ingest catalogue « produit » hors worker/admin.

## `scripts/` — **dev-only** (pas surface utilisateur)

Outils de poste de dev et outils récurrents encore à intégrer : liste et
classement dans `scripts/README.md`. Un script ponctuel est supprimé une
fois passé ; un outil qui reste utile s'intègre dans l'admin et le worker.

Lancer via `tsx scripts/…` uniquement en debug. Toute densification produit doit
passer par **Catalogue Sync** (ou Refresh items).

## Providers — CLIs embarqués

`tsx src/providers/<id>/…` (audits Live, harvests) = **dev-only**. Même règle :
les steps Sync honorent `ProviderModule.catalog.refresh` ; ne pas documenter ces
CLIs comme chemin utilisateur.

## Cible

1. Un cockpit admin : **Sync** — rien hors Sync pour densifier un corpus.
2. `catalogue-extract` et indexes locaux remappent vers `catalogProviderSync`.
3. Ne **jamais** ajouter d’alias npm pour un ingest métier sans surface admin.
