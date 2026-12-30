"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, Suspense } from "react";
import dynamic from "next/dynamic";
import { useSession } from "next-auth/react";

import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { useOptimisticUrlValue } from "@/lib/client/useOptimisticUrlValue";
import Header from "@/components/Header";
import { MetadataRefreshPanel } from "@/components/admin/MetadataRefreshPanel";
import { TitleIdfPanel } from "@/components/admin/TitleIdfPanel";
import { UploadsOrphansPanel } from "@/components/admin/UploadsOrphansPanel";
import { ProviderItemAuditPanel } from "@/components/admin/ProviderItemAuditPanel";
import { WebArchivePanel } from "@/components/admin/WebArchivePanel";
import { catalogueKindFromView } from "@/lib/admin/catalogueTarget";
import { ShelfArtCatalogue } from "@/components/admin/ShelfArtCatalogue";
import { GamesCataloguePanel } from "@/components/admin/GamesCataloguePanel";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Activity,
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

/** Dessine des foils : même poids, chargé avec l'onglet Outils. */
const MaskLabPanel = dynamic(
  () => import("@/components/admin/MaskLabPanel").then((m) => m.MaskLabPanel),
  { ssr: false, loading: () => <Skeleton className="h-40 w-full" /> },
);

/** Du plus consulté au plus technique ; l'`id` est celui de l'URL (`?tab=`). */
const ADMIN_SECTIONS = [
  { id: "catalogue", icon: Sparkles },
  { id: "refresh", icon: RefreshCw },
  { id: "providers", icon: Database },
  { id: "playground", icon: FlaskConical },
] as const;

function AdminDashboardComponent() {
  const { status, data: session } = useSession();
  useAccount();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t, locale } = useLocale();

  const tabFromUrl = searchParams.get("tab");
  const catalogueKind = catalogueKindFromView(searchParams.get("view"));
  const urlTab =
    ADMIN_SECTIONS.find(({ id }) => id === tabFromUrl)?.id ?? "providers";
  const { value: activeTab, setOptimistic: setTabOptimistic } =
    useOptimisticUrlValue(urlTab);

  const setTab = (value: string) => {
    const next =
      ADMIN_SECTIONS.find(({ id }) => id === value)?.id ?? "providers";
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

      <div className="mx-auto w-full max-w-7xl px-4 pt-2 pb-4 md:px-6">
        <Tabs value={activeTab} onValueChange={setTab} className="w-full gap-4">
          <div className="-mx-4 flex items-center gap-6 border-b px-2 sm:mx-0 sm:px-0">
            <h1 className="text-lg font-semibold tracking-tight max-sm:sr-only">
              {t("navigation.admin")}
            </h1>
            <TabsList className="h-auto w-full rounded-none bg-transparent p-0 sm:w-auto">
              {ADMIN_SECTIONS.map(({ id, icon: Icon }) => (
                <TabsTrigger
                  key={id}
                  value={id}
                  className="-mb-px h-auto rounded-none border-0 border-b-2 py-2.5 text-muted-foreground max-sm:flex-col max-sm:gap-1 max-sm:text-xs data-[state=active]:border-foreground data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none sm:px-4 dark:data-[state=active]:border-foreground dark:data-[state=active]:bg-transparent"
                >
                  <Icon className="size-4" />
                  {t(`admin.sections.${id}`)}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          <TabsContent value="catalogue" className="outline-none">
            {/* Mount only when open — the grid spins WebGL canvases. */}
            {activeTab === "catalogue" ? (
              catalogueKind === "logos" ? (
                <ShelfArtCatalogue locale={locale} />
              ) : catalogueKind === "games" ? (
                <GamesCataloguePanel locale={locale} />
              ) : (
                <TcgEffectsPanel locale={locale} />
              )
            ) : null}
          </TabsContent>

          <TabsContent value="refresh" className="space-y-6 outline-none">
            <MetadataRefreshPanel />
          </TabsContent>

          <TabsContent value="playground" className="space-y-6 outline-none">
            <MaskLabPanel />
            <ProductTeardownPanel teardown={teardown} t={t} locale={locale} />
            <TitleIdfPanel />
            <UploadsOrphansPanel />
          </TabsContent>

          <TabsContent value="providers" className="space-y-6 outline-none">
            <ProvidersPanel
              providersView={providersView}
              t={t}
              locale={locale}
            />
            <ProviderItemAuditPanel />
            <WebArchivePanel />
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
