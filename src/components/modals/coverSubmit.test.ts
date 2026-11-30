import { describe, expect, it } from "vitest";

import { coverFieldsForSubmit } from "./coverSubmit";

describe("coverFieldsForSubmit", () => {
  it("n'envoie pas l'Affiche affichée quand l'utilisateur n'a rien choisi", () => {
    expect(
      coverFieldsForSubmit({
        imageUrl: "https://ex/auto.jpg",
        coverMode: null,
        imageTouched: false,
      }),
    ).toEqual({});
  });

  it("envoie un choix explicite avec son mode", () => {
    expect(
      coverFieldsForSubmit({
        imageUrl: "/uploads/mine.webp",
        coverMode: "pinned",
        imageTouched: true,
      }),
    ).toEqual({ imageUrl: "/uploads/mine.webp", coverMode: "pinned" });
    expect(
      coverFieldsForSubmit({
        imageUrl: "https://ex/auto.jpg",
        coverMode: "auto",
        imageTouched: false,
      }),
    ).toEqual({ imageUrl: "https://ex/auto.jpg", coverMode: "auto" });
  });

  it("garde une image modifiée sans mode (scan, retrait)", () => {
    expect(
      coverFieldsForSubmit({
        imageUrl: null,
        coverMode: null,
        imageTouched: true,
      }),
    ).toEqual({ imageUrl: null, coverMode: null });
  });
});
