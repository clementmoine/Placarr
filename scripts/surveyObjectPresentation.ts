/**
 * Relevé du moteur de présentation (ADR-048) : décrit chaque objet de la
 * collection (`describeObject`) pour la miniature d'étagère et pour la fiche,
 * avec exactement les données que chacune reçoit
 * (grille : une requête par étagère, pièces jointes de couverture seulement ;
 * fiche : l'objet seul, toutes ses pièces jointes), et compare ce qu'ils
 * montrent. Mesure aussi les objets dont l'image choisie dépend de l'ordre de
 * lecture des pièces jointes (requêtes sans `orderBy`).
 *
 * Lecture seule. Écrit :
 * - un rapport des écarts (`--report <fichier>`, Markdown) ;
 * - avec `--fixtures`, les objets témoins de la table de tests
 *   `src/core/render/objectPresentation/__fixtures__/collectionObjects.json`.
 *
 *   pnpm tsx scripts/surveyObjectPresentation.ts --report /tmp/releve.md [--fixtures] [--dump objets.jsonl]
 *
 * `--dump` écrit une ligne par objet (ce que montrent miniature et fiche),
 * pour comparer deux versions du code.
 *
 * Les tirages de cartes sont relevés sans leur variante de catalogue (face du
 * tirage et masque foil viennent d'une autre requête) : la table vérifie le
 * support et la face principale.
 */
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/db/prisma";
import {
  itemDetailMetadataInclude,
  itemListMetadataInclude,
} from "@/core/collect/present";
import {
  changedFaces,
  gapKind,
  gridRowFromDetail,
  reverseAttachments,
  surveyObject,
  type ShelfContext,
  type StoredRow,
  type SurveyedPair,
} from "@/core/render/objectPresentation/survey";
import { createLog } from "@/lib/log";

const log = createLog();
const FIXTURE_PATH = path.join(
  process.cwd(),
  "src/core/render/objectPresentation/__fixtures__/collectionObjects.json",
);

/** Champs sans effet sur la présentation, retirés des objets témoins. */
const ITEM_KEYS_DROPPED = [
  "userId",
  "notes",
  "purchasePrice",
  "purchaseDate",
  "purchasePlace",
  "absenceReason",
  "absenceRecipient",
  "absenceCarrier",
  "absenceSource",
  "absenceSince",
  "absenceExpectedAt",
  "absencePriceCents",
  "absenceTracking",
];
const METADATA_KEYS_DROPPED = [
  "fieldEvidence",
  "priceOffers",
  "authors",
  "publishers",
  "description",
];
/** Faits sans rôle dans le choix d'une image (vérifié à l'écriture du témoin). */
const FACT_KINDS_DROPPED = new Set([
  "external-link",
  "link",
  "rating",
  "genre",
  "players",
  "developer",
  "video",
]);
/**
 * Objets de référence du plan (§ 6) et des écarts tranchés à l'étape 0
 * (E1 : loose sans image ; E4 : loose dont l'image n'est pas le support),
 * toujours témoins.
 */
const REFERENCE_OBJECTS = [
  "Pokémon Jaune",
  "Arc the Lad",
  "Super Picsou Géant 1",
  "Micro Machines 96",
  "Démo 11",
  "Smurf",
  "Titi et Grominet Déjeuner en cavale",
  "Shadow Ops Red Mercury",
  "FIFA 17",
];
const ATTACHMENT_KEYS_DROPPED = ["createdAt", "updatedAt", "metadataId"];

function trimFacts(facts: unknown): unknown {
  const parsed: unknown = typeof facts === "string" ? JSON.parse(facts) : facts;
  if (!Array.isArray(parsed)) return facts;
  const kept = parsed.filter(
    (fact: { kind?: string }) => !FACT_KINDS_DROPPED.has(String(fact?.kind)),
  );
  return typeof facts === "string" ? JSON.stringify(kept) : kept;
}

function trimRow(row: StoredRow): StoredRow {
  const copy: StoredRow = { ...row };
  for (const key of ITEM_KEYS_DROPPED) delete copy[key];
  if (copy.metadata) {
    const metadata: Record<string, unknown> = { ...copy.metadata };
    for (const key of METADATA_KEYS_DROPPED) delete metadata[key];
    if ("facts" in metadata) metadata.facts = trimFacts(metadata.facts);
    metadata.attachments = (
      (metadata.attachments as Record<string, unknown>[] | undefined) ?? []
    ).map((attachment) => {
      const kept = { ...attachment };
      for (const key of ATTACHMENT_KEYS_DROPPED) delete kept[key];
      for (const [key, value] of Object.entries(kept))
        if (value === null) delete kept[key];
      return kept;
    });
    copy.metadata = metadata;
  }
  return JSON.parse(JSON.stringify(copy)) as StoredRow;
}

function addName(
  map: Map<string, Map<string, string[]>>,
  kind: string,
  bucket: string,
  name: string,
) {
  const byBucket = map.get(kind) ?? new Map<string, string[]>();
  const names = byBucket.get(bucket) ?? [];
  names.push(name);
  byBucket.set(bucket, names);
  map.set(kind, byBucket);
}

function section(
  lines: string[],
  map: Map<string, Map<string, string[]>>,
  totals: Map<string, number>,
) {
  for (const [kind, byBucket] of [...map].sort()) {
    const count = [...byBucket.values()].reduce((n, l) => n + l.length, 0);
    lines.push(`### ${kind} — ${count}`, "");
    for (const [bucket, names] of [...byBucket].sort())
      lines.push(
        `- ${bucket} (${names.length}/${totals.get(bucket)}) : ${names.slice(0, 4).join(" ; ")}${names.length > 4 ? " ; …" : ""}`,
      );
    lines.push("");
  }
}

async function main() {
  const args = process.argv.slice(2);
  const reportIndex = args.indexOf("--report");
  const reportPath = reportIndex >= 0 ? args[reportIndex + 1] : undefined;
  const writeFixtures = args.includes("--fixtures");
  const dumpIndex = args.indexOf("--dump");
  const dumpPath = dumpIndex >= 0 ? args[dumpIndex + 1] : undefined;
  const dump: string[] = [];
  const shelves = await prisma.shelf.findMany({
    select: { id: true, type: true, name: true, cardFormat: true },
    orderBy: { name: "asc" },
  });
  const gaps = new Map<string, Map<string, string[]>>();
  const orderSensitive = new Map<string, Map<string, string[]>>();
  const totals = new Map<string, number>();
  const supportPairs = new Map<string, number>();
  const witnesses: Array<{
    label: string;
    shelf: ShelfContext;
    detailRow: StoredRow;
    expected: SurveyedPair;
  }> = [];
  const witnessKeys = new Set<string>();
  let objects = 0;

  for (const shelfRow of shelves) {
    const shelf: ShelfContext = {
      type: shelfRow.type,
      name: shelfRow.name,
      cardFormat: shelfRow.cardFormat ?? null,
    };
    const gridRows = (await prisma.item.findMany({
      where: { shelfId: shelfRow.id },
      include: { metadata: itemListMetadataInclude },
      orderBy: { name: "asc" },
    })) as unknown as StoredRow[];
    for (const gridRow of gridRows) {
      // La fiche lit son objet seul, comme `GET /api/items?id=…`.
      const detailRow = (await prisma.item.findUnique({
        where: { id: String(gridRow.id) },
        include: { metadata: itemDetailMetadataInclude },
      })) as unknown as StoredRow | null;
      if (!detailRow) continue;
      objects++;
      const pair = surveyObject(shelf, gridRow, detailRow);
      const condition = String(gridRow.condition);
      const name = String(gridRow.name);
      const bucket = `${shelf.type} · ${shelf.name} · ${condition}`;
      totals.set(bucket, (totals.get(bucket) ?? 0) + 1);
      const supports = `${shelf.type} · ${condition} : ${pair.tile.support} | ${pair.fiche.support}`;
      supportPairs.set(supports, (supportPairs.get(supports) ?? 0) + 1);
      if (dumpPath)
        dump.push(
          JSON.stringify({ id: gridRow.id, name, shelf: shelf.name, ...pair }),
        );
      const gap = gapKind(pair);
      if (gap) addName(gaps, gap, bucket, name);

      const reversed = surveyObject(
        shelf,
        reverseAttachments(gridRow),
        reverseAttachments(detailRow),
      );
      const changes = changedFaces(pair, reversed);
      if (changes.length)
        addName(orderSensitive, changes.join(", "), bucket, name);

      if (!writeFixtures) continue;
      // Un témoin par type × état × couple de supports × écart × faces
      // présentes ; par plateforme pour les jeux loose (le support en dépend).
      const scope =
        shelf.type === "games" && condition === "loose"
          ? shelf.name
          : shelf.type;
      const faces = [pair.fiche.back, pair.fiche.spine, pair.fiche.end]
        .map((face) => (face ? "1" : "0"))
        .join("");
      const key = `${scope}|${condition}|${pair.tile.support}|${pair.fiche.support}|${gap ?? ""}|${faces}`;
      const reference = REFERENCE_OBJECTS.includes(name);
      if (witnessKeys.has(key) && !reference) continue;
      const trimmed = trimRow(detailRow);
      const replayed = surveyObject(shelf, gridRowFromDetail(trimmed), trimmed);
      // Un témoin doit rejouer à l'identique depuis sa seule ligne de fiche ;
      // sinon on attend l'objet suivant du même groupe.
      if (JSON.stringify(replayed) !== JSON.stringify(pair)) continue;
      witnessKeys.add(key);
      witnesses.push({
        label: `${shelf.name} · ${condition} · ${name}`,
        shelf,
        detailRow: trimmed,
        expected: pair,
      });
    }
  }
  await prisma.$disconnect();

  const lines: string[] = [
    "# Relevé miniature / fiche",
    "",
    `${objects} objets.`,
    "",
    "## Couples de supports (miniature | fiche)",
    "",
  ];
  for (const [supports, count] of [...supportPairs].sort())
    lines.push(`- ${supports} — ${count}`);
  lines.push("", "## Écarts", "");
  section(lines, gaps, totals);
  lines.push(
    "## Choix d'image sensible à l'ordre des pièces jointes",
    "",
    "Faces qui changent quand les pièces jointes sont lues dans l'ordre inverse.",
    "",
  );
  section(lines, orderSensitive, totals);
  if (dumpPath) await writeFile(dumpPath, `${dump.join("\n")}\n`);
  if (reportPath) await writeFile(reportPath, lines.join("\n"));
  else log.info(lines.join("\n"));
  if (writeFixtures) {
    witnesses.sort((a, b) => a.label.localeCompare(b.label));
    // Une ligne par témoin : diff lisible, fichier compact.
    await writeFile(
      FIXTURE_PATH,
      `[\n${witnesses.map((witness) => JSON.stringify(witness)).join(",\n")}\n]\n`,
    );
    log.info(`${witnesses.length} témoins → ${FIXTURE_PATH}`);
  }
}

void main();
