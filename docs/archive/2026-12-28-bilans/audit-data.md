# Bilan : refaire `data/` par la Sync (28 décembre 2026)

Session « Vérifier que tout data/ se refait par une Sync ». Le détail est dans
`docs/backlog/2026-12-27-audit-data-rejouable.md` (commité).

## 1. Demandé

Presque tout est venu de « Backlog reprise ». Le propriétaire a écrit ici « Non, pas
voulu » (arrêt de `pnpm dev`), « Oui, supprime » (quatre copies Arena) et « continue ».

1. Auditer `data/` en lecture seule : que refait la Sync si le dossier disparaît ?
2. Faire refaire les listes par la Sync, sans copie en bloc dans `curated/`.
3. Dans la nuit du 27 : finir la suite de tests, corriger deux échecs anciens, préparer
   les commits.
4. Le 28 : vérifier produits Masters, cartes JCC et fiches Atari, puis piloter la pose
   groupée.

## 2. Fait et vérifié

**Commité et sur GitHub**

- `a9b4b22b` : les listes de `data/` se refont depuis leur source (classes A, B et C de
  l'audit), avec deux gardes. Relectures comparées au disque pack par pack, voir la note.
- `055c6c5b` : le worker attend la copie des images avant de quitter ; les liens directs
  interdits (atariage, nescartdb) ne sont plus enregistrés.
- Dans `a9b4b22b` : une lecture dbzcollection incomplète ne retire plus de carte JCC.

Suite complète avant ces commits : 12 413 passés, 2 échecs attendus. Depuis,
`untrackedSourceGuard` passe.

**Contrôlé le 28**

- JCC : 2 782 cartes, aucun dossier d'images sans carte. Rien n'avait été perdu.
- Masters : passage fini à 10 h 40, **371 produits** (l'objectif), contre 133 le matin.

**Non commité** : aucun fichier de code ; la note d'audit, précisée le 28.

## 3. Commencé, pas fini

- **Liste dbscards française** : 5 457 cartes, environ 7 765 attendues. Sa relecture était
  à la série 28 sur 77 quand `pnpm dev` s'est arrêté, à 10 h 49. Elle doit reprendre avec
  la Sync `dbscg`, en attente.
- **Quatre copies Arena** (`partial-8079`, `23463`, `44902`, `63411`, 3,9 Go) : accord du
  propriétaire. Le code posé les supprime à la prochaine Sync `dbscg` complète. À vérifier :
  elles ont disparu, et rien d'autre dans `staging/`.
- **Cinq fiches Atari** (Space Invaders, Football, Joust, Hero, Ghostbusters), 32 liens
  directs : `enrichmentRevisionSweep` les refait seul. Restaient 362 fiches à 10 h 46,
  environ 33 par heure. D'ici là, `nextImageRemoteHosts` échoue.
- **Pose groupée** : validée à 11 h 01. Suite complète : 12 466 passés, 1 échec attendu (Atari).
  Puis pose de Lorcana, Minidraco et XY178 : 3 379 tests relancés, aucun échec ; `tsc` et ESLint
  propres. Commits proposés dans `pose-2026-12-28/proposition-commits.md`, accord à demander.

## 4. Pas commencé ou signalé en route

- **Étapes jamais vues dans une vraie Sync.** Dernier passage des packs, tous **avant** la
  pose du 27 décembre à 20 h 02 UTC : Ninja Ranks, Ultra, Kayou, Card Game, Mythos,
  Carddass, Shippuden, Data Carddass, JCC, Lamincards, Bleach, One Piece.
- Noms Ultra et NS1 à NS6 : Coleka refuse sans navigateur, Internet Archive était hors
  ligne le 27. À réessayer.
- Kayou : trois séries de plus sur l'accueil de narutocards.ca, non lues.
- Carddass : 11 images `tcgrepublic` dont aucun code ne télécharge les adresses.
- Mythos : si la liste officielle disparaît, le repli ne redonne que 401 clés sur 636.
- Images uniques d'annonces (Suruga-ya, eBay, Mercari, Fril) : elles peuvent disparaître
  des sites, et ne sont que dans `data/`.
- La Sync Yu-Gi-Oh! (`worker-893348ed`) n'a plus donné signe de vie depuis 10 h 41 : le
  verrou devrait être repris 30 minutes après.
- `pnpm dev` est lancé par l'application Claude : une mise à jour de l'application l'arrête
  (constaté le 28 à 8 h 53).

## 5. Décisions du propriétaire

**Correction.** J'avais écrit que les dix listes n'existaient que dans `data/`, donc sur le
Mac. **C'est faux.** Les dix sont dans l'historique git, déjà sur GitHub, à l'octet près :
`git show ab86fb92^:src/providers/<provider>/curated/sources/<fichier>`. Le risque n'est
donc pas de les perdre, mais que la Sync ne sache pas les remettre seule.

**Question 1 : remettre dans `curated/` le minimum de neuf de ces listes ?**
Recommandation : **oui**. C'est du travail à la main que rien ne refait, une vingtaine de Ko.

| Liste                                 | Recommandation                                          |
| ------------------------------------- | ------------------------------------------------------- |
| Pokémon `mcdn-gallery`                | Garder 1 ligne (code `30TH` du set `me5-5`)             |
| Card Game `bandai-welcome-gallery`    | Garder 12 noms et étiquettes                            |
| Ninja Ranks `european-ns-checklist`   | Garder 6 noms, à remplacer si Coleka répond             |
| Ninja Ranks `french-titles`           | Garder 72 noms (0,9 Ko)                                 |
| Ninja Ranks `language-specific-cards` | Garder 9 titres                                         |
| Ultra `laststicker-checklist`         | Garder 25 noms, à remplacer si Coleka répond            |
| JCC `press-packshots`                 | Garder 37 adresses (5 Ko)                               |
| Data Carddass `ebay`                  | Garder 268 numéros (8 Ko) : 124 cartes sans autre image |
| Data Carddass `mercari`               | Garder 22 lignes : 21 cartes sans autre image           |
| Data Carddass `fril`                  | Ne rien garder : ses 2 cartes ont une autre image       |

**Question 2 : remettre aussi les trois articles nao-yoshi illisibles ?**
Recommandation : **oui**, pour les trois. Le site répond 403 et ils n'ont pas de copie
Wayback lisible. La liste du disque est vide ; la version d'avant le 28 octobre a les 541 lignes, dont
520 avec le contenu du code-barres, soit 32 Ko.

| Article     | Contenu                      | Lignes | Avec code-barres | Recommandation |
| ----------- | ---------------------------- | -----: | ---------------: | -------------- |
| `387082531` | Card Battle DN-001–107 + DNP |    112 |              112 | Garder         |
| `387083386` | Formation NF + NFP           |    178 |              176 | Garder         |
| `387083772` | Cross NX + NXP / NX-MAC      |    251 |              232 | Garder         |

Les noms ne manquent pas au catalogue aujourd'hui ; ce sont surtout les codes-barres.

**Question 3 : copier hors de `data/` les images uniques d'annonces ?**
Recommandation : **oui, dans une sauvegarde du NAS**, pas dans git. Taille non mesurée.

## 6. Données officielles

| Source                                  | Dans la Sync                          | Reste                                       |
| --------------------------------------- | ------------------------------------- | ------------------------------------------- |
| PDF Bandai des DON!! (One Piece)        | Oui, commité ; essai hors projet      | 262 cartes sur 262, 786 images en 3 langues |
| naruto-card.jp et carddas.jp (Carddass) | Étape ajoutée, pas encore vue en vrai | 533 et 54 images japonaises à refaire       |
| TV Tokyo (Data Carddass)                | Oui, 100 cartes sur 100               | 51 de plus que l'ancienne liste             |
| bandaicardgames-fest.com (Card Game)    | Oui, 6 images sur 6                   | Rien                                        |
| McDonald's (Pokémon)                    | Oui ; pokemon.com 2 campagnes sur 2   | Rien vu ici                                 |

Aucun masque ni finition récolté par cette session.

## 7. À garder avant archivage

- `bilans/audit-data-preuves/nao-yoshi-5-articles-avant-28-octobre.json` (165 Ko) : les cinq
  articles. Aussi dans git, voir question 1.
- Dossier temporaire `/private/tmp/claude-1750933457/s/593052091813/scratchpad` (2,1 Go) :
  copies de travail et pages relues, toutes refaisables. Rien à garder.
- `listes-refaites-par-la-sync.patch` (460 Ko) et `proposition-commits.md` : commités
  depuis, plus utiles.

## 8. Archivable ?

**Presque.** Il manque les contrôles de la partie 3, après la prochaine Sync Masters et le
balayage des fiches Atari. Les questions de la partie 5 peuvent partir au
backlog sans retenir la session.
