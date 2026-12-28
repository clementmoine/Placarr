# Bilan : liens Lorcana et decks à 15 cartes (28 décembre 2026)

Session qui a écrit
`docs/backlog/2026-12-26-liens-lorcana-decks.md`, note commitée (`c6eb86ba`) qui
porte tout le détail.

## 1. Demandé

Toutes les demandes sont venues de « Backlog reprise » ; le propriétaire a
seulement écrit « continue » le 28 décembre.

1. Trouver pourquoi des cartes Lorcana ont un mauvais lien, et pourquoi des
   decks Lorcana / One Piece s'arrêtent à 15 cartes.
2. Corriger PriceCharting et CardNexus.
3. Retrait automatique d'un prix faux par sa propre source. Accord du
   propriétaire, relayé : « Oui, automatique ».
4. Le 28 : trancher entre test lent et Mac saturé pour `pipeline.test.ts`.

## 2. Fait et vérifié

**Commité** dans `9a576535f` (27 décembre, commit partagé avec d'autres sessions) :

- lorcards.fr : « 1/35 · Q2 » n'est plus lu « set 1, n° 35 ». Sur 3 410 cartes
  du relevé, cartes mal rangées : 14 → 0 ; clés absentes : 21 → 0.
- PriceCharting : page cherchée et jugée sur le titre anglais du catalogue et
  le numéro. Sur 179 liens en base, 178 gardés, 1 refusé (`lorcana:1-20`).
- CardNexus : une promo n'est cherchée que dans la série qui porte son code.
- Retrait automatique (`disownsStoredPriceOffer`, ADR-061). Rejoué en lecture
  seule sur 7 070 offres : 221 retirées (219 CardNexus sur 110 promos, 2
  PriceCharting sur `lorcana:1-20`), rien d'autre.
- Scellés : un aperçu de boutique ne passe plus pour une liste complète (284
  produits, six packs) ; trois listes One Piece « super pre-release » sont lues.

Tests ciblés, ESLint et `tsc` passaient le 26. Le 28, 27 fichiers de tests sur 28
passent (prix, CardNexus, PriceCharting, gardes) ; le 28e est celui ci-dessous.
`untrackedSourceGuard` et `coleka/priceIndex`, en échec le 26, passent.

**Non commité**, un seul fichier :
`src/providers/shared/cardCatalogue/pipeline.test.ts` (18 lignes), copie dans
`decks-liens-preuves/pipeline-test.patch`. Il est **déjà appliqué** dans le dépôt.
13 cas sur 13 en 6 s, ESLint et Prettier propres.

**Jamais vérifié** : l'app, un vrai rafraîchissement de prix, une Sync.

## 3. Commencé, pas fini : `pipeline.test.ts`

- **Test** : « only=identify rebuild les indexes sans lancer la moisson ». Il
  dépassait ses 15 s, même lancé seul.
- **Cause du délai** : il charge pour de vrai `identifyIndexesStep`, qui importe
  1 095 fichiers (`visualIndexStep` → `resolvePrintFace` → `packOwner` →
  registre de tous les providers), pour un pack fictif sans aucune face.
- **Mesure** : 10,6 s de processeur (6,7 + 3,9) pour 100 s de durée, charge
  autour de 180. Le processus attend presque tout le temps : l'essentiel de la
  durée vient du Mac. Deux réserves : l'import n'était pas fini à l'arrêt (son
  coût complet reste inconnu), et une autre commande à moi tournait en même temps.
- **Verdict** : la saturation explique le dépassement ; le poids de l'import rend
  le test fragile. Durée sur un Mac au repos non mesurée.
- **Correction, déjà écrite** : remplacer cette étape par un double, et vérifier
  qu'elle est appelée une fois pour le bon pack (le test ne le disait pas). Le
  délai n'est pas allongé. Écrite avant la consigne « rien si c'est la charge ».
- **Limite** : plus aucun test ne fait tourner `identifyIndexesStep` en entier.
  `visualIndexStep*.test.ts` couvre l'index visuel, mais ces tests n'ont pas
  fini en 110 s le 28 : résultat inconnu.
- **Prochain geste**, Mac au repos : lancer `visualIndexStep.test.ts`,
  `visualIndexStep.incremental.test.ts` et `tsc` (le mien a été arrêté avant la
  fin), puis commiter le fichier.

## 4. Pas commencé ou signalé en route

- **Prix faux encore en base** (état du 26, non relu depuis) : 110 promos et
  `lorcana:1-20`, soit 112 objets. Ils partent carte par carte, quand le prix a
  plus de 24 h : à l'ouverture de la fiche, ou par l'admin, « Mise à jour de la
  collection ». Ni l'étagère ni la Sync ne le font.
- **Deux images fausses** : Scar `lorcana:10-21-p3` et Jasmine
  `lorcana:10-26-p3`. « Réinitialiser » sur chaque fiche.
- **Codes promo de CardNexus non lus** (clé interdite à cette session). S'ils
  diffèrent des nôtres, ces promos resteront sans prix CardNexus.
- **Decks One Piece incomplets** : ST15 à ST20, ST23 à ST28 (FR), ST08, ST09,
  ST11, ST36 sans quantités ; `starter-deck-12`, `-15` à `-20` (EN) avec 1 à 9
  cartes. Piste : ST19, ST20, ST23 à ST28 ont la même liste que l'édition
  japonaise, dont les quantités sont relevées ; à attester.
- **Prix rattachés à un code-barres** : le retrait automatique ne les juge pas.
  Aucune carte dans ce cas en base.
- `scheduleItemPricesRefreshBatch` n'a aucun appelant : code mort ou branchement
  oublié, non tranché.
- Vu dans la note d'une autre session, non vérifié ici : les liens
  `cardnexus.com/product/<id>` renverraient 404 (`audit-lorcana-cardnexus.md`).

`docs/backlog.md` ne cite pas la note Lorcana / decks : ligne à ajouter au rangement.

## 5. Décisions du propriétaire

1. Garde-t-on la correction de `pipeline.test.ts` ? Recommandé : oui, elle passe
   en 6 s sur le Mac chargé.
2. Lance-t-on « Mise à jour de la collection » sur les cartes, une fois les Syncs
   finies ? Recommandé : oui, c'est ce qui retire les prix faux d'un coup.
3. Autorise-t-on une lecture des codes de séries CardNexus avec la clé ?
   Recommandé : oui, une seule liste à lire.
4. Reprend-on les quantités japonaises pour les huit decks One Piece français ?
   Recommandé : seulement avec une source qui les atteste.

## 6. Données officielles (masques, faces, foils, finitions)

Sans objet : cette session n'a récolté ni masque, ni face, ni foil, ni finition.

## 7. À garder avant archivage

- `decks-liens-preuves/` (ce dossier) : simulation du retrait et rejeu
  PriceCharting avec leurs sorties, analyse des imports (`graph.py`), patch.
- `/private/tmp/claude-1750933457/s/587566084643/scratchpad` (5,5 Mo) : le reste,
  dont `offers.json` (4,3 Mo, offres en base le 26 avant tout retrait). Peut
  disparaître au redémarrage ; se relit depuis la base tant que les prix n'ont pas
  été rafraîchis.

Aucun processus de cette session ne tourne encore. Rien n'a été écrit en base.

## 8. Archivable ?

**Oui**, dès que `pipeline.test.ts` est commité (ou refusé) et que les points des
§ 4 et 5 sont dans le backlog.
