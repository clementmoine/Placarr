# Bilan : audit Lorcana (28 décembre 2026)

## 1. Demandé

- 20 décembre : audit de nuit de la ligne Lorcana, en lecture seule, rapport dans `docs/backlog/2026-12-21-audit-lorcana.md`.
- 28 décembre : « continue », lu comme : faire les correctifs proposés au § 9 du rapport.
- 28 décembre, session « Backlog reprise » : confirmer les codes promo CardNexus et le masque `1/fr/67`, livrer en patch, préparer trois questions, puis s'arrêter.

## 2. Fait et vérifié

- **Rapport d'audit** : commité (`32bf36b7`), suite CardNexus dans `0500d741`, tous deux par une autre session.
- **Masque `1/fr/67`** : refait par l'extraction du 27 décembre à 21 h 43. Identique dans les deux arbres (même empreinte MD5). Point fermé.
- **Codes promo CardNexus** : confirmés en base pour les 7 séries possédées (P1, P2, P3, P4, PD1, RPH, DIS), qui ont toutes des cotes sous leur propre code. Point fermé. C2, CC2, D23 et Coconut non vérifiés : pas de carte possédée cotée dans ces séries.
- **Sync du 27 décembre** : 3 589 cartes, 251 scellés, `sources` présent dans `last-run.json`. disneylorcana.com : 245 requêtes réussies sur 249, 4 en 404.
- Rien n'a été écrit en base, dans `data/` ni dans le `src/` du dépôt principal. Aucune Sync lancée.

## 3. Commencé, pas fini

Deux patchs dans `pose-2026-12-28/`, à poser dans cet ordre. Vérifié : ils s'appliquent l'un après l'autre sur le dépôt actuel.

**`audit-lorcana.patch`** (sans décision à prendre) :

- les faces s'écrivent dans `cards/{langue}/{set}/{carte}`, le rangement prévu par `docs/data-layout.md` ; rien n'est effacé ;
- Moana et Vaiana (`26/P2`) : une seule fiche donne titre et image, l'autre nom reste cherchable ;
- la Sync ne passe plus deux fois sur cartes, produits et site officiel ;
- un Extract seul ne perd plus les scellés CardNexus (0 au catalogue après celui du 27, 126 au relevé) ;
- « Booster Box Case » devient un carton.
- Fichiers : `docs/backlog/2026-12-21-audit-lorcana.md` ; dans `src/providers/lorcana/lorcanatcg/` : `catalogueHubHooks.ts`, `pipeline/index.ts`, `pipeline/index.test.ts`, `scrape/cards.ts`, `scrape/scrapeLayout.test.ts` (nouveau) ; dans `src/providers/shared/sealedProducts/` : `kinds.ts`, `ingest.test.ts`.

**`audit-lorcana-2-promos-ATTENDRE-ACCORD.patch`** (question 2) :

- crée les promos numérotées que l'éditeur publie, avec l'ADR-064 au statut « Proposé » ;
- fichiers : `docs/ADR.md`, `docs/tcg_support.md`, `scrape/cards.ts`, `scrape/officialCatalogFill.ts` et son test, `scrape/scrapeLayout.test.ts`.

**Tests** : avec les deux patchs ensemble, 142 tests ciblés passent (12 fichiers), types et ESLint propres. **Non fait** : le premier patch seul n'a pas été testé ; la suite complète a été arrêtée avant tout résultat ; le scrape réel sur une copie n'a pas tourné. L'écriture dans le bon arbre n'est testée que par le second patch.

**Prochain geste** : poser le patch 1 quand les Syncs sont finies, lancer les tests ciblés, puis une Sync Lorcana.

## 4. Pas commencé ou signalé en route

- **Image de `26/P2` EN** : `cards/en/7/26-p2/art.jpg` est l'image Moana, sous le titre Vaiana. La bonne image est dans l'ancien arbre (`cards/7/en/26-p2/`). Le patch 1 évite la rechute mais ne remplace pas ce fichier (question 3).
- **11 promos gardent une cote CardNexus prise à la carte de même numéro du set** : `1-23-p1`, `2-17-p1`, `5-7-p2`, `6-9-p2`, `6-25-p2`, `8-29-p2`, `5-6-p3`, `9-9-p3`, `13-16-pd1`, `14-13-pd1`, `10-6-dis`. Le code qui les écarte existe (ADR-061) ; je n'ai pas vérifié pourquoi elles sont encore là. Sans doute pas rafraîchies depuis.
- **Scar (`10-21-p3`) et Jasmine (`10-26-p3`)** : attendent « Réinitialiser » dans l'app. Pas touchés.
- **Prix des scellés CardNexus** : plus bas annonceur sans garde (booster à 100 €, deck à 1 000 €). Écarter ou marquer « indicatif ».
- **5 scellés curés absents du catalogue** : `wilds-unknown-collector_box-de`, `great-hunny-rescue-quest-en`, `great-hunny-rescue-quest-de`, `attack-of-the-vine-quest`, `attack-of-the-vine-quest-de`.
- **Scellés** : `set_code` a plusieurs vocabulaires (`1`, `FC`, `ROTF`…), 36 produits sans `set_code`, doublons entre boutiques (P11) ; aucun code-barres relevé à l'audit (P12).
- **Set 15** : rareté _Illustrious_ et _Collector Booster_, à faire quand LorcanaJSON publie le set (P9).
- **3 cartes sans cote** (`1-81`, `2-68`, `1-27`) alors que lorcards les affiche à 0,02 € : vu le 21 décembre, cause non vérifiée.

## 5. Décisions du propriétaire

1. **`p2-36`** : retire-t-on la finition que tu avais attestée pour Mickey `36/P2`, puisque LorcanaJSON donne maintenant la même (Glitter) sous `1-36-p2` ? **Recommandation : oui.** Le tirage `p2-36` n'est plus au catalogue. Le mécanisme d'attestation reste, avec une liste vide ; ses tests sont à adapter.
2. **Promos officielles** : autorises-tu l'éditeur à créer les promos numérotées que LorcanaJSON n'a pas (ADR-064) ? **Recommandation : oui.** Le compte exact est 19, et non 25 : C2 11 à 14, 19 et 20 ; CC2 1 à 6 ; DIS 5 et 9 à 13 ; P4 1. Les 6 autres sont des Coconut sans référence imprimée dans l'API : à laisser de côté. Effet de bord : C2 15 à 18, connues par Lorcast, changent de clé ; aucune n'est possédée.
3. **Double arbre de faces** : peut-on effacer les 21 786 fichiers de l'ancien rangement `cards/{set}/{langue}` (3,7 Go), qui ont tous une copie au bon endroit ? **Recommandation : oui, avec l'outil commun `relocateSetFirstCardDirs`**, qui garde la version la plus récente et corrige ainsi l'image de `26/P2`. Comparaison faite par nom et taille, pas octet par octet : 3 fichiers diffèrent, tous de `26/P2` EN.

## 6. Données officielles

Source : images et masques Ravensburger, par LorcanaJSON (FR, EN) puis l'API officielle. Branché dans la Sync. Catalogue lu le 28 décembre :

| Langue | Cartes au catalogue | Avec masque officiel | Sans masque | Avec masque de vernis |
| ------ | ------------------- | -------------------- | ----------- | --------------------- |
| FR     | 3 462               | 3 351                | 111         | 353                   |
| EN     | 3 589               | 3 433                | 156         | 355                   |
| IT     | 6                   | 0                    | 6           | 0                     |
| DE     | 0                   | 0                    | 0           | 0                     |
| JA     | 0                   | 0                    | 0           | 0                     |

- **Sans masque, FR et EN** : 103 cartes de Quête (Q1, Q2, Q3) dans chaque langue. Le reste : 8 en FR ; 53 en EN, dont 24 Coconut, 5 P2, 4 C2 et 2 P4. Aucune carte FR ou EN n'a une finition déclarée sans son masque.
- **Aucune face ne manque** pour les lignes du catalogue. 127 tirages n'ont pas de fiche FR.
- **IT** : 6 cartes du set 13 avec finition déclarée mais sans masque.
- **Sur disque, hors catalogue** : DE 162 faces et 127 masques ; IT 236 faces et 205 masques.
- **Reste à récolter** : 19 promos (question 2) ; 6 Coconut sans référence ; DE et IT complets, que LorcanaJSON publie mais que la Sync ne lit pas (P13, nombre de cartes non mesuré). JA : présence chez les sources non vérifiée.

## 7. À garder avant archivage

- `pose-2026-12-28/audit-lorcana.patch` et `audit-lorcana-2-promos-ATTENDRE-ACCORD.patch`.
- `bilans/audit-lorcana-preuves/` (environ 2,4 Mo) : réponses de l'API officielle FR et EN, images Moana et Vaiana, comparaison des deux arbres, sortie des 142 tests, script du scrape sur copie.
- `audit-lorcana-cardnexus.md` (dossier de notes) : note du 20 décembre, constats réglés depuis par `c4ec5c28`.
- Copie de travail `/private/tmp/claude-1750933457/s/365979804241/scratchpad/wt-lorcana`, branche `fix/lorcana-audit`, aucun commit : tout son contenu est dans les patchs. Elle contient une copie de `data/lorcana` (7,8 Go affichés). Peut être retirée une fois les patchs posés ; je n'ai rien effacé.

## 8. Archivable ?

**Oui.** Le travail est dans les patchs et ce bilan. Mes tests et commandes sont arrêtés. Restent à faire par d'autres : poser le patch 1 et poser les trois questions.
