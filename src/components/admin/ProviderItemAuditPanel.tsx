"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardCheck, Play } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type {
  ProviderItemAuditReport,
  ProviderItemAuditSummary,
} from "@/core/catalog/providerItemAudit";
import { intlLocale } from "@/core/locale/intl";
import { useLocale } from "@/lib/client/providers/LocaleProvider";

type AuditStatus = {
  report: ProviderItemAuditReport | null;
  job: { id: string; status: string } | null;
};

const QUERY_KEY = ["admin", "provider-item-audit"] as const;
const COLUMNS = [
  "calls",
  "ok",
  "aligned",
  "empty",
  "error",
  "timeout",
  "medianMs",
] as const satisfies readonly (keyof ProviderItemAuditSummary)[];

async function fetchStatus(): Promise<AuditStatus> {
  const res = await fetch("/api/admin/provider-item-audit", {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as AuditStatus;
}

async function enqueueAudit(): Promise<void> {
  const res = await fetch("/api/admin/provider-item-audit", {
    method: "POST",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

/**
 * Audit des sources sur des objets réels : chaque source candidate appelée
 * seule sur deux objets par étagère. Job du worker ; le rapport se remplit
 * objet après objet.
 */
export function ProviderItemAuditPanel() {
  const { t, locale } = useLocale();
  const queryClient = useQueryClient();
  const status = useQuery({
    queryKey: QUERY_KEY,
    queryFn: fetchStatus,
    refetchInterval: (query) => (query.state.data?.job ? 5_000 : false),
  });
  const run = useMutation({
    mutationFn: enqueueAudit,
    onSuccess: () => {
      toast.success(t("admin.providerAudit.queued"));
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
    onError: (error) => {
      toast.error(
        t("admin.providerAudit.failed", {
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    },
  });

  const report = status.data?.report ?? null;
  const job = status.data?.job ?? null;
  const date = (iso: string) =>
    new Date(iso).toLocaleString(intlLocale(locale));

  return (
    <Card className="border bg-card/60 shadow-md">
      <CardHeader>
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <ClipboardCheck className="size-5 text-primary" />
              {t("admin.providerAudit.title")}
            </CardTitle>
            <CardDescription>
              {t("admin.providerAudit.description")}
            </CardDescription>
          </div>
          <Button
            onClick={() => run.mutate()}
            disabled={run.isPending || job != null || status.isLoading}
          >
            <Play className="size-4" />
            {job
              ? job.status === "running"
                ? t("admin.providerAudit.running")
                : t("admin.providerAudit.pending")
              : t("admin.providerAudit.run")}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {status.isError ? (
          <p className="text-muted-foreground">
            {t("admin.providerAudit.unavailable")}
          </p>
        ) : !report ? (
          status.isLoading ? null : (
            <p className="text-muted-foreground">
              {t("admin.providerAudit.never")}
            </p>
          )
        ) : (
          <>
            <p className="text-muted-foreground">
              {report.finishedAt
                ? t("admin.providerAudit.finished", {
                    date: date(report.finishedAt),
                    items: report.items,
                    calls: report.rows.length,
                  })
                : t("admin.providerAudit.inProgress", {
                    date: date(report.startedAt),
                    items: report.items,
                    calls: report.rows.length,
                  })}
            </p>
            {report.summary.length > 0 && (
              <div className="max-h-96 overflow-auto rounded-md border">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-muted/80">
                    <tr>
                      <th className="p-2 font-medium">
                        {t("admin.providerAudit.column.provider")}
                      </th>
                      {COLUMNS.map((column) => (
                        <th key={column} className="p-2 font-medium text-right">
                          {t(`admin.providerAudit.column.${column}`)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {report.summary.map((row) => (
                      <tr key={row.provider} className="border-t">
                        <td className="p-2 font-mono">{row.provider}</td>
                        {COLUMNS.map((column) => (
                          <td
                            key={column}
                            className="p-2 text-right tabular-nums"
                          >
                            {row[column]}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
