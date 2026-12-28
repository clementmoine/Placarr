# Bilan de session : app-magic (28 décembre 2026)

Sujet : l'application Magic: The Gathering Arena. La note du dépôt fait foi :
`docs/backlog/2026-12-27-app-magic-arena.md`.

## 1. Demandé

Par le propriétaire, dans ses mots :

- « Les apps mobiles doivent être inspectées comme pour tcg live et lorcana », puis « demande à des
  sessions de s'occuper de ça » (relayé par la session d'origine). Pour Arena : dire, preuves à
  l'appui, s'il y a des masques de foil par carte, des cartes de profondeur, des shaders de foil,
  des illustrations utiles ; et si Arena couvre des tirages papier que Magic Online ne couvre pas.
- « Oui, télécharge » (27 décembre) : jusqu'à 650 Mo chez Wizards.
- « Tout lire, 420 Mo » (27 décembre) : finir la lecture de tous les calques.
- « continue » (28 décembre).

Par la session d'origine :

- Vérifier que rien n'a été raté dans ce que le jeu télécharge après installation, et écrire une
  partie « Couverture » (vu, non vu, inaccessible sans compte).
- Conclure sur les shaders, puis écrire ce bilan.

## 2. Fait et vérifié

- **Note écrite**, déjà commitée par une autre session : `0e2e6adb`.
- **Non commité** : un seul fichier, `docs/backlog/2026-12-27-app-magic-arena.md` (correction sur les
  shaders, 3 lignes ajoutées, 3 retirées). Copie : `app-magic-outils/note-correction-shaders.patch`.
- Aucun changement dans `src/`, `scripts/` ou `docs/backlog.md`.

Résultats :

- **Verdict : pas de récolte de masques** (`skip`).
- Calques « foil + distorsion » tous lus : 14 283, pour 14 274 illustrations. **Trois** vrais
  masques : Shock, Runaway Steam-Kin, Luminous Bonds. La première version de la note disait zéro,
  sur 387 illustrations : c'était faux, et c'est corrigé.
- Ces trois illustrations servent à neuf tirages papier foil : M19 156, M20 160, AER 98, BBD 184,
  GRN 115, PGRN 115p et 115s, RIX 12, M19 25. Aucun n'a de masque Magic Online.
- **Le jeu n'affiche pas ces masques** : 2 400 programmes PC (1 200 Direct3D, 1 200 GLSL) et 240
  Android chargent la texture, aucun n'utilise le canal foil.
- La profondeur d'Arena ne remplace pas un masque : comparée à Magic Online sur 8 cartes, elle ne
  lui ressemble pas.
- Téléchargé : 1 057 Mo, tous chez Wizards (648 puis 409), sous les deux accords. Les 8 358 paquets
  entiers ont une empreinte juste.

## 3. Commencé, pas fini

**La piste des 36 vitraux Secret Lair (SLD 501 à 536)**, verdict `recheck`, rien n'est posé.

- Les 36 illustrations `_SG` d'Arena portent les noms des cartes SLD 501 à 536, toutes foil, toutes
  absentes de Magic Online. Le fichier `_SG_r` sépare nettement le verre clair et le plomb noir.
- Sept ouvertes sur 36 : six ont le dessin de la carte papier, Gideon (SLD 503) en a un autre. Les
  29 autres n'ont pas été comparées.
- C'est une matière dessinée pour le jeu, pas un masque d'impression.
- **Prochain geste** : une photo ou une vidéo d'une carte SLD 501 à 536 foil, inclinée sous la
  lumière. Si le verre brille et que le plomb reste mat, suivre le plan de branchement de la note.
  Sinon, fermer la piste.
- Coût d'une reprise : 94 Mo pour les 36 en version PC (chiffre de la note), 9 Mo en version Android,
  plus compressée. La version Android n'a pas été comparée au papier.
- Pas de patch : aucun code n'a été écrit.

## 4. Pas commencé ou signalé en route

- La note n'est citée ni dans `docs/backlog.md` (vérifié le 28 décembre) ni dans
  `docs/foil_apk_sources.md`. Je n'avais pas le droit de toucher au premier.
- Comparer les trois masques à une photo des cartes papier : pas fait.
- Non vu : 140 familles de paquets (4 438 paquets, 7 Go : boutique, dos de cartes, compagnons,
  champs de bataille, effets), jugées sur leurs noms. Aucun nom de fichier ne contient « foil ».
- Non vu : l'installeur PC (152 Mo), l'APK, et l'adresse de la liste audio.
- Non essayé : le service qui annonce la prochaine mise à jour. Selon un outil public, il demande un
  compte.
- Observation sur 8 cartes seulement : le masque Magic Online ressemble souvent à l'image en gris,
  personnage assombri. C'est une piste pour les masques calculés, pas une règle.

## 5. Décisions du propriétaire

1. **Effacer les fichiers temporaires d'Arena (partie 7) ?** Recommandation : oui, la note, les
   planches et les mesures suffisent.
2. **As-tu une carte Secret Lair SLD 501 à 536 en foil à photographier ?** Recommandation : sans
   photo, laisser la piste fermée.
3. **Commiter la correction de la note ?** Recommandation : oui, avec le prochain lot de docs.

## 6. Données officielles

| Donnée                      | Source                      | Dans la Sync | Reste à récolter                                                 |
| --------------------------- | --------------------------- | ------------ | ---------------------------------------------------------------- |
| Masques de foil Arena       | serveurs publics de Wizards | non          | rien de conseillé : 3 illustrations, 9 tirages papier            |
| Reflets « vitrail » `_SG_r` | serveurs publics de Wizards | non          | au plus 35 cartes (SLD 501 à 536 sans 503), si la photo confirme |
| Profondeur et distorsion    | serveurs publics de Wizards | non          | rien : ce n'est pas du foil                                      |
| Illustrations               | serveurs publics de Wizards | non          | rien : déformées, les scans Scryfall sont meilleurs              |

**Langues** : ces images ne sont pas séparées par langue dans la liste du jeu ; seuls les textes ont
une liste à part. Les masques Magic Online relèvent de la session masques-magic.

## 7. À garder avant archivage

Rien n'a été effacé. Tailles mesurées le 28 décembre.

**À garder** (environ 46 Mo dans `data/mtg/staging/arena/`, hors dépôt) :

| Chemin                                                         | Taille | Pourquoi                                                                        |
| -------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------- |
| `planches/`                                                    | 10 Mo  | preuves en images, dont `vrais-masques-foil.png` et `vitraux-contre-papier.png` |
| `decoded/`                                                     | 19 Mo  | images décodées, dont un vitrail complet (406568)                               |
| `autres-manifestes/`                                           | 11 Mo  | listes Android, macOS et PC d'octobre                                           |
| `Manifest_a1d32805….mtga` et `android/Manifest_b5db6994….mtga` | 6 Mo   | listes PC et Android lues                                                       |

Déjà copiés à côté de ce bilan, dans `bilans/app-magic-outils/` (232 Ko) : 20 scripts, les mesures de
tous les calques (`mesures-14283-calques.json.gz`) et le patch de la note. Les scripts contiennent des
chemins du dossier temporaire de la session : à adapter avant de les relancer.

**Peut partir, après accord du propriétaire** (environ 1,65 Go) :

| Chemin                                                         | Taille | Contenu                                   |
| -------------------------------------------------------------- | ------ | ----------------------------------------- |
| `data/mtg/staging/arena/bundles/`                              | 710 Mo | paquets PC et base de cartes décompressée |
| `data/mtg/staging/arena/android/bundles/`                      | 472 Mo | paquets Android                           |
| `data/mtg/staging/arena/android/couches/`                      | 72 Mo  | calques lus seuls                         |
| `/private/tmp/claude-1750933457/s/761643022159/scratchpad/sh/` | 401 Mo | shaders extraits                          |

- Les sept vitraux ouverts sont dans `bundles/` (19 Mo). Si la piste reste ouverte, garder ces sept
  fichiers : `404455`, `404456`, `405517`, `406496`, `406523`, `406524` et `406568`, suivis de
  `_CardArt_…`.
- Tout est public chez Wizards aujourd'hui, mais rien ne garantit que cette version y reste.
- Après suppression, mettre à jour la partie « Fichiers gardés » de la note.

## 8. Archivable ?

**Oui.** Rien ne tourne et aucun code n'attend. La correction de la note est dans la copie de travail
et en patch ; les trois décisions de la partie 5 peuvent se prendre sans cette session.
