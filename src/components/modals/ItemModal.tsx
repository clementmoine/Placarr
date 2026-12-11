"use client";

import type { ItemModalBase, ItemModalProps } from "./itemModal/itemModalTypes";
import type { ItemModalState } from "./itemModal/itemModalState";
import { ItemModalDialogs } from "./itemModal/ItemModalDialogs";
import { ItemModalBackgroundTab } from "./itemModal/ItemModalBackgroundTab";
import { ItemModalPosterTab } from "./itemModal/ItemModalPosterTab";
import { ItemModalGeneralTab } from "./itemModal/ItemModalGeneralTab";
import { ItemModalTabNav } from "./itemModal/ItemModalTabNav";

import { useItemModalSetup } from "./itemModal/useItemModalSetup";
import { useItemModalSession } from "./itemModal/useItemModalSession";
import { useItemModalFaces } from "./itemModal/useItemModalFaces";
import { useItemModalCovers } from "./itemModal/useItemModalCovers";
import { useItemModalSubmit } from "./itemModal/useItemModalSubmit";
import { useItemModalLifecycle } from "./itemModal/useItemModalLifecycle";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { DialogFooter } from "@/components/ui/dialog";
import { BaseModal } from "@/components/modals/BaseModal";

import { BoxFacePickerTab } from "@/components/modals/BoxFacePickerTab";

import { SIDE_IMAGE_FIELDS } from "./itemModal/itemModalShared";

/**
 * Modale de création / modification d'un objet.
 *
 * La logique vit dans `itemModal/`, en six hooks appelés dans l'ordre :
 * chacun lit les props et ce que les précédents ont rendu, et rend ce qu'il
 * définit (`ItemModalState` est le tout). Les onglets et les dialogues
 * reçoivent cet état entier et n'en lisent que leur part.
 */
export function ItemModal({
  isOpen,
  onClose,
  onSubmit,
  itemId,
  shelfId,
  shelfType,
  defaultTab,
  prefilledValues,
  receivableItems = [],
  identityPeerItems = [],
  entryKind,
  cartridgeFaceFingerprint,
}: ItemModalProps) {
  const props: ItemModalBase = {
    isOpen,
    onClose,
    onSubmit,
    itemId,
    shelfId,
    shelfType,
    defaultTab,
    prefilledValues,
    receivableItems,
    identityPeerItems,
    entryKind,
    cartridgeFaceFingerprint,
  };
  const c1 = { ...props, ...useItemModalSetup(props) };
  const c2 = { ...c1, ...useItemModalSession(c1) };
  const c3 = { ...c2, ...useItemModalFaces(c2) };
  const c4 = { ...c3, ...useItemModalCovers(c3) };
  const c5 = { ...c4, ...useItemModalSubmit(c4) };
  const modal: ItemModalState = { ...c5, ...useItemModalLifecycle(c5) };
  const {
    activeTab,
    automaticCartridgeTopUrl,
    boxFaceAutoUrls,
    boxFaceCandidates,
    displayUrlFor,
    form,
    handleClose,
    handleRemoveMediaImage,
    handleSubmit,
    isDeleting,
    isSubmitting,
    item,
    removingMediaUrl,
    setCropTarget,
    setShowDeleteConfirm,
    setZoomImageUrl,
    sideImageValues,
    t,
  } = modal;
  return (
    <>
      <BaseModal
        isOpen={isOpen}
        onClose={handleClose}
        title={
          <span className="block text-left">
            {item
              ? `${t("items.editItem")} : ${item.name}`
              : entryKind === "free"
                ? t("items.addMenu.freeEntryTitle")
                : t("items.addNewItem")}
          </span>
        }
        description={
          <span className="block text-left">
            {item
              ? t("items.editItemDetails")
              : entryKind === "free"
                ? t("items.addMenu.freeEntryDescription")
                : t("items.createNewItem")}
          </span>
        }
        size="xl"
        customChildren={true}
        footer={null}
      >
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(handleSubmit)}
            className="flex flex-col flex-1 overflow-hidden"
          >
            <div className="flex flex-1 overflow-hidden flex-col min-h-0">
              <ItemModalTabNav modal={modal} />

              {/* Tab content */}
              <div className="flex-1 overflow-y-auto p-4 md:p-6 min-h-0">
                <ItemModalGeneralTab modal={modal} />

                <ItemModalPosterTab modal={modal} />

                <ItemModalBackgroundTab modal={modal} />

                {(activeTab === "back" ||
                  activeTab === "spine" ||
                  activeTab === "top" ||
                  activeTab === "end") && (
                  <BoxFacePickerTab
                    key={activeTab}
                    face={activeTab}
                    value={sideImageValues[activeTab]}
                    onChange={(next) =>
                      form.setValue(SIDE_IMAGE_FIELDS[activeTab], next, {
                        shouldDirty: true,
                      })
                    }
                    candidates={boxFaceCandidates[activeTab]}
                    allCandidates={boxFaceCandidates.all}
                    autoUrl={
                      activeTab === "end"
                        ? automaticCartridgeTopUrl
                        : activeTab === "top"
                          ? null
                          : boxFaceAutoUrls[activeTab]
                    }
                    displayUrlFor={displayUrlFor}
                    onZoom={setZoomImageUrl}
                    onCrop={(url) =>
                      setCropTarget({
                        url,
                        field: SIDE_IMAGE_FIELDS[activeTab],
                      })
                    }
                    onRemove={(url) =>
                      void handleRemoveMediaImage(
                        url,
                        SIDE_IMAGE_FIELDS[activeTab],
                      )
                    }
                    removingUrl={removingMediaUrl}
                  />
                )}
              </div>
            </div>

            <DialogFooter className="p-4 md:p-5 border-t border-border/60 dark:border-zinc-900/60 bg-zinc-50/30 dark:bg-zinc-950/30 shrink-0 flex flex-row items-center justify-end gap-2 w-full">
              {item?.id && (
                <Button
                  type="button"
                  variant="destructive"
                  className="mr-auto rounded-xl h-10 px-5 text-xs font-semibold cursor-pointer active:scale-[0.98] transition-all"
                  onClick={() => setShowDeleteConfirm(true)}
                  disabled={isDeleting}
                >
                  {t("common.delete")}
                </Button>
              )}

              <Button
                type="button"
                onClick={handleClose}
                variant="outline"
                className="rounded-xl h-10 px-5 text-xs font-semibold border-border hover:bg-accent cursor-pointer active:scale-[0.98] transition-all"
                disabled={isSubmitting || isDeleting}
              >
                {t("common.cancel")}
              </Button>

              <Button
                variant="default"
                type="submit"
                className="rounded-xl h-10 px-5 text-xs font-semibold bg-primary hover:bg-primary/95 shadow-sm active:scale-[0.98] transition-all cursor-pointer"
                disabled={isSubmitting || isDeleting}
              >
                {isSubmitting && (
                  <Loader2 className="size-4 animate-spin mr-1.5" />
                )}
                {item ? t("common.save") : t("items.addItem")}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </BaseModal>

      <ItemModalDialogs modal={modal} />
    </>
  );
}
