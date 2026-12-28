# Bilan : modèles 3D des cartouches (Vita, Neo Geo, étiquettes du dessus)

Session du 20 au 28 décembre 2026.

## 1. Demandé

- Chercher des modèles 3D pour les supports loose PS Vita et Neo Geo, puis brancher le Neo Geo AES (« go », « Télécharge-le », « Oui, commite », « Oui, pousse »).
- « Il manque sur plusieurs formats de cartouches 3D l'étiquette du dessus nan ? » puis « Il faudra trouver une solution à ce point ».
- 28 décembre : « continue », puis la session principale demande le diagnostic des NES et ce bilan.

## 2. Fait et vérifié

| Travail                                                                                     | Commit                                     | Vérifié                                                                                       |
| ------------------------------------------------------------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------- |
| Modèle Neo Geo AES, étiquette repliée sur le dessus, `neogeocd` séparé de `neogeo`          | `ba8d2c02` (poussé)                        | tests ; vu dans l'app sur la base de test (3 jeux passés en loose puis remis)                 |
| Provider `nescartdb`                                                                        | `3bb3f36e` (commité par une autre session) | tests sur pages enregistrées ; **ne marche pas dans l'app**, voir partie 3                    |
| Dessus de la NES, Mega Drive remise à l'endroit, texture du dessus corrigée (Atari compris) | `2040c5de` (commité par une autre session) | tests ; rendu vu sur une page temporaire avec des photos chargées à la main, supprimée depuis |

### Modèles

| Support     | Source                                                                                                                                                                          | Licence                                                           | Ce qui manque                                                                                                                           |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| PS Vita     | « PS Vita Cart with PCBA Cut », banxian (<https://sketchfab.com/3d-models/ps-vita-cart-with-pcba-cut-1414a76eff9343ceb292420601624a15>), GLB donné par l'auteur au propriétaire | permission de l'auteur, sans attribution requise                  | rien. Rechange : « PS Vita Cart » de true-chainz, CC BY 4.0, compte Sketchfab nécessaire                                                |
| Neo Geo AES | « Neogeo cartridge », ryosama (<https://www.thingiverse.com/thing:3505166>)                                                                                                     | CC BY 4.0, crédité dans `public/models/cartridges/ATTRIBUTION.md` | les 15 mm du fond du dessus restent nus : aucune photo de la fin de l'autocollant. Aucun Neo Geo loose dans la collection (10 complets) |
| Neo Geo MVS | pas de modèle retenu ; candidat : « Neo Geo MVS Cartridge Shell », nnap (<https://www.printables.com/model/1131804-neo-geo-mvs-cartridge-shell>)                                | GPL-2.0, version ultérieure non précisée                          | aucun MVS dans la collection : ne rien faire                                                                                            |

Recherche close. Détail : `docs/backlog/2026-12-21-modeles-3d-vita-neogeo.md`.

### Diagnostic des NES : défaut réel, pas une attente

Base vivante lue le 28 décembre à 10 h 52, sans écriture :

- Les 17 NES (8 loose) sont **déjà** à la révision 13, la révision courante. Le balayage ne les reprendra pas ; les 361 fiches restantes n'en contiennent aucune.
- Aucune n'a de photo NesCartDB. Trois ont pourtant été rafraîchies le 27 décembre (WWF WrestleMania Challenge, Les Chevaliers du Zodiaque, TMHT II).
- Cause constatée : NesCartDB répond à la recherche de l'app par un challenge Cloudflare (403, « Just a moment… »). Sur la base de test, Batman et Captain Spyhawk n'ont reçu aucune photo, et le provider a dépassé ses 20 s à chaque fois.
- Une lecture isolée avec un autre client passe encore. Je n'ai ni contourné le challenge ni changé l'identité du client.
- **Augmenter la révision ne servirait à rien** tant que le site refuse l'app.

## 3. Commencé, pas fini

**Arrêt de NesCartDB au premier refus** (au lieu d'essayer tous les autres titres). Non commité, écrit dans `src/` à 10 h 39 et 10 h 40, avant réception de la consigne :

- `src/providers/nescartdb/fetch.ts`, `resolver.ts`, `nescartdb.test.ts` : **à moi, cohérents entre eux**, à garder tels quels.
- `docs/catalogue_sources_underexploited.md` : NesCartDB passe en `recheck`.
- `docs/backlog.md` : seulement la ligne « NES, Mega Drive, SNES américaine — dessus ». Les autres changements de ce fichier ne sont pas de moi.

Contrôles : typage et lint OK ; 776 tests ciblés passent, 1 échoue (« keeps provider ids out of core object keys too », délai de 15 s dépassé, Mac surchargé), **pas relancé**. Suite complète arrêtée en route à la demande, donc sans résultat ; ses échecs partiels sont dans `modeles-3d-preuves/full2.log` et n'ont pas été analysés.

Patch : `pose-2026-12-28/modeles-3d-nescartdb.patch` (les 3 fichiers et `docs/catalogue_sources_underexploited.md`). Il est **déjà appliqué** dans la copie de travail : ne pas le reposer.

Prochain geste : relancer ce test au calme, puis commiter ces 5 fichiers (pour `docs/backlog.md`, ma ligne seulement).

## 4. Pas commencé ou signalé en route

- Bande de titre du dessus, sans source : NES (NesCartDB bloqué), Mega Drive, SNES américaine. Sega Retro : challenge Anubis, non contourné.
- Dessus non vérifié : DS, 3DS, Switch, PSP, Vita, Famicom.
- SNES européenne : l'étiquette à plat est étirée d'environ 15 % en hauteur (rapport 2,871 contre 2,489). Pas corrigé, **pas encore dans le backlog**.
- « Captain Spyhawk » est le nom de la fiche ; les sources disent « Captain Skyhawk ». Non modifié.
- Base de test `placarr_test` : Batman et Captain Spyhawk y ont été rafraîchis, 2 jobs de prix y restent en attente. Sans effet sur la base vivante.

## 5. Décisions du propriétaire

1. **Neo Geo CD** : plus rien à trancher sur le principe, la séparation est faite et poussée (`ba8d2c02`) : « Gardes-tu le Neo Geo CD comme plateforme à part, sur disque ? » Recommandation : oui, sinon un CD loose s'afficherait en cartouche.
2. **Dessus des NES** : « Veux-tu demander à NesCartDB l'autorisation de lire ses photos ? » Recommandation : oui ; sinon, laisser le dessus vide.

## 6. Données officielles

Sans objet : aucune carte dans cette session.

## 7. À garder avant archivage

Copié dans `bilans/modeles-3d-preuves/` :

- `negeo_cartridge.stl` (582 ko) : **source du modèle Neo Geo**, nécessaire à `scripts/build-neogeo-cartridge.mjs`, ailleurs seulement dans un dossier temporaire. SHA-256 `66d46988…57a267`.
- `refresh.log`, `refresh.ts`, `run.sh` : l'essai sur la base de test.
- `full2.log` : suite complète interrompue.

Dossier temporaire (43 Mo), le reste peut se perdre : `/private/tmp/claude-1750933457/s/482777534701/scratchpad`.

## 8. Archivable ?

**Oui**, une fois les 5 fichiers de la partie 3 commités et l'étirement de la SNES européenne noté dans le backlog.
