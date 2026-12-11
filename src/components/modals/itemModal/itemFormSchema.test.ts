import { describe, expect, it } from "vitest";

import { itemFormDefaults, itemFormSchema } from "./itemFormSchema";

const t = (key: string) => key;
const schema = itemFormSchema(t);

function parse(overrides: Record<string, unknown>) {
  return schema.safeParse({ ...itemFormDefaults("shelf-1"), ...overrides });
}

const IMAGE_FIELDS = [
  "imageUrl",
  "backgroundImageUrl",
  "backImageUrl",
  "spineImageUrl",
  "topImageUrl",
  "endImageUrl",
] as const;

describe("itemFormSchema", () => {
  it("accepte des valeurs par défaut complétées d'un nom", () => {
    expect(parse({ name: "Anastasia" }).success).toBe(true);
  });

  it("refuse un nom vide ou fait d'espaces", () => {
    const result = parse({ name: "   " });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("items.nameRequired");
  });

  it.each(IMAGE_FIELDS)("%s : accepte chaque forme d'image servie", (field) => {
    for (const value of [
      null,
      undefined,
      "https://example.org/cover.jpg",
      "/assets/lorcana/cards/1/art.webp",
      "/uploads/abc.png",
      "data:image/png;base64,iVBORw0KGgo=",
      new File(["x"], "cover.png"),
    ]) {
      expect(parse({ name: "A", [field]: value }).success, String(value)).toBe(
        true,
      );
    }
  });

  it.each(IMAGE_FIELDS)("%s : refuse ce qui n'est pas une image", (field) => {
    const result = parse({ name: "A", [field]: "pas une url" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("items.invalidImage");
  });
});

describe("itemFormDefaults", () => {
  it("reprend l'étagère et les valeurs pré-remplies d'un scan", () => {
    const defaults = itemFormDefaults("shelf-1", {
      name: "Zelda",
      barcode: "0045496",
      imageUrl: "https://example.org/z.jpg",
      shelfId: "shelf-2",
    });
    expect(defaults).toMatchObject({
      shelfId: "shelf-2",
      name: "Zelda",
      barcode: "0045496",
      imageUrl: "https://example.org/z.jpg",
      condition: "used",
      presence: "owned",
      gradeStatus: "raw",
    });
  });

  it("part de l'étagère courante sans pré-remplissage", () => {
    expect(itemFormDefaults("shelf-1")).toMatchObject({
      shelfId: "shelf-1",
      name: "",
      imageUrl: null,
    });
  });
});
