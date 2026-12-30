import { NextResponse } from "next/server";
import { z } from "zod";

// Le registre déclare les crochets des packs.
import "@/core/catalog/registry";
import { resolveAssetUrlFile } from "@/app/assets/[[...path]]/resolveAssetFile";
import { cataloguePackServerHooks } from "@/core/catalog/cataloguePackHooksStore";
import { requireCatalogueRequest } from "@/lib/admin/catalogueRequest";
import { listCatalogueCards } from "@/lib/admin/catalogueCards";
import { measureMaskLayout, runMaskLab } from "@/lib/admin/maskLab";
import { readJsonBody, requiredText } from "@/lib/http/requestBody";
import { MASK_FRAME } from "@/providers/shared/cardFoilMask/foilMask";

/** Faces d'une série encore sur le disque. */
async function seriesFaces(
  pack: string,
  set: string,
  lang: string | undefined,
): Promise<string[]> {
  const { cards } = await listCatalogueCards({
    pack,
    q: set,
    preferLang: lang,
    limit: 1000,
  });
  return cards
    .filter((card) => card.set === set && card.kind === "face")
    .map((card) => resolveAssetUrlFile(card.artUrl))
    .filter((file) => file !== null);
}

/** Mises en page que le pack déclare pour ce tirage, sinon celle que sa série montre. */
export async function GET(req: Request) {
  const access = await requireCatalogueRequest(req);
  if (access instanceof NextResponse) return access;
  const params = access.url.searchParams;
  const declared =
    cataloguePackServerHooks(access.pack).maskLayouts?.(
      params.get("printKey") ?? "",
    ) ?? [];
  if (declared.length > 0) return NextResponse.json({ layouts: declared });

  const face = resolveAssetUrlFile(params.get("face") ?? "");
  const set = params.get("set") ?? "";
  if (!face || !set) return NextResponse.json({ layouts: [] });
  const measured = await measureMaskLayout(
    face,
    await seriesFaces(access.pack, set, params.get("lang") ?? undefined),
  );
  return NextResponse.json({
    layouts: measured ? [{ label: "", ...measured }] : [],
  });
}

const x = z.number().int().min(0).max(MASK_FRAME.width);
const y = z.number().int().min(0).max(MASK_FRAME.height);

const bodySchema = z.object({
  /** Adresse `/assets/…` de la face, telle que le catalogue la donne. */
  face: requiredText("face is required"),
  /** Masques déjà connus de la carte, à comparer. */
  existing: z.array(z.string()).max(12).default([]),
  /** Série où lire ce qui est imprimé sur le dessin, si le pack ne le déclare pas. */
  series: z
    .object({ set: requiredText("set is required"), lang: z.string() })
    .optional(),
  /** Faire relire le détourage par le modèle qui voit la carte entière. */
  corrected: z.boolean().default(false),
  layout: z.object({
    zone: z.enum(["subject", "body"]).optional(),
    window: z
      .tuple([x, y, x, y])
      .refine(
        ([left, top, right, bottom]) => right - left > 40 && bottom - top > 40,
        "window is too small",
      ),
    frame: z.tuple([x, y, x, y]).optional(),
    depicts: z.enum(["object"]).optional(),
  }),
});

/** Calcule un masque à la demande ; rien n'est gardé sur le disque. */
export async function POST(req: Request) {
  const access = await requireCatalogueRequest(req);
  if (access instanceof NextResponse) return access;
  const body = await readJsonBody(req, bodySchema);
  if (body instanceof NextResponse) return body;

  const face = resolveAssetUrlFile(body.face);
  if (!face) {
    return NextResponse.json({ error: "face not on disk" }, { status: 404 });
  }
  return NextResponse.json(
    await runMaskLab({
      face,
      layout: body.layout,
      corrected: body.corrected,
      existing: body.existing.map(resolveAssetUrlFile),
      series: body.series
        ? await seriesFaces(access.pack, body.series.set, body.series.lang)
        : undefined,
    }),
  );
}
