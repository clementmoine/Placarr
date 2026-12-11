"use client";

import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { AwaitedReceiptDialog } from "@/components/modals/AwaitedReceiptDialog";
import { BaseModal } from "@/components/modals/BaseModal";
import { ImageCropModal } from "@/components/modals/ImageCropModal";

import { CROP_ROLE_BY_FIELD } from "./itemModalShared";
import type { ItemModalState } from "./itemModalState";

/** Les dialogues de la modale : suppression, zoom, recadrage, objet attendu, échange. */
export function ItemModalDialogs({ modal }: { modal: ItemModalState }) {
  const {
    awaitedPrompt,
    confirmAddAsNewAwaited,
    confirmReceiveAwaited,
    cropTarget,
    finishTradeRecover,
    form,
    handleDelete,
    isDeleting,
    isReceivingAwaited,
    setAwaitedPrompt,
    setCropTarget,
    setCropVersion,
    setShowDeleteConfirm,
    setTradeRecoverOpen,
    setZoomImageUrl,
    showDeleteConfirm,
    t,
    tradeRecoverBusy,
    tradeRecoverOpen,
    zoomImageUrl,
  } = modal;
  return (
    <>
      {/* Delete dialog */}
      <BaseModal
        isOpen={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        title={t("items.confirmDeletion")}
        description={t("items.deleteConfirmMessage")}
        size="sm"
        onCancel={() => setShowDeleteConfirm(false)}
        onDelete={handleDelete}
        deleteLabel={t("common.delete")}
        isDeleting={isDeleting}
        cancelLabel={t("common.cancel")}
      >
        <div className="hidden" />
      </BaseModal>

      {/* Lightbox Zoom Dialog */}
      <Dialog
        open={!!zoomImageUrl}
        onOpenChange={(open) => {
          if (!open) setZoomImageUrl(null);
        }}
      >
        <DialogContent className="max-w-4xl p-0 overflow-hidden bg-black/90 border-none flex flex-col items-center justify-center backdrop-blur-xl">
          <DialogTitle className="sr-only">Zoom Image</DialogTitle>
          <div className="relative w-full h-full max-h-[85vh] flex items-center justify-center p-4">
            {zoomImageUrl && (
              // Zoom plein écran d'une URL arbitraire (distante ou blob),
              // affichée telle quelle sans optimisation.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={zoomImageUrl}
                alt="Zoom"
                className="max-w-full max-h-[80vh] object-contain rounded-lg shadow-2xl transition-transform duration-300 animate-zoom-in"
              />
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Reframing a gallery image also picks it: you cropped it to use it —
          for the field it was cropped from, not always the cover. */}
      <ImageCropModal
        imageUrl={cropTarget?.url ?? null}
        isOpen={!!cropTarget}
        role={CROP_ROLE_BY_FIELD[cropTarget?.field ?? "imageUrl"]}
        onClose={() => setCropTarget(null)}
        onCropped={(url) => {
          form.setValue(cropTarget?.field ?? "imageUrl", url, {
            shouldDirty: true,
          });
          setCropVersion(Date.now());
        }}
      />

      <AwaitedReceiptDialog
        isOpen={awaitedPrompt != null}
        pairs={
          awaitedPrompt
            ? [
                {
                  queryIndex: 0,
                  query: {
                    printKey: awaitedPrompt.match.printKey || "",
                    title: awaitedPrompt.match.name,
                  },
                  match: awaitedPrompt.match,
                },
              ]
            : []
        }
        isReceiving={isReceivingAwaited}
        onClose={() => setAwaitedPrompt(null)}
        onReceive={confirmReceiveAwaited}
        onAddAsNew={confirmAddAsNewAwaited}
      />

      <BaseModal
        isOpen={tradeRecoverOpen}
        onClose={() => {
          if (!tradeRecoverBusy) setTradeRecoverOpen(false);
        }}
        size="sm"
        title={t("items.trade.recoverTitle")}
        description={t("items.trade.recoverHint")}
        cancelLabel={t("common.cancel")}
        onCancel={() => {
          if (!tradeRecoverBusy) setTradeRecoverOpen(false);
        }}
        footer={
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 w-full">
            <Button
              type="button"
              variant="ghost"
              disabled={tradeRecoverBusy}
              onClick={() => setTradeRecoverOpen(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={tradeRecoverBusy}
              onClick={() => void finishTradeRecover(true)}
            >
              {t("items.trade.recoverBreak")}
            </Button>
            <Button
              type="button"
              disabled={tradeRecoverBusy}
              onClick={() => void finishTradeRecover(false)}
            >
              {tradeRecoverBusy ? (
                <Loader2 className="size-4 animate-spin mr-1.5" />
              ) : null}
              {t("items.trade.recoverKeep")}
            </Button>
          </div>
        }
      >
        <div className="hidden" />
      </BaseModal>
    </>
  );
}
