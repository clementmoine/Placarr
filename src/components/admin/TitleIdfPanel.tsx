"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookA, Play } from "lucide-react";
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

type TitleIdfStatus = {
  index: {
    builtAt: string | null;
    docCount: number;
    tokenCount: number;
  } | null;
  job: { id: string; status: string } | null;
};

const QUERY_KEY = ["admin", "title-idf"] as const;

async function fetchStatus(): Promise<TitleIdfStatus> {
  const res = await fetch("/api/admin/title-idf", {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as TitleIdfStatus;
}

async function enqueueRebuild(): Promise<void> {
  const res = await fetch("/api/admin/title-idf", {
    method: "POST",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

/**
 * Index IDF des titres (`token-df.json`) : l'identification y lit quels mots
 * d'un titre sont rares. Reconstruit par un job du worker, à relancer quand
 * la collection a beaucoup changé.
 */
export function TitleIdfPanel() {
  const { t, locale } = useLocale();
  const queryClient = useQueryClient();
  const status = useQuery({
    queryKey: QUERY_KEY,
    queryFn: fetchStatus,
    // Tant qu'un job tourne, on suit son avancement.
    refetchInterval: (query) => (query.state.data?.job ? 3_000 : false),
  });
  const rebuild = useMutation({
    mutationFn: enqueueRebuild,
    onSuccess: () => {
      toast.success(t("admin.titleIdf.queued"));
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
    onError: (error) => {
      toast.error(
        t("admin.titleIdf.failed", {
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    },
  });

  const index = status.data?.index ?? null;
  const job = status.data?.job ?? null;
  const builtAt = index?.builtAt
    ? new Date(index.builtAt).toLocaleString(intlLocale(locale))
    : null;
  const number = (value: number) => value.toLocaleString(intlLocale(locale));

  return (
    <Card className="border bg-card/60 shadow-md">
      <CardHeader>
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <BookA className="size-5 text-primary" />
              {t("admin.titleIdf.title")}
            </CardTitle>
            <CardDescription>{t("admin.titleIdf.description")}</CardDescription>
          </div>
          <Button
            onClick={() => rebuild.mutate()}
            disabled={rebuild.isPending || job != null || status.isLoading}
          >
            <Play className="size-4" />
            {job
              ? job.status === "running"
                ? t("admin.titleIdf.running")
                : t("admin.titleIdf.pending")
              : t("admin.titleIdf.rebuild")}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        {status.isError
          ? t("admin.titleIdf.unavailable")
          : index && builtAt
            ? t("admin.titleIdf.builtAt", {
                date: builtAt,
                titles: number(index.docCount),
                tokens: number(index.tokenCount),
              })
            : status.isLoading
              ? null
              : t("admin.titleIdf.missing")}
      </CardContent>
    </Card>
  );
}
