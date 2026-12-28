# Bilan : audit-pokemon (28 décembre 2026, 10 h 50)

## 1. Demandé

- 20/12 : audit de nuit des lignes Pokémon, en lecture seule (sets, cartes, variantes, scellés,
  Sync, prix, identification, état des foils), rendu dans `docs/backlog/2026-12-21-audit-pokemon.md`.
- 28/12 : « continue », puis fermer les points ouverts de l'audit, puis s'arrêter et écrire ce bilan.

## 2. Fait et vérifié

- Audit commité (`32bf36b7`). Points 1 à 4 corrigés par d'autres sessions : `2095074f`, `992b5af6`,
  `3225497f`, `fb5fa975`, `b96c8f76`. Règne Delta est dans la liste pkmcards.fr du 28/12.
- Point 5 fermé sans travail : `tcgdex-live-set-map.json` n'est écrit que par un outil de développement.
- Point 6 (variantes hors TCG Live) fait par `595a9772` ; vu dans l'API : `base1-4` holo, `ex1-1` et
  `dp1-1` holo + reverse. Le japonais testé (`m6-001`) ne rend toujours aucune finition.
- Point 9 (promos FR) fermé : 72 cartes ont une fiche EN et pas de fiche FR chez TCGdex. PokéCardex les
  liste, mais son dossier `/FR/` sert parfois la carte anglaise : pas une preuve de sortie française.
- **Non commité, à moi**, 4 fichiers :
  - `src/providers/shared/tcgcards/productsStagingLifecycle.ts`
  - `src/providers/shared/tcgcards/scrapeProducts.ts`
  - `src/providers/shared/tcgcards/scrapeProducts.test.ts`
  - `docs/backlog/2026-12-21-audit-pokemon.md` (section « Reprise du 28 décembre »)

  État : cohérents, écrits vers 10 h 35, avant la consigne de ne plus toucher `src/`. Une liste de
  scellés à laquelle il manque des fiches n'est plus jugée fraîche. Test écrit d'abord (rouge puis
  vert), 108 tests de `shared/tcgcards` verts. **Pas de résultat** pour `tsc`, ESLint et les tests
  des modules consommateurs : arrêtés avant la fin.

- **Pas à moi** : `cardRelations`, `catalog`, `relations/buildRelations`,
  `scrape/elitefourum/cameos`, ni aucun autre fichier modifié de `src/providers/pokemon/`. Je ne les
  ai pas relus et ne peux pas dire s'ils sont cohérents.

## 3. Commencé, pas fini

- **Scellés Pokémon vides** : le 28/12 à 05 h 20, une coupure de pkmcards.fr a été prise pour une
  lecture complète. 419 des 420 scellés n'ont plus ni nom, ni prix, ni contenu dans `catalog.sqlite`.
  Avec le correctif, l'extraction Pokémon a commencé à les relire (dossier
  `data/pokemon/staging/pkmcards-products`). 191 pages lues à 10 h 46, toujours 191 vers 10 h 50 : je
  ne sais pas si elle est en pause ou coupée. Les pages déjà lues seront réutilisées.
- Prochain geste : ne rien lancer ; quand l'extraction Pokémon a fini, vérifier
  `select count(*), sum(name is not null) from products` (attendu : 420 noms, 1 au moment du bilan).
- Ensuite `tsc`, ESLint et la suite complète une fois pour tous, puis commit.

## 4. Pas commencé ou signalé en route

- **65 sets japonais** vides chez TCGdex (80 moins 15 doublons `CS*`). Limitless les publie à partir
  de BW, avec numéro et nom japonais ; 6 sets mesurés, liens dans l'audit. `ADV2` à `ADV5`, `PCG10` et
  l'ère `L` demandent une autre source, peut-être la recherche officielle pokemon-card.com.
- **Codes-barres des scellés** : 0 en base. Des boutiques en publient ; un seul relevé (display Nuit
  Noire), non recoupé.
- Scellés Nuit Noire, 30ᵉ Anniversaire et Règne Delta : absents de pkmcards.fr au 20/12, toujours 420
  produits listés le 28/12. Aucun scellé EN ni JA.
- Tampons (avant-première, Staff, League) : modélisés nulle part au 20/12, pas revérifié.
- Parcours d'une carte possédée de bout en bout : jamais testé. La base a maintenant 15 objets Pokémon.
- fullset.fr : 165 titres non rattachés sur 321 (20/12), pas revérifié.

## 5. Décisions du propriétaire

1. Ajouter les sets japonais manquants depuis Limitless ? Recommandé si tu veux des cartes
   japonaises ; sinon laisser au backlog.
2. Récolter les codes-barres des scellés chez des boutiques, seulement quand deux boutiques
   concordent ? Recommandé : oui, après les scellés réparés.

## 6. Données officielles

Relevé du 28/12 vers 10 h 48, extraction en cours.

- **Source officielle branchée** : CDN de Pokémon TCG Live, dans la Sync. 34 738 lignes avec foil
  (17 369 EN, 17 369 FR), toutes avec un nom de masque. Après extraction, 3 lignes n'ont pas de
  texture de masque : 2 dans `smbsp`, 1 dans `bw5` (2 SunLava, 1 Rainbow).
- **Foil connu, aucun masque officiel** : 3 786 tirages imprimés de 92 séries que TCG Live n'a pas,
  soit 3 320 en FR, 3 774 en EN et 8 en JA. Compté sur `sold-foils`, `reverse-foils`,
  `reprint-foils` et `community-foils` ; ce sont des minimums, une carte sans finition connue n'y
  est pas. En japonais, le vrai nombre est inconnu.
- 1 111 de ces tirages ou d'autres ont un masque **non officiel** (`community-foils` : 1 111 EN,
  912 FR). Masques calculés : session « Backlog reprise ».

Par série, FR/EN/JA :

| Ère                       | Séries                                                                                                                                                                                                                                                         |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Base à Neo                | base1 16/16/0, base2 16/16/0, base3 15/15/0, base4 0/20/0, base5 18/18/0, basep 2/7/0, gym1 0/19/0, gym2 0/20/0, lc 0/108/0, neo1 19/19/0, neo2 17/17/0, neo3 16/16/0, neo4 24/24/8                                                                            |
| e-Card                    | ecard1 157/157/0, ecard2 35/35/0, ecard3 0/38/0                                                                                                                                                                                                                |
| EX                        | ex1 102/102/0, ex2 100/100/0, ex3 100/100/0, ex4 94/94/0, ex5 102/102/0, ex6 114/114/0, ex7 0/109/0, ex8 105/105/0, ex9 102/102/0, ex10 112/112/0, ex11 23/23/0, ex12 25/25/0, ex13 30/30/0, ex14 28/28/0, ex15 24/24/0, ex16 32/32/0, exu 17/17/0, np 10/22/0 |
| Diamant et Perle, Platine | dp1 122/122/0, dp2 120/120/0, dp3 129/129/0, dp4 105/105/0, dp5 95/95/0, dp6 144/144/0, dp7 100/100/0, dpp 6/7/0, pl1 128/128/0, pl2 112/112/0, pl3 150/150/0, pl4 0/100/0                                                                                     |
| HGSS                      | hgss1 112/112/0, hgss2 93/93/0, hgss3 87/87/0, hgss4 101/101/0, hgssp 2/2/0, col1 96/96/0                                                                                                                                                                      |
| POP                       | pop1, pop2, pop3, pop4 1/1/0 chacun, pop7 4/4/0, pop8 0/10/0                                                                                                                                                                                                   |
| McDonald's                | 2011bw, 2012bw, 2014xy, 2015xy, 2016xy, 2017sm 12/12/0 chacun ; 2013bw 12/0/0 ; 2018sm, 2019sm 0/12/0 chacun ; 2021swsh 25/25/0 ; 2022swsh 6/6/0 ; 2023sv 6/6/0 ; 2024sv 7/7/0 ; m26 7/7/0                                                                     |
| Kits du dresseur          | 20 kits à 1/1/0 : tk.bw.e, tk.bw.z, tk.dp.l, tk.dp.m, tk.ex.latia, tk.ex.latio, tk.ex.m, tk.ex.p, tk.hs.g, tk.hs.r, tk.sm.l, tk.sm.r, tk.xy.b, tk.xy.latia, tk.xy.latio, tk.xy.n, tk.xy.p, tk.xy.su, tk.xy.sy, tk.xy.w                                         |

- **Officiel pas branché** : la recherche de pokemon-card.com (images et noms japonais, 23 664 cartes
  annoncées le 28/12) ne sert pas aux sets vides ; je n'ai pas vérifié si une autre étape la lit. Je n'ai trouvé
  aucune source officielle de masques hors TCG Live, et je n'en ai pas cherché d'autre.

## 7. À garder avant archivage

Dans `bilans/audit-pokemon-preuves/` (quelques Ko) :

- `scelles-liste-fraiche.patch` : copie de mes 3 fichiers de code, **déjà posés** dans `src/` ;
- `cov.mts`, `src.mts`, `ja.mts`, `fiche.mts` : sondes Limitless, pokemon-card.com, TCGdex et
  pkmcards.fr.

Ne pas effacer `data/pokemon/staging/pkmcards-products` : la relecture des scellés s'en sert.

## 8. Archivable ?

**Oui pour la conversation** : tout est ici et dans l'audit. Restent à faire ailleurs : vérifier le
retour des 420 scellés, puis valider et commiter les 4 fichiers du §2.
