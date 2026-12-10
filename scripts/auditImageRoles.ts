/**
 * Relevé en lecture seule : par source, les images de couverture ou de
 * galerie dont la nature reste inconnue, avec leurs libellés les plus
 * fréquents. À lancer après la première Sync d'une nouvelle source (skill
 * `add-provider`) : un libellé qui dit une face (« Verso », « Rear »…) doit
 * être traduit dans le module de la source vers `imageRole`.
 *
 * Usage : `pnpm images:audit` ou `pnpm images:audit <sourceId>`
 */
import "dotenv/config";

import { auditImageRoles } from "@/core/enrich/media/imageRoleAudit";
import { prisma } from "@/lib/db/prisma";

async function main(): Promise<void> {
  const source = process.argv[2]?.trim() || undefined;
  const attachments = await prisma.attachment.findMany({
    where: { type: { in: ["cover", "image"] }, ...(source ? { source } : {}) },
    select: {
      type: true,
      source: true,
      role: true,
      title: true,
      url: true,
      platformKey: true,
      coverProvenance: true,
    },
  });
  const report = auditImageRoles(attachments);
  const unknown = report.reduce((sum, row) => sum + row.unknown, 0);
  for (const row of report) {
    console.log(`\n${row.source} — ${row.unknown} / ${row.total} inconnues`);
    for (const { label, count } of row.labels) {
      console.log(`  ${String(count).padStart(5)}  ${label}`);
    }
  }
  console.log(`\n${attachments.length} images, ${unknown} de nature inconnue.`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
