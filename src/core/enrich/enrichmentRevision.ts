/**
 * Révision des règles d'enrichissement (rapprochement des titres, rôles et
 * filtres d'images, choix des sources…). Chaque fiche enregistre celle qui l'a
 * produite (`Metadata.enrichmentRevision`) ; le worker rafraîchit de lui-même,
 * par petits lots, les fiches d'une révision plus ancienne.
 *
 * À incrémenter dès qu'un changement modifie ce qu'un enrichissement
 * enregistre pour une fiche déjà en collection : un correctif de règle profite
 * alors à toutes les fiches, sans retouche en base ni bouton « Rafraîchir ».
 *
 * 1 : révision initiale (cartouche LaunchBox rangée en support, titre collé
 *     LaunchBox, tranches ScreenScraper étroites, images servies par un script
 *     plus prises pour un autre produit).
 * 2 : un nom de fichier opaque (`r2_c3f338dd-…`, empreinte, numéro) n'est
 *     plus comparé au titre — la cartouche LaunchBox de Pet Hospitals était
 *     jetée comme d'un autre produit.
 * 3 : le titre mondial d'une source alignée est redonné aux sources muettes
 *     et compte comme nom de l'objet (LaunchBox connaît « Alexandra
 *     Ledermann 2 » sous « Petz: Horsez 2 ») ; un numéro d'épisode
 *     contradictoire est un rejet chez LaunchBox ; un catalogue local qui a
 *     trouvé un autre jeu n'enseigne plus rien aux sources en ligne.
 * 4 : code produit partagé (`externalIds.productCode`) : GameTDB (titres de
 *     chaque langue, jaquettes), No-Intro depuis libretro-database avec ses
 *     clones Retool, OGDB et Redump par code-barres ; les catalogues locaux
 *     s'enseignent entre eux avant les sources en ligne.
 * 5 : un objet sans code-barres reçoit celui que l'identification confirme
 *     parmi les candidats des sources (même jeu, même plateforme, deux
 *     sources d'accord, édition unique).
 * 6 : le nom d'étagère (série « Unlock! », format « Blu-ray ») compte comme
 *     nom de l'objet à l'alignement — les images des boutiques qui titrent
 *     « Unlock! Short Adventures… » étaient toutes jetées ; un identifiant
 *     d'image mêlant lettres et chiffres (`41Yior2iEaL._QL100_`) n'est plus
 *     lu comme un titre ; un film sans jaquette d'édition interroge les
 *     boutiques qui la fournissent (`movieGallerySource`).
 * 7 : un fond déclaré par la source (`background`) devient le fond de la
 *     fiche même non mesuré (image distante, non téléchargée) — le fond
 *     retombait sinon sur la boîte.
 * 8 : un titre trouvé contenu dans la demande mais privé d'un mot après le
 *     début commun est un autre objet (« Olympic Games » / « Olympic Winter
 *     Games ») ; un « & » partagé n'est plus lu comme un lot.
 * 9 : une annonce qui nomme une reliure (« broché ») est un livre : elle ne
 *     remplit plus une fiche de film, de jeu ou de musique.
 * 10 : un film cherché par titre (sans code-barres) doit avoir un titre aligné
 *     sur la demande ; le numéro de suite compte dans un titre à « & » ; un
 *     ISBN cité dans l'annonce vaut reliure.
 * 11 : les sources scrape cherchent aussi avec les titres et codes-barres
 *     appris des résultats alignés sur la demande.
 * 12 : l'affiche d'un film ou d'une série (TMDB, OMDb, SensCritique) porte la
 *     face `poster` : elle ne passe qu'après une jaquette de l'édition, même
 *     sans région ou photographiée.
 * 13 : un titre qui ne s'aligne que par le nom d'étagère doit encore porter un
 *     mot distinctif de la demande — Volleyball (étagère « Atari 2600 »)
 *     prenait la description de la « Console Atari 2600+ ».
 */
export const ENRICHMENT_REVISION = 13;
