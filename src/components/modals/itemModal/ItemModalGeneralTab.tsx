"use client";

import { SparklesIcon, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
} from "@/components/ui/form";
import { ItemPresenceTimeline } from "@/components/ItemPresenceTimeline";
import { ImagePickerField } from "@/components/modals/ImagePickerField";
import { usesPrintSearch } from "@/lib/printSearchTypes";
import { ScannerButton } from "@/components/ScannerButton";
import {
  ConditionIcon,
  conditionToggleActiveClass,
} from "@/components/ConditionIcon";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  itemConditionsForShelfType,
  shelfShowsItemCondition,
} from "@/core/collect/condition";
import {
  ItemModalLifecycleFields,
  type ItemModalLifecycleFormSlice,
} from "@/components/modals/ItemModalLifecycleFields";
import type { Control, UseFormSetValue } from "react-hook-form";

import { localizeFinishLabel } from "@/lib/text/finishLabel";
import {
  itemsBarcodeLabelKey,
  itemsBarcodePlaceholderKey,
} from "@/core/identify/shelfLabels";

import { filterMetadataForShelfPlatform } from "@/core/collect/media";
import { cn } from "@/lib/shared/utils";
import { collectMetadataTitleSuggestions } from "@/core/collect/titleSuggestions";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { ShelfIcon } from "./itemModalShared";
import type { ItemModalState } from "./itemModalState";

/** Onglet « Général » : étagère, code-barres, nom, description, état, finition, cycle de vie. */
export function ItemModalGeneralTab({ modal }: { modal: ItemModalState }) {
  const {
    activeShelfForMedia,
    activeShelfType,
    activeTab,
    debounce,
    displayedNameSuggestions,
    fetchMetadataPreview,
    fetchNameSuggestions,
    fetchedMetadata,
    finalImages,
    form,
    guessedShelfId,
    handleBarcodeChange,
    handleLogoChange,
    handleNameChange,
    handleRecoverPast,
    hasCoverTab,
    isFetchingMetadata,
    isNameMatchingSuggestion,
    item,
    itemAspectRatio,
    matches,
    offersShinyEdition,
    orderDuplicateWarning,
    selectedMatch,
    setNameSuggestion,
    setSelectedMatch,
    setShowDropdown,
    setSuggestions,
    shelfId,
    shelfOptions,
    shelfType,
    suggestions,
    t,
    variantOptions,
  } = modal;
  return (
    <>
      {activeTab === "general" && (
        <div className="flex flex-col space-y-4">
          <FormField
            control={form.control}
            name="shelfId"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                  {t("items.shelf")}
                </FormLabel>
                <FormControl>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger
                      className={cn(
                        "w-full bg-zinc-50 dark:bg-zinc-950/20 h-10 border-border/80 rounded-xl cursor-pointer text-xs font-semibold shadow-none flex items-center gap-2",
                        field.value === guessedShelfId &&
                          "border-violet-500/50 focus-visible:border-violet-500/80 focus-visible:ring-violet-500/20 text-violet-700 dark:text-violet-400 bg-violet-500/5 dark:bg-violet-500/5",
                      )}
                    >
                      <div className="flex items-center gap-1.5 flex-1 min-w-0">
                        <SelectValue
                          placeholder={
                            t("scanner.selectShelf") ||
                            "Sélectionner une étagère"
                          }
                        />
                      </div>
                    </SelectTrigger>
                    <SelectContent className="bg-popover border border-border dark:border-zinc-800 rounded-xl shadow-lg">
                      {shelfOptions.map((s) => {
                        const isGuessed = s.id === guessedShelfId;
                        return (
                          <SelectItem
                            key={s.id}
                            value={s.id}
                            className="cursor-pointer text-xs"
                          >
                            <div
                              className={cn(
                                "flex items-center gap-2",
                                isGuessed &&
                                  "text-violet-700 dark:text-violet-400 font-semibold",
                              )}
                            >
                              {s.type && (
                                <ShelfIcon
                                  type={s.type}
                                  className={cn(
                                    "text-muted-foreground size-3.5",
                                    isGuessed && "text-violet-500",
                                  )}
                                />
                              )}
                              <span className="flex items-center gap-1.5">
                                {s.name}
                                {isGuessed && (
                                  <SparklesIcon className="size-3 text-violet-500 dark:text-violet-400" />
                                )}
                              </span>
                            </div>
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {/* Nothing on this shelf carries a barcode: the field, and the
                        scanner inside it, would only ever come up empty. */}
          {!usesPrintSearch(shelfType) && (
            <FormField
              control={form.control}
              name="barcode"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                    {t(itemsBarcodeLabelKey(shelfType))}
                  </FormLabel>
                  <FormControl>
                    <div className="flex relative items-center">
                      <Input
                        type="text"
                        className="pr-11 bg-zinc-50/50 dark:bg-zinc-950/20 border-border/80 rounded-xl focus-visible:border-amber-500/80 focus-visible:ring-amber-500/20 focus-visible:ring-[3px] transition-all duration-200 text-xs sm:text-sm h-10"
                        placeholder={t(itemsBarcodePlaceholderKey(shelfType))}
                        {...field}
                        onChange={(e) => {
                          field.onChange(e);
                          debounce(() => handleBarcodeChange(e.target.value));
                        }}
                      />
                      <ScannerButton
                        className="absolute right-1.5 rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-colors"
                        onScan={(barcode) => {
                          form.setValue("barcode", barcode);
                          handleBarcodeChange(barcode);
                        }}
                      />
                    </div>
                  </FormControl>
                  {matches.length > 1 && (
                    <div className="mt-2.5 p-3.5 bg-amber-500/5 border border-amber-500/20 rounded-xl animate-fade-in shadow-xs">
                      <span className="text-xs font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1.5 mb-2">
                        <SparklesIcon className="size-3.5" />
                        {t("items.multipleMatchesTitle")}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {matches.map((m) => (
                          <Button
                            key={m.name}
                            type="button"
                            variant="outline"
                            size="sm"
                            className={cn(
                              "text-xs px-3 py-1.5 h-auto rounded-lg font-semibold transition-all border select-none cursor-pointer",
                              selectedMatch?.name === m.name
                                ? "bg-amber-600 border-amber-600 text-white hover:bg-amber-700 hover:border-amber-700 hover:text-white dark:bg-amber-500 dark:border-amber-500 dark:text-zinc-950 dark:hover:bg-amber-400 dark:hover:border-amber-400 dark:hover:text-zinc-950"
                                : "bg-background border-border hover:bg-accent text-muted-foreground hover:text-foreground",
                            )}
                            onClick={() => {
                              setSelectedMatch(m);
                              setSuggestions(m.suggestions);
                              setNameSuggestion(m.name);
                              form.setValue("name", m.name);

                              // Overwrite cover and background for the new match selection
                              form.setValue("imageUrl", m.coverUrl || null, {
                                shouldDirty: true,
                              });
                              form.setValue("backgroundImageUrl", null, {
                                shouldDirty: true,
                              });

                              fetchMetadataPreview(
                                m.name,
                                form.getValues("barcode") || "",
                                true,
                              );
                            }}
                          >
                            {m.name}
                          </Button>
                        ))}
                      </div>
                    </div>
                  )}
                  <FormMessage />
                </FormItem>
              )}
            />
          )}

          {/* Name */}
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                  {t("common.name")}
                </FormLabel>
                <FormControl>
                  <div className="relative flex flex-col items-stretch w-full">
                    <div className="relative flex items-center">
                      {isNameMatchingSuggestion && (
                        <SparklesIcon className="absolute left-3 size-4 text-violet-500 dark:text-violet-400 z-10" />
                      )}

                      <Input
                        placeholder={t("items.enterName")}
                        className={cn(
                          "bg-zinc-50/50 dark:bg-zinc-950/20 border-border/80 rounded-xl focus-visible:border-amber-500/80 focus-visible:ring-amber-500/20 focus-visible:ring-[3px] transition-all duration-200 w-full text-xs sm:text-sm h-10",
                          {
                            "pl-9 text-violet-700 dark:text-violet-400 font-semibold bg-violet-500/5 border-violet-500/30":
                              isNameMatchingSuggestion,
                          },
                        )}
                        {...field}
                        onChange={(e) => {
                          field.onChange(e);
                          handleNameChange(e.target.value);
                        }}
                        onFocus={() => {
                          setShowDropdown(true);
                          if (suggestions.length > 0) return;

                          const metadata = filterMetadataForShelfPlatform(
                            item?.metadata || fetchedMetadata,
                            activeShelfForMedia,
                          );
                          if (metadata) {
                            const storedName = (
                              item?.storedName ??
                              field.value ??
                              form.getValues("name") ??
                              ""
                            ).trim();
                            const seeded = collectMetadataTitleSuggestions(
                              metadata,
                              {
                                itemName: storedName,
                                barcode:
                                  form.getValues("barcode") ||
                                  item?.barcode ||
                                  null,
                              },
                            );
                            if (seeded.length > 0) {
                              setSuggestions(seeded);
                              setNameSuggestion(seeded[0]);
                              return;
                            }
                          }

                          fetchNameSuggestions(
                            field.value || form.getValues("name") || "",
                          );
                        }}
                        onBlur={() => {
                          field.onBlur();
                          setTimeout(() => setShowDropdown(false), 200);
                        }}
                      />

                      {isFetchingMetadata && (
                        <Loader2 className="absolute right-3.5 size-4 animate-spin text-muted-foreground z-10" />
                      )}
                    </div>

                    {displayedNameSuggestions.length > 0 && (
                      <div className="absolute top-full left-0 right-0 mt-1 bg-popover border border-border/60 rounded-xl shadow-lg max-h-48 overflow-y-auto z-50 py-1 divide-y divide-border/30 animate-in fade-in slide-in-from-top-1 duration-100">
                        {displayedNameSuggestions.map((suggestion) => (
                          <button
                            key={suggestion}
                            type="button"
                            className="w-full text-left px-3 py-2.5 text-xs sm:text-sm hover:bg-accent hover:text-accent-foreground text-foreground transition-colors font-medium cursor-pointer"
                            onClick={() => {
                              form.setValue("name", suggestion);
                              setNameSuggestion(suggestion);
                              setShowDropdown(false);
                              fetchMetadataPreview(
                                suggestion,
                                form.getValues("barcode") || "",
                              );
                            }}
                          >
                            {suggestion}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {/* Description */}
          <FormField
            control={form.control}
            name="description"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                  {t("common.description")}
                </FormLabel>
                <FormControl>
                  <Textarea
                    placeholder={t("items.enterDescription")}
                    className="bg-zinc-50/50 dark:bg-zinc-950/20 border-border/80 rounded-xl focus-visible:border-amber-500/80 focus-visible:ring-amber-500/20 focus-visible:ring-[3px] transition-all duration-200 font-sans min-h-[120px] text-xs sm:text-sm"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <ItemModalLifecycleFields
            control={
              form.control as unknown as Control<ItemModalLifecycleFormSlice>
            }
            setValue={
              form.setValue as unknown as UseFormSetValue<ItemModalLifecycleFormSlice>
            }
            t={t}
            orderDuplicateWarning={orderDuplicateWarning}
            onRecover={handleRecoverPast}
          />
          {item?.id ? (
            <ItemPresenceTimeline
              itemId={item.id}
              shelfId={shelfId}
              maxEvents={3}
              compact
            />
          ) : null}

          {/* Condition — hidden for TCG (finish is the copy axis). */}
          {shelfShowsItemCondition(activeShelfType) && (
            <FormField
              control={form.control}
              name="condition"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                    {t("items.condition")}
                  </FormLabel>
                  <FormControl>
                    <ToggleGroup
                      size="sm"
                      type="single"
                      variant="outline"
                      className="flex w-full flex-wrap gap-2 p-1 bg-zinc-200/50 dark:bg-zinc-900/60 rounded-xl border border-border/40"
                      value={field.value}
                      onValueChange={(value) => {
                        // Radix allows clearing a single toggle — keep one grade selected.
                        if (value) field.onChange(value);
                      }}
                    >
                      {itemConditionsForShelfType(activeShelfType).map(
                        (condition) => {
                          const isActive = field.value === condition;
                          return (
                            <ToggleGroupItem
                              key={condition}
                              value={condition}
                              aria-label={condition}
                              className={cn(
                                "flex flex-auto py-2.5 px-3 gap-1.5 text-xs font-bold rounded-lg transition-all duration-200 border border-transparent hover:bg-zinc-100/50 dark:hover:bg-zinc-800/30 text-muted-foreground cursor-pointer select-none",
                                isActive
                                  ? conditionToggleActiveClass(condition)
                                  : "bg-transparent hover:text-foreground",
                              )}
                            >
                              <ConditionIcon condition={condition} />
                              <span className="shrink-0 font-medium">
                                {t(`items.conditions.${condition}`)}
                              </span>
                            </ToggleGroupItem>
                          );
                        },
                      )}
                    </ToggleGroup>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          )}

          {/* One option is not a choice, so it is not offered. */}
          {variantOptions.length > 1 && (
            <FormField
              control={form.control}
              name="variant"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                    {t("items.variant")}
                  </FormLabel>
                  <FormControl>
                    <ToggleGroup
                      size="sm"
                      type="single"
                      variant="outline"
                      className="flex w-full flex-wrap gap-2 p-1 bg-zinc-200/50 dark:bg-zinc-900/60 rounded-xl border border-border/40"
                      value={field.value ?? ""}
                      onValueChange={(value) =>
                        // Re-clicking the active option clears it, so a
                        // variant set by mistake can be taken back.
                        field.onChange(value ? value : null)
                      }
                    >
                      {variantOptions.map((option) => (
                        <ToggleGroupItem
                          key={option}
                          value={option}
                          className="flex-1 gap-1.5 rounded-lg border-0 text-xs data-[state=on]:bg-white data-[state=on]:text-zinc-950 data-[state=on]:shadow-sm dark:data-[state=on]:bg-zinc-800 dark:data-[state=on]:text-zinc-50"
                        >
                          <span className="shrink-0 font-medium">
                            {localizeFinishLabel(option, t)}
                          </span>
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          )}

          {offersShinyEdition && (
            <FormField
              control={form.control}
              name="shinyEdition"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                    {t("items.finish")}
                  </FormLabel>
                  <FormControl>
                    <ToggleGroup
                      size="sm"
                      type="single"
                      variant="outline"
                      className="flex w-full flex-wrap gap-2 p-1 bg-zinc-200/50 dark:bg-zinc-900/60 rounded-xl border border-border/40"
                      value={field.value ? "shiny" : "standard"}
                      onValueChange={(value) => {
                        if (value) field.onChange(value === "shiny");
                      }}
                    >
                      {(["standard", "shiny"] as const).map((option) => (
                        <ToggleGroupItem
                          key={option}
                          value={option}
                          className="flex-1 gap-1.5 rounded-lg border-0 text-xs data-[state=on]:bg-white data-[state=on]:text-zinc-950 data-[state=on]:shadow-sm dark:data-[state=on]:bg-zinc-800 dark:data-[state=on]:text-zinc-50"
                        >
                          <span className="shrink-0 font-medium">
                            {t(
                              option === "shiny"
                                ? "items.finishShiny"
                                : "items.finishStandard",
                            )}
                          </span>
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  </FormControl>
                  <p className="text-xs text-muted-foreground">
                    {t("items.finishShinyHint")}
                  </p>
                </FormItem>
              )}
            />
          )}

          {/* Only when there is no cover tab to own this. */}
          {!hasCoverTab && (
            <FormField
              control={form.control}
              name="imageUrl"
              render={({ field }) => (
                <ImagePickerField
                  value={field.value}
                  onChange={field.onChange}
                  onFileChange={handleLogoChange}
                  label={t("items.cover")}
                  placeholder="Pas de couverture"
                  chooseImageText={t("items.editTabs.chooseImage")}
                  enterUrlText={t("items.editTabs.enterUrl")}
                  urlPlaceholderText={t("items.editTabs.urlPlaceholder")}
                  suggestedImagesText="Images suggérées"
                  invalidUrlText={t("items.invalidImage")}
                  suggestions={finalImages}
                  aspectRatio={itemAspectRatio}
                  contain={true}
                />
              )}
            />
          )}
        </div>
      )}
    </>
  );
}
