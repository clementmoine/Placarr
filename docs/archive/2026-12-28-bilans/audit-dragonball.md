# Bilan : audit Dragon Ball (28 décembre 2026, 10 h 50)

Session : `audit-dragonball`. Rapport complet : `docs/backlog/2026-12-21-audit-dragonball.md`.

**À savoir d'abord** : le lecteur de pages officielles écrit ici ne concerne que **Heroes**
(carddass.com). Il n'apporte rien pour Masters ni Fusion World, dont les pages officielles
sont déjà lues par leur propre Sync.

## 1. Demandé

- Nuit du 20 au 21 décembre : audit en lecture seule de Masters, Fusion World, JCC, Heroes
  (sets, cartes, langues, scellés, Sync, prix, identification), avis sur Super Divers, et ce
  qu'il faut pour compléter Heroes.
- 28 décembre : « continue », compris comme : traiter la liste de correctifs du rapport.
- 28 décembre, session « Backlog reprise » : finir le lecteur en patch, puis s'arrêter et écrire ce bilan.

## 2. Fait et vérifié

- **Rapport d'audit** : commité par une autre session (`32bf36b7`). Mise à jour du
  28 décembre **non commitée**.
- **Lecteur Heroes** : **non commité**, écrit dans l'arbre, copie dans
  `pose-2026-12-28/audit-dragonball.patch`. Le patch correspond exactement à l'arbre : il est
  **déjà posé**, ne pas le réappliquer. Fichiers :
  - `src/providers/dragonball/dbh/cataloguePack.ts`
  - `src/providers/dragonball/dbh/index.test.ts`
  - `src/providers/dragonball/dbh/printKey.ts`
  - `src/providers/dragonball/dbh/install/fromLedgers.ts`
  - `src/providers/dragonball/dbh/scrape/cardlist.ts`
  - `docs/tcg_support.md` (une ligne), `docs/backlog/2026-12-21-audit-dragonball.md`
- **Écriture dans `src/` à 10 h 42 min 47**, donc après l'interdiction de 10 h 40, dont je n'avais
  pas encore connaissance. Elle a pu provoquer une coupure de plus des Syncs ; non vérifié.
- Vérifié :
  - les 57 pages de cartes téléchargées donnent 6 756 cartes, 6 756 identités distinctes, aucune collision ;
  - tests `dbh/` : 20 réussis sur 21 dans une copie isolée ; l'échec venait d'un fichier de `data/`
    absent de cette copie. **C'était avant l'ajout des cartes duo.**

## 3. Commencé, pas fini

- **Non vérifié**, contrôles arrêtés sur consigne :
  - le cas des cartes duo et son test (18 cartes à deux personnages), écrits mais jamais exécutés ;
  - le typage (`tsc`), qui n'a pas rendu de résultat, et ESLint sur la version finale ;
  - le passage complet relevé puis index vers un dossier temporaire, arrêté pendant le relevé
    (aucune série en échec dans le journal) : l'écriture dans l'index n'a donc pas été vue.
- Prochain geste, quand le Mac est libre :
  1. `pnpm vitest run src/providers/dragonball/dbh --maxWorkers=1`, puis typage et ESLint ;
  2. Sync Heroes depuis l'admin. La ligne est « terminée », la Sync automatique n'y passe que de
     loin en loin : il faut la lancer à la main. Environ 6 700 images à télécharger une par une,
     pour une limite de 2 h. Les cartes sont écrites avant les images : une coupure garde les cartes.
  3. Contrôle attendu : environ 9 200 cartes au lieu de 2 567, aucune sans lien source.

## 4. Pas commencé ou signalé en route

- **Prix** : dbscards.fr ne donne aucun prix pour FB11, FB12, FS13, FS14, BT32 (listes relues
  du 26 au 28 décembre). Heroes n'a aucune source de prix.
- **Scellés** : aucun produit FB12, FS13, FS14, BT32, EX25 ; « 2nd Anniversary Set » Fusion World
  absent au 20 décembre. Sans contenu : 217 produits Masters sur 371, 83 Fusion World sur 163,
  65 Heroes, 39 JCC, 7 Lamincards (ces trois derniers au 20 décembre, Heroes revu le 28).
  59 produits Fusion World et 87 Masters sans code de set.
- **Heroes** : le contenu des 65 scellés reste à saisir ; les noms de sets s'affichent en code
  (`SH1`) ; dos provisoire ; faces de 172×251, sans mieux sur ce site.
- **JCC** : 1 920 cartes sur 2 782 sans lien source (20 décembre).
- **Sources muettes** à la Sync Masters du 25 décembre : `static.dbscards.fr` (6 088 réponses 404)
  et `vitorjcorreia.github.io` (1 045). L'adresse est à vérifier avant de conclure.
- **À venir chez Bandai** : ST02 (15 janvier 2027), FB13 et FS15 (12 mars 2027).
- JCC et Lamincards n'ont jamais été comparés à leur source en ligne par cette session.

## 5. Décisions du propriétaire

1. Lancer la Sync Heroes après les contrôles du point 3 ? **Oui.**
2. Créer une ligne Dragon Ball Super Divers (13 vagues, produits en boutique, toujours vivante) ?
   **Oui, après Heroes** : https://www.dbsdv.com/cardlist/
3. Valider l'ADR-049 (les anciens packs passent à l'index commun) ? **À trancher avant tout
   gros chantier sur Masters ou Fusion World**, sans urgence.

## 6. Données officielles

### Masters et Fusion World : rien de nouveau par ce lecteur

Titres et faces déjà branchés dans leur Sync (www.dbs-cardgame.com), mesurés dans `data/` le 28 décembre :

| Ligne        | Cartes | Titre et face, par langue | Textes de règles (`facts.json`)                  | Zones brillantes     |
| ------------ | ------ | ------------------------- | ------------------------------------------------ | -------------------- |
| Masters      | 8 698  | EN 8 685, FR 7 429        | 9 001 fiches (langue `en`, relevé du 2026-12-28) | aucune sur ces pages |
| Fusion World | 4 835  | EN 4 819, JA 3 440        | 2 342 fiches (langue `en`, relevé du 2026-12-26) | aucune sur ces pages |

- « Face » = une adresse d'image dans l'index, pas forcément un fichier propre sur disque.
- **Les textes Masters ne sont pas officiels** : `facts.json` cite `dragon-ball-masters-arena`, en
  anglais seulement. Sur 8 697 cartes : 7 669 exactes, 401 héritées d'une autre version, 627 sans
  texte (dont BT30-016). Je n'ai pas vérifié si les pages Bandai FR et EN permettraient de les remplacer.
- Les textes Fusion World viennent bien du site officiel (`cardlist/detail.php`), en anglais
  seulement : le japonais n'est pas récolté.
- Les fiches de textes se comptent par numéro et non par carte : les deux colonnes ne se comparent pas.
- Pages officielles : pas de Fusion World en français. Les images Masters font 260×363 et
  portent SAMPLE ; Fusion World 600×838 (`docs/dragon_ball_super_card_game.md`).
- Je n'ai vu ni masque, ni foil, ni zone brillante sur les pages que j'ai lues. Les applications
  Bandai relèvent de la session « Inspecter les applications Kayou et Bandai ».

### Heroes : ce que le lecteur apporte (japonais seulement)

| Source officielle                       | Cartes    | Dans le pack aujourd'hui |
| --------------------------------------- | --------- | ------------------------ |
| Super DBH, 53 séries (promos comprises) | 5 863     | 0                        |
| Promos DBH GM, JM, GDM                  | 819       | 0                        |
| **Total à récolter**                    | **6 682** | **0**                    |

- Par carte : code, nom japonais, rareté, série, face 172×251, page source.
- Lien source ajouté aussi aux 2 567 cartes déjà là, qui n'en ont aucun.
- **Lu sur les pages, mais pas récolté** : HP, puissance, garde, technique et capacités, en japonais
  (technique présente sur les 5 863 cartes Super DBH).
- Zones brillantes : aucune.
- Branché dans l'étape `scrape` de la Sync Heroes ; jamais lancé sur le vrai pack.

## 7. À garder avant archivage

- `bilans/audit-dragonball/pages-carddass-2026-12-28.tgz` (2 Mo) : 58 pages officielles (23 Mo
  décompressées) et les scripts qui les ont prises et analysées.
- `bilans/audit-dragonball/e2e.log` : journal du passage arrêté.
- `pose-2026-12-28/audit-dragonball.patch` : copie du code.
- Le scratchpad de la session (`/private/tmp/claude-1750933457/s/309789304604/scratchpad`) n'a rien
  d'autre d'utile. Rien n'a été effacé, sauf ma propre copie de travail du dépôt, dont le
  contenu est dans le patch.

## 8. Archivable ?

**Oui.** Tout ce qui sert est dans l'arbre, le patch ou ce dossier. Deux conditions pour ne rien
perdre : que les sept fichiers du point 2 soient commités, et que les contrôles du point 3
soient faits avant ce commit.
