"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Link2, Link2Off } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import type {
  ProviderAccountLinkResult,
  ProviderAccountLinkStatus,
} from "@/types/providerModule";
import { intlLocale } from "@/core/locale/intl";

/** Relier quand il reste moins que ça avant l'expiration. */
const RELINK_WINDOW_MS = 60 * 24 * 60 * 60 * 1000;

function accountLinkUrl(providerId: string): string {
  return `/api/admin/providers/${encodeURIComponent(providerId)}/account-link`;
}

/** Compte lié d'une source : état, puis consentement + adresse collée à relier. */
export function ProviderAccountLinkPanel({
  providerId,
}: {
  providerId: string;
}) {
  const { t, locale } = useLocale();
  const queryClient = useQueryClient();
  const [returnUrl, setReturnUrl] = useState("");
  const [now] = useState(() => Date.now());
  const queryKey = ["providerAccountLink", providerId];

  const status = useQuery<ProviderAccountLinkStatus>({
    queryKey,
    queryFn: async () => {
      const res = await fetch(accountLinkUrl(providerId));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    refetchOnWindowFocus: false,
  });

  const link = useMutation<ProviderAccountLinkResult, Error, string>({
    mutationFn: async (url) => {
      const res = await fetch(accountLinkUrl(providerId), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ returnUrl: url }),
      });
      return res.json();
    },
    onSuccess: (result) => {
      if (result.ok) setReturnUrl("");
      void queryClient.invalidateQueries({ queryKey });
    },
  });

  const data = status.data;
  if (!data) return null;

  const expiresAt = data.expiresAt ? new Date(data.expiresAt) : null;
  const date = expiresAt?.toLocaleDateString(intlLocale(locale));
  const expiresSoon =
    expiresAt != null && expiresAt.getTime() - now < RELINK_WINDOW_MS;
  const showForm = !data.linked || expiresSoon;
  const failure = link.data && !link.data.ok ? link.data.reason : null;

  return (
    <div className="border-t pt-2 mt-2 space-y-2 text-xs">
      <div
        className={`flex items-center gap-1 font-medium ${
          data.linked && !expiresSoon ? "text-emerald-500" : "text-amber-500"
        }`}
      >
        {data.linked ? (
          <Link2 className="size-3.5" />
        ) : (
          <Link2Off className="size-3.5" />
        )}
        {data.linked
          ? expiresSoon && date
            ? t("admin.accountLink.expiresSoon", { date })
            : date
              ? t("admin.accountLink.linkedUntil", { date })
              : t("admin.accountLink.linked")
          : t("admin.accountLink.notLinked")}
      </div>

      {showForm &&
        (data.consentUrl ? (
          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (returnUrl.trim()) link.mutate(returnUrl.trim());
            }}
          >
            <a
              href={data.consentUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-primary hover:underline"
            >
              <ExternalLink className="size-3" />
              {t("admin.accountLink.openConsent")}
            </a>
            <div className="flex gap-2">
              <Input
                value={returnUrl}
                onChange={(event) => setReturnUrl(event.target.value)}
                placeholder={t("admin.accountLink.pastePlaceholder")}
                className="h-8 text-xs"
              />
              <Button
                type="submit"
                size="sm"
                className="h-8"
                disabled={!returnUrl.trim() || link.isPending}
              >
                {t("admin.accountLink.submit")}
              </Button>
            </div>
            {failure && <p className="text-destructive">{failure}</p>}
          </form>
        ) : (
          <p className="text-muted-foreground">
            {t("admin.accountLink.missingConfig")}
          </p>
        ))}
    </div>
  );
}
