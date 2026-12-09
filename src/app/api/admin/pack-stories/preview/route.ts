import { NextResponse } from "next/server";

import { resolveStoryMentionPreview } from "@/lib/admin/storyMentionPreview";
import { requireCatalogueRequest } from "@/lib/admin/catalogueRequest";

export async function GET(req: Request) {
  const access = await requireCatalogueRequest(req);
  if (access instanceof NextResponse) return access;
  const { pack, url } = access;

  const kindRaw = (url.searchParams.get("kind") ?? "").trim().toLowerCase();
  const kind = kindRaw === "print" || kindRaw === "sealed" ? kindRaw : null;
  const id = url.searchParams.get("id")?.trim() || "";
  const label = url.searchParams.get("label")?.trim() || undefined;
  if (!kind || !id) {
    return NextResponse.json(
      { error: "kind (print|sealed) and id are required" },
      { status: 400 },
    );
  }

  const preview = await resolveStoryMentionPreview({
    packId: pack,
    kind,
    id,
    label,
  });
  return NextResponse.json(preview);
}
