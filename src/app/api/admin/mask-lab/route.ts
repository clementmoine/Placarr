import { NextResponse } from "next/server";
import { z } from "zod";

// Le registre déclare les crochets des packs.
import "@/core/catalog/registry";
import { resolveAssetUrlFile } from "@/app/assets/[[...path]]/resolveAssetFile";
import { cataloguePackServerHooks } from "@/core/catalog/cataloguePackHooksStore";
import { requireCatalogueRequest } from "@/lib/admin/catalogueRequest";
import { runMaskLab } from "@/lib/admin/maskLab";
import { requireAdmin } from "@/lib/auth";
import { readJsonBody, requiredText } from "@/lib/http/requestBody";
import { MASK_FRAME } from "@/providers/shared/cardFoilMask/foilMask";

/** Mises en page que le pack déclare pour ce tirage. */
export async function GET(req: Request) {
  const access = await requireCatalogueRequest(req);
  if (access instanceof NextResponse) return access;
  const printKey = access.url.searchParams.get("printKey") ?? "";
  return NextResponse.json({
    layouts:
      cataloguePackServerHooks(access.pack).maskLayouts?.(printKey) ?? [],
  });
}

const x = z.number().int().min(0).max(MASK_FRAME.width);
const y = z.number().int().min(0).max(MASK_FRAME.height);

const bodySchema = z.object({
  /** Adresse `/assets/…` de la face, telle que le catalogue la donne. */
  face: requiredText("face is required"),
  /** Masques déjà connus de la carte, à comparer. */
  existing: z.array(z.string()).max(12).default([]),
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
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;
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
      existing: body.existing.map(resolveAssetUrlFile),
    }),
  );
}
