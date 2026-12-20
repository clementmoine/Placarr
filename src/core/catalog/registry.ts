import { albedoModule } from "@/providers/albedo";
import { wikimediaModule } from "@/providers/wikimedia";
/**
 * Provider manifest — the **only** file to edit when adding a provider.
 *
 * 1. Implement `providers/<id>/` (module + self-declared `info` / capabilities).
 * 2. Import the module below and append it to `PROVIDER_MODULES`.
 *
 * Discovery, queries, and materialization live in `catalog.ts`.
 */
import { registerCataloguePackHooksSource } from "@/core/catalog/cataloguePackHooksStore";
import { registerCataloguePackSource } from "@/core/catalog/cataloguePackStore";
import { abebooksModule } from "@/providers/abebooks";
import { achatmoinscherModule } from "@/providers/achatmoinscher";
import { babelioModule } from "@/providers/babelio";
import { backmarketModule } from "@/providers/backmarket";
import { bdovoreModule } from "@/providers/bdovore";
import { bdphileModule } from "@/providers/bdphile";
import { bdfugueModule } from "@/providers/bdfugue";
import { bubbleModule } from "@/providers/bubble";
import { bggModule } from "@/providers/bgg";
import { bluraycomModule } from "@/providers/bluraycom";
import { iidbModule } from "@/providers/iidb";
import { booknodeModule } from "@/providers/booknode";
import { bricksetModule } from "@/providers/brickset";
import { bedethequeModule } from "@/providers/bedetheque";
import { canalbdModule } from "@/providers/canalbd";
import { chocobonplanModule } from "@/providers/chocobonplan";
import { chasseauxlivresModule } from "@/providers/chasseauxlivres";
import { launchboxModule } from "@/providers/launchbox";
import { coverprojectModule } from "@/providers/coverproject";
import { decitreModule } from "@/providers/decitre";
import { dvdfrModule } from "@/providers/dvdfr";
import { deezerModule } from "@/providers/deezer";
import { discogsModule } from "@/providers/discogs";
import { ebayModule } from "@/providers/commerce/ebay";
import { cardnexusModule } from "@/providers/commerce/cardnexus";
import { freakxyModule } from "@/providers/freakxy";
import { fullsetModule } from "@/providers/fullset";
import { lorcanajsonModule } from "@/providers/lorcana/lorcanajson";
import { lorcanaggModule } from "@/providers/lorcana/lorcanagg";
import { lormarketModule } from "@/providers/lorcana/lormarket";
import { dbsmarketModule } from "@/providers/dragonball/dbscards";
import { leclercModules } from "@/providers/leclerc";
import { lorcastModule } from "@/providers/lorcana/lorcast";
import { lorcanatcgModule } from "@/providers/lorcana/lorcanatcg";
import { tcgdexModule } from "@/providers/pokemon/tcgdex";
import { pkmmarketModule } from "@/providers/pokemon/pkmmarket";
import { pokemontcgliveModule } from "@/providers/pokemon/live";
import { furetModule } from "@/providers/furet";
import { geedieModule } from "@/providers/geedie";
import { gibertModule } from "@/providers/gibert";
import { hdjvModule } from "@/providers/hdjv";
import { atariageModule } from "@/providers/atariage";
import { howlongtobeatModule } from "@/providers/howlongtobeat";
import { icollectModule } from "@/providers/icollect";
import { igdbModule } from "@/providers/igdb";
import { izneoModule } from "@/providers/izneo";
import { jikanModule } from "@/providers/jikan";
import { ledenicheurModule } from "@/providers/ledenicheur";
import { nautiljonModule } from "@/providers/nautiljon";
import { musicbrainzModule } from "@/providers/musicbrainz";
import { nointroModule } from "@/providers/nointro";
import { gametdbModule } from "@/providers/gametdb";
import { ogdbModule } from "@/providers/ogdb";
import { redumpModule } from "@/providers/redump";
import { narutocarddassModule } from "@/providers/naruto/narutocarddass";
import { narutoshippudenModule } from "@/providers/naruto/narutoshippuden";
import { narutoranksModule } from "@/providers/naruto/narutoranks";
import { narutoultraModule } from "@/providers/naruto/narutoultra";
import { narutomythosModule } from "@/providers/naruto/narutomythos";
import { narutocardgameModule } from "@/providers/naruto/narutocardgame";
import { narutokayouModule } from "@/providers/naruto/narutokayou";
import { narutodatacarddassModule } from "@/providers/naruto/narutodatacarddass";
import { onepieceModule } from "@/providers/onepiece";
import { opemarketModule } from "@/providers/onepiece/opemarket";
import { yugiohModule } from "@/providers/yugioh";
import { ygomarketModule } from "@/providers/yugioh/ygomarket";
import { mtgModule } from "@/providers/mtg";
import { mtgmarketModule } from "@/providers/mtg/mtgmarket";
import { dbscgModule } from "@/providers/dragonball/dbscg";
import { dbsfwModule } from "@/providers/dragonball/dbsfw";
import { dbslamincardsModule } from "@/providers/dragonball/dbslamincards";
import { dbsjccModule } from "@/providers/dragonball/dbsjcc";
import { dbhModule } from "@/providers/dragonball/dbh";
import { bleachscbModule } from "@/providers/bleach/bleachscb";
import { omdbModule } from "@/providers/omdb";
import { googlebooksModule } from "@/providers/googlebooks";
import { openlibraryModule } from "@/providers/openlibrary";
import { philibertModule } from "@/providers/philibert";
import { planetebdModule } from "@/providers/planetebd";
import { okkazeoModule } from "@/providers/okkazeo";
import { espritjeuModule } from "@/providers/espritjeu";
import { myludoModule } from "@/providers/myludo";
import { gamesdatabaseModule } from "@/providers/gamesdatabase";
import { mobygamesModule } from "@/providers/mobygames";
import { playinModule } from "@/providers/playin";
import { PRESTASHOP_RETAILER_MODULES } from "@/providers/prestashop";
import { SHOPIFY_RETAILER_MODULES } from "@/providers/shopify";
import { wikidataModule } from "@/providers/wikidata";
import { pricechartingModule } from "@/providers/commerce/pricecharting";
import { rawgModule } from "@/providers/rawg";
import { rebrickableModule } from "@/providers/rebrickable";
import { scandexModule } from "@/providers/scandex";
import { screenscraperModule } from "@/providers/screenscraper";
import { senscritiqueModule } from "@/providers/senscritique";
import { smartoysModule } from "@/providers/smartoys";
import { steamModule } from "@/providers/steam";
import { steamgriddbModule } from "@/providers/steamgriddb";
import { thegamesdbModule } from "@/providers/thegamesdb";
import { tmdbModule } from "@/providers/tmdb";
import { lddbModule } from "@/providers/lddb";
import { cdandlpModule } from "@/providers/cdandlp";
import { vivlioModule } from "@/providers/vivlio";

import { withDeclaredColekaPriceOffers } from "@/providers/shared/coleka/priceOffers";

import type { ProviderModule } from "@/types/providerModule";

export const PROVIDER_MODULES: ProviderModule[] = [
  screenscraperModule,
  thegamesdbModule,
  albedoModule,
  wikimediaModule,
  launchboxModule,
  nointroModule,
  gametdbModule,
  ogdbModule,
  redumpModule,
  igdbModule,
  rawgModule,
  steamgriddbModule,
  steamModule,
  howlongtobeatModule,
  pricechartingModule,
  icollectModule,
  smartoysModule,
  coverprojectModule,
  musicbrainzModule,
  discogsModule,
  cdandlpModule,
  deezerModule,
  tmdbModule,
  omdbModule,
  lddbModule,
  openlibraryModule,
  googlebooksModule,
  booknodeModule,
  bricksetModule,
  rebrickableModule,
  babelioModule,
  planetebdModule,
  vivlioModule,
  izneoModule,
  nautiljonModule,
  jikanModule,
  bedethequeModule,
  bdovoreModule,
  bdphileModule,
  bdfugueModule,
  bubbleModule,
  canalbdModule,
  bggModule,
  wikidataModule,
  philibertModule,
  okkazeoModule,
  espritjeuModule,
  myludoModule,
  gamesdatabaseModule,
  mobygamesModule,
  playinModule,
  senscritiqueModule,
  fullsetModule,
  lorcanajsonModule,
  lorcanatcgModule,
  narutocarddassModule,
  narutoshippudenModule,
  narutoranksModule,
  narutoultraModule,
  narutomythosModule,
  narutocardgameModule,
  narutokayouModule,
  narutodatacarddassModule,
  onepieceModule,
  yugiohModule,
  mtgModule,
  dbscgModule,
  dbsfwModule,
  dbslamincardsModule,
  dbsjccModule,
  dbhModule,
  bleachscbModule,
  dbsmarketModule,
  ygomarketModule,
  mtgmarketModule,
  opemarketModule,
  pkmmarketModule,
  lormarketModule,
  ...leclercModules,
  lorcanaggModule,
  lorcastModule,
  tcgdexModule,
  pokemontcgliveModule,
  ...PRESTASHOP_RETAILER_MODULES,
  ...SHOPIFY_RETAILER_MODULES,
  chasseauxlivresModule,
  achatmoinscherModule,
  abebooksModule,
  backmarketModule,
  decitreModule,
  dvdfrModule,
  bluraycomModule,
  iidbModule,
  furetModule,
  gibertModule,
  ledenicheurModule,
  chocobonplanModule,
  geedieModule,
  hdjvModule,
  atariageModule,
  freakxyModule,
  ebayModule,
  cardnexusModule,
  scandexModule,
  // Un module qui déclare des cotes Coleka répond aussi au prix de ses tirages
  // (estimation, ADR-056) : l'objet reçoit ce que son catalogue affiche.
].map(withDeclaredColekaPriceOffers);

// Le hub Catalogue se dérive de ce que les modules annoncent (ADR-050). Lu
// au premier appel seulement : un module pris dans un cycle d'imports n'est
// pas encore défini pendant le chargement de ce fichier.
registerCataloguePackSource(() =>
  PROVIDER_MODULES.flatMap((module) => module?.catalog?.hubPacks ?? []),
);

registerCataloguePackHooksSource(() =>
  PROVIDER_MODULES.flatMap((module) =>
    module?.catalog?.hubHooks
      ? [{ dataPack: module.catalog.dataPack, hooks: module.catalog.hubHooks }]
      : [],
  ),
);
