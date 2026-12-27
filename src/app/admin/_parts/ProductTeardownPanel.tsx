"use client";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, Cpu, Play, Loader2, Terminal } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RemoteImage } from "@/components/RemoteImage";
import { teardownBlockClass, teardownStatusClass } from "./adminTypes";
import type { ProductTeardownState } from "./useProductTeardown";

export function ProductTeardownPanel({
  teardown,
  t,
  locale,
}: {
  teardown: ProductTeardownState;
  t: (key: string, options?: Record<string, unknown>) => string;
  locale: string;
}) {
  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-6">
        <Card className="border shadow-none h-fit">
          <CardHeader>
            <CardTitle className="text-lg font-semibold flex items-center gap-2">
              <Cpu className="size-5 text-primary" />
              {locale === "fr" ? "Diagnostic d’une fiche" : "Product teardown"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={teardown.handleRunProductTeardown}
              className="space-y-4"
            >
              <div className="space-y-2">
                <Label htmlFor="teardown-barcode">
                  {locale === "fr" ? "Code-barres" : "Barcode"}
                </Label>
                <Input
                  id="teardown-barcode"
                  value={teardown.teardownBarcode}
                  onChange={(e) => teardown.setTeardownBarcode(e.target.value)}
                  placeholder="5021290082728"
                  className="bg-background text-foreground"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="teardown-name">
                  {locale === "fr"
                    ? "Nom connu ou suspect"
                    : "Known or suspected name"}
                </Label>
                <Input
                  id="teardown-name"
                  value={teardown.teardownName}
                  onChange={(e) => teardown.setTeardownName(e.target.value)}
                  placeholder="Wheelman PS3 PAL"
                  className="bg-background text-foreground"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="teardown-type">
                    {locale === "fr" ? "Type" : "Type"}
                  </Label>
                  <Select
                    value={teardown.teardownType}
                    onValueChange={teardown.setTeardownType}
                  >
                    <SelectTrigger
                      id="teardown-type"
                      className="bg-background text-foreground w-full"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto">
                        {locale === "fr" ? "Auto" : "Auto"}
                      </SelectItem>
                      <SelectItem value="books">
                        {t("shelf.type.books")}
                      </SelectItem>
                      <SelectItem value="games">
                        {t("shelf.type.games")}
                      </SelectItem>
                      <SelectItem value="movies">
                        {t("shelf.type.movies")}
                      </SelectItem>
                      <SelectItem value="musics">
                        {t("shelf.type.musics")}
                      </SelectItem>
                      <SelectItem value="boardgames">
                        {t("shelf.type.boardgames")}
                      </SelectItem>
                      <SelectItem value="hardware">
                        {t("shelf.type.hardware")}
                      </SelectItem>
                      <SelectItem value="tcg">{t("shelf.type.tcg")}</SelectItem>
                      <SelectItem value="toys">
                        {t("shelf.type.toys")}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="teardown-platform">
                    {locale === "fr" ? "Plateforme" : "Platform"}
                  </Label>
                  <Input
                    id="teardown-platform"
                    value={teardown.teardownPlatform}
                    onChange={(e) =>
                      teardown.setTeardownPlatform(e.target.value)
                    }
                    placeholder="PS3, Wii, Switch, PC..."
                    className="bg-background text-foreground"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="teardown-providers">
                  {locale === "fr"
                    ? "Sources à interroger"
                    : "Target providers"}
                </Label>
                <Textarea
                  id="teardown-providers"
                  value={teardown.teardownProviders}
                  onChange={(e) =>
                    teardown.setTeardownProviders(e.target.value)
                  }
                  placeholder={
                    locale === "fr"
                      ? "all (defaut) ou ex: IGDB, ScreenScraper, TMDB"
                      : "all (default) or e.g. IGDB, ScreenScraper, TMDB"
                  }
                  className="min-h-20 font-mono text-xs"
                />
                <p className="text-xs text-muted-foreground">
                  {locale === "fr"
                    ? "Laisse `all` pour tout lancer, ou liste les sources (virgule ou retour à la ligne)."
                    : "Leave `all` to run everything. Otherwise list providers comma/newline separated."}
                </p>
              </div>

              <Button
                type="submit"
                disabled={teardown.isRunningTeardown}
                className="w-full flex items-center justify-center gap-2"
              >
                {teardown.isRunningTeardown ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    {locale === "fr" ? "Analyse..." : "Analyzing..."}
                  </>
                ) : (
                  <>
                    <Play className="size-4" />
                    {locale === "fr" ? "Lancer le diagnostic" : "Run teardown"}
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="border shadow-none min-h-[520px]">
          <CardHeader className="border-b">
            <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
              <div>
                <CardTitle className="text-lg font-semibold">
                  {locale === "fr" ? "Diagnostic" : "Diagnostic"}
                </CardTitle>
                <CardDescription>
                  {teardown.teardownResult
                    ? teardown.teardownResult.selectedName || "-"
                    : locale === "fr"
                      ? "Aucun diagnostic lancé"
                      : "No teardown run yet"}
                </CardDescription>
              </div>
              {teardown.teardownResult && (
                <Badge variant="outline" className="w-fit">
                  {Math.round(teardown.teardownResult.globalConfidence * 100)}%
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="p-6">
            {teardown.isRunningTeardown && (
              <div className="flex min-h-[360px] flex-col items-center justify-center text-center">
                <Loader2 className="size-8 text-primary animate-spin mb-4" />
                <p className="text-sm text-muted-foreground">
                  {locale === "fr"
                    ? "Les providers sont interrogés en parallèle."
                    : "Providers are being queried in parallel."}
                </p>
              </div>
            )}

            {!teardown.isRunningTeardown && teardown.teardownError && (
              <div className="rounded-lg border border-destructive/25 bg-destructive/10 p-4 text-sm text-destructive">
                {teardown.teardownError}
              </div>
            )}

            {!teardown.isRunningTeardown &&
              !teardown.teardownResult &&
              !teardown.teardownError && (
                <div className="flex min-h-[360px] flex-col items-center justify-center text-center">
                  <Terminal className="size-12 text-muted-foreground/30 mb-4" />
                  <p className="text-sm text-muted-foreground">
                    {locale === "fr" ? "Aucun diagnostic" : "No diagnostic"}
                  </p>
                </div>
              )}

            {!teardown.isRunningTeardown && teardown.teardownResult && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div className="rounded-lg border bg-background/60 p-3">
                    <div className="text-xs text-muted-foreground">
                      {locale === "fr" ? "Nom retenu" : "Selected name"}
                    </div>
                    <div className="font-semibold truncate">
                      {teardown.teardownResult.selectedName || "-"}
                    </div>
                  </div>
                  <div className="rounded-lg border bg-background/60 p-3">
                    <div className="text-xs text-muted-foreground">
                      {locale === "fr" ? "Type" : "Type"}
                    </div>
                    <div className="font-mono">
                      {teardown.teardownResult.input.type}
                      {teardown.teardownResult.input.type === "auto" &&
                      teardown.teardownResult.inferredType
                        ? ` -> ${teardown.teardownResult.inferredType}`
                        : ""}
                    </div>
                  </div>
                  <div className="rounded-lg border bg-background/60 p-3">
                    <div className="text-xs text-muted-foreground">
                      {locale === "fr" ? "Providers OK" : "Provider hits"}
                    </div>
                    <div className="font-semibold">
                      {
                        teardown.teardownResult.providers.filter(
                          (provider) => provider.status === "hit",
                        ).length
                      }
                      /{teardown.teardownResult.providers.length}
                    </div>
                  </div>
                  <div className="rounded-lg border bg-background/60 p-3">
                    <div className="text-xs text-muted-foreground">
                      {locale === "fr" ? "Champs couverts" : "Covered fields"}
                    </div>
                    <div className="font-semibold">
                      {teardown.teardownResult.coverage.length}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold">
                      {locale === "fr"
                        ? "Confiance globale"
                        : "Global confidence"}
                    </h3>
                    <span className="text-xs font-mono text-muted-foreground">
                      {teardown.teardownResult.globalConfidence.toFixed(2)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full bg-primary"
                      style={{
                        width: `${Math.round(
                          teardown.teardownResult.globalConfidence * 100,
                        )}%`,
                      }}
                    />
                  </div>
                </div>

                {teardown.teardownResult.gaps.length > 0 && (
                  <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-4">
                    <div className="flex items-center gap-2 font-semibold text-amber-700 dark:text-amber-300 mb-2">
                      <AlertTriangle className="size-4" />
                      {locale === "fr" ? "Points fragiles" : "Weak points"}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {teardown.teardownResult.gaps.map((gap) => (
                        <Badge
                          key={gap}
                          variant="outline"
                          className="border-amber-500/25 text-amber-700 dark:text-amber-300"
                        >
                          {gap}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-3">
                  <h3 className="text-sm font-semibold">
                    {locale === "fr" ? "Parser de nom" : "Name parser"}
                  </h3>
                  <div className="space-y-3">
                    {teardown.teardownResult.parser.map((parsed, index) => (
                      <div
                        key={`${parsed.rawName}-${index}`}
                        className="rounded-lg border bg-background/60 p-3 space-y-2"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-medium truncate">
                              {parsed.cleanName}
                            </div>
                            <div className="text-xs font-mono text-muted-foreground truncate">
                              {parsed.rawName}
                            </div>
                          </div>
                          {parsed.platformKey && (
                            <Badge variant="secondary">
                              {parsed.platformKey}
                            </Badge>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {parsed.blocks.map((block, blockIndex) => (
                            <span
                              key={`${block.text}-${blockIndex}`}
                              title={block.reason}
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-semibold ${teardownBlockClass(
                                block.kind,
                              )}`}
                            >
                              <span className="uppercase text-[10px] opacity-70">
                                {block.kind}
                              </span>
                              {block.text}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                  <div className="space-y-3">
                    <h3 className="text-sm font-semibold">
                      {locale === "fr" ? "Providers" : "Providers"}
                    </h3>
                    <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
                      {teardown.teardownResult.providers.map((provider) => (
                        <div
                          key={`${provider.phase}-${provider.provider}`}
                          className="rounded-lg border bg-background/60 p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold truncate">
                                {provider.provider}
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {provider.phase} · {provider.durationMs} ms
                              </div>
                            </div>
                            <Badge
                              variant="outline"
                              className={teardownStatusClass(provider.status)}
                            >
                              {provider.status}
                            </Badge>
                          </div>
                          {provider.error && (
                            <div className="text-xs text-destructive">
                              {provider.error}
                            </div>
                          )}
                          {provider.products.length > 0 && (
                            <div className="space-y-1">
                              {provider.products.slice(0, 3).map((product) => (
                                <div
                                  key={product.name}
                                  className="flex items-center gap-2 text-xs"
                                >
                                  {product.coverUrl && (
                                    <RemoteImage
                                      src={product.coverUrl}
                                      alt={product.name}
                                      width={40}
                                      height={52}
                                      className="size-8 rounded border object-cover bg-muted"
                                    />
                                  )}
                                  <span className="truncate">
                                    {product.name}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                          {provider.coverSelection?.candidates?.length ? (
                            <div className="space-y-2 rounded-md border border-dashed bg-muted/25 p-2">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-semibold text-muted-foreground">
                                  {locale === "fr"
                                    ? "Score cover (objectif)"
                                    : "Objective cover score"}
                                </span>
                                <span className="font-mono text-muted-foreground">
                                  {provider.coverSelection.selectedUrl
                                    ? locale === "fr"
                                      ? "cover retenue"
                                      : "selected cover"
                                    : "-"}
                                </span>
                              </div>
                              <div className="space-y-1.5">
                                {provider.coverSelection.candidates
                                  .slice(0, 4)
                                  .map((candidate, candidateIndex) => (
                                    <div
                                      key={`${candidate.url}-${candidateIndex}`}
                                      className="rounded border bg-background/70 p-1.5"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="flex min-w-0 items-center gap-2">
                                          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-mono">
                                            {candidateIndex + 1}
                                          </span>
                                          <span className="font-mono text-[10px] uppercase text-muted-foreground">
                                            {candidate.type}
                                          </span>
                                          {candidate.source && (
                                            <span className="truncate text-[10px] text-muted-foreground">
                                              {candidate.source}
                                            </span>
                                          )}
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                          <span className="font-mono text-xs font-semibold">
                                            {candidate.score}
                                          </span>
                                          {candidate.selected && (
                                            <Badge
                                              variant="outline"
                                              className="h-5 px-1.5 text-[10px]"
                                            >
                                              {locale === "fr"
                                                ? "retenue"
                                                : "selected"}
                                            </Badge>
                                          )}
                                        </div>
                                      </div>
                                      <div className="mt-1 flex items-center gap-2 text-[10px] text-muted-foreground">
                                        {candidate.url && (
                                          <RemoteImage
                                            src={candidate.url}
                                            alt={`candidate-${candidateIndex + 1}`}
                                            width={26}
                                            height={34}
                                            className="h-7 w-5 rounded border object-cover bg-muted"
                                          />
                                        )}
                                        <span className="truncate">
                                          {candidate.role || "-"}
                                          {candidate.width && candidate.height
                                            ? ` • ${candidate.width}x${candidate.height}`
                                            : ""}
                                          {candidate.format
                                            ? ` • ${candidate.format}`
                                            : ""}
                                        </span>
                                      </div>
                                      {candidate.signals.length > 0 && (
                                        <div className="mt-1 truncate text-[10px] text-muted-foreground">
                                          {candidate.signals
                                            .slice(0, 3)
                                            .join(" • ")}
                                        </div>
                                      )}
                                    </div>
                                  ))}
                              </div>
                            </div>
                          ) : null}
                          {provider.fields.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {provider.fields.slice(0, 8).map((field) => (
                                <Badge
                                  key={`${field.field}-${field.value}`}
                                  variant="secondary"
                                  className="max-w-full whitespace-normal"
                                >
                                  {field.field}: {field.value}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-3">
                    <h3 className="text-sm font-semibold">
                      {locale === "fr"
                        ? "Couverture des champs"
                        : "Field coverage"}
                    </h3>
                    <div className="rounded-lg border overflow-hidden">
                      <div className="max-h-[520px] overflow-auto">
                        <table className="w-full text-xs">
                          <thead className="sticky top-0 bg-muted text-muted-foreground">
                            <tr>
                              <th className="text-left p-2">
                                {locale === "fr" ? "Champ" : "Field"}
                              </th>
                              <th className="text-left p-2">
                                {locale === "fr" ? "Sources" : "Sources"}
                              </th>
                              <th className="text-left p-2">
                                {locale === "fr" ? "Valeurs" : "Values"}
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {teardown.teardownResult.coverage.map((field) => (
                              <tr
                                key={field.field}
                                className="border-t align-top"
                              >
                                <td className="p-2 font-mono">{field.field}</td>
                                <td className="p-2">
                                  <div className="flex flex-wrap gap-1">
                                    {field.providers.map((provider) => (
                                      <Badge key={provider} variant="outline">
                                        {provider}
                                      </Badge>
                                    ))}
                                  </div>
                                </td>
                                <td className="p-2 text-muted-foreground">
                                  {field.values.join(" | ")}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block">
                    JSON
                  </span>
                  <pre className="p-4 rounded-lg bg-black/90 text-green-400 font-mono text-[11px] overflow-x-auto whitespace-pre max-h-[260px] border">
                    {JSON.stringify(teardown.teardownResult, null, 2)}
                  </pre>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
