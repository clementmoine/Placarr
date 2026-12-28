# Bilan : liens entre cartes, sources et branchement (28 décembre 2026)

Session lancée par « Backlog reprise ». Travail du 26 au 28 décembre.

## 1. Demandé

Les demandes sont venues d'autres sessions ; le dernier « continue » est arrivé dans la conversation.

1. Chercher, par jeu, les sources qui relient les cartes entre elles (rééditions, personnages, autres liens, decks), sans code.
2. Brancher Dragon Ball, One Piece, Naruto, Bleach et Leclerc sur la base commune (ADR-060).
3. Utiliser les outils partagés de la base commune et corriger 4 erreurs `tsc`.
4. « continue » : reprendre les points ouverts.
5. Finir les traits Dragon Ball Masters en patch, puis s'arrêter et faire ce bilan.

## 2. Fait et vérifié

- **Recherche** : `docs/backlog/2026-12-26-sources-liens-cartes.md`.
- **Branchement, commit `c6eb86ba`** (fait par une autre session) : un `cardRelations.ts` et son test pour Dragon Ball (5 lignes), One Piece, Naruto (8 lignes), Bleach et Leclerc (12 opérations). Outils communs : `providers/shared/cardCatalogue/relationPrints.ts` et `relationFixtures.ts`. Le 26 décembre : `tsc` et ESLint propres, 145 tests ciblés passés. Vu dans l'app : Carddass, Ninja Ranks, Ultra Challenge, Leclerc ; les autres jeux n'ont pas d'étagère et n'ont été contrôlés que par l'API.
- **Traits Masters : complets côté données, aucun code nécessaire, donc pas de patch.** La cardlist Bandai moissonnée par la Sync du 28 décembre donne un trait à 7 235 Battle et Leaders sur 7 235 (Z compris), contre 6 700 dans l'index actuel : **535 tirages gagnés**. Elle n'en donne aucun aux 1 050 Extra ni aux 398 Unison ; les 15 jetons n'y figurent pas. Ces 1 463 tirages restent sans trait. Calcul fait à blanc, rien écrit.
- **Non commité, documentation seulement** :
  - `docs/backlog/2026-12-26-sources-liens-cartes.md` (points ouverts et section Naruto du 28 décembre) ;
  - `docs/backlog.md` : seule l'entrée « P1 — Naruto Carddass séries 16 à 28 » est de moi, le reste du diff est à d'autres sessions.
- **Fichiers modifiés ce matin dans `src/`** : aucun n'est à moi. `yugioh/cardRelations`, `yugioh/extract`, `yugioh/sources/yugipedia`, `shared/tcgcards/scrapeProducts`, `productsStagingLifecycle` et les relations Pokémon viennent d'une autre session ; je ne peux pas dire s'ils sont cohérents.

## 3. Commencé, pas fini

- **Index de liens Masters** : `data/dragonball/cg/relations.sqlite` date du 26 décembre, 14 h 57. La Sync `dbscg` le réécrit à sa fin. Prochain geste : vérifier que le groupe `trait` couvre 7 235 tirages (`count.py`).
- **Naruto Carddass, séries 16 à 28 : diagnostiqué, pas corrigé, pas de patch.** narutocards.ca numérote à la suite au lieu de suivre le numéro imprimé (vérifié sur les scans de huit séries). Effet : 1 105 tirages fantômes et 916 titres anglais différents de Collector's Comet et Goat. Ces deux nombres viennent d'une comparaison automatique, à prendre à quelques unités près. Aucune des 227 cartes possédées dans ces séries n'est un fantôme.
  - Prochain geste : dans `narutocarddass/parse/narutocardsCa.ts` et `pipeline/ledgers.ts`, ne plus créer de tirage ni poser de titre par numéro depuis cette source pour ces séries ; test d'abord.
  - À comprendre : pourquoi son titre l'emporte alors que Goat est fusionné avant.
  - À vérifier : les faces `vintage` rangées sous ces numéros (même numérotation fausse).
  - Ensuite : une Sync `narutocarddass` complète.

## 4. Pas commencé ou signalé en route

- **Decks sans quantités** : 9 des 10 de Masters, les 10 de Fusion World, les 15 du JCC, 3 des 11 de Naruto Carddass. La source ne dit pas combien.
- **Decks de tournoi Limitless** (One Piece, Masters) : non moissonnés.
- **Decks Lorcana et One Piece arrêtés à 15 cartes** dans notre catalogue de produits, sans doute parce que la boutique n'affiche que 15 tuiles. Vu le 26 décembre, cause non vérifiée.
- **`pokemon-tcg-data`** : dépôt abandonné, API arrêtée le 1er mars 2027. Ses 83 fichiers de decks officiels sont à copier avant. Je n'ai pas vérifié si la session Pokémon l'a fait.
- **Non téléchargés** : tags d'illustration Scryfall (14 Mo), archive MTGJSON (265 Mo). Adresses dans le document de recherche.
- **Produits Naruto Carddass sans série** : 19 sur 102 le 28 décembre (28 sur 80 pendant la Sync du 26). Les starters français ont retrouvé la leur ; restent surtout des coffrets japonais et des tins.
- **Rééditions** : aucune source trouvée pour Heroes, Kayou, Data Carddass, Lamincards, Ninja Ranks, Ultra Challenge et Leclerc.
- **Sites en 403, non contournés** : artofpkm, tcdb, laststicker ; Bulbapedia noté `recheck`.
- **Tests du 28 décembre** : relancés puis arrêtés sans résultat, Mac saturé. Aucun code n'avait changé de mon fait.

## 5. Décisions du propriétaire

- Corriger la numérotation Naruto Carddass des séries 16 à 28, ce qui retire environ 1 100 faux tirages du catalogue ? Recommandation : oui, une fois les Syncs finies.

## 6. Données officielles

Session de liens : ni masque, ni foil, ni finition.

- **Cardlist Bandai Masters** (dbs-cardgame.com, FR et EN) : branchée dans la Sync `dbscg` (`harvest/cardlistSeries.ts`), 8 683 tirages sur 8 698, il manque les 15 jetons. Rien d'autre à récolter pour les traits.
- **Decks One Piece** : 116, tous avec quantités, relevés chez Bandai.
- Faces : je n'en ai récolté aucune.

## 7. À garder avant archivage

Copié dans `bilans/liens-sources/` (7 Mo) :

- `ghost.py`, `ghost.json` : comptage et liste des 1 105 tirages fantômes. Le script écrit son résultat à côté de lui ;
- `dup.png`, `s24.png` : scans qui montrent les numéros imprimés ;
- `gen.mts`, `count.py`, `dry2.mts` : régénérer les index de liens (écrit dans `data/`), les compter, lister les Masters sans trait.

Le reste du dossier temporaire (`/private/tmp/claude-1750933457/s/870503811604/scratchpad`, 27 Mo : pages lues, essais) n'est pas nécessaire. Rien n'a été effacé.

## 8. Archivable ?

Oui. Le correctif Naruto peut repartir du document de backlog et de ce bilan. Seule réserve : les deux fichiers de `docs/` ci-dessus ne sont pas encore commités.
