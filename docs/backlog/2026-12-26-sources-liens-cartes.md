# Sources pour relier les cartes entre elles — 2026-12-26

Recherche seulement, aucun code modifié. Contrat visé : `src/types/cardRelations.ts`
(groupes, liens, decks, preuve `source` ou `deduced`).

**Comment lire ce document**

- Tout ce qui figure dans les tableaux a été ouvert ou mesuré le 2026-12-26, sauf la
  mention « **lu ailleurs** ». Les mesures locales viennent de `data/` en lecture seule.
- « Jointure » = part de nos tirages que la source peut rejoindre.
- Statuts : harvest (à brancher), done (déjà sur disque), recheck, watch, skip.
- Limite de débit « non publiée » : garder une requête par seconde au plus.
- Un lien par **nom identique** est `deduced`. Un identifiant ou un champ de la source est `source`.

## Vue d'ensemble

| Jeu                   | Rééditions                                      | Personnages                          | Autres liens                      | Decks                            |
| --------------------- | ----------------------------------------------- | ------------------------------------ | --------------------------------- | -------------------------------- |
| Lorcana               | LorcanaJSON, sur disque                         | nom ; duos dans `names`              | histoire, Shift, sous-types       | 40 listes officielles            |
| Magic                 | `oracle_id`, `illustration_id`                  | tags d'illustration                  | `all_parts`                       | MTGJSON                          |
| Yu-Gi-Oh!             | passcode                                        | archétype ; illustration : non       | Yugipedia                         | YGOPRODeck (tournois)            |
| Pokémon               | aucun identifiant, rapprochement                | `dexId` ; listes d'apparitions       | `evolveFrom`                      | 83 fichiers officiels, Limitless |
| One Piece             | numéro de carte, sur disque                     | nom ; illustration : non             | équipage sur disque, texte à lire | Limitless, site officiel         |
| Dragon Ball Masters   | numéro de carte, sur disque                     | `character`, sur disque              | traits, saga, cartes citées       | Limitless ; officiels partiels   |
| Dragon Ball FW        | numéro de carte, sur disque                     | nom                                  | traits, persos cités              | officiels sans quantités         |
| Heroes                | aucune source trouvée                           | nom + filtre officiel                | capacités                         | aucune liste publiée trouvée     |
| JCC, Lamincards       | aucune source trouvée                           | nom                                  | aucune source trouvée             | JCC : 15 decks sur disque        |
| Naruto Carddass       | même numéro dans plusieurs produits, sur disque | nom                                  | duos dans le nom                  | 10 decks avec quantités          |
| Naruto, autres lignes | variable                                        | nom                                  | Mythos : groupe, village          | Mythos et Card Game : fans       |
| Bleach                | aucune source trouvée                           | nom, seulement les cartes personnage | aucune source trouvée             | 2 decks sur disque               |
| Leclerc               | sans objet                                      | nom                                  | thème de la collection            | sans objet                       |

---

## 1. Lorcana

| Source                                                                                                                 | Champ                                                                    | Exemple réel                                                                 | Couverture                                                                                            | Conditions                                       | Débit                    | Statut      |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------ | ----------- |
| `https://lorcanajson.org/files/current/en/allCards.json` (copie : `data/lorcana/sources/lorcanajson-en-allCards.json`) | `reprintedAsIds`, `reprintOfId`                                          | « Elsa - Spirit of Winter », id 42 → `reprintedAsIds: [1979]` (set 9, n° 43) | 180 cartes de chaque côté ; jointure 3 554 / 3 589 tirages                                            | Community Code de Ravensburger, usage non payant | non publiée ; md5 fourni | done        |
| idem                                                                                                                   | `baseId`, `enchantedId`, `epicId`, `iconicId`, `promoIds`, `variantIds`  | Elsa id 42 → `enchantedId: 207`                                              | 588 / 240 / 108 / 12 / 249 / 7                                                                        | idem                                             | idem                     | done        |
| idem                                                                                                                   | `name`, `names`                                                          | « Flotsam & Jetsam - Entangling Eels » → `["Flotsam","Jetsam"]`              | 714 noms de personnages ; `names` sur 37 cartes                                                       | idem                                             | idem                     | done        |
| idem                                                                                                                   | `story`, `subtypes`, `abilities`, `color(s)`, `cost`, `allowedInFormats` | Elsa : `Frozen`, `Shift 6`, « characters named Elsa », Améthyste, coût 8     | `story` et `allowedInFormats` 100 % ; 359 cartes Shift ; 428 textes citant « named … » ; 193 chansons | idem                                             | idem                     | done        |
| `https://lorcanajson.org/files/current/fr/decks/allDecks.zip` (18 Ko ; `en` aussi)                                     | `name`, `colors`, `type`, `cards[].id/amount/isFoil`                     | « Stitch & Maléfique Deck de démarrage » : `{"amount": 2, "id": 13}`         | **40 decks** avec quantités dont 31 decks de 60 cartes                                                | idem                                             | un seul fichier          | **harvest** |
| `https://api.lorcast.com/v0/cards/1/42`                                                                                | `legalities`, `classifications`                                          | Elsa : `core: not_legal`                                                     | sans gain sur LorcanaJSON ; aucun champ de réédition                                                  | non relevées                                     | non relevée              | skip        |
| `https://play.limitlesstcg.com/api/tournaments?game=LORCANA&limit=5`                                                   | `standings[].decklist`                                                   | tournoi `6a5bb3ad52c24ac2da645aa6` : 8 joueurs, **0 liste**                  | un tournoi essayé                                                                                     | API publique sans clé                            | en-têtes de réponse      | watch       |
| `https://inkdecks.com/robots.txt`                                                                                      | —                                                                        | avertissement contre la reprise du contenu                                   | non mesurée                                                                                           | reprise interdite aux sites concurrents          | —                        | skip        |

1. **Rééditions** : résolu, attesté.
2. **Personnages** : le nom, et `names` pour les duos. Personnages visibles sans être nommés : aucune source trouvée (LorcanaJSON et Lorcast lus champ par champ).
3. **Autres liens** : Shift vers le personnage cité, « named X » dans le texte, histoire, sous-types.
4. **Decks** : 40 listes officielles. Aujourd'hui, nos decks Lorcana s'arrêtent à 15 cartes, car la boutique n'affiche que 15 tuiles. Tournois : pas de source convenable.

**À brancher** : les decks, dans `src/providers/lorcana/lorcanajson/fetch.ts`, à côté du fichier de cartes. Le reste est déjà en local.

---

## 2. Magic

| Source                                                                                                                                                         | Champ                                                                                          | Exemple réel                                                                                                                 | Couverture                                                                                                              | Conditions                                              | Débit                                                                         | Statut      |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------- | ----------- |
| `https://api.scryfall.com/bulk-data` → `all_cards` (219 Mo compressé, **déjà téléchargé par la Sync**) ; fiche testée `https://api.scryfall.com/cards/clu/141` | `oracle_id` (même carte), `illustration_id` (même dessin)                                      | Lightning Bolt, CLU 141 : `oracle_id 4457ed35-…`, `illustration_id 013e7eda-…`                                               | jointure 108 063 / 108 063 : chaque tirage a son URL `scryfall.com/card/<set>/<n°>` ; remplissage des champs non mesuré | gratuit, sans péage, pas de simple republication        | fichiers : illimité ; API : 10/s, 2/s pour `/search`, `/named`, `/collection` | **harvest** |
| idem                                                                                                                                                           | `all_parts[].component`                                                                        | Bitterblossom, 2X2 69 → `token` « Faerie Rogue » ; Lightning Bolt → `combo_piece` « Toralf's Disciple »                      | non mesurée                                                                                                             | idem                                                    | idem                                                                          | **harvest** |
| idem                                                                                                                                                           | `color_identity`, `cmc`, `type_line`, `keywords`, `legalities`                                 | Lightning Bolt : `["R"]`, 1, `modern: legal`, `standard: not_legal`                                                          | non mesurée                                                                                                             | idem                                                    | idem                                                                          | **harvest** |
| `https://data.scryfall.io/art-tags/art-tags-20261226100113.jsonl.gz` (14 Mo, **non téléchargé** ; l'adresse change chaque jour, la lire dans `/bulk-data`)     | tag → illustrations ; `parent_ids`, `aliases`                                                  | par l'API : `art:jace -name:jace` → **129 illustrations** montrant Jace sans le nommer, dont « Avacyn's Judgment » (SOI 145) | 13 356 tags d'illustration listés sur `https://scryfall.com/docs/tagger-tags`                                           | idem ; tags communautaires, sans garantie d'exactitude  | fichier                                                                       | **harvest** |
| `…/oracle-tags/…jsonl.gz` (6 Mo, non téléchargé)                                                                                                               | rôle de la carte (removal, ramp…)                                                              | —                                                                                                                            | 5 486 tags listés                                                                                                       | idem                                                    | fichier                                                                       | watch       |
| `https://mtgjson.com/api/v5/DeckList.json` puis `https://mtgjson.com/api/v5/decks/ArcanisSGuile_10E.json`                                                      | `mainBoard[].count`, `identifiers.scryfallId`, `scryfallOracleId` ; `source` = page officielle | « Arcanis's Guile », 40 cartes : Sage Owl ×2, `scryfallId 1ed89567-…`                                                        | **3 175 decks**, dont 220 Theme Deck, 206 Commander                                                                     | texte de licence MIT sur `https://mtgjson.com/license/` | non publiée ; ≈ 160 Ko par deck, archive complète 265 Mo                      | **harvest** |
| `https://www.mtgtop8.com/format?f=ST`                                                                                                                          | tournois `event?e=95769`                                                                       | page lisible, liste de deck non ouverte                                                                                      | non mesurée                                                                                                             | non relevées                                            | `Crawl-delay: 5`                                                              | watch       |

1. **Rééditions** : `oracle_id`. **Même illustration** : `illustration_id`.
2. **Personnages** : tags d'illustration, y compris ceux qui ne sont pas nommés. Tous les tags ne sont pas des personnages : filtrer par la hiérarchie `parent_ids`, à examiner quand le fichier sera lu.
3. **Autres liens** : `all_parts` (jetons, melds, cartes citées).
4. **Decks** : MTGJSON pour les produits officiels. Nos 981 decks Magic ont **0 contenu** aujourd'hui.

**Pièges** : ne pas relier par le nom. 20 009 noms anglais couvrent 89 830 tirages et des jetons différents portent le même nom. Une carte à plusieurs faces range `illustration_id` dans `card_faces`. Scryfall demande d'utiliser l'`id` d'un tag, pas son libellé.

**À brancher** : garder ces champs dans `src/providers/mtg/harvest/scryfallBulk.ts` (type `ScryfallCard`) et `seedFromScryfall.ts`, au passage déjà fait. Si le fichier du jour est déjà marqué comme lu, le registre d'ingestion saute la relecture : prévoir une relecture forcée. Ensuite, un module `harvest/` pour les tags, un autre pour MTGJSON.

---

## 3. Yu-Gi-Oh!

| Source                                                                                                                    | Champ                                                                                                             | Exemple réel                                                                                                          | Couverture                                                                                                                                                     | Conditions                                          | Débit                   | Statut              |
| ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ----------------------- | ------------------- |
| `data/yugioh/logs/ygoprodeck/cards-tcg.json`                                                                              | `prints[].passcode`                                                                                               | AC18-EN001 → passcode 20228463                                                                                        | **38 614 / 73 555** tirages par numéro (`source`) ; **68 104 (92,6 %)** en ajoutant le nom FR ou EN identique (`deduced`) ; 9 449 cartes ont plusieurs tirages | voir ligne suivante                                 | aucune requête          | **done, inutilisé** |
| `https://db.ygoprodeck.com/api/v7/cardinfo.php?name=Dark%20Magician&misc=yes`                                             | `id`, `archetype`, `card_images[]`, `misc_info.konami_id`, `treated_as`, `formats`                                | Dark Magician : 46986414, archétype « Dark Magician », 9 illustrations, `konami_id 4041`                              | non mesurée pour l'archétype ; 675 archétypes dans `…/archetypes.php`                                                                                          | stocker en local, ne pas pointer les images         | 20/s, sinon blocage 1 h | **harvest**         |
| `https://yugipedia.com/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&titles=Dark%20Paladin&format=json` | `fusion_material`, `mentions`, `supports`, `archseries`, `related_to_archseries`                                  | Dark Paladin : fusion « Dark Magician » + « Buster Blader » ; archétypes liés : les deux                              | une carte testée                                                                                                                                               | CC BY-SA                                            | non publiée             | **harvest**         |
| `https://yugipedia.com/api.php?action=ask&query=[[Mentions::Dark Magician]]\|limit=3&format=json`                         | lien inverse « cité par »                                                                                         | « Amulet Dragon », « Apprentice Illusion Magician »…                                                                  | paginé, non mesuré                                                                                                                                             | CC BY-SA                                            | idem                    | **harvest**         |
| `https://yugipedia.com/api.php?…titles=Card%20Artworks:Dark%20Paladin`                                                    | texte libre sur les illustrations                                                                                 | « three different artworks, all featuring this monster »                                                              | texte non structuré                                                                                                                                            | CC BY-SA                                            | idem                    | watch               |
| `https://db.ygoresources.com/data/card/4041`                                                                              | `cardData.<langue>.prints[]`                                                                                      | Dark Magician : LOB-005 du 2002-08-08                                                                                 | une carte testée ; joint par `konami_id`                                                                                                                       | non relevées                                        | non publiée             | watch               |
| `https://ygoprodeck.com/api/decks/getDecks.php?limit=1`                                                                   | `main_deck`, `extra_deck`, `side_deck` (passcodes répétés), `tournamentName`, `tournamentPlacement`, `pretty_url` | « Radiant Typhoon », Top 4, Geneva WCQ Regional ; preuve : `https://ygoprodeck.com/deck/radiant-typhoon-751103` (200) | 20 decks par réponse, `limit` ignoré                                                                                                                           | point d'accès du site, **absent du guide de l'API** | prudence                | recheck             |
| `https://yugipedia.com/api.php?…titles=Set%20Card%20Lists:Structure%20Deck:%20Yugi%20Muto%20(TCG-EN)`                     | liste officielle                                                                                                  | SDMY-EN010 Dark Magician                                                                                              | un deck testé ; pas de quantités dans l'extrait lu                                                                                                             | CC BY-SA                                            | non publiée             | harvest             |

1. **Rééditions** : passcode, avec `konami_id` comme clé la plus stable. Les illustrations alternatives ont leur propre `id` d'image (46986414 à 46986421 et 36996508).
2. **Personnages** : pas de champ. L'archétype est ce qui s'en approche. Personnages visibles sans être nommés : aucune source structurée trouvée (YGOPRODeck, Yugipedia, YGOResources essayés).
3. **Autres liens** : Yugipedia (fusion, citations, archétypes multiples). YGOPRODeck ne donne qu'un archétype par carte.
4. **Decks** : tournois par YGOPRODeck, structure decks par Yugipedia. Facettes : attribut, type, niveau, liste d'interdictions.

**À brancher** : dans `src/providers/yugioh/ygoprodeck.ts`, d'abord lire le passcode déjà présent dans le journal, puis garder `archetype` et `misc=yes`. Yugipedia dans un module `sources/`, après.

---

## 4. Pokémon

| Source                                                                                                  | Champ                                                      | Exemple réel                                                                 | Couverture                                                                  | Conditions                               | Débit               | Statut            |
| ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------- | ------------------- | ----------------- |
| `https://api.tcgdex.net/v2/en/cards/sm9-170`                                                            | `dexId`                                                    | « Latias & Latios GX » → `[380, 381]`                                        | 11 cartes FR sur 11, de base1 à me01, et 1 JA sur 1 ; pas de mesure globale | code MIT (dépôt `tcgdex/cards-database`) | non publiée         | **harvest**       |
| `https://api.tcgdex.net/v2/fr/cards?dexId=eq:25`                                                        | index inverse                                              | 224 tirages FR de Pikachu en une requête                                     | une requête par numéro de Pokédex et par langue                             | idem                                     | idem                | **harvest**       |
| `https://api.tcgdex.net/v2/en/cards/swsh3-136`                                                          | `evolveFrom`, `stage`, `types`, `legal`, `illustrator`     | Fouinar (« Furret ») : `evolveFrom: "Sentret"`, `standard: false`            | les 2 cartes de stade 2 testées l'ont ; valeur = nom, pas identifiant       | idem                                     | idem                | **harvest**       |
| `https://raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data/master/cards/en/sm9.json`                | `nationalPokedexNumbers`, `evolvesTo`, `attacks`, `artist` | sm9-33 « Pikachu & Zekrom-GX » → `[25, 644]`                                 | sm9 : 155 / 198 (tous les Pokémon)                                          | aucun fichier de licence trouvé          | un fichier par set  | **harvest, figé** |
| `https://raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data/master/decks/en/base1.json`              | `cards[].id/count`                                         | « 2-Player Starter Set » : Diglett base1-47 ×3                               | **83 fichiers** de sets, en anglais                                         | idem                                     | 491 Ko en tout      | **harvest**       |
| `https://www.elitefourum.com/t/list-of-all-pokemon-tcg-cameos-english/31105.md`                         | Pokémon visibles sans être nommés, par set et numéro       | Base Set 78 → Weedle ; Neo Genesis 83 → Snorlax, Koffing, Pikachu, Vileplume | cartes anglaises ; 20 messages sur la première page, total non mesuré       | compilation d'un fan, sans licence       | non publiée         | **harvest**       |
| `https://docs.google.com/spreadsheets/d/18nIkOgqQrHZTz0TrH_gL1e1nL1RcHiCmPF5finAjToY/export?format=csv` | même sujet, plus un onglet « Trainers » pour les humains   | page d'accueil lue : Natu sur Bouffalant (Legendary Treasures)               | un onglet par génération, non ouverts                                       | sans licence                             | —                   | recheck           |
| `https://api.github.com/repos/PokeTCG/research/contents/SharedArtwork`                                  | illustrations partagées entre cartes                       | fichiers `BaseSet2.md`, `EXDeltaSpecies.md`… (contenu non ouvert)            | arrêté en février 2019                                                      | aucune licence déclarée                  | GitHub              | watch             |
| `https://play.limitlesstcg.com/api/tournaments/6ab0e8dee905c1db68746c08/standings`                      | `decklist.pokemon[].set/number/count`                      | Dunsparce TEF 128 ×2                                                         | 10 listes sur 10 joueurs                                                    | API publique sans clé                    | en-têtes de réponse | **harvest**       |
| `https://www.artofpkm.com/`                                                                             | —                                                          | 403, page de vérification                                                    | —                                                                           | —                                        | —                   | recheck           |
| Bulbapedia                                                                                              | —                                                          | 403 (constat transmis, non refait)                                           | —                                                                           | —                                        | —                   | recheck           |

1. **Rééditions** : **aucune source ne donne d'identifiant commun.** Rapprochement possible sur nom + PV + attaques + texte. Essai sur base1, base4 et base6 (342 cartes) : 92 groupes. Il rate Alakazam et Dracaufeu, dont le texte a changé entre ces sets. Le rapprochement reste donc `deduced`, et l'illustrateur identique ne suffit pas à le valider.
2. **Personnages** : `dexId` pour le Pokémon nommé. Pour ceux de l'illustration, le fil Elite Fourum. **Branché le 2026-12-28** : premier message seul, 866 cartes, 1 417 liens « Montre aussi ». Les réponses du fil ne sont pas lues : l'auteur reporte lui-même les ajouts.
3. **Autres liens** : `evolveFrom`, à résoudre par nom dans la même langue.
4. **Decks** : listes officielles sur GitHub, tournois sur Limitless. Les codes de set Limitless (`TEF`) passent par `ptcgoCode`, déjà dans `data/pokemon/sources/pokemontcg-card-index.en.json`.

**Piège** : le README de `pokemon-tcg-data` annonce l'arrêt de l'API le **2027-03-01**. Prendre les decks maintenant et ne pas en dépendre ensuite.

**À brancher** : `dexId` et `evolveFrom` dans `src/providers/pokemon/tcgdex/enrichCardDetails.ts`, qui ouvre déjà la fiche et n'en garde que la rareté et le stade. L'index inverse `?dexId=eq:N` évite de rouvrir 37 146 fiches.

---

## 5. One Piece

| Source                                                                                                                                                       | Champ                                                 | Exemple réel                                                                       | Couverture                                                                                                        | Conditions            | Débit               | Statut              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------- | ------------------- | ------------------- |
| `data/onepiece/logs/punk-records/en.cards_by_id.json` (source : `https://raw.githubusercontent.com/buhbbl/punk-records/main/english/index/cards_by_id.json`) | `card_id` : base, `_pN` autre dessin, `_rN` réédition | `OP01-001` et `OP01-001_p1`, Roronoa Zoro                                          | EN : 5 187 fiches pour 3 004 numéros ; 1 178 numéros à plusieurs versions, 680 dans plusieurs produits, 412 `_rN` | dépôt AGPL-3.0        | 3 fichiers, 4,7 Mo  | **done, inutilisé** |
| idem                                                                                                                                                         | `types`, `colors`, `cost`, `attributes`, `category`   | Zoro : `["Supernovas","Straw Hat Crew"]`, rouge, Slash                             | `types` et `colors` 5 187 / 5 187 ; 174 types                                                                     | idem                  | idem                | **done, inutilisé** |
| `https://raw.githubusercontent.com/buhbbl/punk-records/main/english/cards/569101/OP01-016.json`                                                              | `effect`, `trigger`, `block_number`                   | Nami : « up to 1 {Straw Hat Crew} type card other than [Nami] »                    | absent de l'index sur disque ; un fichier par carte                                                               | idem                  | GitHub              | **harvest**         |
| `https://en.onepiece-cardgame.com/cardlist/?series=569101`                                                                                                   | mêmes champs, page officielle                         | OP01-001, Block icon 1, « Card Information Obtained [OP01] »                       | un produit par page                                                                                               | Bandai                | non publiée         | harvest (preuve)    |
| `https://en.onepiece-cardgame.com/feature/deck/deck_001.php`                                                                                                 | deck conseillé, avec quantités                        | « (Red) Roronoa Zoro » : 14 cartes, x1, x4… et lien `freewords=OP01-001 OP01-006…` | **116 pages** `deck_NNN.php` listées sur `/feature/deck/`                                                         | Bandai                | idem                | **harvest**         |
| `https://play.limitlesstcg.com/api/tournaments/6b226327d3a8bbad6366af72/standings`                                                                           | `decklist.leader/character/event/stage`               | Leader OP17-039 Rocks.D.Xebec ; Streusen OP17-050 ×3                               | **76 listes sur 76 joueurs**                                                                                      | API publique sans clé | en-têtes de réponse | **harvest**         |

1. **Rééditions** : le numéro de carte. Couper `_pN` et `_rN`.
2. **Personnages** : le nom, dont des duos comme « Kid & Killer ». Personnages visibles sans être nommés : aucune source trouvée (champs punk-records et cardlist officielle lus).
3. **Autres liens** : `types` donne équipages et groupes ; `[Nom]` et `{Type}` dans `effect` donnent les cartes citées.
4. **Decks** : Limitless et les decks conseillés. Les decks de démarrage viennent de `print_sets` ; 24 de nos 58 decks s'arrêtent à 15 cartes, comme pour Lorcana. Facettes : couleur, coût, attribut, bloc.

**Piège** : « DON!! » n'est pas un personnage.

**À brancher** : `src/providers/onepiece/punkRecords.ts`. Le type `PunkRecordsCard` ne garde que nom, rareté, image et catégorie ; ajouter `types`, `colors`, `cost`, `attributes`. Aucune requête nouvelle.

---

## 6. Dragon Ball

### 6.1 Masters (`cg`)

| Source                                                                                               | Champ                                        | Exemple réel                                                         | Couverture                                                                            | Conditions             | Débit          | Statut                          |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------- | -------------- | ------------------------------- |
| `data/dragonball/cg/facts.json` (dépôt `https://github.com/vitorjcorreia/Dragon-Ball-Masters-Arena`) | `cardNumber`                                 | BT24-086 et BT24-086-PR2                                             | 8 070 / 8 697 tirages ; 627 manquants, surtout BT30, BT31 et BT32                     | aucune licence relevée | aucune requête | **done**                        |
| idem                                                                                                 | `character[]`, `era[]`, `traits[]`           | BT10-144 : `["Vegeta","Trunks"]` ; BT4-090 Videl, « Goku's Lineage » | 7 490 / 9 001 ; 532 personnages ; 376 cartes à plusieurs personnages                  | idem                   | idem           | **done, inutilisé pour relier** |
| idem                                                                                                 | `skill` : `<Personnage>`, `{Carte}`          | « Destructive Terror Champa » → `<Champa>`                           | 5 531 citations de personnage résolues sur 5 626 ; 1 509 citations de carte sur 2 222 | idem                   | idem           | **done, inutilisé**             |
| idem                                                                                                 | `color`, `energyCost`, `banned`, `limitedTo` | Videl : jaune, 2                                                     | 119 interdites, 34 limitées                                                           | idem                   | idem           | **done**                        |
| `https://www.dbs-cardgame.com/europe-en/cardlist/?search=true&category=428030`                       | tous ces champs, officiels                   | BT30-001 : `Son Goku/Vegeta/Trunks: Future`, « Android 13 Saga »     | une page par série ; BT30 testé, BT31 et BT32 à ouvrir                                | Bandai                 | non publiée    | **harvest**                     |
| `https://play.limitlesstcg.com/api/tournaments/67cae5888f99a44fce346ef7/standings`                   | `decklist`                                   | Amsterdam Regional 2025 : Broly BT27-066                             | 66 listes sur 66 ; peu de tournois                                                    | API publique sans clé  | en-têtes       | harvest                         |

**À brancher en premier** : `src/providers/dragonball/dbscg/harvest/factsStore.ts`, tout est sur disque. Puis BT30 à BT32 par `parse/cardlist.ts`. Decks officiels : 3 de nos 14 decks ont un contenu, aucun n'est complet.

### 6.2 Fusion World (`fw`)

| Source                                                                                                               | Champ                                                                     | Exemple réel                                     | Couverture                                                | Conditions   | Débit          | Statut              |
| -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------------- | ------------ | -------------- | ------------------- |
| `data/dragonball/fw/facts.json` (source : `https://www.dbs-cardgame.com/fw/en/cardlist/detail.php?card_no=FB01-001`) | `cardNumber`, sans `_pN`                                                  | FB01-001 Son Goku                                | 4 823 / 4 835 tirages                                     | Bandai       | aucune requête | **done**            |
| idem                                                                                                                 | `specialTraits` (séparés par `/`), `skills` : `<Personnage>`, `《Trait》` | FB08-075 Whis : « If your Leader is `<Vegeta>` » | traits 2 116 / 2 342 ; 1 125 citations résolues sur 1 218 | idem         | idem           | **done, inutilisé** |
| `https://www.dbs-cardgame.com/fw/en/cardlist/?search=true&category%5B%5D=583110`                                     | cartes du deck FS10                                                       | FS10-01 à FS10-18 lus                            | 14 decks FS01 à FS14 dans le filtre ; **sans quantités**  | idem         | non publiée    | harvest             |
| `https://play.limitlesstcg.com/api/tournaments/6b0715f2e0b5cca158bbd38e/standings`                                   | `decklist`                                                                | 8 joueurs, **0 liste**                           | un tournoi essayé                                         | API publique | en-têtes       | recheck             |

Personnage = nom de la carte. **À brancher** : `src/providers/dragonball/dbsfw/harvest/factsStore.ts`. Décoder les entités HTML restantes (`Frieza&#039;s Army`).

### 6.3 Heroes

| Source                                                               | Champ                                                                                                 | Exemple réel                                | Couverture                                             | Conditions                                 | Débit          | Statut      |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------ | ------------------------------------------ | -------------- | ----------- |
| `data/dragonball/heroes/sources/carddass-dbh.json`                   | `nameJa`                                                                                              | HGD10-37 → `トランクス：幼年期`             | 2 567 tirages, 239 noms                                | Bandai                                     | aucune requête | **done**    |
| `https://www.carddass.com/dbh/cardlist/?search=true&category=133310` | nom, capacité (`cardaction_name`), technique, compétence ; filtres « キャラクター » et « アビリティ » | HGD10-01 孫悟空, « 超サイヤ人 », かめはめ波 | une page par série, déjà moissonnée pour nom et rareté | reprise interdite selon la mention du site | non publiée    | **harvest** |

Rééditions : aucune source trouvée ; pas de numéro commun, et 2 527 tirages partagent leur nom avec un autre. Personnages : le nom, forme après `：` à séparer. Decks : aucune liste publiée trouvée ; un seul pack local a un contenu (6 cartes). **À brancher** : `src/providers/dragonball/dbh/scrape/cardlist.ts`.

### 6.4 JCC et Lamincards

| Source                                               | Champ              | Exemple réel                        | Couverture                                                                   | Statut        |
| ---------------------------------------------------- | ------------------ | ----------------------------------- | ---------------------------------------------------------------------------- | ------------- |
| `data/dragonball/jcc/catalog.sqlite`                 | nom FR             | part1 D-1 et D-36 « Goku »          | 1 686 des 2 382 tirages titrés partagent un nom ; formes entre parenthèses   | done          |
| `data/dragonball/jcc/sources/print-key-aliases.json` | alias de tirage    | `part1-d0004` → `part1-d0004a`      | corrections de clé, pas des rééditions                                       | skip          |
| Scellés JCC locaux (`products.entry_json`)           | `guaranteedPrints` | « Série 1 — Starter Super Saiyans » | 15 decks sur 20 ont une liste, quantité toujours 1 : quantités non attestées | done, partiel |
| `data/dragonball/lamincards/catalog.sqlite`          | nom                | nero 0001 à 0005 « Goku »           | 1 060 / 1 151 tirages en nom partagé                                         | done          |

Rééditions entre séries, liens de texte, decks Lamincards : **aucune source trouvée** dans les relevés locaux (dbzcollection, deckcardmania, Coleka, dragonball-center). Aucun site supplémentaire n'a été ouvert pour ces deux lignes terminées. **À brancher** : les personnages, par le nom seulement.

---

## 7. Naruto

| Ligne et source                                                                                                    | Champ                                                             | Exemple réel                                                    | Couverture                                                            | Conditions                               | Statut              |
| ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------- | ------------------- |
| **Data Carddass** — `data/naruto/carddass/facts-hinokunian.json` (site `https://hinokunian.konohashigure.com/`)    | `editionNote` : `再録` (réédition), `新イラスト` (nouveau dessin) | DN-001T うずまきナルト, 2ᵉ série : `再録`                       | 45 rééditions, 22 nouveaux dessins ; numéros `DN-` et `DT-` seulement | site de fan, aucune licence relevée      | **done, inutilisé** |
| **Carddass** — même fichier                                                                                        | un numéro dans plusieurs produits                                 | 忍-17 : 巻ノ壱, 暗躍の書, 雷鳴の書・風雲の書                    | 478 numéros dans plusieurs sorties : 433 Carddass, 45 Data Carddass   | idem                                     | **done, inutilisé** |
| **Carddass** — `identity.ts` (`grouping`)                                                                          | promo, avant-première, dessins a et b                             | `NI-023` + sigle PROMO                                          | 49 promo, 31 `a`, 23 `b`, 10 avant-première                           | code local                               | done                |
| **Carddass US** — `https://web.archive.org/web/20080523230041/http://www.bandaicg.com:80/naruto/cardlists_s9.html` | nom, type, rareté                                                 | N-US066 « Naruto Uzumaki & Sasuke Uchiha »                      | 1 751 lignes locales ; **ni texte ni traits**                         | archive                                  | done                |
| **Carddass** — decks scellés locaux                                                                                | `guaranteedPrints` avec quantités                                 | série 4 : 40 cartes, 26 lignes                                  | 10 decks et 1 pack avec quantités ; 15 decks en tout                  | sources par produit                      | done                |
| **Shippuden** — `data/naruto/shippuden/sources/carddas-jp-maku.json`                                               | nom                                                               | SHI-075 うずまきナルト＆紫苑                                    | 461 titres, 10 noms de duo ; 4 decks, 0 contenu                       | archive Bandai                           | done                |
| **Kayou** — `data/naruto/kayou/sources/kayou-official-catalog.json` et checklist CapsuleCorp Gear                  | `name`, `idCode`, `rarity`                                        | NRSA04-SE-001L5 Kakashi Hatake                                  | 3 791 tirages, 783 noms, 51 noms contenant `&` ou « and »             | officiel et boutique                     | done                |
| **Mythos** — `https://www.narutomythos.com/en/cards/KS-089`                                                        | `Keywords`, `Group`, texte, coût, puissance                       | Haku : « Rogue Ninja », « Jutsu », groupe Independent, chakra 4 | 448 cartes annoncées                                                  | site de fan, droits réservés             | **harvest**         |
| **Mythos** — `https://www.narutomythos.com/en/decks/gara-yidk3p`                                                   | deck avec quantités                                               | Yashamaru KS-084 ×2, Kankuro SS-048 ×2                          | 17 decks de joueurs sur la page ; aucun tournoi identifié             | idem                                     | watch               |
| **Card Game** — `https://nindodb.com/en/characters`                                                                | personnage → cartes                                               | Naruto Uzumaki : 8 cartes                                       | 3 personnages (seuil de 3 cartes)                                     | fan ; `robots.txt` autorise hors `/api/` | **harvest**         |
| **Card Game** — `https://nindodb.com/en/guides/sasuke-demo-deck`                                                   | deck de démo officiel                                             | N-012 à N-022                                                   | 1 deck ouvert ; quantités non relevées                                | idem                                     | harvest             |
| **Ninja Ranks** — `data/naruto/ninja-ranks/catalog.sqlite`                                                         | nom à tirets                                                      | NR-5 « Naruto-Sakura-Sasuke »                                   | 108 tirages                                                           | Inkworks, Panini                         | done                |
| **Ultra Challenge** — `data/naruto/ultra-challenge/catalog.sqlite`                                                 | nom                                                               | UC-41 « Neji »                                                  | 100 tirages, 25 noms                                                  | Panini ; `laststicker.com` répond 403    | done                |

1. **Rééditions** : attestées pour Data Carddass et Carddass. Mythos : les éditions 1 et 2 de KS1 partagent le numéro (`ks1` et `ks1e2`), déjà en local. Kayou : `idCode` est propre à chaque tirage, aucun identifiant commun trouvé. Shippuden, Ninja Ranks, Ultra Challenge : aucune source trouvée.
2. **Personnages** : le nom. Séparer `＆`, `&` et, pour Ninja Ranks, le tiret. Un nom de technique n'est pas un personnage : limiter aux cartes ninja et client. Personnages visibles sans être nommés : aucune source trouvée.
3. **Autres liens** : groupe et mots-clés pour Mythos. Pour Carddass, les listes officielles relevées ne donnent ni texte ni traits.
4. **Decks** : Carddass sur disque. Ninja Ranks, Ultra Challenge et Data Carddass : pas de deck dans les sources lues. Kayou : aucun deck trouvé.

**À brancher** : le registre Hinokunian dans `src/providers/naruto/narutodatacarddass/harvest.ts` et `src/providers/naruto/narutocarddass/extract.ts`, qui le lisent déjà ; puis Mythos dans `narutomythos/sources/` et NindoDB dans `narutocardgame/sources/nindo.ts`.

**Piège** : la preuve doit pointer la page du produit, par exemple `https://hinokunian.konohashigure.com/cardgamemakino5.html` (200), pas la racine du site.

---

## 8. Bleach (Soul Card Battle)

| Source                                                                  | Champ                 | Exemple réel                                                   | Couverture                           | Statut  |
| ----------------------------------------------------------------------- | --------------------- | -------------------------------------------------------------- | ------------------------------------ | ------- |
| `data/bleach/scb/sources/soul-card-battle-ja.json`                      | `nameJa`, `type`      | S-214 大前田 希千代, « メインソウル »                          | 131 cartes                           | done    |
| `data/bleach/scb/sources/carddass-fr-bleach.json` (archive carddass.fr) | `nameFr`, `type`      | C008 « Bouclier du ciel unique ! », combat                     | 80 cartes                            | done    |
| `src/providers/bleach/bleachscb/curated/products-contents.json`         | decks avec quantités  | Starter « Compagnons » : A-002 ×1, A-003 ×2                    | 2 decks, 33 cartes chacun            | done    |
| `https://tcg-db.nikita.jp/`                                             | base japonaise de TCG | accueil lisible ; `/?t=blc` renvoie l'accueil, `/list/blc` 404 | page des cartes Bleach non retrouvée | recheck |

Rééditions : aucune source trouvée. Personnages : le nom, seulement quand `type` désigne un personnage ; un duo repéré (志波 空鶴＆兕丹坊). Autres liens : aucune source trouvée. La recherche web ne renvoie que d'autres jeux Bleach (Score, Union Arena), à ne pas mélanger. **À brancher** : les 2 decks et les noms, dans `src/providers/bleach/bleachscb/extract.ts`.

---

## 9. Cartes Leclerc

| Source                                                                                                       | Champ                         | Exemple réel                                                                                                                                                   | Couverture                                  | Statut |
| ------------------------------------------------------------------------------------------------------------ | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ------ |
| `data/leclerc/sources/leclerc-*-checklist.json` (Coleka)                                                     | `name`, `aka`, `kind`, `href` | Disney 2025 n° 067 Kristoff, avec `https://www.coleka.com/fr/cartes-de-collection/cartes-de-supermarche/decouvre-la-magie-de-disney-leclerc/kristoff_i1967343` | 12 collections, 25 à 184 cartes             | done   |
| `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=Kristoff&language=fr&format=json&limit=3` | personnage → œuvre            | Q17088661, personnage de l'univers Frozen ; aussi deux prénoms                                                                                                 | à choisir à la main ou par le type d'entité | watch  |

Rééditions et decks : sans objet, aucun signalé dans les checklists. Personnages : le nom, à replier (« Iron Man », « STAR - LORD ») et à limiter : les vaisseaux et cartes de pouvoir (« Courage +5 ») n'en sont pas. Autres liens : même personnage d'une collection à l'autre ; film d'origine absent des checklists. **À brancher** : `src/providers/leclerc/buildFromLedgers.ts`, en dernier.

---

## 10. Pont entre langues : Wikidata

`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=Q757141&props=labels%7Cclaims&languages=fr%7Cen%7Cja%7Cit&format=json`
donne fr « Krilin », en « Krillin », ja « クリリン », it « Crilin », et les œuvres (`P1441`).
Q931 fait de même pour Naruto Uzumaki, avec ses alias. Licence CC0 (**lu ailleurs**).

Utile pour unir un personnage entre packs japonais, français et italiens. Couverture partielle :
« 志波空鶴 » (Bleach) ne renvoie rien. À garder en `watch`, après les liens internes à chaque jeu.

## Lu ailleurs, non vérifié

- Bulbapedia 403 : constat de la session principale, non refait.
- Contenu des onglets du tableur RotomAmiti : décrit par sa page d'accueil et par la recherche web.
- Contenu exact des fichiers de tags Scryfall : décrit par `https://scryfall.com/docs/api/tags`, fichier non téléchargé.
- Tabletop Simulator, CCG Trader et `deckodex/tcg-data` pour Naruto : cités par la recherche web. CCG Trader répond 200 sans cartes dans le HTML ; les deux autres n'ont pas été ouverts.
- Dragon Ball Wiki (Fandom) pour Heroes : non ouvert.

## Impasses

- **Personnages visibles sans être nommés** : trouvés seulement pour Magic et Pokémon.
- **Rééditions Pokémon** : aucun identifiant commun.
- **Decks de tournoi Lorcana et Fusion World** sur Limitless : aucun deck dans les tournois essayés.
- **Accès refusé** : artofpkm.com, tcdb.com, laststicker.com (403), laissés en `recheck` sans contournement.
- `www.dragonballheroes.com` ne se résout pas ; `dbs-cardgame.com/europe-en/cardlist/detail.php` et `/fw/en/deck/` répondent 404.

## Ordre de priorité

Critère : nombre de liens attestés gagnés, rapporté aux requêtes à faire.

1. **Lorcana** — en cours ; y ajouter les 40 decks officiels (un fichier de 18 Ko).
2. **Magic** — 108 063 tirages, quatre réponses avec identifiants, dans un fichier déjà téléchargé.
3. **Dragon Ball Masters et Fusion World** — personnages, traits et cartes citées déjà sur disque, aucune requête.
4. **One Piece** — numéro, équipage et couleurs déjà sur disque ; decks de tournoi complets.
5. **Yu-Gi-Oh!** — passcode sur disque, archétype en une moisson ; Yugipedia ensuite.
6. **Pokémon** — `dexId` et évolutions simples, mais rééditions seulement déduites. Copier les decks avant le 2027-03-01.
7. **Naruto Carddass et Data Carddass** — numéros repris d'un produit à l'autre, mention `再録` (Data Carddass) et decks sur disque.
8. **Naruto Mythos et Naruto Card Game** — jeux vivants, sources de fans.
9. **Dragon Ball Heroes** — personnages et capacités officiels.
10. **Bleach, JCC, Kayou, Shippuden, Lamincards, Ninja Ranks, Ultra Challenge, Leclerc** — personnages par nom ; decks locaux pour Bleach et JCC.

## Branché le 2026-12-26

Dragon Ball (Masters, Fusion World, JCC, Lamincards, Heroes), One Piece, Naruto (huit lignes), Bleach et Leclerc (douze opérations) ont leur `cardRelations.ts`, rejoué par chaque Sync complète.

Reste ouvert :

- **Masters** : la Sync `dbscg` en cours le 2026-12-28 a moissonné la cardlist officielle. Calculés à blanc avec elle, les traits passent de 6 700 à 7 235 tirages : tous les Battle et Leaders. Aucun code à écrire. Les 1 463 restants n'ont pas de trait chez Bandai : 1 050 Extra et 398 Unison sans valeur, 15 jetons absents de la cardlist. L'index sera réécrit à la fin de cette Sync.
- **Decks sans quantités** : les 10 de Fusion World, 9 des 10 de Masters, les 15 du JCC, « La tempête approche » et les 2 starters de la série 5 de Naruto. Les cartes sont listées, la quantité reste vide.
- **Decks de tournoi** Limitless (One Piece, Masters) : non moissonnés.
- **Naruto Carddass séries 16 à 28 : numéros de narutocards.ca faux** : voir la section du 2026-12-28 ci-dessous.
- **Rééditions** Heroes, Kayou, Data Carddass, Lamincards, Ninja Ranks, Ultra Challenge, Leclerc : aucune source ne relie deux numéros.

## Naruto Carddass : numéros faux de narutocards.ca (2026-12-28)

**Corrigé dans le code le 28 décembre, Sync à lancer.** L'écart de titres vu sur la série 24 n'est pas un défaut du français : `s24-n1373` est la même carte dans les deux langues, et les scans impriment « Sasuke Uchiwa » et « Sasuke Uchiha », 忍 1373. C'est notre titre anglais (« Kidomaru ») qui est faux.

**Cause** : à partir des missions de la série 16, narutocards.ca numérote ses cartes à la suite au lieu de reprendre le numéro imprimé. Le relevé `vintage` porte les mêmes numéros.

| Série (ninjas) | narutocards.ca | Collector's Comet et Goat | Numéro imprimé, lu sur un scan |
| -------------- | -------------- | ------------------------- | ------------------------------ |
| s18            | 880-945        | 883-948                   | 883                            |
| s20            | 1004-1068      | 1037-1101                 | 1037                           |
| s22            | 1137-1200      | 1206-1269                 | 1206                           |
| s24            | 1266-1330      | 1358-1422                 | 1373, 1380                     |
| s25            | 1331-1395      | 1423-1487                 | 1423                           |
| s27            | 1461-1528      | 1553-1620                 | 1553                           |
| s28            | 1529-1593      | 1621-1685 (Comet seul)    | 1621                           |

Pour les missions, 585 (s16) et 624 (s17) sont aussi lus sur scan.

**Effet mesuré** sur le catalogue de 12 189 tirages :

- environ 1 100 tirages fantômes, anglais seulement, que ni Comet ni Goat ne connaissent dans la série ;
- environ 900 vrais tirages dont le titre anglais diffère de celui de Comet et de Goat ;
- des liens de personnage absents ou faux sur ces tirages.

Aucune des 227 cartes possédées dans ces séries n'est un fantôme.

**Deux autres défauts trouvés en corrigeant** :

- Les numéros du relevé `vintage` viennent de cette liste, par le nom : ses images étaient donc rangées sous la mauvaise carte (`art.vintage` de `n1373` montrait la 1465).
- Les images Goat et Vintage étaient posées sans leur série. Elles tombaient en série 1 et y créaient environ 2 500 tirages fantômes de plus.

**Correctif** :

- `sequentialNumbers` dans `curated/sources/narutocards-ca.json` nomme les séries 16 à 28 : plus de tirage ni de titre par numéro, sauf cartes US. Pour les packs de tournoi et les tins, le numéro ne guide une image que si le nom est celui de la carte d'origine.
- `assignVintageNarutoDiskIds` apparie les homonymes dans l'ordre du site, à condition que le numéro tombe entre ceux des voisines sûres. Sans cette condition, la 975 de la série 19 recevait le numéro 1006. Sinon la carte reste sans numéro (334 sur 4 362).
- `sources/relocateEnCcgFaces.ts` range les images déjà posées, à la Sync. Seuls les doubles identiques à l'octet sont supprimés ; une image sans carte sûre va dans `staging/<source>/mis-de-cote/`.

**Mesuré sur une copie des vraies données** : 12 614 tirages → 8 644. Sur les 3 970 retirés, Goat ou Comet place 3 900 numéros dans une autre série ; les 70 autres viennent des missions 550 à 584, que seul narutocards.ca annonce. Aucun vrai tirage ne perd sa dernière image. Numéro relu sur 24 scans d'homonymes : 23 justes ; le 24e (la 975) a donné la condition sur les voisines.

**Reste ouvert** : les images japonaises de `cards/ja/s1/` (Suruga, Nikita, Fril) ont pu tomber en série 1 de la même façon ; à contrôler contre les volumes japonais.
