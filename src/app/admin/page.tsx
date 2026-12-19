"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, Suspense } from "react";
import dynamic from "next/dynamic";
import { useSession } from "next-auth/react";

import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { useOptimisticUrlValue } from "@/lib/client/useOptimisticUrlValue";
import Header from "@/components/Header";
import { CorpusPromotePanel } from "@/components/admin/CorpusPromotePanel";
import { MetadataRefreshPanel } from "@/components/admin/MetadataRefreshPanel";
import { TitleIdfPanel } from "@/components/admin/TitleIdfPanel";
import { UploadsOrphansPanel } from "@/components/admin/UploadsOrphansPanel";
import { ProviderItemAuditPanel } from "@/components/admin/ProviderItemAuditPanel";
import { ProviderAffinitiesPanel } from "@/components/admin/ProviderAffinitiesPanel";
import { ShelfArtCatalogue } from "@/components/admin/ShelfArtCatalogue";
import { GamesCataloguePanel } from "@/components/admin/GamesCataloguePanel";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Activity,
  ArrowLeft,
  Database,
  RefreshCw,
  FlaskConical,
  Sparkles,
} from "lucide-react";
import { useAccount } from "@/lib/client/hooks/useAccount";
import { ProductTeardownPanel } from "./_parts/ProductTeardownPanel";
import { useProductTeardown } from "./_parts/useProductTeardown";
import { useAdminProviders } from "./_parts/useAdminProviders";
import { ProvidersPanel } from "./_parts/ProvidersPanel";

/** Catalogue / foil playroom — heavy; only load when that admin tab is open. */
const TcgEffectsPanel = dynamic(
  () =>
    import("@/components/admin/TcgEffectsPanel").then((m) => m.TcgEffectsPanel),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-3 p-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    ),
  },
);

function AdminDashboardComponent() {
  const { status, data: session } = useSession();
  useAccount();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t, locale } = useLocale();

  const tabFromUrl = searchParams.get("tab");
  const catalogueView = searchParams.get("view");
  const gameImagesCatalogue = catalogueView === "games";
  const shelfArtCatalogue = catalogueView === "logos";
  const catalogueHref = (view?: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", "catalogue");
    if (view) params.set("view", view);
    else params.delete("view");
    return `/admin?${params.toString()}`;
  };
  const urlTab =
    tabFromUrl === "catalogue" ||
    tabFromUrl === "refresh" ||
    tabFromUrl === "playground" ||
    tabFromUrl === "providers"
      ? tabFromUrl
      : "providers";
  const { value: activeTab, setOptimistic: setTabOptimistic } =
    useOptimisticUrlValue(urlTab);

  const setTab = (value: string) => {
    const next =
      value === "catalogue" ||
      value === "refresh" ||
      value === "playground" ||
      value === "providers"
        ? value
        : "providers";
    setTabOptimistic(next);
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", next);
    if (next !== "catalogue") params.delete("pack");
    router.replace(`/admin?${params.toString()}`, { scroll: false });
  };

  const isAdmin = status === "authenticated" && session?.user?.role === "admin";
  const providersTabActive = activeTab === "providers";

  const providersView = useAdminProviders({
    locale,
    isAdmin,
    providersTabActive,
  });
  const teardown = useProductTeardown({ t, locale });
  useEffect(() => {
    if (status !== "loading") {
      if (!session || session.user.role !== "admin") {
        router.replace("/shelves");
      }
    }
  }, [session, status, router]);

  if (status === "loading" || !session || session.user.role !== "admin") {
    return (
      <div className="flex flex-col h-screen bg-background text-foreground items-center justify-center p-4">
        <Activity className="size-10 text-primary animate-pulse mb-4" />
        <p className="text-muted-foreground text-sm">{t("common.loading")}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen bg-background text-foreground pb-24 md:pb-12">
      <Header />

      <div
        className={`max-w-7xl w-full mx-auto p-4 md:p-6 ${
          activeTab === "catalogue" ? "space-y-3" : "space-y-6"
        }`}
      >
        {/* Navigation & Header Info */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-muted-foreground text-sm mb-1">
              <Link
                href="/shelves"
                className="hover:text-foreground flex items-center gap-1"
              >
                <ArrowLeft className="size-3.5" />
                {t("admin.status.backToShelves")}
              </Link>
            </div>
            <h1 className="text-3xl font-bold tracking-tight">
              {activeTab === "catalogue"
                ? locale === "fr"
                  ? "Catalogue"
                  : "Catalogue"
                : t("navigation.admin") || "Administration"}
            </h1>
            {activeTab === "catalogue" ? null : (
              <p className="text-muted-foreground text-sm mt-1">
                {t("admin.status.description")}
              </p>
            )}
          </div>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={setTab}
          className={`w-full ${
            activeTab === "catalogue" ? "space-y-3" : "space-y-6"
          }`}
        >
          <TabsList className="grid w-full grid-cols-4 max-w-[900px]">
            <TabsTrigger value="providers" className="flex items-center gap-2">
              <Database className="size-4" />
              {locale === "fr" ? "Providers" : "Providers"}
            </TabsTrigger>
            <TabsTrigger value="refresh" className="flex items-center gap-2">
              <RefreshCw className="size-4" />
              {locale === "fr" ? "Refresh" : "Refresh"}
            </TabsTrigger>
            <TabsTrigger value="playground" className="flex items-center gap-2">
              <FlaskConical className="size-4" />
              {locale === "fr" ? "Teardown" : "Teardown"}
            </TabsTrigger>
            <TabsTrigger value="catalogue" className="flex items-center gap-2">
              <Sparkles className="size-4" />
              {locale === "fr" ? "Catalogue" : "Catalogue"}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="catalogue" className="outline-none">
            {/* Mount only when open — the grid spins WebGL canvases. */}
            {activeTab === "catalogue" ? (
              <div className="space-y-4">
                <nav
                  aria-label={
                    locale === "fr" ? "Vues du catalogue" : "Catalogue views"
                  }
                  className="flex gap-2"
                >
                  <Button
                    asChild
                    size="sm"
                    variant={
                      gameImagesCatalogue || shelfArtCatalogue
                        ? "outline"
                        : "default"
                    }
                  >
                    <Link
                      href={catalogueHref()}
                      scroll={false}
                      aria-current={
                        gameImagesCatalogue || shelfArtCatalogue
                          ? undefined
                          : "page"
                      }
                    >
                      TCG
                    </Link>
                  </Button>
                  <Button
                    asChild
                    size="sm"
                    variant={gameImagesCatalogue ? "default" : "outline"}
                  >
                    <Link
                      href={catalogueHref("games")}
                      scroll={false}
                      aria-current={gameImagesCatalogue ? "page" : undefined}
                    >
                      {locale === "fr" ? "Jeux" : "Games"}
                    </Link>
                  </Button>
                  <Button
                    asChild
                    size="sm"
                    variant={shelfArtCatalogue ? "default" : "outline"}
                  >
                    <Link
                      href={catalogueHref("logos")}
                      scroll={false}
                      aria-current={shelfArtCatalogue ? "page" : undefined}
                    >
                      Logos
                    </Link>
                  </Button>
                </nav>
                {shelfArtCatalogue ? (
                  <ShelfArtCatalogue locale={locale} />
                ) : gameImagesCatalogue ? (
                  <GamesCataloguePanel locale={locale} />
                ) : (
                  <TcgEffectsPanel locale={locale} />
                )}
              </div>
            ) : null}
          </TabsContent>

          <TabsContent value="refresh" className="space-y-6 outline-none">
            <MetadataRefreshPanel />
            <TitleIdfPanel />
            <ProviderAffinitiesPanel />
            <CorpusPromotePanel />
            <UploadsOrphansPanel />
          </TabsContent>

          <TabsContent value="playground" className="space-y-6 outline-none">
            <ProductTeardownPanel teardown={teardown} t={t} locale={locale} />
          </TabsContent>

          <TabsContent value="providers" className="space-y-6 outline-none">
            <ProvidersPanel
              providersView={providersView}
              t={t}
              locale={locale}
            />
            <ProviderItemAuditPanel />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

export default function AdminDashboardPage() {
  const { t } = useLocale();

  return (
    <Suspense
      fallback={
        <div className="flex flex-col h-screen bg-background text-foreground items-center justify-center p-4">
          <Activity className="size-10 text-primary animate-pulse mb-4" />
          <p className="text-muted-foreground text-sm">{t("common.loading")}</p>
        </div>
      }
    >
      <AdminDashboardComponent />
    </Suspense>
  );
}
