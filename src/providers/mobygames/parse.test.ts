import { describe, expect, it } from "vitest";
import { buildMobyGamesCoverAttachments } from "@/providers/mobygames/parse";
import { resolveAttachmentDisplayKind } from "@/core/enrich/media/attachmentDisplayLabels";

describe("buildMobyGamesCoverAttachments", () => {
  it("range chaque scan sous la face que MobyGames déclare", () => {
    const scans = [
      "Front Cover",
      "Back Cover",
      "Spine/Sides",
      "Media",
      "Manual Front",
      "Manual Back",
      "Inlay",
    ];
    const attachments = buildMobyGamesCoverAttachments([
      {
        countries: ["United States"],
        covers: scans.map((scan_of, index) => ({
          scan_of,
          image: `https://cdn.mobygames.com/covers/${index}.jpg`,
        })),
      },
    ]);
    expect(
      attachments.map((attachment) => resolveAttachmentDisplayKind(attachment)),
    ).toEqual(["cover", "back", "spine", "media", "manual", "manual", "image"]);
    expect(attachments.map((attachment) => attachment.role)).toEqual([
      "us",
      "back-us",
      "spine-us",
      "support-us",
      "manual-us",
      "manual-us",
      "us",
    ]);
  });
});
