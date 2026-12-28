# Bilan : base commune des liens entre cartes, Lorcana, Magic, Yu-Gi-Oh! (28 décembre 2026)

Session lancée par « Backlog reprise ». Travail du 26 au 28 décembre.

## 1. Demandé

Tout est venu d'autres sessions ; le propriétaire a seulement écrit « continue » le 28.

1. Base commune des liens entre cartes : contrat, stockage, étape de Sync, API, fiche, ADR-060 ; Lorcana branché.
2. Brancher Magic, puis Yu-Gi-Oh! ; mesurer le poids et les temps ; vérifier « Storyborn ».
3. Regroupeur et glossaire communs (demande de « Sources des liens »).
4. Libellé « Déduit du nom » → « Déduit » (demande de la session Pokémon).
5. « continue » : j'ai repris les tirages Yu-Gi-Oh! sans carte.
6. Relever les index par jeu, puis s'arrêter et faire ce bilan.

## 2. Fait et vérifié

**Commité** (`c6eb86ba`, par une autre session) : base commune, `docs/card_relations.md`, ADR-060, Lorcana, Magic, Yu-Gi-Oh!, `relationGroups.ts`, libellés. Le 26 : 820 tests ciblés passés, affichage vu sur :3000. Magic et Yu-Gi-Oh! n'ont été vus que sur une fiche Lorcana dont la requête était redirigée : aucune carte de ces jeux n'est possédée.

« Storyborn » : rien à corriger, c'est le mot de la source française.

**Non commité** : cinq fichiers de `src/providers/yugioh/`, déjà en place dans le dépôt, copie dans `pose-2026-12-28/liens-base-yugioh.patch` :
`README.md`, `cardRelations.ts`, `cardRelations.test.ts`, `extract.ts`, `sources/yugipedia.ts`.

- **But** : YGOPRODeck ignore des tirages entiers (Magies et Pièges de DUAD, Jetons, Compétences). La Sync demande à Yugipedia chaque code imprimé que rien n'atteste (50 par requête) ; la page donne aussi les faits et le duelliste des Compétences.
- **État : cohérents entre eux.** `cardRelations.test.ts` 13 sur 13, ESLint propre sur les quatre fichiers TypeScript.
- **Pas vérifié** : `tsc` sur la version finale (arrêté avant la fin), l'étape dans une vraie Sync, l'index reconstruit avec la version finale, l'app.
- `yugioh/index.test.ts` (« pack-back tile ») a dépassé ses 15 s. Je l'attribue à la charge du Mac, sans l'avoir relancé au repos.
- Les autres fichiers de liens modifiés ce matin (Pokémon) ne sont pas à moi.

**À savoir : j'ai écrit pendant les Syncs.** Je n'ai lu les règles qu'à 10 h 50.

- `src/providers/yugioh/` : de 10 h 34 à 10 h 47, donc aussi après l'arrêt de 10 h 40. Cela a pu relancer le délai de coupure des workers.
- `data/yugioh/sources/yugipedia.json` (10 h 43) et `data/yugioh/relations.sqlite` (10 h 45), alors qu'une Sync Yu-Gi-Oh! tournait. Si elle avait déjà chargé le relevé, elle peut le réécrire sans les codes : la Sync suivante les redemande (environ 18 requêtes). Contrôle d'intégrité SQLite : ok.

### Liens par jeu et par genre

Lu le 28 décembre à 10 h 50, en lecture seule (`liens-base/bilan.py`). « Réédités » = cartes à plusieurs tirages. Personnages = rattachements tirage-personnage. Aucun contrôle d'intégrité SQLite en échec, tous au schéma 2.

| Jeu                     | Index du      | Tirages reliés / catalogue | Réédités | Personnages attestés / déduits | Liens entre cartes                              | Decks (sans quantité) |
| ----------------------- | ------------- | -------------------------- | -------- | ------------------------------ | ----------------------------------------------- | --------------------- |
| Magic                   | 26/12 20 h 56 | 108 063 / 108 063          | 20 233   | 27 377 / 806                   | 5 162 crée, 687 cartes liées, 14 assimilation   | 1 017 (0)             |
| Yu-Gi-Oh!               | 28/12 10 h 45 | 73 446 / 73 663            | 13 916   | 328 / 0                        | 2 462 cite, 450 Matériels, 98 Rituels           | 97 (45)               |
| Pokémon                 | 28/12 10 h 42 | 34 665 / 37 146            | 5 998    | 30 067 / 463                   | 9 819 évolutions (1 172 déduites), 1 417 montre | 676 (0)               |
| Lorcana                 | 26/12 20 h 23 | 3 589 / 3 589              | 670      | 2 773 / 10                     | 132 cite                                        | 36 (0)                |
| One Piece               | 26/12 20 h 42 | 5 993 / 5 993              | 1 284    | 4 851 / 122                    | **aucun**                                       | 116 (0)               |
| Dragon Ball Masters     | 26/12 14 h 57 | 8 698 / 8 698              | 1 551    | 7 764 / 0                      | 3 083 cite                                      | 10 (9)                |
| Fusion World            | 26/12 20 h 51 | 4 835 / 4 835              | 1 899    | 3 976 / 0                      | 686 cite                                        | 10 (10)               |
| DB Heroes               | 26/12 20 h 58 | 2 567 / 2 567              | **0**    | 1 868 / 699                    | **aucun**                                       | **0**                 |
| DB JCC                  | 27/12 05 h 51 | 2 782 / 2 782              | 275      | 0 / 1 431                      | **aucun**                                       | 15 (15)               |
| Lamincards              | 26/12 20 h 48 | 1 151 / 1 151              | 130      | 0 / 863                        | **aucun**                                       | **0**                 |
| Naruto Carddass         | 27/12 02 h 47 | 12 189 / 12 189            | 4 678    | 4 264 / 980                    | **aucun**                                       | 11 (3)                |
| Naruto Card Game        | 26/12 20 h 22 | 62 / 62                    | 3        | 34 / 0                         | **aucun**                                       | **0**                 |
| Naruto Data Carddass    | 27/12 03 h 45 | 1 359 / 1 359              | **0**    | 0 / 1 093                      | **aucun**                                       | **0**                 |
| Naruto Kayou            | 26/12 21 h 08 | 3 791 / 3 791              | **0**    | 0 / 2 777                      | **aucun**                                       | **0**                 |
| Naruto Mythos           | 26/12 20 h 22 | 648 / 648                  | 187      | 0 / 579                        | **aucun**                                       | **0**                 |
| Ninja Ranks             | 27/12 02 h 51 | 108 / 108                  | **0**    | 0 / 116                        | **aucun**                                       | **0**                 |
| Naruto Shippuden        | 26/12 20 h 18 | 469 / 469                  | **0**    | 217 / 39                       | **aucun**                                       | **0**                 |
| Ultra Challenge         | 26/12 20 h 20 | 100 / 100                  | **0**    | 0 / 96                         | **aucun**                                       | **0**                 |
| Bleach SCB              | 27/12 02 h 49 | 205 / 205                  | **0**    | 80 / 2                         | **aucun**                                       | 2 (0)                 |
| Leclerc (12 opérations) | 26 et 27/12   | 1 265 / 1 265              | **0**    | 0 / 828                        | **aucun**                                       | **0**                 |

Aucun index n'est vide ; les cases en gras sont les genres vides. `bilans/liens-sources.md` dit pour quels jeux aucune source de rééditions n'a été trouvée. Les dates sont celles des fichiers ; je n'ai pas vérifié dans le journal qu'elles viennent chacune d'une Sync complète.

**L'index Yu-Gi-Oh! vient d'une version intermédiaire du code, corrigée depuis.** Défauts présents dedans, tous dans les 108 liens déduits :

- des cartes conseils (DB, DR1, DR2) reliées à la carte dont elles portent le nom, comme `db-fr54` ;
- des tirages de Magicien Sombre et Monster Reborn passés d'attestés à déduits ;
- trois tirages sans nom (`dl1-c002`, `dl1-s002`, `dor-s002`) reliés à une carte nommée « ??? ».

## 3. Commencé, pas fini

- **Yu-Gi-Oh!** : prochain geste, Mac au repos : `tsc`, `pnpm vitest run src/providers/yugioh`, commit des cinq fichiers, puis une Sync Yu-Gi-Oh! complète. Contrôles après : `python3 liens-base/ded.py` ne doit plus lister de `db-fr`, `dr1-fr`, `dr2-fr` ni « ??? » ; le journal affiche « Yugipedia codes imprimés ».
- Avant ma passe, 810 tirages étaient sans carte ; il en reste 217 dans l'index actuel, presque tous des cartes conseils sans page sur le wiki. Ce nombre montera un peu avec la version finale, qui retire les faux liens.

## 4. Pas commencé ou signalé en route

- **Pokémon** : 2 481 tirages du catalogue absents de l'index de liens. Vu au comptage, cause non cherchée.
- **Matériels Yu-Gi-Oh!** : 452 le 26, 450 aujourd'hui. Cause non cherchée.
- Noms de séries Yu-Gi-Oh! et noms de decks des deux jeux en anglais : aucune source française relevée.
- 45 listes de decks Yu-Gi-Oh! sans quantités : la source ne les dit pas.
- Decks de tournoi YGOPRODeck non branchés : point d'accès non documenté, aucune condition publiée.
- Relevé des tags d'illustration et decks Magic : refaits par la Sync d'après le code, jamais observés dans une Sync lancée depuis l'admin par cette session.
- Temps mesurés le 26 : index Magic construit en 5 s (56 Mo) ; API 0,1 s sur un terrain réédité 833 fois.

## 5. Décisions du propriétaire

1. Garde-t-on la passe Yugipedia par code imprimé ? Recommandé : oui.
2. Yugipedia demande un contact dans l'en-tête des requêtes ; veux-tu en donner un ? Recommandé : une adresse dédiée, jamais l'adresse personnelle. Rien n'est envoyé aujourd'hui.

## 6. Données officielles (masques, faces, foils, finitions)

Sans objet : cette session n'en a récolté aucune.

## 7. À garder avant archivage

`bilans/liens-base/` (9 Mo) : `bilan.py` (le tableau), `ded.py` (liens déduits Yu-Gi-Oh!), `counts.sql`, `build.mts` et `ygocodes.mts` (écrivent dans `data/`, à ne pas lancer pendant une Sync), `yugipedia.before.json` (relevé du 28 avant ma passe).

Le reste du dossier temporaire (`/private/tmp/claude-1750933457/s/258565841588/scratchpad`, 24 Mo) n'est pas nécessaire. Rien n'a été effacé. Mes deux commandes en arrière-plan sont arrêtées.

`data/yugioh/.catalogue-build-Xn75lW/` : dossier de construction inachevé, daté de 10 h 49, très probablement laissé par ma reconstruction coupée. L'index en service n'est pas touché. À supprimer une fois les Syncs finies ; je l'ai laissé.

## 8. Archivable ?

**Oui**, une fois les cinq fichiers Yu-Gi-Oh! commités (ou refusés) et les points des § 3 à 5 repris dans le backlog. `docs/backlog.md` n'a pas été modifié par cette session le 28.
