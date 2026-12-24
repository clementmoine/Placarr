# Pokémon providers (soft-nest)

Registry ids stay flat; folders nest by franchise.

| Folder                 | Registry id      | `supplyMode`    | Role                                                                                     |
| ---------------------- | ---------------- | --------------- | ---------------------------------------------------------------------------------------- |
| [`tcgdex/`](./tcgdex/) | `tcgdex`         | `api_live`      | Harvest + enrich + prix (pas de surface print)                                           |
| [`live/`](./live/)     | `pokemontcglive` | `local_catalog` | **Catalogue owner** — picker / check-list / scellés + CDN / APK / foil → `data/pokemon/` |

`pokemontcglive` declares `printGames: ["pokemon"]` ; both use `catalogLifecycle: "living"`.

## Action folders (light densify)

| Pack      | Folders                                                                                                                            |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `live/`   | `cdn/`, `extract/`, `foil/`, `pipeline/` (index + rebuild + sync), `disk/` (live attachments)                                      |
| `tcgdex/` | `disk/` (paper card paths + face choice), `scrape/` (faces + Coleka + harvest), `sources/ccgtrader.ts` (set index, `ingest: none`) |

## Langue des faces papier

Une face ne va que dans le dossier de sa propre langue (`cards/<lang>/…`). Un tirage sans scan dans sa langue reste « sans image » plutôt que d'afficher la carte d'une autre langue.

- **pokemontcg.io** : scans anglais uniquement (`POKEMONTCG_IO_LANGS`).
- **PokéCardex, trous japonais (2026-12-24)** : la zone `/series/jp/<CODE>` couvre e-Card, ADV, PCG, web et les secrètes `sm*p`, que TCGdex, Limitless, Dittobase et alamedyang n'ont pas. `scrape/pokecardex/fillJaFaces.ts` prend `sets_jp/<CODE>/<rang>.jpg?class=hd` pour les seuls tirages JA sans aucune face. Titres français d'un côté, japonais (souvent traduits à la machine) de l'autre : les 20 séries sont déclarées à la main, après contrôle des numéros (tous communs) et des espèces (aucune contradiction). Scans filigranés, gardés par décision du propriétaire (2026-12-24) faute de mieux pour ces séries. Restent vides : `bw8a` (deux séries sources pour un set), `neo2-057`, `neo4-229`.
- **pokemontcg.io, trous anglais (2026-12-24)** : `scrape/pokemontcg/` lit le jeu de données public `PokemonTCG/pokemon-tcg-data` (sans clé), apprend le crosswalk par le contenu (ADR-029) et ne remplit que les tirages EN sans aucune face, avant CardNexus. Mesuré : 745 des 1 538 trous EN se rattachent (galeries `swsh*tg` / `gg` / `sv`, `sm3.5`, `sm7.5`, `ecard2`, `ecard3`, `smp`, `exu`, kits EX). L'ancienne table `POKEMONTCG_SET_STEMS`, jamais lue par la Sync, est retirée : elle donnait au kit HeartGold Raichu les scans du kit EX Latias.
- **Trous EN restants** : absents de pokemontcg.io (kits BW / XY / SM / HGSS / DP, `mep`, `mfb`, presque tout `svp`, Pocket).
- **Sets renumérotés par TCGdex (2026-12-24)** : `cel25cc` et `me05.5c` portent `CC001` / `001`… chez TCGdex, alors que les sources gardent le numéro d'origine de la carte (`4/102`), souvent à la suite du set principal (série `CEL`, `30C`). Le crosswalk partagé les reconnaît par leurs titres (lien `titles`, voir ADR-029) ; deux cartes au même titre restent vides.
- **McDo US 2018 / 2019** : `2018sm` et `2019sm` n'existent qu'en anglais chez TCGdex (`2018sm-fr` et `2019sm-fr` sont d'autres séries). Leur cote se demande donc sur la fiche EN.
- **Limitless Pocket** : `…/pocket/{Set}/{Set}_{nnn}_{LANG}.webp`. Seul le scan de la langue du dossier est demandé. Les `_FR` répondent 403 (vérifié le 2026-11-27 sur A4a, B1 et A3b), donc les tirages Pocket FR restent sans face.
- **CardNexus** : le catalogue `pokemon` est en anglais, `pokemon-japan` en japonais (`cardnexusPrintLanguage`). Les faces passent `sameLanguageOnly` : un tirage FR n'interroge aucun catalogue, un tirage EN ne retombe plus sur le japonais. Les images se téléchargent telles que l'API les sert (`…/p1200.png`, PNG 600×835) : la racine nue répond 404 sur `img.cardnexus.com` (vérifié le 2026-11-27), ce qui faisait échouer tous les téléchargements.
- **Codes d'extension CardNexus** : seuls les codes modernes portent notre identifiant en préfixe (`sv03-obsidian-flames`, `me05-pitch-black`, `sv4a-…` côté JA). Les anciennes extensions ont des slugs sans code (`legends-awakened`, `xy-base-set`, `swsh01-…` zéro-paddé) et ne se rattachent pas : honnêtement vides.
- **Miroir TCGdex** (`fillTcgdexCatalogueFaces`) : ne demande que les (tirage, langue) dont `print_assets.source_url` pointe sur `assets.tcgdex.net/<lang>/` (`listTcgdexLangImageBases`). Avant, il essayait les 3 langues pour chaque tirage (89 472 tâches, ~40 000 en 404 × 6 URL à chaque Sync) ; la rafale faisait répondre 503 au CDN, le disjoncteur s'ouvrait et 15 231 faces disponibles (7 158 EN, 7 377 JA, 696 FR, compté le 2026-11-27) n'avaient jamais été téléchargées.
- **Ordre du miroir TCGdex (2026-11-28)** : même filtré, le miroir (48 847 tâches FR+EN+JA) se fait encore couper par le CDN vers 17 800 tâches (503 → disjoncteur). Trié par set, il n'atteignait jamais `pl1`/`pl2`/`pl3` ni `xyp`, pourtant scannés en FR sur `assets.tcgdex.net` (vérifié sur pl3-1 Absol G et XY150 Yveltal-EX : vraies cartes FR). Les tâches passent maintenant langue par langue, dans l'ordre demandé (FR, puis EN, puis JA) : une Sync interrompue remplit d'abord la checklist FR.

- **Reprise automatique du miroir (2026-11-29)** : le correctif du 23/11 (`e8f212d6`) arrêtait le miroir quand le circuit `api:assets.tcgdex.net` s'ouvrait et annonçait « reprise à la prochaine Sync », mais aucune Sync ne repartait sans clic admin. La reprise est maintenant automatique pour toute la couche réseau (ADR-028) : le circuit qui s'ouvre est noté par `@/lib/http`, et le worker remet la Sync dans la file pour l'heure de réouverture (+30 s). L'étape `paper-faces` est déclarée (`withSyncStep`), donc la reprise ne rejoue qu'elle. Plafond de 6 reprises, et aucune reprise si une Sync attend déjà.

## Session 2026-11-28 — faces FR encore manquantes (1 582)

Mesuré dans l'admin (filtre Français + Sans image) : 1 582 avant, 851 après le miroir FR (Platine, xyp, xy10) et les promos PokéCardex. Reste surtout Pocket (674).

| Groupe                                                     | Tirages | Source FR                                                                                                                                                                                    | Statut                                                                                                                                                                     |
| ---------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pl1` / `pl2` / `pl3` (+ SH, RT, AR)                       | 415     | TCGdex FR (`print_assets`)                                                                                                                                                                   | **done** (miroir FR, 2026-11-28)                                                                                                                                           |
| `xyp`, `xy10` / `xya` variantes `a`                        | ~230    | TCGdex FR (`xyp` 214, `xy10`)                                                                                                                                                                | **done** (miroir FR ciblé, 2026-11-28 : 343 écrites). PokéCardex `PRXY` exclu : son dossier FR mélange des scans anglais (`PRXY/FR/199` = Camerupt Spirit Link en anglais) |
| Pocket `b1`, `b2a`, `a3b`, `a4a`, `p.a`                    | 688     | Aucune : Limitless `_FR` → 403 (même A1), TCGdex `fr/tcgp/{A3b,B1}` → 404                                                                                                                    | **watch**                                                                                                                                                                  |
| `dpp`, `hgssp`, `np`                                       | 83      | PokéCardex `PRDP` / `PRHS` / `PRNI` (alias `pokecardex-series.json`, scans filigranés). Planche des 88 vérifiée à l'œil : 5 HGSS sont anglais (`foreignScans`, jamais téléchargés)           | **done** (2026-11-28)                                                                                                                                                      |
| `ecard2` (H), `exu`, `basep`, `tk.hs.r`, McDo 2021/2022 FR | ~160    | Pas de base FR TCGdex (`fr/ecard/ecard2/H01` → 404), absents de pkmcards.fr. PokéCardex `AQ` numérote ses fichiers autrement (`AQ/FR/148` = 144/147) : pas de rattachement à l'aveugle des H | **recheck**                                                                                                                                                                |

Pièges à ne pas rouvrir :

- **pkmcards.fr** a bien `pl` (130), `rr` (94) et les Vainqueurs Suprêmes, mais sous l'abréviation `sv`, partagée avec 27 promos Écarlate et Violet (`sv-fr-001-ecarlate-et-violet-promos-…`). Rattacher `sv` → `pl3` donnerait des faux positifs. Inutile de toute façon : TCGdex a le même scan FR (identique à l'œil sur pl3-1).
- Les promos `xyp`, `dpp`, `hgssp` et `np` sont absentes de l'index pkmcards.fr.

- PokéCardex publie la liste de ses séries (code + nom FR) dans le HTML de `https://www.pokecardex.com/series` (251 séries). `/api/series` répond 403 : ne pas forcer. Rattachement par nom FR normalisé : 129 / 251 seulement (les promos s'appellent « Promo HGSS » chez TCGdex, « Promos Black Star HeartGold SoulSilver » chez PokéCardex).
- Un dossier `/FR/` PokéCardex n'est pas une garantie de langue : pour les promos jamais sorties en France, il sert la carte anglaise (fichier différent du `/US/`, donc indétectable par empreinte). Toute nouvelle série PokéCardex passe par une planche contact avant d'être branchée ; les exceptions vont dans `foreignScans`.
