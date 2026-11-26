# Leclerc — fetch serveur TCDB et Coleka (handoff, 2026-11-26)

But : que la Sync Leclerc récupère elle-même TCDB (rectos, versos, numéros,
noms) et Coleka (listings), pour que **tout ce qui est sous `data/leclerc/`
redevienne rejouable**.

Les fetchers sont maintenant branchés à la Sync : TCDB récolte les galeries et
les images dans le staging avant ledger/install ; Coleka parcourt les pages
accessibles et refuse les pages « Vérification » sans remplacer un cache valide.
Les tests ciblés passent (33/33), le dump golden préservé reproduit les 928
cartes et une galerie TCDB réelle a été vérifiée via Byparr.

La moisson complète n'a pas été lancée : il reste à la déclencher et à comparer
les résultats du corpus réel avec la référence. Les murs Coleka peuvent limiter
les pages réellement rafraîchissables ; le staging et le ledger existants sont
conservés en repli.

Ce document garde le contrat initial et les limites à vérifier. Le transport
(Byparr) est partagé via `src/lib/http/`.

## 1. Ce qui existe déjà

| Pièce                              | Fichier                                                                      | Rôle                                                                   |
| ---------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Liste des 11 sets TCDB Leclerc     | `src/providers/leclerc/tcdbFaces.ts` → `TCDB_LECLERC_SETS`                   | sid, setCode, URL de galerie, numérotation (préfixe, largeur, lettres) |
| Numéro TCDB → numéro catalogue     | `tcdbLeclercCatalogueNumber(spec, n)`                                        | `1` → `001`, sw19 `A`–`H` → `089`–`096`, stickers → `j01`, `c01`       |
| Dump → ledger                      | `parseTcdbGalleryDump`, `writeTcdbLeclercLedger(setCode)`                    | lit `staging/tcdb/gallery.txt`, écrit `sources/tcdb-<set>-faces.json`  |
| Ledger → faces                     | `installTcdbLeclercFaces(index, setCode)`                                    | copie `art.tcdb.jpg` / `back.tcdb.jpg`, cite la fiche ViewCard         |
| Appel dans la Sync                 | `src/providers/leclerc/extract.ts` (après ColleX)                            | ledger puis install, pour chaque opération                             |
| Checklist TCDB via Byparr          | `harvestViaFlare.ts` → `harvestTcdbSet`, `parseTcdbChecklistHtml`            | `httpGet` profil `scrape` sur `Checklist.cfm`                          |
| Téléchargement d'images via Byparr | `src/lib/http/flareSolverr.ts` → `flareSolverrDownloadImages(referer, urls)` | renvoie `{url, buffer, contentType}[]`, filtre les non-images          |
| Listing Coleka                     | `src/providers/shared/coleka/listingFetch.ts` → `fetchColekaListingHtml`     | utilisé par `ledgerSync.ts` et `colekaLeclercFaces.ts`                 |
| Mur Coleka                         | `src/providers/shared/coleka/verifyWall.ts` → `colekaHtmlIsVerifyWall`       | détecte la page « Vérification »                                       |

**Fetch intégré :** le fetcher serveur produit le dump et les images de staging
consommés par le ledger et l'installation existants. L'interface est injectable
pour les tests (`tcdbFaces.test.ts`).

## 2. TCDB — ce que le fetcher doit produire

### 2.1 Fichier `data/leclerc/staging/tcdb/gallery.txt`

Format texte lu par `parseTcdbGalleryDump` :

```text
#<sid> <nom du set TCDB>
<cid> <numéro imprimé TCDB> <nom de la carte> <FB|F|B>
```

- Une ligne `#` par set, suivie d'une ligne par carte.
- `<numéro imprimé>` est **brut** (`1`, `88`, `A`), sans padding. La
  conversion vers le numéro catalogue est faite par `tcdbLeclercCatalogueNumber`.
- Le dernier champ indique les faces présentes : `FB` (recto et verso), `F`
  (recto seul), `B` (verso seul). Exemple connu : marvel21 n° 40 Groot, `F`.
- Une ligne illisible est ignorée, jamais devinée.

Source des champs : la galerie
`https://www.tcdb.com/Gallery.cfm/sid/<sid>/<slug>?PageIndex=N` (10 cartes et
20 images par page). Chaque vignette pointe vers
`/ViewCard.cfm/sid/<sid>/cid/<cid>/…` et son `src` est
`/Images/Cards/Non-Sport/<sid>/<sid>-<cid>Fr.jpg` (ou `Bk`). La présence de
`Fr` ou `Bk` dans les `src` donne `F`/`B`. Le `slug` exact est dans
`TCDB_LECLERC_SETS[].galleryUrl`.

Alternative possible : `Checklist.cfm` (déjà parsé par
`parseTcdbChecklistHtml`) donne le `cid` dans le `href`. Deux pièges dans ce
parseur, à corriger si tu le réutilises :

- il exige un numéro **numérique** (`-(\d+)-`) : les lettres sw19 `A`–`H` sont
  perdues ;
- il **padde** le numéro (`001`) : le dump attend le numéro brut.

La checklist ne dit pas non plus si un verso existe. Il faudra alors tenter les
deux images.

### 2.2 Images `data/leclerc/staging/tcdb/images/<sid>-<cid>{Fr,Bk}.jpg`

- Grand format (préféré, ~525×718) :
  `https://www.tcdb.com/Images/Large/Non-Sport/<sid>/<sid>-<cid>Fr.jpg`.
- Petit format (repli, ~175×240) :
  `https://www.tcdb.com/Images/Cards/Non-Sport/<sid>/<sid>-<cid>Fr.jpg`.
- Le nom de fichier est **toujours** `<sid>-<cid>Fr.jpg` / `Bk.jpg`, quel que
  soit le format récupéré : c'est le nom que lit `installTcdbLeclercFaces`.
- Pour une image qui manque, n'écris rien : l'install la compte dans
  `missingImages` et passe.
- Vérifie la signature JPEG (`FF D8`) avant d'écrire.
  `flareSolverrDownloadImages` filtre déjà les non-images.
- `referer` à passer : l'URL de galerie du set.

Ce qui a été observé pendant la capture Chrome (1 856 images) :

- le grand format commence à être refusé après ~1 000 requêtes rapprochées, et
  le petit format passe encore ;
- un rythme d'environ 1,5 s par image tient longtemps ; après 5 refus d'affilée,
  une pause de 2 min suffit à repartir.

Prévois donc un repli grand → petit format, et une passe de rattrapage qui
retente le grand format sur les images obtenues en petit.

### 2.3 Volumes attendus (contrôle de non-régression)

928 cartes, 11 sets. Chaque set a deux fois plus d'images que de cartes, sauf
marvel21, où il manque le verso de Groot n° 40.

| sid    | setCode  | numérotation                                 |
| ------ | -------- | -------------------------------------------- |
| 457234 | sw15     | `001`…                                       |
| 457236 | sw16     | `001`…                                       |
| 457201 | sw18     | `001`…                                       |
| 465306 | sw19     | `001`–`088`, lettres `A`–`H` → `089`–`096`   |
| 465307 | sw19     | stickers → `j01`–`j18`                       |
| 470099 | marvel20 | `001`–`144`                                  |
| 470102 | marvel20 | stickers → `c01`–`c40`                       |
| 454652 | marvel21 | `001`…                                       |
| 454491 | marvel22 | `001`…                                       |
| 454641 | marvel23 | `001`… (pas de Fixeez `f01`–`f24` chez TCDB) |
| 463876 | marvel24 | `001`… (pas de Fixeez chez TCDB)             |

Le dump vérifié de la capture Chrome est dans
`data/leclerc/staging/tcdb/gallery.txt`. Il sert de **référence** pour un test
golden : le dump produit par le fetcher doit lui être identique ligne à ligne.
Garde-en une copie hors de `data/` avant de lancer la première Sync qui
réécrit ce fichier.

## 3. Coleka — état et ce qu'il reste

Le fetch existe déjà (`fetchColekaListingHtml`, repli Wayback dans
`ledgerSync.ts` → `defaultFetchColekaPage`). Ce qui n'est pas rejouable :

- `data/leclerc/<set>/staging/coleka-faces/listing-0.html`, `listing-1.html`,
  `listing-nbpp.html` sont des **dumps navigateur** (sw15, sw16, sw17, sw18,
  marvel24…). `stagingListingHtml()` dans `ledgerSync.ts` les relit à chaque
  Sync, ce qui les rend nécessaires.
- Le mode `?nbpp=240` n'est jamais en cache côté Cloudflare et déclenche
  toujours le mur « Vérification » (voir l'en-tête de `harvestViaFlare.ts`).
  Les pages simples `?p=N` sont souvent servies depuis le cache.

À faire :

1. Faire passer la pagination Coleka (`?p=1…COLEKA_LECLERC_MAX_LISTING_PAGES`)
   par ton transport, en traitant `colekaHtmlIsVerifyWall(html) === true` comme
   un échec (pas comme une page vide).
2. Écrire le résultat de la Sync dans les mêmes noms `listing-<N>.html`, pour
   que `stagingListingHtml()` les retrouve sans changement.
3. Une fois que la Sync les régénère, les dumps faits à la main ne sont plus une
   source unique : ils redeviennent re-dérivables.

Correction déjà connue (voir `curated/BACK.md`) : Coleka marvel20 `043` a un
libellé faux. La carte est Black Panther, attestée par TCDB.

## 4. Où brancher dans la Sync

- Pas de script : `scripts/` est réservé au dev. Le fetch doit être une étape
  du job `catalogProviderSync` (skill `catalogue-sync`), placée **avant**
  l'appel `writeTcdbLeclercLedger` dans `extract.ts`.
- Injecte le fetch par dépendance, comme `LeclercLedgerSyncDeps`
  (`fetchTcdbSet`, `fetchColekaPage`), pour que les tests tournent sans réseau.
- Chemins via `src/lib/packPaths.ts` : `packStagingDir("leclerc")` pour TCDB,
  `packStagingDir(op.packId)` + `coleka-faces/` pour Coleka.
- Journal admin : une ligne par set (cartes, images grand/petit format, refus),
  dans le style de la ligne TCDB existante d'`extract.ts`.

## 5. Tests et validations

- Parse de galerie TCDB : liens répétés regroupés par `cid`, numéro imprimé
  lu depuis le lien de la carte (pour éviter les ambiguïtés du slug), noms et
  présences `F`/`B`/`FB` testés.
- Fetcher avec transport simulé : repli grand → petit format, rattrapage grand
  format, refus total sans écriture et conservation des autres sets.
- Golden : dump produit identique au dump préservé de 928 cartes / 11 sets.
- Coleka : une page « Vérification » ne remplace pas un `listing-N.html`
  valide déjà présent.
- Validations exécutées : 33 tests ciblés et `pnpm exec tsc --noEmit`.
- La suite complète n'a pas été relancée dans cette session.

## 6. Avant toute moisson complète

- Ne pas lancer une Sync Leclerc complète sans tenir compte du coût réseau :
  la passe de rattrapage grand format est volontairement cadencée.
- Pour la première exécution, comparer `gallery.txt` à la référence et vérifier
  les compteurs `rectos affichés / candidats gardés / versos / sans image /
sans correspondance` dans le journal.
- Les murs Coleka peuvent empêcher une actualisation live complète ; une page
  protégée n'est jamais promue comme listing valide.
