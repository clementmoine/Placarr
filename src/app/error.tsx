"use client";

import { useEffect } from "react";

import { PageFailure } from "@/components/PageFailure";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return <PageFailure kind="failed" onRetry={reset} />;
}
