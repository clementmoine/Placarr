export type { CompiledResult, ResolvedMatch, SourceProduct } from "./types";
export { uniqueClean } from "./parse";
export { compileResultForType, scoreTypeCandidate } from "./compile";
export { clusterSuggestions } from "./cluster";
export { mergeDuplicateMatches } from "./matchUtils";
