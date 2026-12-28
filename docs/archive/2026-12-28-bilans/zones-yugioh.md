# Bilan : zones de foil Yu-Gi-Oh! (session « zones-yugioh »)

Écrit le 2026-12-28. Note du dépôt : `docs/backlog/2026-12-27-masques-yugioh.md`.

## 1. Demandé

- **Par la session « Backlog reprise », pour le propriétaire (2026-12-27)** : déclarer par rareté et
  par époque la zone qui brille, relue à sa source ; mesurer les cadres ; étudier le nom brillant ;
  servir le masque aux cartes foil ; regarder le rendu dans l'app ; écrire la note avec les comptes.
- **Par le propriétaire, directement (2026-12-28)** : « c'est corrigé ? », à propos du reflet qui
  glissait sous le nom. Réponse : oui, vérifié dans l'app.
- **Par « Backlog reprise » (2026-12-28)** : ce bilan et le point sur les trois « à reprendre ».

## 2. Fait et vérifié

| Quoi                                                                        | Où                                                      | Commit     |
| --------------------------------------------------------------------------- | ------------------------------------------------------- | ---------- |
| Zones par rareté et époque, cadres mesurés, plan, index, dessin des masques | `src/providers/yugioh/foil/`                            | `595a9772` |
| Dates des séries absentes de Fullset.fr et CCG Trader (26 sur 38 trouvées)  | `src/providers/yugioh/sources/yugipediaSets.ts`         | `595a9772` |
| Masque posé sur les cartes, étape de Sync, reflet `flare`                   | `index.ts`, `extract.ts`, `src/effects/yugioh/index.ts` | `595a9772` |
| Reflet qui glissait dans la fiche, **corrigé par une autre session**        | `src/components/HoloCardImage.tsx`                      | `595a9772` |

- `595a9772` est sur `origin/main`. Aucun de mes fichiers n'est en attente.
- 34 547 faces ont un masque (19 944 EN, 14 603 FR), même compte après la Sync du 2026-12-27.
- 2026-12-27 : 565 tests Yu-Gi-Oh! et effets passés, ESLint, Prettier et `tsc` propres, planche de
  84 combinaisons rareté × langue × cadre relue à l'œil.
- 2026-12-28 : 189 tests composants et foil passés. Plein écran revu sur `op11-pt002` : un seul nom,
  reflet en place.
- Ensuite, « app-yugioh » a ajouté les finitions et les cartes débordantes de Master Duel
  (`15eb0025`). Ce n'est pas mon travail, je ne l'ai pas revérifié.

## 3. Commencé, pas fini

Rien, aucun patch. Seule la note du dépôt est à corriger, partie « À reprendre » : le compte des faces
absentes et la description de `dl13` y sont dépassés (voir partie 4).

## 4. Pas commencé ou signalé en route

### Faces françaises absentes du disque : 12 418, et non plus 15 945

Recompté le 2026-12-28 vers 10 h 46, en lecture seule. 35 074 faces françaises notées dans
`catalog.sqlite`. Aucune face anglaise ne manque (39 116). Une Sync Yu-Gi-Oh! tournait : à recompter
quand elle sera finie.

| Source                          | 2026-12-27 | 2026-12-28 |
| ------------------------------- | ---------- | ---------- |
| ScanFlip (`media.scanflip.fr`)  | 12 057     | 12 057     |
| ygocards (`static.ygocards.fr`) | 3 527      | 0          |
| Copies d'images YGOPRODeck      | 361        | 361        |
| **Total**                       | **15 945** | **12 418** |

- Les ygocards sont revenues entre les deux comptes. La Sync du 2026-12-27 au soir en est la cause
  probable, je ne l'ai pas prouvé.
- 258 séries touchées, dont 220 sans aucune face française : `mp25` 450, `ra04` 296, `mrd` 288,
  `mp19` 270. Pour les 12 418, le dossier de la carte n'existe pas.
- Aucune des 12 057 ScanFlip n'a d'image dans notre relevé ygocards.
- Sur les 361 copies, 329 pointent vers un fichier de l'ancien emplacement du projet
  (`sibling:/Users/…/Documents/…`), 31 vers YGOPRODeck, 1 n'a pas d'adresse. Une partie concerne des
  codes portugais (`op13-pt006`) rangés en français.
- 4 405 de ces faces ont déjà un masque : elles brilleront dès que l'image reviendra.
- Non fait : tester les adresses ScanFlip, et voir ce que l'app affiche pour ces cartes (serveur
  saturé, pas de réponse en 30 s).
- Prochain geste : trouver pourquoi la Sync note une face ScanFlip sans écrire son fichier.

### Une seule rareté par code imprimé

- Toujours vrai : `src/providers/yugioh/ygoprodeck.ts`, lignes 266 à 276, garde la première rareté
  rencontrée pour un code.
- Mesuré sur l'API YGOPRODeck le 2026-12-28 : 3 998 codes sur 38 607 existent en plusieurs raretés,
  soit 6 259 raretés perdues. Plus touchées : `ra03` 276 codes, `ra04` 273, `bp03` 220, `bp01` 219,
  `bp02` 212, `ra05` 145.
- Effet : une carte possédée dans une autre rareté reçoit le mauvais foil, ou aucun.
- Prochain geste : garder toutes les raretés du code et laisser choisir celle de l'exemplaire.

### `dl13` n° 018

- Je m'étais trompé hier. La carte est la bonne, « Recherche de Fossiles », mais le scan est celui
  d'un autre tirage : `RA01-FR053`, lisible sur l'image et dans l'adresse ScanFlip (pas FR051).
- Le cas n'est pas isolé : 290 faces françaises viennent du scan d'une autre série, dans 67 séries.
  136 sont sur le disque, 154 absentes. Plus touchées : `op26` 29, `op25` 23, `dl12` 18, `dl17` 18.
- Effet : code, rareté et foil visibles sur l'image ne sont pas ceux de la carte.
- 223 autres faces viennent de la même série sous un autre numéro ou une autre langue, surtout `mamo`
  (126, scans anglais). Je ne les ai pas triées une à une.

### Foil laissé mat ou approché

- Mat : Shatterfoil (29 EN, 287 FR), Grand Master (36 EN), Rare française (3 008, nom illisible sur
  scan), raretés « Blasonnée » et « Ultra Argent » (61 cartes), rareté vide ou inconnue (197 EN,
  2 169 FR).
- Approché : sur Super, Ultra et Secrète, le personnage brille avec le décor. Sur les Ultimate d'avant
  2006 et d'après 2014, tout le dessin brille alors que la source parle d'un foil partiel.
- 12 séries restent sans date, une seule carte foil en pâtit (`25th`).
- Une carte Yu-Gi-Oh! est rognée d'environ 2 % en haut et en bas dans le cadre 5:7 de l'app.
- `MaskLayout` de `foilMask.ts` ne sait pas décrire plusieurs zones ni des filets : le pack a son
  propre dessin.

## 5. Décisions du propriétaire

1. Quand ScanFlip n'a que le scan d'un autre tirage, le garde-t-on ? Je recommande oui, signalé
   comme venant d'un autre tirage, et remplacé dès que le bon existe.
2. Faut-il proposer toutes les raretés d'un même code ? Je recommande oui, avant de retoucher le foil.

## 6. Données officielles

| Donnée           | Source                                                               | Dans la Sync | Reste                        |
| ---------------- | -------------------------------------------------------------------- | ------------ | ---------------------------- |
| Zones par rareté | Yugipedia, révisions citées dans `rarityZones.ts` (wiki, pas Konami) | oui          | 5 raretés sans zone attestée |
| Masques          | calculés depuis ces zones et nos images                              | oui          | faces mates de la partie 4   |
| Dates de série   | Fullset.fr, CCG Trader, Yugipedia                                    | oui          | 12 séries                    |
| Faces anglaises  | YGOPRODeck (gabarit remonté, « Replica »)                            | oui          | 0 absente                    |
| Faces françaises | ScanFlip, ygocards                                                   | oui          | 12 418 absentes              |

Aucun masque officiel Konami dans mon travail. Ceux de Master Duel sont suivis par « app-yugioh » :
`docs/backlog/2026-12-27-app-yugioh.md`.

## 7. À garder avant archivage

Copié dans `bilans/zones-yugioh/`, à côté de ce fichier :

- `faces-absentes.tsv` (12 418 lignes), `faces-autre-serie.tsv` (290),
  `codes-plusieurs-raretes.tsv` (3 998).
- `count.mts` (recompte), `run.mts` (masques seuls), `sheet.mts` et `zoom.mts` (planches). Ils visent
  l'ancien dossier temporaire : chemins à adapter.
- `sheet0.jpg` à `sheet2.jpg`, `zoom.jpg` : contrôle des zones. `dl13.jpg` : la face en cause.

Dans `data/yugioh/`, refait par la Sync : `foil/textures/masks/`, `sources/foil-masks.json`,
`sources/yugipedia-sets.json`. Le reste de mon dossier temporaire
(`/private/tmp/claude-1750933457/s/853609565492/scratchpad`) peut disparaître. Rien n'a été effacé.

## 8. Archivable ?

**Oui.** Le code est poussé. Les points ouverts et leurs listes sont ici. Il reste à les reporter dans
`docs/backlog.md`, qui ne les cite pas encore.
