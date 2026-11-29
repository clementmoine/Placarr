"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLocale } from "@/lib/client/providers/LocaleProvider";

type Props = {
  disabled?: boolean;
  onConfirm: () => void;
};

/**
 * « Réinitialiser la fiche » : refaire la recherche entièrement, sans rien
 * reprendre de l'ancienne fiche. Demande confirmation — ce que les sources
 * avaient dit est oublié (la saisie de l'utilisateur reste).
 */
export function ResetMetadataButton({ disabled, onConfirm }: Props) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        className="rounded-xl h-10 px-3 text-sm font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
        disabled={disabled}
        onClick={() => setOpen(true)}
        title={t("items.resetMetadata.hint")}
      >
        <RotateCcw className="size-4 mr-1.5" />
        {t("items.resetMetadata.action")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("items.resetMetadata.title")}</DialogTitle>
            <DialogDescription>
              {t("items.resetMetadata.description")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              className="rounded-xl"
              onClick={() => setOpen(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              className="rounded-xl"
              onClick={() => {
                setOpen(false);
                onConfirm();
              }}
            >
              {t("items.resetMetadata.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
