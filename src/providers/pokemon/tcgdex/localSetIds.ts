/**
 * TCGdex API set id → local catalogue id.
 *
 * TCGdex publishes anniversary / oddball ids (`30th`) that break the ME block
 * sequence next to `me01`…`me05`. We store the padded block id (`me05.5`) so
 * check-lists read `ME05.5 — …` and Live normalize still yields `me5-5`.
 *
 * API traffic keeps using the remote id (`provider_id`, `/sets/30th`).
 */
import { discoveredLocalSetId, discoveredRemoteSetId } from "./discoveredSets";

export const TCGDEX_API_TO_LOCAL_SET: Readonly<Record<string, string>> = {
  "30th": "me05.5",
  "30th-c": "me05.5c",
};

const LOCAL_TO_API: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(TCGDEX_API_TO_LOCAL_SET).map(([api, local]) => [local, api]),
);

/** Canonical set id for prints / printKeys / the set picker. */
export function canonicalTcgdexSetId(
  setId: string | null | undefined,
): string | null {
  const raw = setId?.trim().toLowerCase();
  if (!raw) return null;
  return TCGDEX_API_TO_LOCAL_SET[raw] ?? discoveredLocalSetId(raw) ?? raw;
}

/** Remote `/sets/{id}` / card-id prefix when talking to the API. */
export function tcgdexApiSetId(
  setId: string | null | undefined,
): string | null {
  const raw = setId?.trim().toLowerCase();
  if (!raw) return null;
  return LOCAL_TO_API[raw] ?? discoveredRemoteSetId(raw) ?? raw;
}

/**
 * Collector number as printed / stored locally.
 *
 * TCGdex ships Unown `?` as localId `%3F` (and id `exu-%3F`) — a URL encoding
 * leak, not a collector marking. We keep `?` / `!` in printKeys so the checklist
 * reads `?/028`, not `%3F/028`.
 */
export function normalizeTcgdexLocalId(
  localId: string | null | undefined,
): string {
  const raw = localId?.trim() ?? "";
  if (!raw) return "";
  if (/^%3f$/i.test(raw)) return "?";
  if (/^%21$/i.test(raw)) return "!";
  if (raw.includes("%")) {
    try {
      const decoded = decodeURIComponent(raw);
      if (decoded === "?" || decoded === "!") return decoded;
    } catch {
      /* keep raw */
    }
  }
  return raw;
}

/**
 * Card ids to try against `/cards/{id}`, given a local printKey set segment.
 * Prefer the API form when it differs (e.g. `30th-023` before `me05.5-023`).
 */
export function tcgdexApiCardIdCandidates(
  localSetId: string,
  localId: string,
): string[] {
  const local = localSetId.trim().toLowerCase();
  const number = normalizeTcgdexLocalId(localId);
  if (!local || !number) return [];
  // Un point suivi d'un chiffre est un vrai point (`sv03.5`) ; devant une
  // lettre, c'est le tiret d'origine (`tk.xy.latia`, `2018sm.fr`) : on
  // commence par la forme qui existe.
  const dashed = local.replace(/\./g, "-");
  const dashFirst = /\.[a-z]/.test(local);
  const api = tcgdexApiSetId(local) ?? local;
  const out: string[] = [];
  const push = (set: string, num: string) => {
    const id = `${set}-${num}`;
    if (!out.includes(id)) out.push(id);
  };
  /*
    Unown `?` : TCGdex stocke l'id `exu-%3F` (caractères %, 3, F). Il faut
    tenter cette forme **avant** `exu-?`, sinon `encodeURIComponent` produit
    `exu-%3F` qui 404 — le 200 veut `exu-%253F` (= encode de `%3F`).
  */
  const numbers =
    number === "?" ? ["%3F", "?"] : number === "!" ? ["!", "%21"] : [number];
  // Série découverte puis publiée : TCGdex peut numéroter `1` pour `001`.
  const unpadded = number.replace(/^0+(?=\d)/, "");
  if (discoveredRemoteSetId(local) && unpadded !== number) {
    numbers.push(unpadded);
  }
  for (const num of numbers) {
    if (dashFirst) push(dashed, num);
    push(api, num);
    if (api !== local) push(local, num);
    push(dashed, num);
  }
  return out;
}

/**
 * Clé d'ère d'un set id TCGdex : `sv08` / `sv08.5` → `sv`, `2024sv` → `sv`,
 * `me05.5` → `me`, `tk-ex-latia` → `ex`, `bwp` / `swshp` → `bw` / `swsh`.
 * Sert à rattacher McDo / kits / promos au même bloc que les extensions
 * principales, sans liste magique de noms.
 */
export function tcgdexEraKey(setId: string): string | null {
  const id = setId.trim().toLowerCase();
  if (!id) return null;
  // Trainer kits: `tk-xy-n` → era of the kit line (`xy`), not `tk`.
  const kit = id.match(/^tk-([a-z]+)/);
  if (kit?.[1]) {
    // TCGdex numérote la ligne HeartGold `tk-hs-*` alors que les sets sont `hgss*`.
    if (kit[1] === "hs") return "hgss";
    return kit[1];
  }
  const mcdonalds = id.match(/^\d{4}([a-z]+)/);
  if (mcdonalds?.[1]) return mcdonalds[1];
  /*
    Promos Black Star / ère : `bwp`→`bw`, `swshp`→`swsh`, `hgssp`→`hgss`.
    Pas `pop*` (ère POP) ni `np` (Promo Nintendo sous POP).
  */
  const promo = id.match(/^([a-z]{2,})p$/);
  if (promo?.[1] && promo[1] !== "po" && id !== "np") {
    return promo[1];
  }
  // Énergies d'ère : `sve`→`sv`, `mee`→`me`.
  const energy = id.match(/^([a-z]{2,})e$/);
  if (energy?.[1] && !/\d/.test(id)) return energy[1];
  /*
    Sous-collections lettre sans chiffre : `exu` (Zarbi) → `ex`.
    On évite les préfixes qui casseraient une ère réelle (`neo`, `pop`).
  */
  const letterSub = id.match(/^([a-z]{2,3})[a-z]$/);
  if (letterSub?.[1] && !/\d/.test(id)) {
    const prefix = letterSub[1];
    if (prefix !== "ne" && prefix !== "po") return prefix;
  }
  const main = id.match(/^([a-z]+)/);
  return main?.[1] ?? null;
}
