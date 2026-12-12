import type {
  TeardownMetadataContext,
  TeardownProviderTask,
} from "@/types/providerModule";

import {
  createTeardownMetadataTask,
  metadataTeardownLabel,
} from "@/lib/dev/teardownUtils";

export function teardownMetadataWhen(
  ctx: TeardownMetadataContext,
  provider: string,
  run: () => Promise<unknown>,
  type: string,
  extra?: { platformPattern?: RegExp },
): TeardownProviderTask[] {
  if (ctx.type !== type) return [];
  if (
    extra?.platformPattern &&
    (!ctx.platform || !extra.platformPattern.test(ctx.platform))
  ) {
    return [];
  }
  return [
    createTeardownMetadataTask(metadataTeardownLabel(provider, ctx), run),
  ];
}
