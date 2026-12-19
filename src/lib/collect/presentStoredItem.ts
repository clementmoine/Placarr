import { presentItemFromStorage } from "@/core/collect/present";
import { prisma } from "@/lib/db/prisma";
import type { Locale } from "@/types/i18n";

/**
 * Re-read an item after a write (shelf + full metadata) and present it for
 * the UI, as every write route answers. `null` when it is gone.
 */
export async function presentStoredItem(itemId: string, uiLocale: Locale) {
  const item = await prisma.item.findUnique({
    where: { id: itemId },
    include: {
      shelf: true,
      metadata: {
        include: { attachments: true, authors: true, publishers: true },
      },
    },
  });
  return item ? presentItemFromStorage(item, { uiLocale }) : null;
}
