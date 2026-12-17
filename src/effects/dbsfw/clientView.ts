/**
 * La vue du client dont l'app reprend la pose et la caméra de la carte. Seul
 * endroit qui la choisit : l'extraction (`scene.json`) la lit ici.
 *
 * C'est la visionneuse de carte du menu (`Menu/Deck/CardViewer`) : carte de
 * face, en grand, que le joueur fait tourner. Même décision que pour Pokémon
 * (propriétaire, 2026-12-17) : la vue de collection, pas celle du combat.
 *
 * Le script `CardFreeRotate` de cette vue laisse tourner la carte sans borne
 * (360° par axe) : l'amplitude sous le pointeur reste donc celle de l'app.
 */
export const DBS_FW_CLIENT_CARD_VIEW = {
  bundle: "packdata_assets_menu_deck.bundle",
  root: "CardViewer",
  camera: "2DCamera",
  face: "Scaler/CardPaper_Menu/Paper/Front_Menu/Surface/Mesh",
  /** Bundle qui porte le maillage de la carte. */
  meshBundle: "packdata_assets_battle_model.bundle",
} as const;
