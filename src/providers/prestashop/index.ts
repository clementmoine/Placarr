import { PRESTASHOP_RETAILER_CONFIGS } from "./configs";
import { createPrestashopModule } from "./moduleFactory";

export const PRESTASHOP_RETAILER_MODULES = PRESTASHOP_RETAILER_CONFIGS.map(
  (config) => createPrestashopModule(config),
);
