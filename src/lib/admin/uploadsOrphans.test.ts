import { describe, expect, it } from "vitest";

import { classifyUploads, uploadNamesInText } from "./uploadsOrphans";

describe("uploadNamesInText", () => {
  it("lit les noms de fichiers cités, en URL relative, absolue ou dans du JSON", () => {
    expect(
      uploadNamesInText(
        '{"url":"/uploads/a1.webp?v=3","alt":"http://h:3000/uploads/b%202.png"} /uploads/c.jpg)',
      ).sort(),
    ).toEqual(["a1.webp", "b 2.png", "c.jpg"]);
  });

  it("ignore ce qui n'est pas sous /uploads/", () => {
    expect(uploadNamesInText("/assets/naruto/x.webp uploads/y.png")).toEqual(
      [],
    );
  });
});

const file = (name: string, bytes = 10, modifiedAt = 0) => ({
  name,
  bytes,
  modifiedAt,
});

describe("classifyUploads", () => {
  it("garde les fichiers cités, liste les autres avec leur raison", () => {
    const report = classifyUploads(
      [
        file("used.webp"),
        file("lost.png", 30),
        file("aa_edited.webp"),
        file("aa.webp"),
        file("aa_edited.json"),
        file("bb_edited.webp"),
        file("bb_edited.json"),
        file("used.json"),
        file(".gitkeep"),
      ],
      new Set(["used.webp", "aa.webp", "bb_edited.webp"]),
    );
    expect(report.referencedCount).toBe(3);
    expect(report.orphans.map((o) => [o.name, o.reason]).sort()).toEqual([
      ["aa_edited.json", "sidecarOfUnreferenced"],
      ["aa_edited.webp", "derivedOfReferenced"],
      ["lost.png", "unreferenced"],
    ]);
  });
});
