import { describe, expect, it } from "vitest";
import { auditImageRoles } from "@/core/enrich/media/imageRoleAudit";

describe("auditImageRoles", () => {
  it("compte par source les images de nature inconnue et leurs libellés", () => {
    const report = auditImageRoles([
      { type: "cover", source: "a", role: "fr" },
      { type: "image", source: "a", role: "back-fr" },
      { type: "image", source: "a", role: "fr", title: "Photo 1" },
      { type: "image", source: "a", role: "fr", title: "Photo 2" },
      { type: "image", source: "b", role: "versos" },
    ]);
    expect(report).toEqual([
      {
        source: "a",
        total: 4,
        unknown: 2,
        labels: [{ label: "fr :: Photo #", count: 2 }],
      },
      {
        source: "b",
        total: 1,
        unknown: 1,
        labels: [{ label: "versos :: ∅", count: 1 }],
      },
    ]);
  });
});
