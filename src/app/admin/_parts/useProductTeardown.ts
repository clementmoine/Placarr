"use client";

import axios from "axios";
import { useState } from "react";
import { toast } from "sonner";

import type { ProductTeardownResult } from "./adminTypes";

/**
 * État du démontage d'un produit (onglet « playground » de l'admin). Tenu
 * par la page : les onglets démontent leur contenu, et le formulaire comme son
 * résultat doivent survivre à un changement d'onglet.
 */
export function useProductTeardown({
  t,
  locale,
}: {
  t: (key: string, options?: Record<string, unknown>) => string;
  locale: string;
}) {
  const [teardownBarcode, setTeardownBarcode] = useState("");
  const [teardownName, setTeardownName] = useState("");
  const [teardownType, setTeardownType] = useState("auto");
  const [teardownPlatform, setTeardownPlatform] = useState("");
  const [teardownProviders, setTeardownProviders] = useState("all");
  const [isRunningTeardown, setIsRunningTeardown] = useState(false);
  const [teardownResult, setTeardownResult] =
    useState<ProductTeardownResult | null>(null);
  const [teardownError, setTeardownError] = useState<string | null>(null);

  const parseTeardownProviders = (value: string) => {
    const entries = value
      .split(/[\n,;]+/)
      .map((entry) => entry.trim())
      .filter(Boolean);
    if (
      entries.length === 0 ||
      entries.some((entry) => /^(all|\*)$/i.test(entry))
    ) {
      return [];
    }
    return Array.from(new Set(entries));
  };

  const handleRunProductTeardown = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teardownBarcode.trim() && !teardownName.trim()) {
      toast.error(
        locale === "fr"
          ? "Entre un code-barres, un nom, ou les deux"
          : "Enter a barcode, a name, or both",
      );
      return;
    }

    setIsRunningTeardown(true);
    setTeardownError(null);
    setTeardownResult(null);
    try {
      const selectedProviders = parseTeardownProviders(teardownProviders);
      const res = await axios.post("/api/admin/product-teardown", {
        barcode: teardownBarcode,
        name: teardownName,
        type: teardownType === "auto" ? null : teardownType,
        platform: teardownPlatform,
        providers: selectedProviders,
        refresh: true,
      });
      setTeardownResult(res.data);
    } catch (err) {
      const msg =
        (axios.isAxiosError<{ error?: string }>(err) &&
          err.response?.data?.error) ||
        (err instanceof Error ? err.message : undefined) ||
        t("common.somethingWentWrong") ||
        "Request failed";
      setTeardownError(msg);
      toast.error(msg);
    } finally {
      setIsRunningTeardown(false);
    }
  };

  return {
    teardownBarcode,
    setTeardownBarcode,
    teardownName,
    setTeardownName,
    teardownType,
    setTeardownType,
    teardownPlatform,
    setTeardownPlatform,
    teardownProviders,
    setTeardownProviders,
    isRunningTeardown,
    teardownResult,
    teardownError,
    handleRunProductTeardown,
  };
}

export type ProductTeardownState = ReturnType<typeof useProductTeardown>;
