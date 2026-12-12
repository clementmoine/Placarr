import { SHOPIFY_RETAILER_CONFIGS } from "./configs";
import { createShopifyModule } from "./moduleFactory";

export const SHOPIFY_RETAILER_MODULES = SHOPIFY_RETAILER_CONFIGS.map((config) =>
  createShopifyModule(config),
);
