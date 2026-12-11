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

/** Onglet « Face » : envoi, URL, grille paginée des couvertures. */
export function ItemModalPosterTab({ modal }: { modal: ItemModalState }) {
  const {
    activeTab,
    afficheSelectedCoverUrl,
    currentCoverMode,
    currentPosterPage,
    displayUrlFor,
    fetchedMetadata,
    form,
    handleLogoChange,
    handleRemoveMediaImage,
    hiddenPosterCount,
    item,
    itemAspectRatio,
    pendingUploadPreviewUrl,
    prefilledValues,
    removingMediaUrl,
    setCropTarget,
    setPosterPage,
    setShowAllImages,
    setShowUrlInput,
    setUrlInputValue,
    setUserPickedCoverUrl,
    setZoomImageUrl,
    showAllImages,
    showUrlInput,
    t,
    totalPosterPages,
    urlInputValue,
    userPickedCoverUrl,
    visiblePosterImages,
  } = modal;
  return (
    <>
      {activeTab === "poster" &&
        (item ||
          fetchedMetadata ||
          prefilledValues?.imageUrl ||
          prefilledValues?.barcode) && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-3 pb-3 border-b border-border/60">
              {/* File Upload Selector */}
              <div className="relative">
                <input
                  id="poster-file-upload"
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
                      void handleLogoChange(file);
                      toast.success(t("common.success"));
                    }
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    document.getElementById("poster-file-upload")?.click()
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
                onClick={() => setShowUrlInput(!showUrlInput)}
                className="flex items-center gap-1.5 text-xs"
              >
                <LinkIcon className="size-4" />
                {t("items.editTabs.enterUrl")}
              </Button>
              <ShowAllImagesToggle
                checked={Boolean(showAllImages.face)}
                onChange={(next) =>
                  setShowAllImages((prev) => ({
                    ...prev,
                    face: next,
                  }))
                }
                hiddenCount={hiddenPosterCount}
                label={t("items.editTabs.showAllImages")}
              />
            </div>

            {showUrlInput && (
              <div className="flex items-center gap-2 p-3 bg-zinc-950/20 dark:bg-zinc-950/30 border border-border rounded-xl animate-fade-in">
                <Input
                  type="text"
                  placeholder={t("items.editTabs.urlPlaceholder")}
                  value={urlInputValue}
                  onChange={(e) => setUrlInputValue(e.target.value)}
                  className="flex-1 text-xs bg-background text-foreground animate-none"
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    if (urlInputValue.trim()) {
                      if (isUrl(urlInputValue.trim())) {
                        void handleLogoChange(urlInputValue.trim());
                        setUrlInputValue("");
                        setShowUrlInput(false);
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

            {/* Poster Grid */}
            {visiblePosterImages.length > 0 ? (
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 mt-2">
                  {visiblePosterImages
                    .slice((currentPosterPage - 1) * 12, currentPosterPage * 12)
                    .map((img, i) => {
                      const selectedCoverUrl =
                        pendingUploadPreviewUrl ?? afficheSelectedCoverUrl;
                      const mode =
                        currentCoverMode ??
                        item?.coverMode ??
                        (userPickedCoverUrl ? "pinned" : "auto");
                      const isAppChoice = Boolean(
                        "isAppChoice" in img && img.isAppChoice,
                      );
                      const isSelected = pendingUploadPreviewUrl
                        ? typeof selectedCoverUrl === "string" &&
                          urlsReferToSameLocalizedImage(
                            selectedCoverUrl,
                            img.url,
                          )
                        : mode === "auto"
                          ? isAppChoice
                          : !isAppChoice &&
                            typeof selectedCoverUrl === "string" &&
                            urlsReferToSameLocalizedImage(
                              selectedCoverUrl,
                              img.url,
                            );
                      const pickCover = () => {
                        const nextMode = isAppChoice ? "auto" : "pinned";
                        form.setValue("coverMode", nextMode, {
                          shouldDirty: true,
                        });
                        setUserPickedCoverUrl(isAppChoice ? null : img.url);
                        form.setValue("imageUrl", img.url, {
                          shouldDirty: true,
                        });
                      };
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
                          aspectStyle={{
                            aspectRatio: itemAspectRatio,
                          }}
                          onSelect={pickCover}
                          onZoom={() => setZoomImageUrl(img.url)}
                          onCrop={() =>
                            setCropTarget({
                              url: img.url,
                              field: "imageUrl",
                            })
                          }
                          onRemove={() =>
                            void handleRemoveMediaImage(img.url, "imageUrl")
                          }
                          removing={removingMediaUrl === img.url}
                          cropTitle={t("items.cropImage.action")}
                          removeTitle={t("items.editTabs.removeImage")}
                        />
                      );
                    })}
                </div>

                {/* Pagination Controls */}
                {totalPosterPages > 1 && (
                  <div className="flex items-center justify-between border-t border-border/40 pt-4 mt-2 select-none">
                    <span className="text-xs text-muted-foreground">
                      {t("common.page", {
                        current: currentPosterPage,
                        total: totalPosterPages,
                      }) || `Page ${currentPosterPage} sur ${totalPosterPages}`}
                    </span>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={currentPosterPage === 1}
                        onClick={() =>
                          setPosterPage((prev) => Math.max(prev - 1, 1))
                        }
                        className="h-8 text-xs rounded-lg cursor-pointer"
                      >
                        {t("common.previous") || "Précédent"}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={currentPosterPage >= totalPosterPages}
                        onClick={() =>
                          setPosterPage((prev) =>
                            Math.min(prev + 1, totalPosterPages),
                          )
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
