"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";

import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useLocale } from "@/lib/client/providers/LocaleProvider";

/** Les récupérations d'items : métadonnées et prix. */
const FETCH_KINDS = ["metadataRefresh", "priceRefresh"] as const;
const QUERY_KEY = ["admin", "work-queue-pause"] as const;
const ENDPOINT = "/api/admin/work-queue/pause";

/** Met en pause ou relance les récupérations sans arrêter le worker. */
export function WorkQueuePauseSwitch() {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async () =>
      (await axios.get<{ kinds: string[] }>(ENDPOINT)).data.kinds,
  });
  const mutation = useMutation({
    mutationFn: async (paused: boolean) =>
      (
        await axios.put<{ kinds: string[] }>(ENDPOINT, {
          kinds: paused ? FETCH_KINDS : [],
        })
      ).data.kinds,
    onSuccess: (kinds) => queryClient.setQueryData(QUERY_KEY, kinds),
  });
  const paused = FETCH_KINDS.every((kind) => data?.includes(kind));

  return (
    <div className="flex items-start gap-3 rounded-lg border bg-card/60 p-4">
      <Switch
        id="work-queue-pause"
        checked={paused}
        disabled={data === undefined || mutation.isPending}
        onCheckedChange={(checked) => mutation.mutate(checked)}
      />
      <div className="space-y-1">
        <Label htmlFor="work-queue-pause">
          {t("admin.workQueuePause.label")}
        </Label>
        <p className="text-sm text-muted-foreground">
          {paused
            ? t("admin.workQueuePause.paused")
            : t("admin.workQueuePause.running")}
        </p>
      </div>
    </div>
  );
}
