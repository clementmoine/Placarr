import { auditDbsjccFrTitles } from "../audit/titleSources";
import { harvestCarddassFrDbzNames } from "../harvest/carddassFrNames";
import { harvestDbzcollectionNames } from "../harvest/dbzcollectionNames";
import { dbsJccSyncedSourcePath } from "../pack";
import { writeJsonFile } from "@/lib/fs/jsonFile";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.includes("--harvest-carddass")) {
    const out = await harvestCarddassFrDbzNames();
    rawLog.info(`── carddass.fr names — ${out.names} → ${out.path}`);
  }
  if (argv.includes("--harvest-dbzc")) {
    const setsArg = argv
      .find((a) => a.startsWith("--sets="))
      ?.slice("--sets=".length);
    const setCodes = setsArg
      ? setsArg
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;
    const out = await harvestDbzcollectionNames({ setCodes });
    rawLog.info(
      `── dbzcollection names — ${out.named} with Nom, ${out.missingNom} without → ${out.path}`,
    );
  }

  const rows = auditDbsjccFrTitles();
  const reportPath = dbsJccSyncedSourcePath("title-audit-fr.json");
  writeJsonFile(reportPath, {
    observed: new Date().toISOString(),
    flagged: rows.length,
    rows,
  });
  rawLog.info(`── audit FR titles — ${rows.length} flagged → ${reportPath}`);
  for (const row of rows.slice(0, 40)) {
    rawLog.info(
      `${row.printKey} | ${row.catalogTitle} | ${row.flags.join(",")} | ${JSON.stringify(row.sources)}`,
    );
  }
  if (rows.length > 40) rawLog.info(`… +${rows.length - 40} more`);
}

main().catch((err) => {
  rawLog.error(err);
  process.exit(1);
});
