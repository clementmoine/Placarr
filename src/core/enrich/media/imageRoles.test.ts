import { describe, expect, it } from "vitest";
import { IMAGE_FACES, imageRole } from "@/core/enrich/media/imageRoles";
import {
  resolveAttachmentDisplayKind,
  resolveAttachmentDisplayRegion,
} from "@/core/enrich/media/attachmentDisplayLabels";

describe("imageRole", () => {
  it("écrit la face puis la région, la face avant n'étant que la région", () => {
    expect(imageRole("front", "eu")).toBe("eu");
    expect(imageRole("front")).toBe("front");
    expect(imageRole("back", "fr")).toBe("back-fr");
    expect(imageRole("spine")).toBe("spine");
    expect(imageRole("manual", "us")).toBe("manual-us");
    expect(imageRole("poster", "fr")).toBe("poster-fr");
  });

  it("chaque face écrite (l'avant typé « cover ») se relit dans la même nature et la même région", () => {
    const expected: Record<string, string> = {
      front: "cover",
      back: "back",
      spine: "spine",
      disc: "disc",
      label: "disc",
      cart: "cart",
      "cart-end": "cartEnd",
      support: "media",
      manual: "manual",
      page: "page",
      poster: "poster",
    };
    for (const face of IMAGE_FACES) {
      for (const region of [undefined, "eu"] as const) {
        const role = imageRole(face, region);
        expect(
          resolveAttachmentDisplayKind({
            type: face === "front" ? "cover" : "image",
            role,
          }),
          `${face} ${region ?? ""}`,
        ).toBe(expected[face]);
        if (region && face !== "front") {
          expect(resolveAttachmentDisplayRegion({ type: "image", role })).toBe(
            "eu",
          );
        }
      }
    }
  });
});
