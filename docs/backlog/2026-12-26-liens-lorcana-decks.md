# Liens Lorcana fautifs et decks arrêtés à 15 cartes (2026-12-26)

Relevé fait en lecture seule sur la base, `data/lorcana/` et `data/onepiece/`,
plus trois fiches lorcards.fr / opecards.fr.

## 1. Liens de cartes

Offres de prix des 794 tirages Lorcana cotés, nom de l'offre comparé au nom du
catalogue (FR et EN), puis relecture à la main des écarts :

| Source        | Offres | Fautives | Tirages touchés | Cause                              | État    |
| ------------- | -----: | -------: | --------------: | ---------------------------------- | ------- |
| CardNexus     |  1 521 |  **219** |         **110** | la série promo est ignorée         | corrigé |
| lorcards.fr   |    613 |    **3** |               3 | « 1/35 · Q2 » lu « set 1, n° 35 »  | corrigé |
| PriceCharting |    177 |    **1** |               1 | titre français comparé à l'anglais | corrigé |
| Lorcana.gg    |  1 460 |        0 |               0 |                                    |         |
| Lorcast       |  1 302 |        0 |               0 |                                    |         |
| Play-In       |    111 |        0 |               0 |                                    |         |

Les autres écarts de nom sont des fautes de frappe des sites, un nom abrégé
(« Audrey Ramirez ») ou Moana / Vaiana : même carte. Les 35 liens Lorcast des
liens entre cartes (`relations.sqlite`) n'ont pas de série promo : aucun ne
tombe dans le piège CardNexus.

### PriceCharting : `lorcana:1-20`

- Le contexte ne porte que « Simba - Lionceau protecteur ». PriceCharting
  n'écrit qu'en anglais.
- La recherche rend trois Simba n° 20, tous d'autres séries. La bonne page,
  « Protective Cub », n'y est pas.
- `priceChartingCatalogAlignsWithTitles` accepte « Pride Protector » (proche de
  « protecteur ») et refuse « Protective Cub ». Rejoué avec le titre anglais du
  catalogue : seule la bonne carte passe, et rien n'est choisi si elle manque.
- L'extension n'est jamais comparée : `pickPriceChartingPokemonCardRow` ne
  connaît que le nom de l'étagère (« Lorcana »).
- L'adresse fautive est ensuite gardée et relue en premier.

**Corrigé** (`src/providers/commerce/pricecharting/pokemonCardPrice.ts` et
`index.ts`) : la page se cherche et se juge sur le titre anglais du catalogue,
quel que soit le jeu ; sans titre anglais, les titres du contexte servent comme
avant. L'adresse gardée passe le même contrôle, plus celui du numéro.

Contrôle rejoué sur les 179 liens de cartes en base (177 Lorcana, 2 Pokémon) :
178 gardés, 1 refusé, `lorcana:1-20`.

### CardNexus : toutes les promos

`fetchCardnexusProductForPrintKey` (`src/providers/commerce/cardnexus/match.ts`)
cherche `parsed.set` + `parsed.number` et oublie `parsed.grouping`.
`lorcana:1-21-p1` reçoit donc la carte 21 du premier chapitre. Les 110 tirages
promo cotés par CardNexus sont **tous** faux ; les 684 tirages sans série promo
sont **tous** justes. Le prix affiché est celui de l'autre carte.

**Corrigé** (`src/providers/commerce/cardnexus/match.ts`) : une clé qui porte une
série promo n'est cherchée que dans l'extension dont le code est exactement
cette série. Code inconnu : aucune réponse, donc ni prix, ni image, ni lien. La
règle vaut aussi pour les tirages parallèles One Piece (`eb01-001-p1`), qui auraient
reçu la carte de base.

À confirmer sur la source : les codes de séries promo de CardNexus n'ont pas été
lus (pas d'appel avec la clé). S'ils diffèrent des nôtres, les promos restent
sans prix CardNexus.

### Comment partent les prix déjà faux

Au prochain rafraîchissement de prix de chaque carte. Il part quand le prix a
plus de 24 h et qu'on ouvre la fiche, ou que l'admin rafraîchit l'objet (onglet
Refresh, par lot, filtre par type). Ouvrir l'étagère ne suffit pas. La
source désavoue elle-même l'offre gardée qui venait d'une autre carte (ADR-061,
accord du propriétaire) :

- **CardNexus** : promo dont l'extension relevée est celle du chapitre ;
- **PriceCharting** : page dont le nom ou le numéro n'est pas celui du titre
  anglais du catalogue.

Une panne ou une réponse vide n'efface toujours rien.

Règle rejouée en lecture seule sur les 7 070 offres des cartes en base : 221
retirées, soit les 219 de CardNexus (110 promos sur 110) et les 2 de
`lorcana:1-20`. Aucune autre source ni aucun autre tirage touché.

Images : 2 promos affichent la carte de chapitre prise chez CardNexus,
`lorcana:10-21-p3` (Scar) et `lorcana:10-26-p3` (Jasmine). Le retrait
ne touche que les prix : « Réinitialiser » reste nécessaire pour ces images.

### lorcards.fr : corrigé

Le site écrit les Quêtes `1-35-fr-q2-…` et « 21/35 • FR • Q2 ». Le lecteur
n'acceptait qu'un numéro de chapitre et retombait sur « set-numéro ».

Sur les 3 410 cartes du relevé local, avant puis après :

|                             | Avant | Après |
| --------------------------- | ----: | ----: |
| Rangées sur la bonne carte  | 3 228 | 3 263 |
| Rangées sur une autre carte |    14 |     0 |
| Clé absente du catalogue    |    21 |     0 |
| Sans clé (promos, Quête 1)  |   147 |   147 |

Le relevé déjà sur disque est relu correctement, sans nouveau téléchargement.

## 2. Decks à 15 cartes

**La source ne publie que cela.** La fiche annonce « un bref aperçu », montre 15
tuiles et n'a ni pagination, ni suite, ni appel de chargement. Notre lecture
prend toutes les tuiles.

Ces tuiles ne sont pas toujours des cartes du deck. Quand la fiche contient un
booster, elle montre les cartes les plus chères de l'extension : le deck Simba
& Megara affiche « Ariel 241/204 » à 700 €, et les six decks ST31 à ST36 ont
les mêmes 15 tuiles OP16. Compléter à partir d'elles serait faux.

Les listes complètes existent déjà ailleurs dans l'app :

- **Lorcana** : les 23 decks de la boutique ont leur liste garantie (27 à 31
  cartes), et les liens entre cartes utilisent les decks LorcanaJSON.
- **One Piece** : sur 58 decks, 32 sont connus avec leurs quantités. Pour
  beaucoup, 15 est le vrai nombre de cartes différentes (51 exemplaires).
- Le chiffre « 24 decks sur 58 » venait de la table `product_contents`, qui
  range les tuiles de la boutique. L'app lit la liste garantie, pas cette table.

### Défaut corrigé : l'aperçu passait pour une liste complète

Dès qu'une fiche citait un booster, `ingest.ts` et `curatedContents.ts`
déclaraient le contenu connu et l'aperçu levé. L'admin titrait alors « Liste
complète » sur 15 tuiles. Produits concernés, sans liste garantie :

| Pack                     | Produits |
| ------------------------ | -------: |
| Pokémon                  |      183 |
| One Piece                |       37 |
| Dragon Ball Masters      |       31 |
| Yu-Gi-Oh!                |       14 |
| Lorcana                  |       12 |
| Dragon Ball Fusion World |        7 |

Désormais les sachets restent connus, les tuiles restent un aperçu, et un deck
vendu avec un booster reste incomplet tant que sa liste n'est pas attestée.
Aucun deck actuel n'était touché : tous ceux-là ont une liste vérifiée.

### Decks One Piece encore incomplets

- **ST15 à ST20, ST23 à ST28 (FR), ST08, ST09, ST11, ST36** : 15 cartes connues,
  quantités absentes. Huit (ST19, ST20, ST23 à ST28) ont exactement la même
  liste que l'édition japonaise, dont les quantités sont relevées : piste à
  attester, non appliquée.
- **`starter-deck-12`, `-15` à `-20` (EN)** : la boutique n'en montre que 1 à 9.

### Trois listes One Piece jamais lues : corrigé

`super-pre-release-starter-deck-01` à `-03` avaient leur liste vérifiée (17
cartes, 51 exemplaires) hors du bloc `skus` de
`src/providers/onepiece/curated/products-contents.json`. Elles y sont rangées.

## 3. Ce que la prochaine Sync doit montrer

- **Lorcana** : plus aucun prix lorcards.fr dont l'adresse contient `-35-fr-q2-`
  sur une carte n° 35 d'un chapitre ; ces prix passent sur `lorcana:q2-1` à
  `q2-35`. Les 12 displays repassent en « aperçu ».
- **One Piece** : 37 produits repassent en « aperçu ». Les decks connus passent
  de 32 à 35 sur 58 (les trois « super pre-release »).
- **Prix CardNexus et PriceCharting** : ce n'est pas la Sync mais le
  rafraîchissement des prix (déclencheurs au § 1) qui retire les anciens prix
  faux. Journal : « Offre … retirée ».
