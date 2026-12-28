# Bilan : faces françaises Pokémon en fait anglaises (28 décembre 2026)

## 1. Demandé

- Prouver d'où viennent les faces anglaises rangées en français (`ex7` et autres), compter par série, corriger pour que la Sync répare seule, écrire la note.
- « continue » : contrôler la Sync, traiter les restes.
- Ensuite, tri des 444 faces pour chercher les faux positifs.

## 2. Fait et vérifié

**Comptes, 444 faces regardées une par une :**

|                                                     |                   Faces |
| --------------------------------------------------- | ----------------------: |
| Vraiment anglaises                                  |                     444 |
| Douteuses                                           |                       0 |
| Faux positifs parmi les 444                         |                       0 |
| Faux positif de la Sync du 27 (la 445e, `dpp` DP55) | 1, corrigé dans le code |

- 414 cartes concernées : 17 ont une vraie face française d'une autre source, 397 n'en ont pas.
- Cause : TCGdex sert l'anglais sous `/fr/` ; PokéCardex et pkmcards aussi, sur quelques promos.
- Première version commitée (`595a9772` pour `faceLanguage.ts`) et appliquée par la Sync du 27 décembre.
- **Non commité, déjà présent dans `src/`** (copie : `pose-2026-12-28/faces-fr.patch`, à ne pas réappliquer) :
  - `src/providers/pokemon/tcgdex/scrape/faceLanguage.ts` et `faceLanguage.test.ts`
  - `src/providers/pokemon/tcgdex/disk/foreignFaces.ts`
  - `src/providers/pokemon/tcgdex/curated/sources/foreign-scans.json`
  - `docs/backlog/2026-12-26-faces-fr-anglaises.md`
  - `docs/backlog.md` : seulement l'entrée « Faces Pokémon anglaises rangées en français » (hors patch, d'autres sessions modifient ce fichier)
- Cette version rend DP55 au français, relit une série quand le relevé change, et écarte de l'anglais 92 faces françaises (`2013bw`, `2018sm-fr`, `2019sm-fr`).
- Tests ciblés 20 sur 20, `tsc` et ESLint des fichiers touchés sans erreur. Suite complète non lancée. Affichage dans l'application non contrôlé.

## 3. Commencé, pas fini

- `pose-2026-12-28/faces-fr-2-xy178.patch` : ajoute `xyp` XY178 (PokéCardex), anglaise, manquée par le tri. S'applique par-dessus l'état actuel de `src/`. Vérifié par `git apply --check`, sans test. Pas urgent.
- Prochain geste : poser ce patch, commiter, puis lancer une Sync Pokémon. Attendu : 445 anglaises écartées et DP55 de retour. Avant cette Sync, DP55 reste écartée dans `data/`.

## 4. Pas commencé ou signalé en route

- **Garde contre une fausse référence** : si une « référence anglaise » est en fait française, la bonne face française est écartée. Aucun cas connu aujourd'hui. Idée : une face isolée au même texte est notée à relire, pas écartée.
- **Anglaises oubliées** : une trouvée sur les 18 remplaçantes regardées. Le reste des faces françaises gardées n'a été contrôlé que par le script et par échantillon.
- **Cinq faces pkmcards anglaises sans tirage** (`fr/sm2/1a`, `sm3/5a`, `sm5/9a`, `sm9/2a`, `sm10/9a`) : elles ne s'affichent pas.
- **Japonais** : 3 780 comparaisons et 176 cartes vues, rien à corriger. Échantillon seulement.
- `untrackedSourceGuard` échouait le 26 décembre sur `src/providers/nescartdb/` (autre session) ; non revérifié.

## 5. Décisions du propriétaire

Aucune pour ce travail. La Sync Pokémon reste à lancer quand les Syncs en cours seront finies.

## 6. Données officielles

- Aucune source officielle utilisée : TCGdex, PokéCardex, pkmcards et pokemontcg.io.
- Branché dans la Sync : le contrôle de langue, après les étapes d'images.
- À récolter : 397 cartes sans face française, dont `ecard3` 148, `ex7` 111, `mep` 40, `base4` 35, `smp` 26, `pop7` 15, `xya` 6, `pop2` 5, `pop9` 5, `pop3` 3, `pop1` 1, `ex4` 1, `xyp` 1. TCGdex n'a pas de fiche française pour `ecard3`, `ex7` ni `base4` : vérifier d'abord que ces cartes existent en français.
- En anglais : DP54 et DP55 n'ont plus de face, leurs scans sont français.

## 7. À garder avant archivage

`bilans/faces-fr-preuves/` : six planches des 444 faces (`st0` à `st5`), planche des 18 remplaçantes (`alt.jpg`), liste (`f444.txt`), relevé rejoué et trois scripts. Le reste du dossier temporaire se refait.

## 8. Archivable ?

Oui, une fois les fichiers du point 2 commités. Le patch du point 3 peut être posé par une autre session.
