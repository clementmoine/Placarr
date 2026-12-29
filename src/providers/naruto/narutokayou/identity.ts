import { decodeHtmlEntities } from "@/lib/text/html";

/**
 * Kayou identity — checklist shapes, id normalize, official id helpers.
 */

// ─── kayouLedgerTypes ───

/** Shared Kayou checklist shapes (narutocards.ca + external ledgers). */
export type KayouChecklistCard = {
  printed: string;
  number: string;
  name: string;
  rarity: string | null;
  faceUrl?: string | null;
  faceUrlAlternates?: string[];
  /** Which ledger supplied the primary face URL. */
  faceSource?: string | null;
};

export type KayouChecklistSet = {
  slug: string;
  code: string;
  label: string;
  url: string;
  cards: KayouChecklistCard[];
};

export type KayouChecklist = {
  source: string;
  url: string;
  observed?: string;
  ingest?: string;
  note?: string;
  sets: KayouChecklistSet[];
};

// ─── kayouIdNormalize ───

/**
 * Map Capsule Corp Gear / Alerte Hit display ids to Placarr Kayou numbers.
 *
 * CCG uses box-scoped refs (`SP-002` in T1W1) and full set prefixes (`NRZ08-ASP-001`).
 */
const KAYOU_BOX_TO_SET: Readonly<Record<string, string>> = {
  "T2.5": "t25w1",
  NinjaAge: "ninjaagebox",
  NinjaAgeN: "ninjaageboxn",
  YouthScroll: "scrollofyouth",
  NewYears: "newyeargiftbox",
  "Heaven&Earth": "smritiheavenscrolls1",
  Promo: "promo",
  Live: "live",
};

const SET_PREFIX_RE = /^[A-Za-z]+\d/;
const KAYOU_MULTI_PREFIX_RE = /^(NRSS|NRB\d{2}|NRZ\d{2}|NRCC)/i;

/** Capsule Corp box label → internal set code (`T4W8` → `t4w8`). */
export function kayouBoxToSetCode(box: string): string | null {
  const key = box.trim();
  if (!key) return null;
  // `T4W9`, `EX5`, `BlisterT3W1` : le code se lit dans le nom.
  const wave = /^(?:Blister)?(T\d+W\d+|EX\d+)$/.exec(key)?.[1];
  return wave?.toLowerCase() ?? KAYOU_BOX_TO_SET[key] ?? null;
}

/** Strip HTML entities and lenticular diamond from a printed id. */
export function kayouCleanPrintedId(raw: string): string {
  return decodeHtmlEntities(raw).replace(/◇/g, "").trim();
}

/**
 * Collapse ledger aliases onto multi-prefix forms used by narutocards.ca:
 * `nr.ss.hr.011` → `nrss.hr.011`, `nr.cc.r.001` → `cc.r.001`.
 * Also admit `slr+` as `slrplus` (printKey segments reject `+`).
 */
export function canonicalizeKayouNumber(number: string): string {
  let n = number.trim().toLowerCase();
  if (!n) return n;
  n = n.replace(/\+/g, "plus");
  // `NR-AR-001 (SILVER)` → `nr.ar.001silver`
  n = n.replace(/\s*\(([^)]+)\)\s*/g, "$1");
  n = n.replace(/\s+/g, "");
  // Même carte, écrite `NR-AR-001-SILVER` par narutocards.ca.
  n = n.replace(/\.silver$/, "silver");
  // `NRSS-SV-G05` (narutocards.ca) = `SS-SV-G05` (kayouofficial).
  n = n.replace(/^nrss\.sv\./, "ss.sv.");
  n = n.replace(/^nr\.ss\./, "nrss.");
  n = n.replace(/^nr\.?cc\./, "cc.");
  // `NRP-PTR-001` (narutocards.ca) = `NR-P-PTR-001`.
  n = n.replace(/^nrp\./, "nr.p.");
  n = n.replace(/^nr\.z(\d{2})\./, "nrz$1.");
  n = n.replace(/^nr\.b(\d{2})\./, "nrb$1.");
  return n;
}

/**
 * Sets where CapsuleCorp uses short `nr.*` while narutocards uses a wave
 * prefix (`nrb07.*` / `nrz06.*`). Mapping them collapses ~280 false twins.
 */
export const KAYOU_SET_WAVE_PREFIX: Readonly<Record<string, string>> = {
  t2w7: "nrb07",
  t4w6: "nrz06",
};

/**
 * Set-aware canonicalize: `nr.cr.023` in `t2w7` → `nrb07.cr.023`.
 */
export function canonicalizeKayouNumberForSet(
  setCode: string,
  number: string,
): string {
  const n = canonicalizeKayouNumber(number);
  const prefix = KAYOU_SET_WAVE_PREFIX[setCode.trim().toLowerCase()];
  if (!prefix) return n;
  if (n.startsWith(`${prefix}.`)) return n;
  const m = /^nr\.([a-z0-9]+)\.(\d+[a-z0-9]*)$/.exec(n);
  if (!m) return n;
  return `${prefix}.${m[1]}.${m[2]}`;
}

/**
 * Normalize a Kayou printed id to dotted lowercase (`NR-R-001` → `nr.r.001`).
 * Box-scoped CCG ids get an `nr.` prefix when missing a set prefix.
 */
export function kayouPrintedToNumber(printed: string): string | null {
  const clean = kayouCleanPrintedId(printed);
  if (!clean) return null;
  const upper = clean.toUpperCase();
  let dotted: string;
  if (KAYOU_MULTI_PREFIX_RE.test(clean) || SET_PREFIX_RE.test(clean)) {
    dotted = clean.toLowerCase().replace(/-/g, ".");
  } else if (/^[A-Z0-9+\-.]+-\d/.test(upper) || /^[A-Z]+\+\-\d/.test(upper)) {
    const withNr = upper.startsWith("NR-") ? upper : `NR-${upper}`;
    dotted = withNr.toLowerCase().replace(/-/g, ".");
  } else {
    dotted = clean.toLowerCase().replace(/-/g, ".");
  }
  return canonicalizeKayouNumber(dotted);
}

/** Restore uppercase dashed ref for display / image lookup. */
export function kayouNumberToPrinted(number: string): string {
  const n = number.trim().toLowerCase();
  if (!n.includes(".")) return n.toUpperCase();
  return n
    .split(".")
    .map((part) => part.toUpperCase())
    .join("-");
}

/** Derive hitmarket `{folder}/{file}` from a printed ref + rarity rank. */
export function kayouHitmarketRelativePath(
  printed: string,
  rank: string | null,
): string | null {
  const clean = kayouCleanPrintedId(printed);
  const parts = clean.split("-").filter(Boolean);
  if (parts.length < 2) return null;

  if (KAYOU_MULTI_PREFIX_RE.test(clean)) {
    const folder = (rank ?? parts[parts.length - 2] ?? "").trim().toUpperCase();
    if (!folder) return null;
    return `${folder}/${parts.join("-")}.webp`;
  }

  const tailNum = parseInt(parts[parts.length - 1]!, 10);
  if (!Number.isFinite(tailNum)) return null;

  if (SET_PREFIX_RE.test(parts[0]!)) {
    const rarity = parts[parts.length - 2]!.toUpperCase();
    return `${rarity}/${rarity}-${tailNum}.webp`;
  }

  const rarity = (rank ?? parts[0] ?? "").trim().toUpperCase();
  if (!rarity) return null;
  return `${rarity}/${rarity}-${tailNum}.webp`;
}

/** Hitmarket filename stem → dotted number when it carries a full Kayou prefix. */
export function kayouHitmarketFileToNumber(file: string): string | null {
  const stem = file.replace(/\.webp$/i, "").trim();
  if (!stem) return null;
  if (KAYOU_MULTI_PREFIX_RE.test(stem) || SET_PREFIX_RE.test(stem)) {
    return kayouPrintedToNumber(stem);
  }
  if (/^[A-Z]+-\d+$/i.test(stem)) return null;
  return null;
}

// ─── kayouOfficialId ───

/** Coquille du site : `NRSA-01-UR-001L3` pour `NRSA01-UR-001L3`. */
function repairOfficialIdCode(idCode: string): string {
  return idCode.trim().replace(/^(NR(?:EA|I|SA|SS|V))-(\d{2})-/i, "$1$2-");
}

/** `NREA02-UR-015L3` → `nrea02-ur-015l3` (curated filename + manifest key). */
export function kayouOfficialIdSlug(idCode: string): string {
  return repairOfficialIdCode(idCode)
    .toLowerCase()
    .replace(/\u25C7/g, "shin-")
    .replace(/◇/g, "shin-")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Cartes Ninja Age que l'édition américaine numérote autrement que la chinoise,
 * dont Placarr garde les numéros. Comparées image à image le 2026-12-29 sur
 * https://www.kayouofficial.com/en-US/series/series-0nyket49 : Tsunade et
 * Itachi sont échangés, et la XR à deux personnages porte le 001Y en Chine.
 */
const NINJA_AGE_RENUMBERED: Readonly<Record<string, string>> = {
  "qr.008": "cc.qr.009",
  "qr.009": "cc.qr.008",
  "xr.007s": "cc.xr.001yl5",
};

/**
 * Ninja Age official id → Placarr `cc.*` number.
 * `NRCCNA-◇MR-001` (early exclusive) → `cc.mr.001s`; `NRCCNA-MR-001` → `cc.mr.001`.
 * `NRCCNA-◇XR-001` (version dorée) → `cc.xr.001pl5`.
 */
export function kayouOfficialIdToCcNumber(idCode: string): string | null {
  const raw = idCode.trim();
  // `NRCCNA-◇MR-001` (diamond glued to rarity) vs `NRCCNA-MR-001`.
  const m = raw.match(/^NRCCNA-((?:\u25C7|◇))?([A-Za-z]+)-(\d+[A-Za-z0-9]*)$/i);
  if (!m) return null;
  const special = Boolean(m[1]);
  const tier = m[2]!.toLowerCase();
  const num = m[3]!.toLowerCase();
  const digits = num.replace(/l\d$/, "");
  const renumbered =
    NINJA_AGE_RENUMBERED[`${tier}.${digits}${special ? "s" : ""}`];
  if (renumbered) return renumbered;
  if (special && tier === "xr") return `cc.xr.${digits}pl5`;
  return `cc.${tier}.${num}${special ? "s" : ""}`;
}

/**
 * Official product id → catalogue set + dotted number.
 * - `NRCCNA-*` → set `ninjaagebox`, number `cc.*`
 * - `NREA02-CR-001L5` → set `nrea02`, number `nrea02.cr.001l5`
 * - `NRI01-*` / `NRSA01–04-*` / `NRV01-*` (Asie) → same pattern
 */
export function kayouOfficialIdToPrint(
  idCode: string,
): { setCode: string; number: string } | null {
  const cc = kayouOfficialIdToCcNumber(idCode);
  if (cc) return { setCode: "ninjaagebox", number: cc };

  const raw = repairOfficialIdCode(idCode);
  const m = raw.match(
    /^(NREA\d+|NRI\d+|NRSA\d+|NRSS\d+|NRV\d+)-((?:\u25C7|◇))?([A-Za-z+]+)-(\d+[A-Za-z0-9]*)$/i,
  );
  if (!m) return null;
  const product = m[1]!.toLowerCase();
  const special = Boolean(m[2]);
  const tier = m[3]!.toLowerCase().replace(/\+/g, "plus");
  const num = m[4]!.toLowerCase();
  return {
    setCode: product,
    number: `${product}.${tier}.${num}${special ? "s" : ""}`,
  };
}

/** Human label for an official product set code. */
export function kayouOfficialSetLabel(setCode: string): string {
  const code = setCode.trim().toLowerCase();
  const labels: Record<string, string> = {
    ninjaagebox: "Ninja Age",
    nrea01: "Earth Scroll (NREA01)",
    nrea02: "Earth Scroll (NREA02)",
    nrea03: "Earth Scroll Series 3 (NREA03)",
    nri01: "Earth Scroll Box (NRI01)",
    nrsa01: "Chapter Jin Series 1 (NRSA01)",
    nrsa02: "Chapter Jin Series 2 (NRSA02)",
    nrsa03: "Chapter Jin Series 3 (NRSA03)",
    nrsa04: "Chapter Jin Series 4 (NRSA04)",
    // Mêmes cartes que NRSA01, autre tirage : Corée, Asie du Sud-Est.
    nrv01: "Chapter Jin Series 1 — Asia (NRV01)",
  };
  return labels[code] ?? setCode.trim().toUpperCase();
}

/** Suffix keys for lookup when the catalogue ref omits the product prefix. */
export function kayouOfficialIdSuffixKeys(idCode: string): string[] {
  const parts = idCode.trim().split("-").filter(Boolean);
  if (parts.length < 2) return [];
  const keys = new Set<string>();
  keys.add(parts.slice(-2).join("-").toLowerCase());
  if (parts.length >= 3) {
    keys.add(parts.slice(-3).join("-").toLowerCase());
  }
  return [...keys];
}

/** Keys to try from a catalogue `reference` + optional rarity. */
export function kayouOfficialLookupKeys(
  reference: string,
  rarity?: string | null,
): string[] {
  const keys = new Set<string>();
  const ref = reference.trim();
  if (ref) keys.add(kayouOfficialIdSlug(ref));
  const parts = ref.split("-").filter(Boolean);
  if (parts.length >= 2) {
    keys.add(parts.slice(-2).join("-").toLowerCase());
  }
  const r = rarity?.trim().toUpperCase();
  if (r && parts.length >= 1) {
    const num = parts[parts.length - 1]!;
    keys.add(kayouOfficialIdSlug(`${r}-${num}`));
    keys.add(`${r.toLowerCase()}-${num.toLowerCase()}`);
  }
  return [...keys];
}
