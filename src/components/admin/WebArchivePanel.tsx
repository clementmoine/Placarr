"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Play, Square } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { intlLocale } from "@/core/locale/intl";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import type { ArchiveSummary } from "@/providers/shared/wayback/archiveStore";

type WebArchiveState = {
  configured: boolean;
  summary: ArchiveSummary | null;
  job: { id: string; status: string } | null;
  error: string | null;
};

const ENDPOINT = "/api/admin/web-archive";
const QUERY_KEY = ["admin", "web-archive"] as const;

/** Motifs fréquents dits en clair ; les autres gardent leur code. */
const REASON_KEYS: Record<string, string> = {
  "error:blocked": "admin.webArchive.reason.blocked",
  "error:no-access": "admin.webArchive.reason.blocked",
  "error:no-request": "admin.webArchive.reason.blocked",
  "error:not-found": "admin.webArchive.reason.gone",
};

async function call<T>(method: "GET" | "POST" | "DELETE"): Promise<T> {
  const res = await fetch(ENDPOINT, {
    method,
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

/**
 * Archivage des sources du catalogue sur la Wayback Machine : un job du worker
 * qui avance par tranches. Lancer reprend où il en était.
 */
export function WebArchivePanel() {
  const { t, locale } = useLocale();
  const queryClient = useQueryClient();
  const state = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => call<WebArchiveState>("GET"),
    refetchInterval: (query) => (query.state.data?.job ? 10_000 : false),
  });
  const change = useMutation({
    mutationFn: (method: "POST" | "DELETE") => call(method),
    onSuccess: (_result, method) => {
      toast.success(
        t(
          method === "POST"
            ? "admin.webArchive.queued"
            : "admin.webArchive.stopped",
        ),
      );
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
    onError: (error) => {
      toast.error(
        t("admin.webArchive.failed", {
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    },
  });

  const job = state.data?.job ?? null;
  const summary = state.data?.summary ?? null;
  const number = (value: number) => value.toLocaleString(intlLocale(locale));
  const counts = summary && {
    pending: summary.counts.pending,
    inProgress: summary.counts.sent + summary.counts.saved,
    archived: summary.counts.archived,
    refused: summary.counts.refused,
  };

  return (
    <Card className="border shadow-none">
      <CardHeader>
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Archive className="size-5 text-primary" />
              {t("admin.webArchive.title")}
            </CardTitle>
            <CardDescription>
              {t("admin.webArchive.description")}
            </CardDescription>
          </div>
          {job ? (
            <Button
              variant="outline"
              onClick={() => change.mutate("DELETE")}
              disabled={change.isPending}
            >
              <Square className="size-4" />
              {t("admin.webArchive.stop")}
            </Button>
          ) : (
            <Button
              onClick={() => change.mutate("POST")}
              disabled={change.isPending || !state.data?.configured}
            >
              <Play className="size-4" />
              {t("admin.webArchive.run")}
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {state.isError && (
          <p className="text-muted-foreground">
            {t("admin.webArchive.unavailable")}
          </p>
        )}
        {state.data && !state.data.configured && (
          <p className="text-destructive">
            {t("admin.webArchive.missingKeys")}
          </p>
        )}
        {state.data?.error && (
          <p className="text-destructive">{state.data.error}</p>
        )}
        {job && (
          <p className="text-muted-foreground">
            {t(
              job.status === "running"
                ? "admin.webArchive.running"
                : "admin.webArchive.pending",
            )}
          </p>
        )}
        {state.data && !summary && (
          <p className="text-muted-foreground">{t("admin.webArchive.never")}</p>
        )}
        {counts && (
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(["pending", "inProgress", "archived", "refused"] as const).map(
              (key) => (
                <div key={key} className="rounded-md border p-2">
                  <dt className="text-xs text-muted-foreground">
                    {t(`admin.webArchive.count.${key}`)}
                  </dt>
                  <dd className="text-lg font-medium tabular-nums">
                    {number(counts[key])}
                  </dd>
                </div>
              ),
            )}
          </dl>
        )}
        {summary?.lastArchivedAt && (
          <p className="text-muted-foreground">
            {t("admin.webArchive.last", {
              date: new Date(summary.lastArchivedAt).toLocaleString(
                intlLocale(locale),
              ),
            })}
          </p>
        )}
        {summary && summary.refusals.length > 0 && (
          <details>
            <summary className="cursor-pointer">
              {t("admin.webArchive.refusals")}
            </summary>
            <div className="mt-2 max-h-72 overflow-auto rounded-md border">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-muted/80">
                  <tr>
                    <th className="p-2 font-medium">
                      {t("admin.webArchive.column.host")}
                    </th>
                    <th className="p-2 font-medium">
                      {t("admin.webArchive.column.reason")}
                    </th>
                    <th className="p-2 font-medium text-right">
                      {t("admin.webArchive.column.count")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {summary.refusals.map((row) => (
                    <tr key={`${row.host} ${row.reason}`} className="border-t">
                      <td className="p-2 font-mono">{row.host}</td>
                      <td className="p-2">
                        {REASON_KEYS[row.reason]
                          ? t(REASON_KEYS[row.reason]!)
                          : row.reason}
                      </td>
                      <td className="p-2 text-right tabular-nums">
                        {number(row.count)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </CardContent>
    </Card>
  );
}
