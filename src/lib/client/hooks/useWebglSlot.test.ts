import { expect, it, vi } from "vitest";

import { releaseDetachedCanvas } from "./useWebglSlot";

function fakeCanvas(isConnected: boolean) {
  const loseContext = vi.fn();
  const canvas = {
    isConnected,
    getContext: () => ({ getExtension: () => ({ loseContext }) }),
  };
  return { canvas: canvas as unknown as HTMLCanvasElement, loseContext };
}

it("rend le contexte d'une toile retirée de la page", async () => {
  const { canvas, loseContext } = fakeCanvas(false);
  releaseDetachedCanvas(canvas);
  await Promise.resolve();
  expect(loseContext).toHaveBeenCalledOnce();
});

it("garde celui d'une toile remontée au même endroit", async () => {
  const { canvas, loseContext } = fakeCanvas(true);
  releaseDetachedCanvas(canvas);
  await Promise.resolve();
  expect(loseContext).not.toHaveBeenCalled();
});
