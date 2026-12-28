import type { InferenceSession, Tensor } from "onnxruntime-node";
import { expect, it } from "vitest";

import { agree, readCard } from "./cardReader";

it("ne laisse trancher le mot que là où le modèle hésite", () => {
  const read = [10, 100, 100, 150, 150, 250];
  const asked = [255, 255, 0, 255, 0, 0];
  const kept = Array.from(agree(read, asked), (value) => value >= 128);
  expect(kept).toEqual([false, true, false, true, false, true]);
});

it("regarde la carte et son miroir, puis remet le miroir à l'endroit", async () => {
  // Rouge à gauche seulement ; ce modèle répond la part de rouge de l'image.
  const [width, height] = [64, 32];
  const rgb = Buffer.alloc(width * height * 3);
  for (let i = 0; i < width * height; i += 1) {
    if (i % width < width / 4) rgb[3 * i] = 255;
  }
  let runs = 0;
  const session = {
    run: async ({ image }: { image: Tensor }) => {
      runs += 1;
      const area = image.dims[2]! * image.dims[3]!;
      return { subject: { data: (image.data as Float32Array).slice(0, area) } };
    },
  } as unknown as InferenceSession;
  const read = await readCard(session, rgb, width, height);
  expect(runs).toBe(2);
  expect(read).toHaveLength(width * height);
  const row = 16 * width;
  expect([read[row + 4], read[row + 32], read[row + 60]]).toEqual([255, 0, 0]);
});
