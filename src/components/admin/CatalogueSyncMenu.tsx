"use client";

import { EllipsisVertical, Loader2, RefreshCw, ScrollText } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLocale } from "@/lib/client/providers/LocaleProvider";

export type SyncAllAction = { run: () => void; disabled: boolean };

/**
 * Sync du catalogue affiché, et derrière « ⋯ » ce qui sert moins souvent :
 * état, journal, Sync de tous les catalogues. Pendant une Sync, le bouton
 * ouvre le journal au lieu de rester grisé.
 */
export function CatalogueSyncMenu({
  onSync,
  running = false,
  disabled = false,
  status,
  onLogs,
  syncAll,
}: {
  /** Absent : ce catalogue n'a pas de Sync à lui dans la barre. */
  onSync?: () => void;
  running?: boolean;
  disabled?: boolean;
  status?: string;
  onLogs?: () => void;
  syncAll?: SyncAllAction;
}) {
  const { t } = useLocale();
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      {onSync ? (
        <Button
          type="button"
          variant={running ? "secondary" : "default"}
          disabled={running ? !onLogs : disabled}
          onClick={running ? onLogs : onSync}
        >
          {running ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          {running
            ? t("admin.catalogue.syncRunning")
            : t("admin.catalogue.sync")}
        </Button>
      ) : null}
      {onLogs || syncAll ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={t("admin.catalogue.more")}
            >
              <EllipsisVertical />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-w-72">
            {status ? (
              <>
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                  {status}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
              </>
            ) : null}
            {onLogs ? (
              <DropdownMenuItem onSelect={onLogs}>
                <ScrollText />
                {t("admin.catalogue.logs")}
              </DropdownMenuItem>
            ) : null}
            {syncAll ? (
              <DropdownMenuItem
                disabled={syncAll.disabled}
                onSelect={syncAll.run}
              >
                <RefreshCw />
                {t("admin.catalogue.syncAll")}
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}
