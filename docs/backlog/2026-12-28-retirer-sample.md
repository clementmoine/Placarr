# Retirer « SAMPLE » d'une face (2026-12-28)

Idée du propriétaire, à faire après le modèle de masques et **dans un modèle à part**. Rien n'est écrit.

## Ordre des moyens, du plus sûr au moins sûr

1. **Même illustration dans une autre langue, sans filigrane** : reprendre ses vrais pixels. Pas pour le
   texte, qui change avec la langue.
2. **Filigrane transparent** : l'image reste visible dessous. Avec la couleur et l'opacité du filigrane, elle
   se retrouve par calcul. Le même « SAMPLE » est au même endroit sur des centaines de cartes, donc son
   opacité se mesure. C'est la méthode de
   [Dekel et al., CVPR 2017](https://openaccess.thecvf.com/content_cvpr_2017/html/Dekel_On_the_Effectiveness_CVPR_2017_paper.html).
3. **Filigrane opaque, sans autre version** : repeindre, donc inventer.

Le modèle de masques rend une plaque « filigrane » : elle dira où travailler.

## Règles

- L'image obtenue porte la mention « retouchée » et ne passe jamais pour une face officielle.
- Une face officielle propre, dans la même langue, la remplace dès qu'elle existe.
- Usage privé, comme le reste des images : ne pas la diffuser.

## Projets vus (recherche seulement, licences pas encore lues, rien de téléchargé)

| Projet                                                                                       | Ce que c'est                                               |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| [automatic-watermark-detection](https://github.com/mol310/automatic-watermark-detection)     | la méthode de 2017, projet d'étudiant, laisse des traces   |
| [IOPaint](https://github.com/jnzlab/IOPaint)                                                 | repeint une zone donnée, par lots                          |
| [deep-blind-watermark-removal](https://www.github.com/vinthony/deep-blind-watermark-removal) | modèle qui cherche et retire le filigrane (2021)           |
| [WDNet](https://github.com/MRUIL/WDNet)                                                      | sépare filigrane et image, avec un jeu de données          |
| [arXiv 2504.04687](https://arxiv.org/pdf/2504.04687)                                         | grands filigranes, à partir d'un modèle qui repeint (2025) |

Aucun projet trouvé qui vise le « SAMPLE » des cartes à jouer.
