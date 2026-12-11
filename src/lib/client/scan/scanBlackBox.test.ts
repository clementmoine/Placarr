import { describe, expect, it } from "vitest";

import { createScanBlackBox, SCAN_BLACK_BOX_MAX_CRUMBS } from "./scanBlackBox";

function memoryStore() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

describe("boîte noire du scan", () => {
  it("rend au chargement suivant une session restée ouverte (page tuée)", () => {
    const store = memoryStore();
    let clock = 1_000;
    const before = createScanBlackBox(store, () => clock, "iPhone Safari");
    before.open();
    clock += 500;
    before.crumb("camera-live", { width: 1920, height: 1080 });
    clock += 2_000;
    before.crumb("barcode", { value: "3344422764353" });
    // La page meurt ici : rien n'appelle close().

    const after = createScanBlackBox(store, () => clock + 10_000, "iPhone");
    const crashed = after.takeCrashed();
    expect(crashed).toMatchObject({
      open: true,
      startedAt: 1_000,
      userAgent: "iPhone Safari",
      crumbs: [
        { step: "open", at: 1_000 },
        { step: "camera-live", at: 1_500, detail: { width: 1920 } },
        { step: "barcode", at: 3_500, detail: { value: "3344422764353" } },
      ],
    });
    // Rendue une seule fois.
    expect(after.takeCrashed()).toBeNull();
  });

  it("ne rend rien pour une session fermée proprement", () => {
    const store = memoryStore();
    const box = createScanBlackBox(store, () => 1, "ua");
    box.open();
    box.crumb("barcode", { value: "1" });
    box.close();
    expect(createScanBlackBox(store, () => 2, "ua").takeCrashed()).toBeNull();
  });

  it("ne garde que les dernières étapes", () => {
    const store = memoryStore();
    const box = createScanBlackBox(store, () => 1, "ua");
    box.open();
    for (let i = 0; i < SCAN_BLACK_BOX_MAX_CRUMBS + 15; i++) {
      box.crumb("frame", { i });
    }
    const crashed = createScanBlackBox(store, () => 2, "ua").takeCrashed();
    expect(crashed?.crumbs).toHaveLength(SCAN_BLACK_BOX_MAX_CRUMBS);
    expect(crashed?.crumbs.at(-1)?.detail).toEqual({
      i: SCAN_BLACK_BOX_MAX_CRUMBS + 14,
    });
  });

  it("ne casse jamais le scan quand le stockage est refusé", () => {
    const refusing = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {
        throw new Error("denied");
      },
    };
    const box = createScanBlackBox(refusing, () => 1, "ua");
    expect(() => {
      box.open();
      box.crumb("barcode");
      box.close();
    }).not.toThrow();
    expect(box.takeCrashed()).toBeNull();
    expect(createScanBlackBox(null, () => 1, "ua").takeCrashed()).toBeNull();
  });
});
