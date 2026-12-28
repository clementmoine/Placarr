# Bilan : Sync Wikimedia en échec (28 décembre 2026)

Session « Réparer la Sync Wikimedia qui échoue en boucle », lancée par le propriétaire
depuis une proposition de l'audit. Écrit par l'audit d'après ses messages.

## 1. Demandé

Trouver pourquoi la Sync automatique `wikimedia` échouait sans arrêt (24 fois en 36
heures), et corriger la cause sans cacher une vraie panne.

## 2. Fait et vérifié

- **Cause** : deux logos sur 687 dépassaient notre limite de 32 millions de pixels
  (`Mario Series Logo.svg`, 10 883 × 5 096 ; `Metal Slug logo.png`, 9 011 × 4 089). Wikimedia
  répondait bien. Ils étaient retentés à chaque passage.
- **Correctif** : limite à 100 millions de pixels ; un logo introuvable ou illisible est
  retenu 30 jours et ne bloque plus la Sync. Accès refusé, panne réseau et page à la place
  de l'image restent des échecs.
- **Tests dans une copie** : en échec avant, réussis après. Les deux vrais logos se
  téléchargent. `tsc`, ESLint et Prettier propres.

**Non commité**, posé dans `src/` à 10 h 39 :
`src/providers/shared/shelfArtCatalogue.ts` et `.test.ts`,
`src/core/catalog/shelfArtFiles.ts` et `.test.ts`,
`src/app/api/shelves/art/file/route.ts`, `src/lib/http/probeAbsences.ts` (commentaire),
`docs/ADR.md` (ajout à l'ADR-057).

## 3. Commencé, pas fini

- Tests dans le vrai dossier : réussis, dans la suite complète du 28 décembre.
- Preuve finale : la prochaine Sync automatique `wikimedia` doit finir sans erreur, avec
  `pending` à `false` dans `data/wikimedia/shelf-art-progress.json`.

## 4. Pas commencé ou signalé en route

Rien.

## 5. Décisions du propriétaire

Aucune, hors l'accord de commit.

## 6. Données officielles

Sans objet : ce sont des logos d'étagères.

## 7. À garder avant archivage

`pose-2026-12-28/posés/wikimedia-logos.patch` (16 Ko), inutile une fois commité.

## 8. Archivable ?

**Oui, dès que son lot est commité.** L'audit contrôle la prochaine Sync.
