"use client";

import { useEffect } from "react";

import { PageFailure } from "@/components/PageFailure";
import { createLog } from "@/lib/log";

const appErrorLog = createLog("App error");

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    appErrorLog.error("Erreur non rattrapée", error);
  }, [error]);

  return <PageFailure kind="failed" onRetry={reset} />;
}
