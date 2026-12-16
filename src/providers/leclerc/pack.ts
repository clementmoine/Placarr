/**
 * Leclerc pack / op registry — **client-safe** (no `node:*`).
 * `cataloguePacks` imports this from the admin Catalogue tab.
 * Disk roots: {@link leclercCuratedDir} in `./curatedPaths`.
 */
/** Shared printKey game slug — every op keeps `leclerc:set-number`. */
export const LECLERC_PRINT_GAME = "leclerc";

export type LeclercFamilyId = "marvel" | "disney" | "starwars";

export type LeclercOpSpec = {
  /** Disk / catalogue set code (`marvel21`, `disney25`, …). */
  setCode: string;
  /** `data/<packId>/` + admin line id. */
  packId: `leclerc/${string}`;
  providerId: string;
  extractTarget: string;
  effectPackId: string;
  family: LeclercFamilyId;
  /** Toujours `true` pour une op listée — sinon elle n’est pas dans `LECLERC_OPS`. */
  enabled: boolean;
  /**
   * `finished` : l'opération est close en magasin, plus rien de nouveau n'y
   * est attendu ; la Sync automatique se contente de la recontrôler de loin
   * en loin. `living` : opération en cours ou encore en cours de moisson.
   */
  lifecycle: "living" | "finished";
};

const FAMILY_EFFECT: Record<LeclercFamilyId, string> = {
  marvel: "leclerc-marvel",
  disney: "leclerc-disney",
  starwars: "leclerc-starwars",
};

const FAMILY_META: Record<
  LeclercFamilyId,
  { id: string; labelFr: string; labelEn: string }
> = {
  marvel: { id: "marvel", labelFr: "Marvel", labelEn: "Marvel" },
  disney: { id: "disney", labelFr: "Disney", labelEn: "Disney" },
  starwars: { id: "starwars", labelFr: "Star Wars", labelEn: "Star Wars" },
};

function op(
  setCode: string,
  family: LeclercFamilyId,
  enabled: boolean,
  lifecycle: LeclercOpSpec["lifecycle"] = "finished",
): LeclercOpSpec {
  return {
    setCode,
    packId: `leclerc/${setCode}`,
    providerId: `leclerc${setCode}`,
    extractTarget: `leclerc-${setCode}`,
    effectPackId: FAMILY_EFFECT[family],
    family,
    enabled,
    lifecycle,
  };
}

/**
 * Toutes les opérations connues = lignes admin. Stub checklist OK
 * (densifier les noms plus tard) — pas de `enabled: false` « pour plus tard ».
 */
export const LECLERC_OPS: readonly LeclercOpSpec[] = [
  op("sw15", "starwars", true),
  op("sw16", "starwars", true),
  /** MicroPopz : 25 figurines (pas de cartes) — 1 figurine / pochette. */
  op("sw17", "starwars", true),
  op("sw18", "starwars", true),
  /** Stickers + dos jeu J1–J18 = une campagne (pas de ligne « Sticker Backs »). */
  op("sw19", "starwars", true),
  /** Stickers 1–144 + cartes mémoire C1–C40 = une campagne (Paninimania idm=7013). */
  op("marvel20", "marvel", true),
  op("marvel21", "marvel", true),
  op("marvel22", "marvel", true),
  op("marvel23", "marvel", true),
  op("marvel24", "marvel", true),
  op("disney25", "disney", true),
  op("disney26", "disney", true, "living"),
];

export const LECLERC_ACTIVE_OPS: readonly LeclercOpSpec[] = LECLERC_OPS.filter(
  (row) => row.enabled,
);

/** TCDB « Sticker Backs » n’est pas une op séparée — alias → campagne canonique. */
const SET_CODE_ALIASES: Readonly<Record<string, string>> = {
  sw19sb: "sw19",
  marvel20sb: "marvel20",
};

export function leclercOpForSetCode(setCode: string): LeclercOpSpec | null {
  const raw = setCode.trim().toLowerCase();
  const code = SET_CODE_ALIASES[raw] ?? raw;
  return LECLERC_OPS.find((row) => row.setCode === code) ?? null;
}

export function leclercOpForExtractTarget(
  target: string,
): LeclercOpSpec | null {
  return LECLERC_OPS.find((row) => row.extractTarget === target) ?? null;
}

export function leclercFamilyMeta(family: LeclercFamilyId) {
  return FAMILY_META[family];
}
