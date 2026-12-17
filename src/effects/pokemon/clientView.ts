/**
 * La vue du client dont l'app reprend la pose et la caméra de la carte. Seul
 * endroit qui la choisit : l'extraction (`scene.json`) et le banc la lisent ici.
 *
 * Décision du propriétaire (2026-12-17) : la vue de menu, carte de face et en
 * grand comme dans l'écran de collection. C'est la fiche de carte, dont le
 * canevas porte `AddCardOverlayManager` (`UI/DeckEditor/Collection`) : caméra
 * sans rotation, champ 60°, 1,43 hauteur de carte.
 *
 * L'autre option attestée est la vue de combat,
 * `ScreenSpaceBattleLandscapeCanvasesHolder` / `CardParent` : caméra qui
 * plonge de 63°, champ 20°, 4,80 hauteurs.
 */
export const POKEMON_CLIENT_CARD_VIEW = {
  canvas: "OverlayCanvas_FullCard",
  rect: "CardModelAnchor",
} as const;
