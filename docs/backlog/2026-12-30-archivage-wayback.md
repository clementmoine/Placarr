# Archiver sur Wayback tout ce qui alimente les catalogues (30 décembre 2026)

**État : construit (ADR-068), pas encore lancé.** Demande du propriétaire : archiver par lots, sur
la Wayback Machine, tout ce qui sert à remplir nos catalogues — images, PDF, pages
HTML et autres fichiers sources. Une annonce eBay ou Mercari disparaît ; sa copie
archivée garde la donnée et son lien.

## Essai réel du 30 décembre

| Envoyé                    | Résultat                                        |
| ------------------------- | ----------------------------------------------- |
| 2 images eBay             | archivées et relues                             |
| 1 image, 1 page Mercari   | archivées et relues                             |
| 1 image Suruga-ya         | archivée et relue                               |
| 1 image Fril              | archivée ; relue à la main une minute plus tard |
| 3 pages eBay (fr, fr, it) | refusées, 403 au robot (`error:no-request`)     |

Récolte sur les vraies données : 775 fichiers lus en 27 s, 188 276 adresses à envoyer (4 411 d'annonces,
135 321 de petits sites, 48 544 de boutiques) et 1 272 copies déjà citées, reprises telles quelles.

## Ce qui était connu avant

- **Rien n'est encore archivé** pour les cinq images essayées (deux eBay, deux
  Mercari, une Fril). Les cinq répondent encore en direct.
- **L'archivage anonyme est refusé.** Les cinq demandes à
  `https://web.archive.org/save/<adresse>`, espacées de 15 secondes, ont reçu un
  429 : « suspected abusive bot traffic ». Ne pas insister ni contourner.
- Lire marche : l'API `archive.org/wayback/available` répond, et le code sait déjà
  chercher et relire une copie (`src/providers/shared/wayback/`).
- Suruga-ya : pas essayé, aucune adresse d'image complète trouvée.

## Ce qui était à décider (réglé dans l'ADR-068)

1. **Le compte.** Archive.org propose une API d'archivage avec un compte gratuit et
   des clés. Limites et conditions à lire dans sa documentation. Le compte et les
   clés sont au propriétaire (`.env`).
2. **Le volume.** Compter les adresses distinctes par source, puis retirer celles
   déjà archivées et les images officielles stables.
3. **Les sites qui refusent le robot d'archive**, à noter source par source.

## Forme retenue

- Une tâche de fond dans le worker, lancée depuis l'admin : lots étalés, reprise,
  quota partagé (`src/lib/http/quotaBlock.ts`).
- Priorité à ce qui risque de disparaître : annonces, puis petits sites, puis
  boutiques, puis éditeurs.
- Pour chaque adresse : date, lien de la copie, ou motif du refus. Une copie n'est
  notée qu'après relecture.
- Quand l'origine ne répond plus, la Sync lit la copie.
- Ne jamais envoyer une adresse privée : ni compte, ni clé, ni photo de la
  collection.

Les images déjà mortes ou refusées restent à sauvegarder sur le NAS.
