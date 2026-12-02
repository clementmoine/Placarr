import type { BarcodePriceRefreshContext } from "@/types/providerModule";

export function printKeyFromCtx(
  ctx: BarcodePriceRefreshContext,
): string | null {
  const direct = ctx.printKey?.trim();
  if (direct) return direct;
  return ctx.externalIds?.printKey?.trim() || null;
}
