import { foldDiacritics } from "@/lib/text/fold";

export type ProviderType =
  | "games"
  | "movies"
  | "musics"
  | "books"
  | "boardgames"
  | "hardware"
  | "tcg"
  | "toys";

export type ProviderCapability =
  | "identify"
  | "price"
  | "rating"
  | "ageRating"
  | "cover"
  | "description"
  | "screenshots"
  | "releaseDate"
  | "duration"
  | "people"
  | "players"
  | "pageCount"
  | "tracksCount"
  | "shelfArt";

interface TeardownNameBlock {
  kind:
    | "title"
    | "platform"
    | "edition"
    | "region"
    | "format"
    | "condition"
    | "year"
    | "noise";
  text: string;
  reason: string;
}

interface TeardownNameParse {
  rawName: string;
  cleanName: string;
  platformKey: string | null;
  blocks: TeardownNameBlock[];
}

interface TeardownProviderContribution {
  provider: string;
  phase: "barcode" | "metadata" | "merged";
  status: "hit" | "empty" | "error" | "skipped";
  durationMs: number;
  fields: Array<{
    field: string;
    value: string;
    confidence?: number;
  }>;
  products: Array<{
    name: string;
    coverUrl?: string | null;
    platformKey?: string | null;
  }>;
  error?: string;
  rawSample?: unknown;
  coverSelection?: {
    selectedUrl: string | null;
    candidates: Array<{
      url: string;
      type: string;
      source?: string;
      role?: string;
      score: number;
      selected: boolean;
      signals: string[];
      width?: number;
      height?: number;
      aspectRatio?: number;
      format?: string;
    }>;
  };
}

export interface ProductTeardownResult {
  input: {
    barcode: string;
    name: string;
    type: string;
    platform: string | null;
    providers?: string[];
  };
  inferredType?: string | null;
  selectedName: string;
  barcodeResult: unknown;
  parser: TeardownNameParse[];
  providers: TeardownProviderContribution[];
  coverage: Array<{
    field: string;
    providers: string[];
    values: string[];
    confidence?: number;
  }>;
  gaps: string[];
  globalConfidence: number;
  generatedAt: string;
}

export const providerTypesOrder: ProviderType[] = [
  "games",
  "movies",
  "musics",
  "books",
  "boardgames",
  "hardware",
  "tcg",
  "toys",
];

export const matrixCapabilities: ProviderCapability[] = [
  "identify",
  "price",
  "rating",
  "ageRating",
  "cover",
  "description",
  "screenshots",
  "releaseDate",
  "duration",
  "people",
  "players",
  "pageCount",
  "tracksCount",
  "shelfArt",
];

export const normalizeProviderKey = (value: string) =>
  foldDiacritics(value)
    .replace(/[^a-z0-9]+/gi, "")
    .toLowerCase();

export function teardownStatusClass(
  status: TeardownProviderContribution["status"],
) {
  if (status === "hit") {
    return "bg-emerald-500/10 text-emerald-700 border-emerald-500/25 dark:text-emerald-300";
  }
  if (status === "error") {
    return "bg-destructive/10 text-destructive border-destructive/25";
  }
  return "bg-zinc-500/10 text-zinc-600 border-zinc-500/20 dark:text-zinc-300";
}

export function teardownBlockClass(kind: TeardownNameBlock["kind"]) {
  if (kind === "title") {
    return "bg-primary/10 text-primary border-primary/25";
  }
  if (kind === "platform") {
    return "bg-cyan-500/10 text-cyan-700 border-cyan-500/25 dark:text-cyan-300";
  }
  if (kind === "edition") {
    return "bg-violet-500/10 text-violet-700 border-violet-500/25 dark:text-violet-300";
  }
  if (kind === "condition" || kind === "noise") {
    return "bg-amber-500/10 text-amber-700 border-amber-500/25 dark:text-amber-300";
  }
  return "bg-zinc-500/10 text-zinc-700 border-zinc-500/20 dark:text-zinc-300";
}
