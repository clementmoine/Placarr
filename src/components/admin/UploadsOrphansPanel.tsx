"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileQuestion, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { intlLocale } from "@/core/locale/intl";
import type {
  UploadOrphanReason,
  UploadsOrphansReport,
} from "@/lib/admin/uploadsOrphans";
import { useLocale } from "@/lib/client/providers/LocaleProvider";

const QUERY_KEY = ["admin", "uploads-orphans"] as const;
/** Lignes affichées : la liste peut compter des milliers de fichiers. */
const SHOWN = 200;
const DAY_MS = 24 * 60 * 60 * 1000;

type AgeFilter = "all" | "30" | "365";
type ReasonFilter = "all" | UploadOrphanReason;

async function fetchReport(): Promise<UploadsOrphansReport> {
  const res = await fetch("/api/admin/uploads-orphans", {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as UploadsOrphansReport;
}

/**
 * Fichiers de `data/uploads` que la base ne cite plus : diagnostic en lecture
 * seule (image détachée par erreur, recadrage abandonné). Rien n'est supprimé
 * d'ici ; l'analyse ne se lance qu'à la demande.
 */
export function UploadsOrphansPanel() {
  const { t, locale } = useLocale();
  const [requested, setRequested] = useState(false);
  const [reason, setReason] = useState<ReasonFilter>("all");
  const [age, setAge] = useState<AgeFilter>("all");
  const report = useQuery({
    queryKey: QUERY_KEY,
    queryFn: fetchReport,
    enabled: requested,
    staleTime: Infinity,
  });

  const lang = intlLocale(locale);
  const megabytes = (bytes: number) =>
    new Intl.NumberFormat(lang, {
      style: "unit",
      unit: "megabyte",
      maximumFractionDigits: 1,
    }).format(bytes / 1_000_000);
  const kilobytes = (bytes: number) =>
    new Intl.NumberFormat(lang, {
      style: "unit",
      unit: "kilobyte",
      maximumFractionDigits: 0,
    }).format(bytes / 1_000);

  const filtered = useMemo(() => {
    const orphans = report.data?.orphans ?? [];
    const minAgeMs = age === "all" ? 0 : Number(age) * DAY_MS;
    const now = report.data ? Date.parse(report.data.scannedAt) : 0;
    return orphans.filter(
      (file) =>
        (reason === "all" || file.reason === reason) &&
        now - file.modifiedAt >= minAgeMs,
    );
  }, [report.data, reason, age]);

  const reasons: ReasonFilter[] = [
    "all",
    "unreferenced",
    "derivedOfReferenced",
    "sidecarOfUnreferenced",
  ];
  const ages: AgeFilter[] = ["all", "30", "365"];

  return (
    <Card className="border bg-card/60 shadow-md">
      <CardHeader>
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <FileQuestion className="size-5 text-primary" />
              {t("admin.uploadsOrphans.title")}
            </CardTitle>
            <CardDescription>
              {t("admin.uploadsOrphans.description")}
            </CardDescription>
          </div>
          <Button
            onClick={() =>
              requested ? void report.refetch() : setRequested(true)
            }
            disabled={report.isFetching}
          >
            <Search className="size-4" />
            {report.isFetching
              ? t("admin.uploadsOrphans.scanning")
              : t("admin.uploadsOrphans.scan")}
          </Button>
        </div>
      </CardHeader>
      {report.isError ? (
        <CardContent className="text-sm text-destructive">
          {t("admin.uploadsOrphans.unavailable")}
        </CardContent>
      ) : report.data ? (
        <CardContent className="space-y-3 text-sm">
          <p className="text-muted-foreground">
            {t("admin.uploadsOrphans.summary", {
              orphans: report.data.orphans.length.toLocaleString(lang),
              orphanSize: megabytes(report.data.orphanBytes),
              files: report.data.fileCount.toLocaleString(lang),
              totalSize: megabytes(report.data.totalBytes),
            })}
          </p>
          <div className="flex flex-wrap gap-2">
            {reasons.map((value) => (
              <Button
                key={value}
                size="sm"
                variant={reason === value ? "default" : "outline"}
                onClick={() => setReason(value)}
              >
                {t(`admin.uploadsOrphans.reason.${value}`)}
              </Button>
            ))}
            <span className="mx-1 w-px bg-border" aria-hidden />
            {ages.map((value) => (
              <Button
                key={value}
                size="sm"
                variant={age === value ? "default" : "outline"}
                onClick={() => setAge(value)}
              >
                {t(`admin.uploadsOrphans.age.${value}`)}
              </Button>
            ))}
          </div>
          {filtered.length === 0 ? (
            <p className="text-muted-foreground">
              {t("admin.uploadsOrphans.none")}
            </p>
          ) : (
            <>
              <ul className="divide-y rounded-md border">
                {filtered.slice(0, SHOWN).map((file) => (
                  <li
                    key={file.name}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2"
                  >
                    <a
                      href={`/uploads/${encodeURIComponent(file.name)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-mono text-xs underline-offset-2 hover:underline break-all"
                    >
                      {file.name}
                    </a>
                    <span className="text-xs text-muted-foreground">
                      {kilobytes(file.bytes)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {new Date(file.modifiedAt).toLocaleDateString(lang)}
                    </span>
                    <span className="ml-auto text-xs text-muted-foreground">
                      {t(`admin.uploadsOrphans.reason.${file.reason}`)}
                    </span>
                  </li>
                ))}
              </ul>
              {filtered.length > SHOWN ? (
                <p className="text-xs text-muted-foreground">
                  {t("admin.uploadsOrphans.truncated", {
                    shown: SHOWN.toLocaleString(lang),
                    total: filtered.length.toLocaleString(lang),
                  })}
                </p>
              ) : null}
            </>
          )}
        </CardContent>
      ) : null}
    </Card>
  );
}
