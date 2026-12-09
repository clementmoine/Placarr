import { describe, expect, it } from "vitest";

import { advanceImageAttempt } from "./useImageFallback";

describe("advanceImageAttempt", () => {
  it("tries the next candidate only once when the thumbnail and preview both fail", () => {
    const first = { key: "card", index: 0 };
    const second = advanceImageAttempt(first, first);
    expect(second.index).toBe(1);
    expect(advanceImageAttempt(second, first)).toBe(second);
    expect(advanceImageAttempt(second, second).index).toBe(2);
  });

  it("ignores an error from a previous chain after returning to the same URL", () => {
    const previous = { key: "card", index: 0 };
    const current = { ...previous };
    expect(advanceImageAttempt(current, previous)).toBe(current);
  });
});
