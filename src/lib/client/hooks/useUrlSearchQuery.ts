"use client";

import { useEffect, useState, type ChangeEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import { useDebounce } from "@/lib/client/hooks/useDebounce";
import { replaceUrlQuietly, searchWithParam } from "@/lib/client/urlQuery";

const searchSchema = z.object({ search: z.string() });

export type UrlSearchValues = z.infer<typeof searchSchema>;

/**
 * Search box tied to the `?q=` parameter (shelves list, one shelf): the form,
 * the query in use, submit (router navigation) and typing (debounced, URL
 * rewritten quietly). A new `q` from the URL (back, link) wins over typing.
 */
export function useUrlSearchQuery() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const debounce = useDebounce();
  const q = searchParams.get("q") || "";
  const [searchQuery, setSearchQuery] = useState(q);

  const form = useForm<UrlSearchValues>({
    resolver: zodResolver(searchSchema),
    defaultValues: { search: q },
  });

  // « adjust state when props change » ; seule l'écriture du store externe
  // react-hook-form reste dans un effect.
  const [prevQ, setPrevQ] = useState(q);
  if (prevQ !== q) {
    setPrevQ(q);
    setSearchQuery(q);
  }
  useEffect(() => {
    form.setValue("search", q);
  }, [q, form]);

  const handleSearch = (values: UrlSearchValues) => {
    const value = values.search;
    setSearchQuery(value);
    router.replace(searchWithParam("q", value), { scroll: false });
  };

  const handleSearchChange = (e: ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    form.setValue("search", value);
    debounce(() => {
      setSearchQuery(value);
      replaceUrlQuietly(searchWithParam("q", value));
    });
  };

  return {
    q,
    form,
    searchQuery,
    setSearchQuery,
    handleSearch,
    handleSearchChange,
  };
}
