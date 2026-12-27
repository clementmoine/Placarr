import { NextRequest, NextResponse } from "next/server";

import { isPrintKey } from "@/core/identify/printKey";
import { collectionUserIdFor, readSession } from "@/lib/auth";
import { loadPrintRelations } from "@/lib/collect/printRelations";
import { isAbortError } from "@/lib/http/abort";
import { internalServerError } from "@/lib/http/routeError";
import { createLog } from "@/lib/log";

const log = createLog("GET /api/prints/relations");

const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 240;
/** Au-delà, l'intersection ne filtre plus rien d'utile. */
const MAX_FACETS = 8;

/**
 * Liens d'une carte : versions, personnages, cartes citées, facettes, decks
 * (ADR-060). `row` limite à une rangée ; `facet=kind:key` (répétable) cherche
 * les cartes du jeu qui ont toutes ces facettes ; `deck` rend ses cartes.
 */
export async function GET(req: NextRequest) {
  try {
    const params = req.nextUrl.searchParams;
    const printKey = params.get("printKey")?.trim().toLowerCase();
    const type = params.get("type")?.trim();
    if (!type || !isPrintKey(printKey)) {
      return NextResponse.json(
        { error: "printKey and type are required" },
        { status: 400 },
      );
    }
    const limit = Number.parseInt(params.get("limit") ?? "", 10);
    const facets = params
      .getAll("facet")
      .slice(0, MAX_FACETS)
      .flatMap((raw) => {
        const cut = raw.indexOf(":");
        return cut > 0
          ? [{ kind: raw.slice(0, cut), key: raw.slice(cut + 1) }]
          : [];
      });
    const { user } = await readSession();
    return NextResponse.json(
      await loadPrintRelations({
        printKey: printKey!,
        type,
        language: params.get("language"),
        userId: await collectionUserIdFor(user),
        limit: limit > 0 ? Math.min(limit, MAX_LIMIT) : DEFAULT_LIMIT,
        rowId: params.get("row"),
        facets,
        deck: params.get("deck"),
        signal: req.signal,
      }),
    );
  } catch (error) {
    if (isAbortError(error)) {
      return NextResponse.json({
        rows: [],
        facets: [],
        decks: [],
        decksTotal: 0,
      });
    }
    return internalServerError(log, error);
  }
}
