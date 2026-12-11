"use client";

import {
  type ApiStatus,
  type MappingProbeStatus,
  type ProviderMappingAuditPayload,
  type ProviderRegistryPayload,
} from "./adminProviderTypes";

import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { useState } from "react";
import { findFuzzySuggestions } from "@/lib/text/rankSuggestions";
import {
  ProviderCapability,
  ProviderType,
  normalizeProviderKey,
} from "./adminTypes";
import { intlLocale } from "@/core/locale/intl";

/**
 * Données et réglages de l'onglet « Providers » de l'admin : statut des API,
 * registre, audit de mapping, filtres et tri. Tenu par la page (les onglets
 * démontent leur contenu, les filtres doivent survivre à un changement
 * d'onglet) et appelé avant son retour anticipé.
 */
export function useAdminProviders({
  locale,
  isAdmin,
  providersTabActive,
}: {
  locale: string;
  isAdmin: boolean;
  providersTabActive: boolean;
}) {
  const [expandedErrors, setExpandedErrors] = useState<Record<string, boolean>>(
    {},
  );

  const {
    data: apis,
    isLoading,
    refetch,
    isFetching,
  } = useQuery<ApiStatus[]>({
    queryKey: ["adminStatus"],
    queryFn: async () => {
      const res = await axios.get("/api/admin/status");
      return res.data;
    },
    enabled: isAdmin && providersTabActive,
    refetchOnWindowFocus: false,
  });

  const {
    data: providerRegistry,
    isLoading: isLoadingProviders,
    isFetching: isFetchingProviders,
    refetch: refetchProviders,
  } = useQuery<ProviderRegistryPayload>({
    queryKey: ["adminProvidersRegistry"],
    queryFn: async () => {
      const res = await axios.get("/api/admin/providers");
      return res.data;
    },
    enabled: isAdmin && providersTabActive,
    refetchOnWindowFocus: false,
  });

  const {
    data: providerMappingAudit,
    isFetching: isFetchingMappingAudit,
    refetch: refetchMappingAudit,
  } = useQuery<ProviderMappingAuditPayload>({
    queryKey: ["adminProviderMappingAudit"],
    queryFn: async () => {
      const res = await axios.get("/api/admin/provider-mapping-audit");
      return res.data;
    },
    enabled: false,
    refetchOnWindowFocus: false,
  });

  const [providerSearch, setProviderSearch] = useState("");
  const [providerTypeFilter, setProviderTypeFilter] = useState<
    "all" | ProviderType
  >("all");
  const [providerRuntimeFilter, setProviderRuntimeFilter] = useState<
    "all" | "up" | "down" | "unconfigured" | "no-probe"
  >("all");
  const [providerSortBy, setProviderSortBy] = useState<
    | "provider"
    | "types"
    | "canonical"
    | "auth"
    | "config"
    | "status"
    | ProviderCapability
  >("provider");
  const [providerSortDirection, setProviderSortDirection] = useState<
    "asc" | "desc"
  >("asc");
  const [showProviderRuntime, setShowProviderRuntime] = useState(false);
  const [showCoverageByType, setShowCoverageByType] = useState(false);
  const [mappingAuditFilter, setMappingAuditFilter] = useState<
    "all" | MappingProbeStatus
  >("all");

  const formatAdminDate = (value: string) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;

    return new Intl.DateTimeFormat(intlLocale(locale), {
      dateStyle: "short",
      timeStyle: "short",
    }).format(date);
  };

  const capabilityLabel = (capability: ProviderCapability) => {
    if (locale === "fr") {
      const labels: Record<ProviderCapability, string> = {
        identify: "Code-barres / identification",
        price: "Prix",
        rating: "Evaluation",
        ageRating: "Public",
        cover: "Image / jaquette",
        description: "Description",
        screenshots: "Screenshots",
        releaseDate: "Date de sortie",
        duration: "Durée / time-to-beat",
        people: "Auteurs / studios",
        players: "Nombre de joueurs",
        pageCount: "Nombre de pages",
        tracksCount: "Nombre de pistes",
        shelfArt: "Logos d'étagère",
      };
      return labels[capability];
    }
    const labels: Record<ProviderCapability, string> = {
      identify: "Barcode / identify",
      price: "Price",
      rating: "Rating",
      ageRating: "Audience",
      cover: "Cover",
      description: "Description",
      screenshots: "Screenshots",
      releaseDate: "Release date",
      duration: "Duration / time-to-beat",
      people: "People / studios",
      players: "Player count",
      pageCount: "Page count",
      tracksCount: "Track count",
      shelfArt: "Shelf logos",
    };
    return labels[capability];
  };

  const typeLabel = (type: ProviderType) => {
    if (locale === "fr") {
      const labels: Record<ProviderType, string> = {
        games: "Jeux video",
        movies: "Films / series",
        musics: "Musique",
        books: "Livres",
        boardgames: "Jeux de societe",
        hardware: "Materiel",
        tcg: "Cartes a collectionner",
        toys: "Jouets",
      };
      return labels[type];
    }
    const labels: Record<ProviderType, string> = {
      games: "Games",
      movies: "Movies",
      musics: "Music",
      books: "Books",
      boardgames: "Board games",
      hardware: "Hardware",
      tcg: "Trading cards",
      toys: "Toys",
    };
    return labels[type];
  };

  const toggleError = (name: string) => {
    setExpandedErrors((prev) => ({
      ...prev,
      [name]: !prev[name],
    }));
  };

  const metadataApis = apis?.filter((a) => a.type === "metadata") || [];

  const providerById = new Map(
    (providerRegistry?.providers || []).map((provider) => [
      provider.id,
      provider,
    ]),
  );

  const healthyCount = apis?.filter((a) => a.status === "up").length || 0;
  const totalCount = apis?.length || 0;

  const runtimeStatusByProviderKey = new Map(
    (apis || []).map((api) => [normalizeProviderKey(api.name), api]),
  );
  const runtimeStatusByProviderId = new Map(
    (apis || []).map((api) => [api.providerId, api]),
  );

  const providersWithRuntime = (providerRegistry?.providers || []).map(
    (provider) => {
      const runtime =
        runtimeStatusByProviderId.get(provider.id) ||
        runtimeStatusByProviderKey.get(normalizeProviderKey(provider.label)) ||
        runtimeStatusByProviderKey.get(normalizeProviderKey(provider.id));
      return {
        ...provider,
        runtime,
      };
    },
  );

  const providerHealthSummary = providersWithRuntime.reduce(
    (acc, provider) => {
      if (provider.configured) {
        acc.configured += 1;
      }
      if (provider.runtime?.status === "up") {
        acc.up += 1;
      } else if (provider.runtime?.status === "down") {
        acc.down += 1;
      } else if (provider.runtime?.status === "unconfigured") {
        acc.unconfigured += 1;
      } else {
        acc.noProbe += 1;
      }
      return acc;
    },
    { configured: 0, up: 0, down: 0, unconfigured: 0, noProbe: 0 },
  );

  const coverageRisks = (providerRegistry?.coverage || []).flatMap((entry) =>
    entry.capabilities
      .filter(
        (cell) => cell.risk === "missing" || cell.risk === "single-source",
      )
      .map((cell) => ({ type: entry.type, ...cell })),
  );

  const mappingAuditSummary = (providerMappingAudit?.probes || []).reduce(
    (acc, probe) => {
      acc[probe.status] += 1;
      return acc;
    },
    { ok: 0, partial: 0, empty: 0, blocked: 0, error: 0 },
  );
  const filteredMappingProbes = (providerMappingAudit?.probes || []).filter(
    (probe) =>
      mappingAuditFilter === "all" || probe.status === mappingAuditFilter,
  );
  const mappingStatusRank: Record<MappingProbeStatus, number> = {
    error: 5,
    blocked: 4,
    empty: 3,
    partial: 2,
    ok: 1,
  };
  const sortedMappingProbes = [...filteredMappingProbes].sort((a, b) => {
    const rankDiff = mappingStatusRank[b.status] - mappingStatusRank[a.status];
    if (rankDiff !== 0) return rankDiff;
    return a.label.localeCompare(b.label, undefined, { numeric: true });
  });

  const searchTerm = providerSearch.trim().toLowerCase();
  const eligibleProviders = providersWithRuntime.filter((provider) => {
    if (
      providerTypeFilter !== "all" &&
      !provider.types.includes(providerTypeFilter)
    ) {
      return false;
    }
    if (providerRuntimeFilter === "all") return true;
    if (providerRuntimeFilter === "no-probe") return !provider.runtime;
    return provider.runtime?.status === providerRuntimeFilter;
  });
  const exactProviders = eligibleProviders.filter((provider) =>
    `${provider.label} ${provider.id}`.toLowerCase().includes(searchTerm),
  );
  const filteredProviders =
    exactProviders.length > 0 || !searchTerm
      ? exactProviders
      : findFuzzySuggestions(
          eligibleProviders,
          searchTerm,
          ({ label }) => label,
        );

  const sortStatusRank = (status?: "up" | "down" | "unconfigured") => {
    if (status === "up") return 3;
    if (status === "down") return 2;
    if (status === "unconfigured") return 1;
    return 0;
  };

  const sortedProviders = [...filteredProviders].sort((a, b) => {
    const direction = providerSortDirection === "asc" ? 1 : -1;

    if (
      providerSortBy === "provider" ||
      providerSortBy === "types" ||
      providerSortBy === "auth" ||
      providerSortBy === "status"
    ) {
      let left = "";
      let right = "";
      if (providerSortBy === "provider") {
        left = `${a.label} ${a.id}`.toLowerCase();
        right = `${b.label} ${b.id}`.toLowerCase();
      } else if (providerSortBy === "types") {
        left = a.types.join("|");
        right = b.types.join("|");
      } else if (providerSortBy === "auth") {
        left = a.auth.kind;
        right = b.auth.kind;
      } else {
        left = String(sortStatusRank(a.runtime?.status));
        right = String(sortStatusRank(b.runtime?.status));
      }
      const cmp = left.localeCompare(right, undefined, { numeric: true });
      return cmp !== 0
        ? cmp * direction
        : a.label.localeCompare(b.label, undefined, { numeric: true });
    }

    if (providerSortBy === "canonical" || providerSortBy === "config") {
      const left = providerSortBy === "canonical" ? a.canonical : a.configured;
      const right = providerSortBy === "canonical" ? b.canonical : b.configured;
      if (left === right) {
        return a.label.localeCompare(b.label, undefined, { numeric: true });
      }
      return (left ? 1 : -1) * direction;
    }

    const leftHas = a.capabilities.includes(providerSortBy);
    const rightHas = b.capabilities.includes(providerSortBy);
    if (leftHas === rightHas) {
      return a.label.localeCompare(b.label, undefined, { numeric: true });
    }
    return (leftHas ? 1 : -1) * direction;
  });

  const handleProviderSort = (
    key:
      | "provider"
      | "types"
      | "canonical"
      | "auth"
      | "config"
      | "status"
      | ProviderCapability,
  ) => {
    if (providerSortBy === key) {
      setProviderSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
      return;
    }
    setProviderSortBy(key);
    setProviderSortDirection("asc");
  };

  return {
    apis,
    capabilityLabel,
    coverageRisks,
    expandedErrors,
    filteredMappingProbes,
    filteredProviders,
    formatAdminDate,
    handleProviderSort,
    healthyCount,
    isFetching,
    isFetchingMappingAudit,
    isFetchingProviders,
    isLoading,
    isLoadingProviders,
    mappingAuditFilter,
    mappingAuditSummary,
    metadataApis,
    providerById,
    providerHealthSummary,
    providerMappingAudit,
    providerRegistry,
    providerRuntimeFilter,
    providerSearch,
    providerSortBy,
    providerSortDirection,
    providerTypeFilter,
    providersWithRuntime,
    refetch,
    refetchMappingAudit,
    refetchProviders,
    setMappingAuditFilter,
    setProviderRuntimeFilter,
    setProviderSearch,
    setProviderTypeFilter,
    setShowCoverageByType,
    setShowProviderRuntime,
    showCoverageByType,
    showProviderRuntime,
    sortedMappingProbes,
    sortedProviders,
    toggleError,
    totalCount,
    typeLabel,
  };
}

export type AdminProvidersState = ReturnType<typeof useAdminProviders>;
