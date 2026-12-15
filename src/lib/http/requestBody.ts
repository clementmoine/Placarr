import { NextResponse } from "next/server";
import { z } from "zod";

/** Message d'un corps refusé quand le champ fautif n'en déclare pas. */
export const INVALID_BODY_ERROR = "Invalid request body";

type ReadJsonBodyOptions = {
  /** Corps absent lu comme `{}` (routes dont tous les champs sont facultatifs). */
  allowEmpty?: boolean;
  /** Forme de l'erreur, pour une route dont le client ne lit pas `error`. */
  errorBody?: (message: string) => Record<string, unknown>;
};

/** Texte obligatoire, rogné ; absent, vide ou d'un autre type : `message`. */
export function requiredText(message: string) {
  return z.string({ error: message }).trim().min(1, message);
}

/** Liste de textes obligatoire, rognés, les vides écartés. */
export function requiredTextList(message: string) {
  return z
    .array(z.string({ error: message }).trim(), { error: message })
    .transform((values) => values.filter(Boolean))
    .refine((values) => values.length > 0, message);
}

/**
 * Corps JSON d'une route d'écriture, validé par `schema` — ou la réponse 400 à
 * renvoyer telle quelle, comme `requireOwner()` :
 *
 *     const body = await readJsonBody(req, schema);
 *     if (body instanceof NextResponse) return body;
 *
 * Le message est celui que le schéma déclare pour le premier champ fautif,
 * sinon {@link INVALID_BODY_ERROR} : jamais le texte interne de zod, qui change
 * avec ses versions. Seule lecture de corps JSON permise dans `app/api`
 * (`lib/guards/routeBodyGuard.test.ts`).
 */
export async function readJsonBody<Schema extends z.ZodType>(
  req: Request,
  schema: Schema,
  options: ReadJsonBodyOptions = {},
): Promise<z.output<Schema> | NextResponse> {
  const refuse = (message: string, field?: string) =>
    NextResponse.json(
      options.errorBody?.(message) ?? {
        error: message,
        ...(field ? { field } : {}),
      },
      { status: 400 },
    );

  let raw: unknown;
  try {
    const text = await req.text();
    raw = options.allowEmpty && !text.trim() ? {} : JSON.parse(text);
  } catch {
    return refuse(INVALID_BODY_ERROR);
  }

  const parsed = schema.safeParse(raw, { error: () => INVALID_BODY_ERROR });
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  return refuse(
    issue?.message ?? INVALID_BODY_ERROR,
    issue?.path.map(String).join("."),
  );
}
