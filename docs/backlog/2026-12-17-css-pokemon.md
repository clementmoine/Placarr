# CSS Pokémon : état, sources et plan (2026-12-17)

Étude demandée par le propriétaire : un foil CSS propre pour chaque effet, tiré
de Simey puis de la communauté, récupéré au Sync et non recopié ; et vérifier
qu'aucun site officiel ne publie mieux. Aucun code n'est modifié ici.

> **Fait le 2026-12-17** (plan du §6, points 1 à 5) : voir
> [foil_css_sources.md](../foil_css_sources.md) et l'ADR-055. Les §1 et §2
> décrivent l'état d'avant.

## 1. Conclusion

- **Le problème est chez nous, pas dans les sources.** Les styles de Simey
  nomment la rareté de 93 % des cartes brillantes de TCG Live (16 219 sur
  17 369, anglais). Nous donnons le bon style à 39 % d'entre elles.
- **Cause principale** : Simey range ses styles par **rareté**, nous par
  **effet Unity**. Un effet couvre plusieurs raretés, et la table
  `LIVE_FINISH_CSS` a été remplie à l'œil.
- **Aucun site officiel Pokémon** lu ne publie d'effet brillant réutilisable.
- **Aucune adaptation CSS trouvée** pour les effets que Simey n'a pas. La
  communauté recopie Simey ; les vrais ajouts sont en GLSL.

## 2. Ce que nous avons

- Environ 2 700 lignes de styles écrits à la main (`holoShadersPokemon.ts`,
  `holoShadersSimey.ts`). Le Sync télécharge déjà les CSS de Simey, mais
  seulement « pour référence » : rien ne les lit.
- **36 styles sur 88 ne servent à aucun effet** (`swSecret`, `svUltra`,
  `crackedIce`, `sunBeam`, `tinsel`…).
- 8 styles sur 20 comparés ont une couche en `soft-light` que le fichier de
  Simey correspondant n'a pas à cet endroit : `secretRare`, `shinyRare`,
  `shinyV`, `vFullArt`, `vStar`, `exFullArt`, `sunPillar`, `flatSilver`.
  Comparaison limitée aux modes de fusion ; filtres et dégradés passent par des
  variables et restent à comparer.
- `foil_css_sources.md` ne correspond plus au code (`Galaxy`, `SwHolo`,
  `SunBeam`).

Plus gros écarts entre le style donné et celui de la rareté (cartes, anglais) :

| Effet, rareté                         | Cartes | Aujourd'hui       | Chez Simey                   |
| ------------------------------------- | ------ | ----------------- | ---------------------------- |
| `Rainbow`, reverse                    | 2 438  | rainbow-holo      | reverse-holo                 |
| `SunBeam`, reverse                    | 1 891  | v-regular         | reverse-holo                 |
| `SunPillar`, illustration rare        | 627    | ex-regular        | illustration-rare            |
| `SvHolo`, rare                        | 367    | v-star            | regular-holo                 |
| `SunPillar`, V                        | 314    | ex-regular        | v-regular                    |
| `SunPillar`, ultra rare               | 314    | ex-regular        | ex-full-art                  |
| `SunLava`, rare holo                  | 280    | shiny-v           | regular-holo                 |
| `SvUltra`, illustration spéciale rare | 242    | v-full-art        | ex-special-illustration-rare |
| `SwSecret`, rare rainbow              | 179    | secret-rare       | rainbow-holo                 |
| `CrackedIce`, rare (decks à thème)    | 77     | illustration-rare | regular-holo                 |

Le style illustration rare va donc à des decks à thème, et pas aux
illustrations rares.

## 3. Simey

Deux dépôts, GPL-3.0 comme Placarr, déjà suivis par le Sync :
[pokemon-cards-css](https://github.com/simeydotme/pokemon-cards-css) (22 styles,
Épée et Bouclier) et
[pokemon-cards-151](https://github.com/simeydotme/pokemon-cards-151) (11 styles,
Écarlate et Violet). La branche `f-foil-effects` n'a rien de plus. Six styles ne
sont pas repris chez nous, dont `ex-special-illustration-rare`,
`trainer-full-art` et `shiny-vmax`.

**Ils se lisent automatiquement**, comme le site Lorcana : les sélecteurs
portent la rareté (`[data-rarity="illustration rare"]`), les couches sont
`.card__shine`, `:after`, `:before` et `.card__glare`.

## 4. Communauté

Méthode : les 844 copies (forks) des deux dépôts, dont 103 modifiées depuis leur
création ; recherche dans le code public des noms de variables propres à Simey,
pour trouver aussi ceux qui ne le citent pas ; 509 dépôts comparés fichier par
fichier. Limites : GitHub seulement, au plus 300 résultats par recherche.

| Projet                                                                    | Licence                            | Apport                                                                                              |
| ------------------------------------------------------------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------- |
| [holodex](https://github.com/annminn104/ncam.dev)                         | MIT annoncé, dérivé de Simey (GPL) | Portage complet en shader ; écrit que la Master Ball reprend la Poké Ball en changeant deux masques |
| [pokebox](https://github.com/selop/pokebox)                               | MIT, inspiré de Simey              | GLSL : Master Ball, Téracristal, chromatique rare, illustration spéciale rare. Images de malie.io   |
| [foilkit](https://github.com/cheyras/foilkit)                             | MIT, données CC0                   | 45 motifs GLSL et des mesures sur cartes réelles : cracked ice, tinsel, cosmos, confetti…           |
| [pokemon-cards-webgpu](https://github.com/jeantimex/pokemon-cards-webgpu) | GPL-3.0                            | Simey en WebGPU, chaque effet expliqué                                                              |
| [cards-css](https://github.com/kongyo2/cards-css)                         | MIT                                | 14 styles CSS génériques, pas des effets Pokémon                                                    |
| [poke-tcg](https://github.com/kblauer/poke-tcg)                           | aucune : lecture seule             | Fenêtres d'illustration mesurées pour les cartes 1999-2007                                          |

**Ajout du 2026-12-17, recherche web hors GitHub** (CodePen, npm, blogs) :

- [holofoil](https://github.com/AkshitTiwarii/holofoil) — MIT, créé le
  2026-12-12, trop récent pour la première recherche. 273 finitions en CSS, dont
  `cracked-ice`, `shattered`, `confetti-foil`, `sunburst`, `galaxy`. Publié en
  feuilles (`dist/css/*.css`), accepte un masque. Motifs génériques, pas mesurés
  sur des cartes Pokémon. Structure simple (motif × spectre × `color-dodge`) : le
  motif peut être une plaque TCG Live au lieu du sien.
- [prismo](https://github.com/Tmauc/prismo) : reprend les styles et images de
  Simey, rien de nouveau. [card-foil](https://github.com/sawyerWeld/card-foil) :
  quatre palettes génériques.
- Vus dans les résultats, code non lu :
  [mintholo](https://github.com/HikariOri/mintholo),
  [foilsmith](https://github.com/Tryptophan/foilsmith).

**Ajout du 2026-12-17, liste d'une autre IA vérifiée dans le code** :

- [hover-tilt](https://github.com/simeydotme/hover-tilt) (Simey, MIT) : effets
  « simplifiés », dit l'auteur, moins complets que ses deux autres dépôts. Un
  apport : la Master Ball gravée, avec les images `mph.foil` et `mph.etch` de
  TCG Live. Nos 167 cartes `sph` / `mph` de `sv8-5` sont marquées gravées
  (`Etched`), et la feuille 151 ne lit pas leur gravure.
- [TCGdex](https://github.com/tcgdex/cards-database/blob/master/interfaces.d.ts) :
  `variants_detailed[].foil` nomme la finition **imprimée** de chaque variante
  (`tinsel`, `cosmos`, `cracked-ice`, `energy`, `starlight`…). Champ facultatif,
  pas lu chez nous ; couverture à mesurer.
- Rien de neuf en CSS : forks JackEngineer et dplaia (styles inchangés).
  daniel-ilett est un shader Unity. treetcard.com non lu (contrôle anti-robot).

Pour les effets absents de Simey, le meilleur appui est foilkit (motif) et notre
propre shader Live (structure, textures).

## 5. Sites officiels

Feuilles de style et scripts lus le 2026-12-17 : tcg.pokemon.com (toutes les
extensions et galeries liées depuis l'accueil), pokemon.com,
tcgpocket.pokemon.com, 30.pokemon.com, pokemon-card.com, asia.pokemon-card.com,
pokemon.co.jp, nintendo.com.

- **tcg.pokemon.com** : une bande blanche qui traverse la carte toutes les 5 s
  (`cardShimmer`, `luminosity`), la même pour toutes. Ni masque, ni réaction au
  pointeur, ni distinction de rareté.
- Les pages récentes chargent du WebGL ; le code ne cite ni foil, ni holo, ni
  inclinaison.
- **pokemon-card.com** : des images posées en `screen` autour des cartes.
- **Non lus** : pokemoncenter.com (accès refusé), les pages chargées plus loin.

Rien d'équivalent au visualiseur Lorcana.

## 6. Plan proposé

1. **Choisir le style par rareté.** L'effet Unity reste pour le WebGL. Le CSS
   suit la rareté et la variante de la carte (`live_cards.rarity_code`,
   `variant`), comme Simey. Seule table écrite : les synonymes (`2R` → double
   rare). Corrige les écarts du §2 sans nouveau style.
2. **Lire les CSS de Simey au Sync**, comme Lorcana : un lecteur extrait couches,
   variables et rareté vers un fichier de recettes. Les copies à la main
   disparaissent, et une mise à jour de Simey arrive toute seule.
3. **Garder notre seul apport** : masques et gravures de TCG Live, dans la langue
   de la carte, à la place des images anglaises de Simey.
4. **Couvrir les 1 150 cartes restantes**, par nombre : EX (276), GX (223),
   Pokémon personnage (124), puis BREAK, HIGH-TECH, collection classique,
   Pikachu du 30e. D'abord le style de la rareté la plus proche **déclaré comme
   tel**, ensuite un motif dédié si le propriétaire le veut.
5. **Supprimer** les 36 styles morts et remettre `foil_css_sources.md` à jour.

Ordre conseillé : 2 et 3 d'abord (la base), puis 1, puis 5, puis 4.

**À décider** : un reverse `Rainbow`, `SunBeam` ou `FlatSilver` n'a pas le même
motif sur la vraie carte, alors que Simey n'a qu'un seul style reverse. Suivre
Simey les rendrait identiques en CSS ; le WebGL garde leurs différences.
