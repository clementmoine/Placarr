"use client";

import { type MappingProbeStatus, SortIndicator } from "./adminProviderTypes";

import { ProviderAccountLinkPanel } from "@/components/admin/ProviderAccountLinkPanel";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Activity,
  Database,
  Key,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  ChevronDown,
  ChevronUp,
  ExternalLink,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ProviderType,
  matrixCapabilities,
  providerTypesOrder,
} from "./adminTypes";
import type { AdminProvidersState } from "./useAdminProviders";

export function ProvidersPanel({
  providersView,
  t,
  locale,
}: {
  providersView: AdminProvidersState;
  t: (key: string, options?: Record<string, unknown>) => string;
  locale: string;
}) {
  return (
    <>
      {providersView.isLoadingProviders ? (
        <div className="grid gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : (
        <>
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold tracking-tight">
                {locale === "fr"
                  ? "Registre des providers"
                  : "Providers registry"}
              </h2>
              <p className="text-sm text-muted-foreground">
                {locale === "fr"
                  ? "Source unique des rôles, couverture et état runtime."
                  : "Single source of truth for roles, coverage and runtime state."}
              </p>
            </div>
            <Button
              id="btn-refresh-status"
              variant="outline"
              size="sm"
              onClick={() => {
                providersView.refetch();
                providersView.refetchProviders();
                providersView.refetchMappingAudit();
              }}
              disabled={
                providersView.isLoading ||
                providersView.isFetching ||
                providersView.isFetchingProviders
              }
              className="w-full sm:w-auto"
            >
              <RefreshCw
                className={`size-4 ${providersView.isFetching || providersView.isFetchingProviders ? "animate-spin" : ""}`}
              />
              {t("admin.status.refresh")}
            </Button>
          </div>

          {/* Local indexes live under Catalogue (corpus hub). */}

          <div className="rounded-lg border bg-card/40 px-3 py-2">
            <button
              type="button"
              onClick={() =>
                providersView.setShowProviderRuntime((prev) => !prev)
              }
              className="w-full flex items-center justify-between text-sm font-medium"
            >
              <span className="flex items-center gap-2">
                <Activity className="size-4 text-primary" />
                {locale === "fr"
                  ? "Santé système et APIs"
                  : "System & APIs health"}
              </span>
              {providersView.showProviderRuntime ? (
                <ChevronUp className="size-4 text-muted-foreground" />
              ) : (
                <ChevronDown className="size-4 text-muted-foreground" />
              )}
            </button>
          </div>

          {providersView.showProviderRuntime &&
            (providersView.isLoading ? (
              <div className="grid gap-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <Skeleton key={i} className="h-28 rounded-xl" />
                  ))}
                </div>
                <Skeleton className="h-6 w-48" />
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <Skeleton key={i} className="h-44 rounded-xl" />
                  ))}
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <Card className="relative overflow-hidden border bg-card/60 backdrop-blur-sm shadow-md">
                    <div className="absolute top-0 right-0 p-3 opacity-10">
                      <Activity className="size-16" />
                    </div>
                    <CardHeader className="pb-2">
                      <CardDescription className="text-xs font-medium uppercase tracking-wider">
                        {t("admin.status.overallStatus")}
                      </CardDescription>
                      <CardTitle className="text-2xl font-bold flex items-center gap-2">
                        {t("admin.status.apisHealthy", {
                          healthy: providersView.healthyCount,
                          total: providersView.totalCount,
                        })}
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="w-full bg-secondary h-2 rounded-full overflow-hidden mt-1">
                        <div
                          className={`h-full transition-all duration-500 ${
                            providersView.healthyCount ===
                            providersView.totalCount
                              ? "bg-emerald-500"
                              : providersView.healthyCount >
                                  providersView.totalCount / 2
                                ? "bg-amber-500"
                                : "bg-destructive"
                          }`}
                          style={{
                            width: `${(providersView.healthyCount / (providersView.totalCount || 1)) * 100}%`,
                          }}
                        />
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="relative overflow-hidden border bg-card/60 backdrop-blur-sm shadow-md">
                    <div className="absolute top-0 right-0 p-3 opacity-10">
                      <Database className="size-16" />
                    </div>
                    <CardHeader className="pb-2">
                      <CardDescription className="text-xs font-medium uppercase tracking-wider">
                        {t("admin.status.servicesConfigured")}
                      </CardDescription>
                      <CardTitle className="text-2xl font-bold">
                        {providersView.apis?.filter((a) => a.configured)
                          .length || 0}{" "}
                        / {providersView.totalCount}
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-xs text-muted-foreground">
                        {t("admin.status.servicesConfiguredDesc")}
                      </p>
                    </CardContent>
                  </Card>
                </div>

                <div className="space-y-4">
                  <div className="flex items-center gap-2 border-b pb-2">
                    <Database className="size-5 text-primary" />
                    <h3 className="text-lg font-semibold tracking-tight">
                      {t("admin.status.metadataApis")}
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {providersView.metadataApis.map((api) => {
                      const providerConfig = providersView.providerById.get(
                        api.providerId,
                      );
                      const apiDashboardUrl =
                        providerConfig?.apiKeyDashboardUrl;
                      return (
                        <Card
                          key={api.name}
                          className={`relative overflow-hidden border transition-all duration-300 ${
                            api.status === "down"
                              ? "border-destructive/30 bg-destructive/5"
                              : api.status === "unconfigured"
                                ? "border-muted/30 opacity-70 bg-card/30"
                                : "border-border bg-card/40 hover:border-border/80"
                          }`}
                        >
                          <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
                            <div className="space-y-0.5">
                              <CardTitle className="text-base font-semibold flex items-center gap-2">
                                {api.name}
                                {apiDashboardUrl && (
                                  <a
                                    href={apiDashboardUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-muted-foreground hover:text-foreground transition-colors"
                                    title="Open Dashboard"
                                  >
                                    <ExternalLink className="size-3.5" />
                                  </a>
                                )}
                              </CardTitle>
                              <CardDescription className="text-xs">
                                {api.configured ? (
                                  <span className="text-emerald-500 font-medium flex items-center gap-1">
                                    <Key className="size-3" />
                                    {t("admin.status.configured")}
                                  </span>
                                ) : (
                                  <span className="text-muted-foreground flex items-center gap-1">
                                    <Key className="size-3" />
                                    {t("admin.status.notConfigured")}
                                  </span>
                                )}
                              </CardDescription>
                            </div>

                            <div>
                              {api.status === "up" && (
                                <Badge
                                  variant="secondary"
                                  className="bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500/10 border-emerald-500/20 font-medium flex items-center gap-1"
                                >
                                  <span className="relative flex h-2 w-2">
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                                  </span>
                                  {t("admin.status.up")}
                                </Badge>
                              )}
                              {api.status === "down" && (
                                <Badge
                                  variant="destructive"
                                  className="font-medium flex items-center gap-1"
                                >
                                  <XCircle className="size-3.5" />
                                  {t("admin.status.down")}
                                </Badge>
                              )}
                              {api.status === "unconfigured" && (
                                <Badge
                                  variant="outline"
                                  className="text-muted-foreground font-medium flex items-center gap-1"
                                >
                                  <AlertTriangle className="size-3.5 text-muted-foreground" />
                                  {t("admin.status.unconfigured")}
                                </Badge>
                              )}
                            </div>
                          </CardHeader>

                          <CardContent className="space-y-2">
                            {providerConfig?.accountLink && (
                              <ProviderAccountLinkPanel
                                providerId={api.providerId}
                              />
                            )}
                            {api.latency !== null && (
                              <div className="flex items-center justify-between text-xs text-muted-foreground">
                                <span>{t("admin.status.latency")}</span>
                                <span>{api.latency} ms</span>
                              </div>
                            )}

                            {api.error && (
                              <div className="border-t pt-2 mt-2">
                                <button
                                  id={`btn-toggle-error-${api.name.replace(/\s+/g, "-").toLowerCase()}`}
                                  onClick={() =>
                                    providersView.toggleError(api.name)
                                  }
                                  className="w-full flex items-center justify-between text-xs font-semibold text-destructive/80 hover:text-destructive transition-colors"
                                >
                                  <span className="flex items-center gap-1">
                                    <AlertTriangle className="size-3.5" />
                                    {t("admin.status.error")}
                                  </span>
                                  {providersView.expandedErrors[api.name] ? (
                                    <ChevronUp className="size-3.5" />
                                  ) : (
                                    <ChevronDown className="size-3.5" />
                                  )}
                                </button>
                                {providersView.expandedErrors[api.name] && (
                                  <pre className="mt-2 p-2 rounded bg-black/80 dark:bg-black/50 text-[10px] font-mono text-red-400 overflow-x-auto whitespace-pre-wrap max-h-24">
                                    {api.error}
                                  </pre>
                                )}
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                </div>
              </>
            ))}

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            <Card className="border bg-card/60 shadow-md">
              <CardHeader className="pb-2">
                <CardDescription className="text-xs uppercase tracking-wider">
                  {locale === "fr" ? "Providers" : "Providers"}
                </CardDescription>
                <CardTitle className="text-2xl">
                  {providersView.providersWithRuntime.length}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card className="border bg-card/60 shadow-md">
              <CardHeader className="pb-2">
                <CardDescription className="text-xs uppercase tracking-wider">
                  {locale === "fr" ? "Configurés" : "Configured"}
                </CardDescription>
                <CardTitle className="text-2xl">
                  {providersView.providerHealthSummary.configured} /{" "}
                  {providersView.providersWithRuntime.length}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card className="border bg-card/60 shadow-md">
              <CardHeader className="pb-2">
                <CardDescription className="text-xs uppercase tracking-wider">
                  {locale === "fr" ? "Runtime UP" : "Runtime UP"}
                </CardDescription>
                <CardTitle className="text-2xl">
                  {providersView.providerHealthSummary.up}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card className="border bg-card/60 shadow-md">
              <CardHeader className="pb-2">
                <CardDescription className="text-xs uppercase tracking-wider">
                  {locale === "fr" ? "Risques actifs" : "Active risks"}
                </CardDescription>
                <CardTitle className="text-2xl">
                  {providersView.coverageRisks.length}
                </CardTitle>
              </CardHeader>
            </Card>
          </div>

          <Card className="border bg-card/60 shadow-md">
            <CardHeader>
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <div>
                  <CardTitle className="text-lg">
                    {locale === "fr"
                      ? "Audit mapping providers (informatif)"
                      : "Provider mapping audit (informative)"}
                  </CardTitle>
                  <CardDescription>
                    {locale === "fr"
                      ? "Compare les signaux disponibles (page/API) au mapping réel. Les champs inutilisés remontent en partial."
                      : "Compares available page/API signals with mapped output. Unused fields surface as partial."}
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => providersView.refetchMappingAudit()}
                  disabled={providersView.isFetchingMappingAudit}
                  className="w-full md:w-auto"
                >
                  <RefreshCw
                    className={`size-4 ${providersView.isFetchingMappingAudit ? "animate-spin" : ""}`}
                  />
                  {locale === "fr" ? "Relancer audit" : "Rerun audit"}
                </Button>
              </div>
              <div className="flex flex-wrap gap-2 pt-1 text-xs">
                <Badge
                  variant="outline"
                  className="border-emerald-500/30 text-emerald-700"
                >
                  OK: {providersView.mappingAuditSummary.ok}
                </Badge>
                <Badge
                  variant="outline"
                  className="border-amber-500/30 text-amber-700"
                >
                  {locale === "fr" ? "Partiel" : "Partial"}:{" "}
                  {providersView.mappingAuditSummary.partial}
                </Badge>
                <Badge
                  variant="outline"
                  className="border-zinc-500/30 text-zinc-700"
                >
                  {locale === "fr" ? "Vide" : "Empty"}:{" "}
                  {providersView.mappingAuditSummary.empty}
                </Badge>
                <Badge
                  variant="outline"
                  className="border-sky-500/30 text-sky-700"
                >
                  {locale === "fr" ? "Bloqué" : "Blocked"}:{" "}
                  {providersView.mappingAuditSummary.blocked}
                </Badge>
                <Badge
                  variant="outline"
                  className="border-rose-500/30 text-rose-700"
                >
                  {locale === "fr" ? "Erreurs" : "Errors"}:{" "}
                  {providersView.mappingAuditSummary.error}
                </Badge>
                {providersView.providerMappingAudit?.generatedAt && (
                  <span className="text-muted-foreground self-center">
                    {locale === "fr" ? "Dernier audit" : "Last audit"}:{" "}
                    {providersView.formatAdminDate(
                      providersView.providerMappingAudit.generatedAt,
                    )}
                  </span>
                )}
              </div>
              <div className="pt-1">
                <Select
                  value={providersView.mappingAuditFilter}
                  onValueChange={(value) =>
                    providersView.setMappingAuditFilter(
                      value as "all" | MappingProbeStatus,
                    )
                  }
                >
                  <SelectTrigger className="w-full md:w-[220px] h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">
                      {locale === "fr" ? "Tous les statuts" : "All statuses"}
                    </SelectItem>
                    <SelectItem value="ok">ok</SelectItem>
                    <SelectItem value="partial">partial</SelectItem>
                    <SelectItem value="empty">empty</SelectItem>
                    <SelectItem value="blocked">blocked</SelectItem>
                    <SelectItem value="error">error</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent>
              {providersView.isFetchingMappingAudit ? (
                <Skeleton className="h-28 rounded-lg" />
              ) : !providersView.providerMappingAudit ? (
                <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                  {locale === "fr"
                    ? "Aucun audit lancé. Cliquez sur « Relancer audit » pour interroger les providers."
                    : "No audit run yet. Click “Rerun audit” to probe providers."}
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full min-w-[1140px] text-xs border-collapse">
                    <thead>
                      <tr className="border-b bg-background text-left text-muted-foreground">
                        <th className="px-3 py-2">
                          {locale === "fr" ? "Provider" : "Provider"}
                        </th>
                        <th className="px-3 py-2">
                          {locale === "fr" ? "Statut" : "Status"}
                        </th>
                        <th className="px-3 py-2">
                          {locale === "fr" ? "Exemple" : "Example"}
                        </th>
                        <th className="px-3 py-2">
                          {locale === "fr" ? "Input probe" : "Probe input"}
                        </th>
                        <th className="px-3 py-2">
                          {locale === "fr" ? "Champs mappés" : "Mapped fields"}
                        </th>
                        <th className="px-3 py-2">
                          {locale === "fr"
                            ? "Champs inutilisés"
                            : "Unused fields"}
                        </th>
                        <th className="px-3 py-2">attachments</th>
                        <th className="px-3 py-2">facts</th>
                        <th className="px-3 py-2">
                          {locale === "fr" ? "Info" : "Details"}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {providersView.sortedMappingProbes.map((probe) => (
                        <tr
                          key={probe.providerId}
                          className="border-b align-top"
                        >
                          <td className="px-3 py-2">
                            <div className="font-medium">{probe.label}</div>
                            <div className="font-mono text-[11px] text-muted-foreground">
                              {probe.providerId}
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            <Badge
                              variant="outline"
                              className={
                                probe.status === "ok"
                                  ? "border-emerald-500/30 text-emerald-700"
                                  : probe.status === "partial"
                                    ? "border-amber-500/30 text-amber-700"
                                    : probe.status === "empty"
                                      ? "border-zinc-500/30 text-zinc-700"
                                      : probe.status === "blocked"
                                        ? "border-sky-500/30 text-sky-700"
                                        : "border-rose-500/30 text-rose-700"
                              }
                            >
                              {probe.status}
                            </Badge>
                          </td>
                          <td className="px-3 py-2">{probe.example || "-"}</td>
                          <td className="px-3 py-2 font-mono">
                            {probe.sampleInput}
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px] leading-relaxed break-words max-w-md">
                            {probe.mappedKeys.length > 0
                              ? probe.mappedKeys.join(", ")
                              : "-"}
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px] leading-relaxed break-words max-w-md">
                            {probe.unusedKeys.length > 0
                              ? probe.unusedKeys.join(", ")
                              : "-"}
                          </td>
                          <td className="px-3 py-2">
                            {probe.attachmentsCount}
                          </td>
                          <td className="px-3 py-2">{probe.factsCount}</td>
                          <td className="px-3 py-2 text-muted-foreground">
                            {probe.reason || "-"}
                          </td>
                        </tr>
                      ))}
                      {providersView.filteredMappingProbes.length === 0 && (
                        <tr>
                          <td
                            colSpan={9}
                            className="px-3 py-8 text-center text-muted-foreground"
                          >
                            {locale === "fr"
                              ? "Aucun provider ne correspond au filtre."
                              : "No provider matches the filter."}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border bg-card/60 shadow-md">
            <CardContent className="pt-6">
              <div className="grid grid-cols-1 lg:grid-cols-[1fr_180px_180px_auto] gap-3">
                <Input
                  value={providersView.providerSearch}
                  onChange={(e) =>
                    providersView.setProviderSearch(e.target.value)
                  }
                  placeholder={
                    locale === "fr"
                      ? "Rechercher un provider (nom ou id)"
                      : "Search provider (name or id)"
                  }
                />
                <Select
                  value={providersView.providerTypeFilter}
                  onValueChange={(value) =>
                    providersView.setProviderTypeFilter(
                      value as "all" | ProviderType,
                    )
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">
                      {locale === "fr" ? "Tous les types" : "All types"}
                    </SelectItem>
                    {providerTypesOrder.map((type) => (
                      <SelectItem key={type} value={type}>
                        {providersView.typeLabel(type)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={providersView.providerRuntimeFilter}
                  onValueChange={(value) =>
                    providersView.setProviderRuntimeFilter(
                      value as
                        "all" | "up" | "down" | "unconfigured" | "no-probe",
                    )
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">
                      {locale === "fr" ? "Tous statuts" : "All status"}
                    </SelectItem>
                    <SelectItem value="up">UP</SelectItem>
                    <SelectItem value="down">DOWN</SelectItem>
                    <SelectItem value="unconfigured">
                      {locale === "fr" ? "Non configuré" : "Unconfigured"}
                    </SelectItem>
                    <SelectItem value="no-probe">
                      {locale === "fr" ? "Sans probe" : "No probe"}
                    </SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  variant="ghost"
                  onClick={() => {
                    providersView.setProviderSearch("");
                    providersView.setProviderTypeFilter("all");
                    providersView.setProviderRuntimeFilter("all");
                  }}
                >
                  {locale === "fr" ? "Réinitialiser" : "Reset"}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="border bg-card/60 shadow-md">
            <CardHeader>
              <CardTitle className="text-lg">
                {locale === "fr"
                  ? "Matrice des rôles par provider"
                  : "Role matrix by provider"}
              </CardTitle>
              <CardDescription>
                {locale === "fr"
                  ? "Check = donnée fournie, croix = non fournie."
                  : "Check means capability is provided; cross means missing."}
              </CardDescription>
              <div className="text-xs text-muted-foreground">
                {locale === "fr"
                  ? `${providersView.filteredProviders.length} provider(s) affiché(s)`
                  : `${providersView.filteredProviders.length} provider(s) shown`}
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-1 text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="size-3.5" />
                  {locale === "fr" ? "Feature fournie" : "Feature provided"}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/25 bg-rose-500/10 px-2 py-1 text-rose-700 dark:text-rose-300">
                  <XCircle className="size-3.5" />
                  {locale === "fr" ? "Feature absente" : "Feature missing"}
                </span>
              </div>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full min-w-[1680px] text-sm border-collapse">
                  <thead>
                    <tr className="bg-muted/60 text-[11px] uppercase tracking-wider text-muted-foreground border-b">
                      <th
                        colSpan={3}
                        className="px-3 py-2 text-left font-semibold"
                      >
                        {locale === "fr"
                          ? "Informations provider"
                          : "Provider information"}
                      </th>
                      <th
                        colSpan={matrixCapabilities.length}
                        className="px-3 py-2 text-center font-semibold"
                      >
                        {locale === "fr" ? "Fonctionnalités" : "Capabilities"}
                      </th>
                    </tr>
                    <tr className="border-b bg-background text-left text-xs text-muted-foreground">
                      <th className="sticky left-0 z-20 bg-background px-3 py-2 min-w-[240px]">
                        <button
                          type="button"
                          onClick={() =>
                            providersView.handleProviderSort("provider")
                          }
                          className="inline-flex items-center gap-1 font-semibold hover:text-foreground"
                        >
                          {locale === "fr" ? "Provider" : "Provider"}
                          <SortIndicator
                            sortKey="provider"
                            sortBy={providersView.providerSortBy}
                            direction={providersView.providerSortDirection}
                          />
                        </button>
                      </th>
                      <th className="sticky left-[240px] z-20 bg-background px-3 py-2 min-w-[180px]">
                        <button
                          type="button"
                          onClick={() =>
                            providersView.handleProviderSort("types")
                          }
                          className="inline-flex items-center gap-1 font-semibold hover:text-foreground"
                        >
                          {locale === "fr" ? "Types" : "Types"}
                          <SortIndicator
                            sortKey="types"
                            sortBy={providersView.providerSortBy}
                            direction={providersView.providerSortDirection}
                          />
                        </button>
                      </th>
                      <th className="px-3 py-2 min-w-[130px] text-center">
                        <button
                          type="button"
                          onClick={() =>
                            providersView.handleProviderSort("canonical")
                          }
                          className="mx-auto inline-flex items-center gap-1 font-semibold hover:text-foreground"
                        >
                          {locale === "fr" ? "Nom canonique" : "Canonical name"}
                          <SortIndicator
                            sortKey="canonical"
                            sortBy={providersView.providerSortBy}
                            direction={providersView.providerSortDirection}
                          />
                        </button>
                      </th>
                      {matrixCapabilities.map((capability) => (
                        <th
                          key={capability}
                          className="px-2 py-2 min-w-[118px] text-center"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              providersView.handleProviderSort(capability)
                            }
                            className="mx-auto inline-flex items-center gap-1 font-semibold hover:text-foreground"
                          >
                            {providersView.capabilityLabel(capability)}
                            <SortIndicator
                              sortKey={capability}
                              sortBy={providersView.providerSortBy}
                              direction={providersView.providerSortDirection}
                            />
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {providersView.sortedProviders.map((provider, rowIndex) => {
                      const stickyRowBg =
                        rowIndex % 2 === 0 ? "bg-background" : "bg-muted";
                      const providerWebsite =
                        provider.websiteUrl ?? provider.apiKeyDashboardUrl;
                      return (
                        <tr
                          key={provider.id}
                          className="border-b align-top odd:bg-background even:bg-muted hover:bg-primary/5 transition-colors"
                        >
                          <td
                            className={`sticky left-0 z-10 px-3 py-3 ${stickyRowBg}`}
                          >
                            <div className="space-y-1">
                              <div className="font-semibold flex items-center gap-2">
                                {providerWebsite ? (
                                  <a
                                    href={providerWebsite}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 hover:text-primary transition-colors"
                                    title={
                                      locale === "fr"
                                        ? "Ouvrir le site du provider"
                                        : "Open provider website"
                                    }
                                  >
                                    <span>{provider.label}</span>
                                    <ExternalLink className="size-3.5" />
                                  </a>
                                ) : (
                                  <span>{provider.label}</span>
                                )}
                                {provider.canonical && (
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                                  >
                                    {locale === "fr"
                                      ? "Canonique"
                                      : "Canonical"}
                                  </Badge>
                                )}
                              </div>
                              <div className="font-mono text-xs text-muted-foreground">
                                {provider.id}
                              </div>
                              {provider.notes && (
                                <div className="text-xs text-muted-foreground max-w-[280px]">
                                  {provider.notes}
                                </div>
                              )}
                            </div>
                          </td>
                          <td
                            className={`sticky left-[240px] z-10 px-3 py-3 ${stickyRowBg}`}
                          >
                            <div className="flex flex-wrap gap-1">
                              {providerTypesOrder
                                .filter((type) => provider.types.includes(type))
                                .map((type) => (
                                  <Badge key={type} variant="outline">
                                    {providersView.typeLabel(type)}
                                  </Badge>
                                ))}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-center align-middle">
                            <span
                              className={`mx-auto inline-grid size-8 place-items-center rounded-full border leading-none ${
                                provider.canonical
                                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-600"
                                  : "border-rose-500/25 bg-rose-500/10 text-rose-500"
                              }`}
                            >
                              {provider.canonical ? (
                                <CheckCircle2 className="size-4 shrink-0" />
                              ) : (
                                <XCircle className="size-4 shrink-0" />
                              )}
                            </span>
                          </td>
                          {matrixCapabilities.map((capability) => {
                            const hasCapability =
                              provider.capabilities.includes(capability);
                            return (
                              <td
                                key={capability}
                                className="px-2 py-3 text-center align-middle"
                              >
                                <span
                                  title={`${provider.label} · ${providersView.capabilityLabel(capability)}: ${
                                    hasCapability
                                      ? locale === "fr"
                                        ? "oui"
                                        : "yes"
                                      : locale === "fr"
                                        ? "non"
                                        : "no"
                                  }`}
                                  className={`mx-auto inline-grid size-8 place-items-center rounded-full border leading-none ${
                                    hasCapability
                                      ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-600"
                                      : "border-rose-500/25 bg-rose-500/10 text-rose-500"
                                  }`}
                                >
                                  {hasCapability ? (
                                    <CheckCircle2 className="size-4 shrink-0" />
                                  ) : (
                                    <XCircle className="size-4 shrink-0" />
                                  )}
                                </span>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                    {providersView.sortedProviders.length === 0 && (
                      <tr>
                        <td
                          colSpan={3 + matrixCapabilities.length}
                          className="py-8 text-center text-sm text-muted-foreground"
                        >
                          {locale === "fr"
                            ? "Aucun provider ne correspond aux filtres."
                            : "No provider matches the current filters."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <Card className="border bg-card/60 shadow-md">
              <CardHeader>
                <CardTitle className="text-lg">
                  {locale === "fr" ? "Risques de couverture" : "Coverage risks"}
                </CardTitle>
                <CardDescription>
                  {locale === "fr"
                    ? "Trou = aucune source active. Single-source = une seule source active pour cette capacité."
                    : "Missing means no active source. Single-source means only one active source for this capability."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {providersView.coverageRisks.length === 0 ? (
                  <div className="text-sm text-muted-foreground">
                    {locale === "fr"
                      ? "Aucun risque détecté."
                      : "No coverage risks detected."}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="border-b text-muted-foreground text-left">
                          <th className="py-2 pr-3">
                            {locale === "fr" ? "Type" : "Type"}
                          </th>
                          <th className="py-2 pr-3">
                            {locale === "fr" ? "Capacite" : "Capability"}
                          </th>
                          <th className="py-2 pr-3">
                            {locale === "fr" ? "Providers" : "Providers"}
                          </th>
                          <th className="py-2 pr-3">
                            {locale === "fr" ? "Configurés" : "Configured"}
                          </th>
                          <th className="py-2">
                            {locale === "fr" ? "Risque" : "Risk"}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {providersView.coverageRisks.map((risk) => (
                          <tr
                            key={`${risk.type}-${risk.capability}`}
                            className="border-b"
                          >
                            <td className="py-2 pr-3">
                              {providersView.typeLabel(risk.type)}
                            </td>
                            <td className="py-2 pr-3">
                              {providersView.capabilityLabel(risk.capability)}
                            </td>
                            <td className="py-2 pr-3 font-mono">
                              {risk.providers.join(", ") || "-"}
                            </td>
                            <td className="py-2 pr-3">
                              {risk.configuredCount}
                            </td>
                            <td className="py-2">
                              {risk.risk === "missing" ? (
                                <Badge variant="destructive">
                                  {locale === "fr" ? "Trou" : "Missing"}
                                </Badge>
                              ) : (
                                <Badge className="bg-amber-500/10 text-amber-600 border-amber-500/20">
                                  {locale === "fr"
                                    ? "Single-source"
                                    : "Single-source"}
                                </Badge>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="border bg-card/60 shadow-md">
              <CardHeader>
                <div className="flex items-center justify-between gap-3">
                  <CardTitle className="text-lg">
                    {locale === "fr"
                      ? "Vue couverture par type"
                      : "Coverage by media type"}
                  </CardTitle>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      providersView.setShowCoverageByType((prev) => !prev)
                    }
                  >
                    {providersView.showCoverageByType ? (
                      <ChevronUp className="size-4" />
                    ) : (
                      <ChevronDown className="size-4" />
                    )}
                  </Button>
                </div>
              </CardHeader>
              {providersView.showCoverageByType && (
                <CardContent className="space-y-4">
                  {(providersView.providerRegistry?.coverage || []).map(
                    (entry) => (
                      <div key={entry.type} className="rounded-lg border p-3">
                        <div className="font-semibold mb-2">
                          {providersView.typeLabel(entry.type)}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {entry.capabilities.map((cell) => (
                            <Badge
                              key={`${entry.type}-${cell.capability}`}
                              variant="outline"
                              className={
                                cell.risk === "missing"
                                  ? "border-destructive/30 text-destructive"
                                  : cell.risk === "single-source"
                                    ? "border-amber-500/30 text-amber-600"
                                    : cell.risk === "n/a"
                                      ? "text-muted-foreground"
                                      : ""
                              }
                            >
                              {providersView.capabilityLabel(cell.capability)} (
                              {cell.risk === "n/a"
                                ? locale === "fr"
                                  ? "n/a"
                                  : "n/a"
                                : `${cell.configuredCount}/${cell.providers.length}`}
                              )
                            </Badge>
                          ))}
                        </div>
                      </div>
                    ),
                  )}
                </CardContent>
              )}
            </Card>
          </div>
        </>
      )}
    </>
  );
}
