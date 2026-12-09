import { ChevronDown, ChevronUp } from "lucide-react";
import { ProviderCapability, ProviderType } from "./adminTypes";

export interface ApiStatus {
  providerId: string;
  name: string;
  type: "metadata";
  configured: boolean;
  status: "up" | "down" | "unconfigured";
  latency: number | null;
  error: string | null;
  credits: { remaining: number; limit: number } | null;
}

export interface ProviderRegistryEntry {
  id: string;
  label: string;
  types: ProviderType[];
  capabilities: ProviderCapability[];
  canonical: boolean;
  notes?: string;
  websiteUrl?: string;
  apiKeyDashboardUrl?: string;
  auth:
    | { kind: "none" }
    | { kind: "scrape" }
    | { kind: "key"; env: string[]; free: boolean };
  configured: boolean;
  accountLink?: boolean;
}

export interface ProviderCoverageEntry {
  capability: ProviderCapability;
  providers: string[];
  configuredCount: number;
  risk: "missing" | "single-source" | "ok" | "n/a";
}

export interface ProviderCoverageByType {
  type: ProviderType;
  capabilities: ProviderCoverageEntry[];
}

export interface ProviderRegistryPayload {
  providers: ProviderRegistryEntry[];
  coverage: ProviderCoverageByType[];
}

export type MappingProbeStatus =
  "ok" | "partial" | "empty" | "blocked" | "error";

export interface ProviderMappingProbeEntry {
  providerId: string;
  label: string;
  status: MappingProbeStatus;
  sampleInput: string;
  mappedKeys: string[];
  unusedKeys: string[];
  attachmentsCount: number;
  factsCount: number;
  reason: string | null;
  example: string | null;
}

export interface ProviderMappingAuditPayload {
  generatedAt: string;
  probes: ProviderMappingProbeEntry[];
}

export type ProviderSortKey =
  | "provider"
  | "types"
  | "canonical"
  | "auth"
  | "config"
  | "status"
  | ProviderCapability;

// Hissé hors du composant page : créé dans le render, il perdait son identité
// à chaque rendu (règle react-hooks/static-components).
export function SortIndicator({
  sortKey,
  sortBy,
  direction,
}: {
  sortKey: ProviderSortKey;
  sortBy: ProviderSortKey;
  direction: "asc" | "desc";
}) {
  if (sortBy !== sortKey) {
    return <ChevronDown className="size-3.5 opacity-30" />;
  }
  return direction === "asc" ? (
    <ChevronUp className="size-3.5 text-primary" />
  ) : (
    <ChevronDown className="size-3.5 text-primary" />
  );
}
