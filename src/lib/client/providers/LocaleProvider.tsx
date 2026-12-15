"use client";

import React, { createContext, useContext, useEffect, ReactNode } from "react";
import { useTranslations } from "@/lib/client/hooks/useTranslations";
import type { Locale } from "@/types/i18n";

interface LocaleContextType {
  t: (key: string, options?: Record<string, unknown>) => string;
  locale: Locale;
  changeLocale: (locale: Locale) => void;
  availableLocales: Locale[];
  isLoading: boolean;
}

const LocaleContext = createContext<LocaleContextType | undefined>(undefined);

export function useLocale() {
  const context = useContext(LocaleContext);
  if (context === undefined) {
    throw new Error("useLocale must be used within a LocaleProvider");
  }
  return context;
}

interface LocaleProviderProps {
  children: ReactNode;
}

export function LocaleProvider({ children }: LocaleProviderProps) {
  const localeData = useTranslations();

  // La page est servie avec la langue par défaut ; les lecteurs d'écran et la
  // césure suivent `<html lang>`, qui doit donc suivre la langue choisie.
  useEffect(() => {
    document.documentElement.lang = localeData.locale;
  }, [localeData.locale]);

  return (
    <LocaleContext.Provider value={localeData}>
      {children}
    </LocaleContext.Provider>
  );
}
