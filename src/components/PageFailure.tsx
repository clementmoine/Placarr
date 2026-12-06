"use client";

import Link from "next/link";
import { AlertTriangle, Compass } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import type { PageQueryFailure } from "@/lib/client/queryFailure";

/**
 * Page introuvable, ou échec passager avec « Réessayer » : la même vue pour
 * les pages d'erreur de l'app et les pages dont la requête principale échoue.
 */
export function PageFailure({
  kind,
  onRetry,
  backHref = "/shelves",
  backLabel,
}: {
  kind: PageQueryFailure;
  onRetry?: () => void;
  backHref?: string;
  backLabel?: string;
}) {
  const { t } = useLocale();
  const notFound = kind === "notFound";
  const Icon = notFound ? Compass : AlertTriangle;
  const back = <Link href={backHref}>{backLabel ?? t("errors.goHome")}</Link>;

  return (
    <div className="flex min-h-[60vh] w-full flex-col items-center justify-center gap-6 p-6 text-center">
      <Icon className="size-10 text-muted-foreground" />
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">
          {t(notFound ? "errors.notFoundTitle" : "errors.genericTitle")}
        </h1>
        <p className="max-w-md text-sm text-muted-foreground">
          {t(notFound ? "errors.notFoundMessage" : "errors.genericMessage")}
        </p>
      </div>
      {onRetry && !notFound ? (
        <div className="flex gap-3">
          <Button onClick={onRetry}>{t("errors.tryAgain")}</Button>
          <Button variant="outline" asChild>
            {back}
          </Button>
        </div>
      ) : (
        <Button asChild>{back}</Button>
      )}
    </div>
  );
}
