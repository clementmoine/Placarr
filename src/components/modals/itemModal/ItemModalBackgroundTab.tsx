"use client";

import { toast } from "sonner";
import { Upload, Link as LinkIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { isUrl } from "@/lib/shared/isUrl";

import { urlsReferToSameLocalizedImage } from "@/core/enrich/media/coverUrl";
import {
  MediaPickerTile,
  ShowAllImagesToggle,
} from "@/components/modals/MediaPickerTile";

import type { ItemModalState } from "./itemModalState";

/** Onglet « Fond d'écran » : envoi, URL, grille paginée des fonds. */
export function ItemModalBackgroundTab({ modal }: { modal: ItemModalState }) {
  const {
    activeTab,
    autoBackgroundUrl,
    bgUrlInputValue,
    currentBackgroundUrl,
    currentBgPage,
    displayUrlFor,
    fetchedMetadata,
    form,
    handleRemoveMediaImage,
    hiddenBackgroundCount,
    item,
    prefilledValues,
    removingMediaUrl,
    setBgPage,
    setBgUrlInputValue,
    setCropTarget,
    setShowAllImages,
    setShowBgUrlInput,
    setZoomImageUrl,
    showAllImages,
    showBgUrlInput,
    t,
    totalBgPages,
    visibleBackgrounds,
  } = modal;
  return (
    <>
      {activeTab === "background" &&
        (item ||
          fetchedMetadata ||
          prefilledValues?.imageUrl ||
          prefilledValues?.barcode) && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-3 pb-3 border-b border-border/60">
              {/* File Upload Selector */}
              <div className="relative">
                <input
                  id="background-file-upload"
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      if (!file.type.startsWith("image/")) {
                        toast.error(t("items.invalidImageFile"));
                        return;
                      }
                      form.setValue("backgroundImageUrl", file);
                      toast.success(t("common.success"));
                    }
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    document.getElementById("background-file-upload")?.click()
                  }
                  className="flex items-center gap-1.5 text-xs"
                >
                  <Upload className="size-4" />
                  {t("items.editTabs.chooseImage")}
                </Button>
              </div>

              {/* URL Entry Button */}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowBgUrlInput(!showBgUrlInput)}
                className="flex items-center gap-1.5 text-xs"
              >
                <LinkIcon className="size-4" />
                {t("items.editTabs.enterUrl")}
              </Button>
              <ShowAllImagesToggle
                checked={Boolean(showAllImages.background)}
                onChange={(next) =>
                  setShowAllImages((prev) => ({
                    ...prev,
                    background: next,
                  }))
                }
                hiddenCount={hiddenBackgroundCount}
                label={t("items.editTabs.showAllImages")}
              />
            </div>

            {showBgUrlInput && (
              <div className="flex items-center gap-2 p-3 bg-zinc-950/20 dark:bg-zinc-950/30 border border-border rounded-xl animate-fade-in">
                <Input
                  type="text"
                  placeholder={t("items.editTabs.urlPlaceholder")}
                  value={bgUrlInputValue}
                  onChange={(e) => setBgUrlInputValue(e.target.value)}
                  className="flex-1 text-xs bg-background text-foreground"
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    if (bgUrlInputValue.trim()) {
                      if (isUrl(bgUrlInputValue.trim())) {
                        form.setValue(
                          "backgroundImageUrl",
                          bgUrlInputValue.trim(),
                          { shouldDirty: true },
                        );
                        setBgUrlInputValue("");
                        setShowBgUrlInput(false);
                        toast.success(t("common.success"));
                      } else {
                        toast.error(t("items.invalidImage"));
                      }
                    }
                  }}
                  className="text-xs"
                >
                  OK
                </Button>
              </div>
            )}

            {/* Background Grid */}
            {visibleBackgrounds.length > 0 ? (
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 mt-2">
                  {visibleBackgrounds
                    .slice((currentBgPage - 1) * 12, currentBgPage * 12)
                    .map((img, i) => {
                      const isAppChoice = Boolean(
                        "isAppChoice" in img && img.isAppChoice,
                      );
                      // L'enrichissement recopie l'image héro dans
                      // le fond : égal à elle, il suit l'automatique.
                      const followsAuto =
                        !currentBackgroundUrl ||
                        (typeof currentBackgroundUrl === "string" &&
                          Boolean(autoBackgroundUrl) &&
                          urlsReferToSameLocalizedImage(
                            currentBackgroundUrl,
                            autoBackgroundUrl!,
                          ));
                      const isSelected = isAppChoice
                        ? followsAuto
                        : !followsAuto &&
                          typeof currentBackgroundUrl === "string" &&
                          urlsReferToSameLocalizedImage(
                            currentBackgroundUrl,
                            img.url,
                          );
                      const pickBackground = () =>
                        form.setValue(
                          "backgroundImageUrl",
                          isAppChoice ? null : img.url,
                          { shouldDirty: true },
                        );
                      return (
                        <MediaPickerTile
                          key={i}
                          displaySrc={displayUrlFor(img.url)}
                          label={img.label}
                          sourceNames={
                            img.gallerySourceNames ??
                            (img.galleryProvider ? [img.galleryProvider] : [])
                          }
                          detail={img.galleryDetail}
                          proofUrl={"proofUrl" in img ? img.proofUrl : null}
                          selected={isSelected}
                          isAppChoice={isAppChoice}
                          aspectClassName="aspect-[1.7/1]"
                          fit="cover"
                          backgroundClassName="bg-zinc-950/20"
                          onSelect={pickBackground}
                          onZoom={() => setZoomImageUrl(img.url)}
                          onCrop={
                            isAppChoice
                              ? undefined
                              : () =>
                                  setCropTarget({
                                    url: img.url,
                                    field: "backgroundImageUrl",
                                  })
                          }
                          onRemove={
                            isAppChoice
                              ? undefined
                              : () =>
                                  void handleRemoveMediaImage(
                                    img.url,
                                    "backgroundImageUrl",
                                  )
                          }
                          removing={removingMediaUrl === img.url}
                          cropTitle={t("items.cropImage.action")}
                          removeTitle={t("items.editTabs.removeImage")}
                        />
                      );
                    })}
                </div>

                {/* Pagination Controls */}
                {totalBgPages > 1 && (
                  <div className="flex items-center justify-between border-t border-border/40 pt-4 mt-2 select-none">
                    <span className="text-xs text-muted-foreground">
                      {t("common.page", {
                        current: currentBgPage,
                        total: totalBgPages,
                      }) || `Page ${currentBgPage} sur ${totalBgPages}`}
                    </span>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={currentBgPage === 1}
                        onClick={() =>
                          setBgPage((prev) => Math.max(prev - 1, 1))
                        }
                        className="h-8 text-xs rounded-lg cursor-pointer"
                      >
                        {t("common.previous") || "Précédent"}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={currentBgPage >= totalBgPages}
                        onClick={() =>
                          setBgPage((prev) => Math.min(prev + 1, totalBgPages))
                        }
                        className="h-8 text-xs rounded-lg cursor-pointer"
                      >
                        {t("common.next") || "Suivant"}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-sm text-muted-foreground py-8 text-center bg-zinc-950/5 dark:bg-zinc-950/10 border border-dashed border-border rounded-xl">
                {t("items.editTabs.noMetadata")}
              </div>
            )}
          </div>
        )}
    </>
  );
}
