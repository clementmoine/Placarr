import { PRESTASHOP_RETAILER_CONFIGS } from "@/providers/prestashop/configs";
import { SHOPIFY_RETAILER_CONFIGS } from "@/providers/shopify/configs";
import { SITE_URL as ESPRITJEU_SITE_URL } from "@/providers/espritjeu/site";
import { SITE_URL as MYLUDO_SITE_URL } from "@/providers/myludo/site";
import { SITE_URL as OKKAZEO_SITE_URL } from "@/providers/okkazeo/site";
import { SITE_URL as PHILIBERT_SITE_URL } from "@/providers/philibert/site";
import { SITE_URL as PLAYIN_SITE_URL } from "@/providers/playin/site";

/**
 * Origines des boutiques dont les images produit vivent sur leur propre
 * domaine (PrestaShop, Shopify, boutiques dédiées qui déclarent
 * `info.scrapeCatalogImageBaseUrl`).
 *
 * Tranche légère du registre : le proxy `/_next/image` et le rendu foil côté
 * client ne chargent pas `PROVIDERS` (sharp, node:fs, 90 modules). Le cœur
 * n'écrit aucune adresse ici : chacune vient du fichier de configuration du
 * provider. `shopImageBaseUrls.test.ts` vérifie que la tranche reprend
 * exactement ce que le registre déclare.
 */
export const SHOP_IMAGE_BASE_URLS: readonly string[] = [
  ...PRESTASHOP_RETAILER_CONFIGS.map((config) => config.baseUrl),
  ...SHOPIFY_RETAILER_CONFIGS.map((config) => config.baseUrl),
  ESPRITJEU_SITE_URL,
  MYLUDO_SITE_URL,
  OKKAZEO_SITE_URL,
  PHILIBERT_SITE_URL,
  PLAYIN_SITE_URL,
];
