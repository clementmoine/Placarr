"use client";

import { fetchBarcodeProgressive } from "@/lib/client/scan/barcodeStream";
import { z } from "zod";
import { toast } from "sonner";
import { useForm, useWatch } from "react-hook-form";
import {
  SparklesIcon,
  Loader2,
  Upload,
  Link as LinkIcon,
  Settings,
  Image as ImageIcon,
  BookOpen,
  PanelLeft,
  PanelTop,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import axios from "axios";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
} from "@/components/ui/form";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { ItemPresenceTimeline } from "@/components/ItemPresenceTimeline";
import { AwaitedReceiptDialog } from "@/components/modals/AwaitedReceiptDialog";
import { BaseModal } from "@/components/modals/BaseModal";
import { ImagePickerField } from "@/components/modals/ImagePickerField";
import { ImageCropModal } from "@/components/modals/ImageCropModal";
import {
  findOwnedIdentityPeers,
  resolveReceivableForCreate,
  type ReceivableShelfItem,
} from "@/core/collect/receivableMatches";
import { usesPrintSearch } from "@/lib/printSearchTypes";
import { usePrintVariant } from "@/lib/client/hooks/usePrintVariant";
import { normalizeVariantOptions } from "@/core/enrich/variants";
import { isServedLocalPath } from "@/lib/media/servedLocalPaths";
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
import { ITEM_PRESENCES, parsePriceCents } from "@/core/collect/itemAbsence";
import { GRADE_STATUSES } from "@/core/collect/itemGrade";
import {
  ItemModalLifecycleFields,
  type ItemModalLifecycleFormSlice,
} from "@/components/modals/ItemModalLifecycleFields";
import type { Control, UseFormSetValue } from "react-hook-form";

import { isUrl } from "@/lib/shared/isUrl";
import { useDebounce } from "@/lib/client/hooks/useDebounce";
import { useItemModalMetadataMutations } from "@/lib/client/hooks/useItemModalMetadataMutations";
import {
  buildItemModalSessionInit,
  itemModalSessionKey,
} from "@/lib/client/itemModalSession";
import {
  deleteItem,
  getItem,
  getItemTrades,
  removeItemMediaImage,
  saveItem,
  unlinkItemTrade,
} from "@/lib/api/items";
import { getShelf, getShelves } from "@/lib/api/shelves";
import { sanitizePublicCitationUrl } from "@/core/enrich/citations/publicCitationUrl";
import { detectShelfGamePlatformKey } from "@/core/enrich/platform";
import { localizeFinishLabel } from "@/lib/text/finishLabel";
import { getAspectRatio } from "@/lib/text/cardFormat";
import {
  itemsBarcodeLabelKey,
  itemsBarcodePlaceholderKey,
} from "@/core/identify/shelfLabels";
import {
  guessShelfFromBarcodeLookup,
  barcodeLookupTitle,
  barcodeShelfSearchNames,
} from "@/core/identify/query";
import { isAbortError } from "@/lib/http/abort";
import { shelfPath } from "@/lib/routing/slugs";

import {
  type AttachmentType,
  type Prisma,
  type Item,
  type Shelf,
  Condition,
} from "@/generated/prisma/browser";
import {
  mergeCoverAttachmentsForPicker,
  getCoverImage,
  preferLocalDisplayCoverUrl,
  filterMetadataForShelfPlatform,
  backgroundPickerAttachmentsForItem,
} from "@/core/collect/media";
import { metadataForPrintKeyImagePicker } from "@/core/collect/printKeyGallery";
import {
  findAttachmentForUrl,
  isEditDerivativeUrl,
  stripEditSuffixFromUrl,
  urlsReferToSameLocalizedImage,
} from "@/core/enrich/media/coverUrl";
import { localizeImageFieldForSubmit } from "@/core/enrich/media/localizeImageForSubmit";
import {
  getAttachmentGalleryLabels,
  kindFitsImageRole,
  resolveAttachmentDisplayKind,
  type AttachmentDisplayLocale,
  type ImageRole,
} from "@/core/enrich/media/attachmentDisplayLabels";
import {
  BoxFacePickerTab,
  type BoxFaceCandidate,
} from "@/components/modals/BoxFacePickerTab";
import {
  MediaPickerTile,
  ShowAllImagesToggle,
} from "@/components/modals/MediaPickerTile";
import { getHeroImageLight } from "@/core/collect/mediaDisplay";
import {
  resolveBoxFaces,
  resolveCartridgeEnd,
  resolveDisplayedShellFace,
  type CartridgeFaceFingerprint,
} from "@/core/enrich/media/resolveBoxFaces";
import { cn } from "@/lib/shared/utils";
import {
  editableFaceTabs,
  editingSupport,
} from "@/core/render/objectPresentation/editableFaces";
import { supportHasModel } from "@/core/render/objectPresentation/supports";
import { FACE_IMAGE_FIELDS } from "@/core/collect/itemFaces";
import { cartridgeModelSpec } from "@/core/render/cartridgeModels";
import { regionOrderForUiLocale } from "@/core/locale/preference";
import type { ItemWithMetadata } from "@/types/items";
import type { ShelfWithItemCount } from "@/types/shelves";
import { collectMetadataTitleSuggestions } from "@/core/collect/titleSuggestions";
import { rankSuggestions } from "@/lib/text/rankSuggestions";
import type {
  MetadataResult,
  MetadataAttachment,
} from "@/types/metadataProvider";
import { useRefetchItemWhenMetadataIdle } from "@/core/collect/useRefetchItemWhenMetadataIdle";
import {
  invalidateItemQueries,
  syncItemQueries,
} from "@/core/collect/queryCache";
import { filterAttachmentsRemovingUrl } from "@/core/collect/removeItemMediaImage.shared";
import { ShelfTypeIcon } from "@/components/ShelfTypeIcon";
import { coverFieldsForSubmit } from "@/components/modals/coverSubmit";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

function ShelfIcon({ type, className }: { type: string; className?: string }) {
  return (
    <ShelfTypeIcon type={type} className={cn("size-4 shrink-0", className)} />
  );
}

/** Images de galerie (pas de masque foil ni d'audio) proposables en dos / tranche. */
const BOX_FACE_GALLERY_TYPES = new Set([
  "cover",
  "image",
  "artwork",
  "background",
  "screenshot",
]);

/** Champs d'image des faces de l'édition (Dos, Tranche, Tranche haute, Dessus). */
const SIDE_IMAGE_FIELDS = FACE_IMAGE_FIELDS;
type SideImageTab = keyof typeof SIDE_IMAGE_FIELDS;
type MediaImageField =
  "imageUrl" | "backgroundImageUrl" | (typeof SIDE_IMAGE_FIELDS)[SideImageTab];

/** Rôle du dérivé de recadrage (`/api/images/crop`), un par champ. */
const CROP_ROLE_BY_FIELD: Record<MediaImageField, string> = {
  imageUrl: "cover",
  backgroundImageUrl: "background",
  backImageUrl: "back",
  spineImageUrl: "spine",
  topImageUrl: "top",
  endImageUrl: "carttop",
};

function attachmentTraitsOf(attachment: unknown) {
  const traits = attachment as
    | {
        isFullWrapCoverSource?: boolean;
        isGameMediaGallerySource?: boolean;
        isMusicGallerySource?: boolean;
        providerImageScoreAdjustment?: number;
        platformKey?: string | null;
        coverProvenance?: string | null;
        providerLabel?: string | null;
        gridStyleCoverLabelsSource?: boolean;
        flatCoverScansSource?: boolean;
      }
    | null
    | undefined;
  return {
    isFullWrapCoverSource: traits?.isFullWrapCoverSource,
    isGameMediaGallerySource: traits?.isGameMediaGallerySource,
    isMusicGallerySource: traits?.isMusicGallerySource,
    providerImageScoreAdjustment: traits?.providerImageScoreAdjustment,
    platformKey: traits?.platformKey,
    coverProvenance: traits?.coverProvenance,
    providerLabel: traits?.providerLabel,
    gridStyleCoverLabelsSource: traits?.gridStyleCoverLabelsSource,
    flatCoverScansSource: traits?.flatCoverScansSource,
  };
}

interface GameMatch {
  name: string;
  suggestions: string[];
  coverUrl?: string | null;
}

/** Réponse de `/api/barcode` lue par la fiche (résultat final). */
type BarcodeApiPayload = {
  displayName?: string;
  cleanName?: string;
  matches?: GameMatch[];
  suggestions?: string[];
  rawNames?: string[];
  platformKey?: string;
  shelfType?: string;
  mediaFormat?: string | null;
  [key: string]: unknown;
};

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
}: {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (
    item: Prisma.ItemUpdateInput | Prisma.ItemCreateInput,
  ) => Promise<void>;
  itemId?: Item["id"];
  shelfId: Shelf["id"];
  shelfType?: Shelf["type"];
  defaultTab?: "general" | "poster" | "background" | "info";
  /** Absent copies — « tu l’attendais ? » before creating a duplicate. */
  receivableItems?: readonly ReceivableShelfItem[];
  /** Shelf copies used for ordered anti-doublon (owned twin warning). */
  identityPeerItems?: readonly ReceivableShelfItem[];
  /** Create path from the shelf add menu — shapes title/copy. */
  entryKind?: "free";
  cartridgeFaceFingerprint?: CartridgeFaceFingerprint | null;
  prefilledValues?: {
    name?: string;
    barcode?: string;
    imageUrl?: string | null;
    shelfId?: string;
    printKey?: string | null;
    /** Sealed catalogue skuKey (`packId::slug`) from scan / sealed picker. */
    skuKey?: string | null;
    language?: string | null;
    setCode?: string | null;
    variant?: string | null;
    /** When true, prefer / lock the prefilled shelfId as a sure guess. */
    shelfSure?: boolean;
    metadataPreview?: MetadataResult | null;
  };
}) {
  const { t, locale } = useLocale();

  const itemSchema = z.object({
    shelfId: z.string().trim().min(1, t("items.shelfIdRequired")),

    name: z
      .string()
      .trim()
      .min(1, t("items.nameRequired"))
      .refine((value) => value.trim().length > 0, t("items.nameNotEmpty")),

    barcode: z.string().trim().optional(),

    /** Free text: the vocabulary belongs to the provider, not to a local enum. */
    variant: z.string().nullable().optional(),

    description: z.string().trim().optional(),

    condition: z.nativeEnum(Condition),

    presence: z.enum(ITEM_PRESENCES),
    absenceReason: z.string().trim().optional(),
    absenceSince: z.string().trim().optional(),
    absenceRecipient: z.string().trim().optional(),
    absenceSource: z.string().trim().optional(),
    absenceCarrier: z.string().trim().optional(),
    absenceTracking: z.string().trim().optional(),
    absenceOrderRef: z.string().trim().optional(),
    absenceOrderUrl: z.string().trim().optional(),
    absenceNote: z.string().trim().optional(),
    absencePrice: z.string().trim().optional(),
    absenceExpectedAt: z.string().trim().optional(),
    purchasePrice: z.string().trim().optional(),
    purchasedAt: z.string().trim().optional(),
    gradeStatus: z.enum(GRADE_STATUSES),
    gradeHouse: z.string().trim().optional(),
    gradeLabel: z.string().trim().optional(),
    gradeCertNo: z.string().trim().optional(),
    gradedAt: z.string().trim().optional(),

    imageUrl: z
      .any()
      .refine(
        (url) =>
          url == null ||
          url instanceof File ||
          // Every path this app serves, not just `/uploads/`: a card from a
          // local pack lives under `/assets/`, and rejecting it failed the
          // whole form from a hidden tab — Enregistrer looked inert.
          (typeof url === "string" && isServedLocalPath(url)) ||
          isUrl(url) ||
          /^data:image\/[a-zA-Z+]+;base64,[^\s]+$/.test(url),
        t("items.invalidImage"),
      )
      .optional(),

    /** Affiche policy — `auto` tracks ranking; `pinned` keeps an explicit pick. */
    coverMode: z.enum(["auto", "pinned"]).nullable().optional(),

    backgroundImageUrl: z
      .any()
      .refine(
        (url) =>
          url == null ||
          url instanceof File ||
          // Every path this app serves, not just `/uploads/`: a card from a
          // local pack lives under `/assets/`, and rejecting it failed the
          // whole form from a hidden tab — Enregistrer looked inert.
          (typeof url === "string" && isServedLocalPath(url)) ||
          isUrl(url) ||
          /^data:image\/[a-zA-Z+]+;base64,[^\s]+$/.test(url),
        t("items.invalidImage"),
      )
      .optional(),
    /** Dos / tranche du boîtier 3D — null = automatique. */
    backImageUrl: z
      .any()
      .refine(
        (url) =>
          url == null ||
          url instanceof File ||
          // Every path this app serves, not just `/uploads/`: a card from a
          // local pack lives under `/assets/`, and rejecting it failed the
          // whole form from a hidden tab — Enregistrer looked inert.
          (typeof url === "string" && isServedLocalPath(url)) ||
          isUrl(url) ||
          /^data:image\/[a-zA-Z+]+;base64,[^\s]+$/.test(url),
        t("items.invalidImage"),
      )
      .optional(),
    spineImageUrl: z
      .any()
      .refine(
        (url) =>
          url == null ||
          url instanceof File ||
          // Every path this app serves, not just `/uploads/`: a card from a
          // local pack lives under `/assets/`, and rejecting it failed the
          // whole form from a hidden tab — Enregistrer looked inert.
          (typeof url === "string" && isServedLocalPath(url)) ||
          isUrl(url) ||
          /^data:image\/[a-zA-Z+]+;base64,[^\s]+$/.test(url),
        t("items.invalidImage"),
      )
      .optional(),
    topImageUrl: z
      .any()
      .refine(
        (url) =>
          url == null ||
          url instanceof File ||
          (typeof url === "string" && isServedLocalPath(url)) ||
          isUrl(url) ||
          /^data:image\/[a-zA-Z+]+;base64,[^\s]+$/.test(url),
        t("items.invalidImage"),
      )
      .optional(),
    endImageUrl: z
      .any()
      .refine(
        (url) =>
          url == null ||
          url instanceof File ||
          (typeof url === "string" && isServedLocalPath(url)) ||
          isUrl(url) ||
          /^data:image\/[a-zA-Z+]+;base64,[^\s]+$/.test(url),
        t("items.invalidImage"),
      )
      .optional(),
    /** Édition brillante : brillant maison sur la face avant (`Item.faces`). */
    shinyEdition: z.boolean().optional(),
  });

  type FormValues = z.infer<typeof itemSchema>;

  const defaultValues: FormValues = useMemo(
    () => ({
      shelfId: prefilledValues?.shelfId || shelfId || "",
      name: prefilledValues?.name || "",
      imageUrl: prefilledValues?.imageUrl || null,
      coverMode: null,
      backgroundImageUrl: null,
      backImageUrl: null,
      spineImageUrl: null,
      topImageUrl: null,
      endImageUrl: null,
      shinyEdition: false,
      description: "",
      barcode: prefilledValues?.barcode || "",
      variant: null,
      condition: "used",
      presence: "owned",
      absenceReason: "",
      absenceSince: "",
      absenceRecipient: "",
      absenceSource: "",
      absenceCarrier: "",
      absenceTracking: "",
      absenceOrderRef: "",
      absenceOrderUrl: "",
      absenceNote: "",
      absencePrice: "",
      absenceExpectedAt: "",
      purchasePrice: "",
      purchasedAt: "",
      gradeStatus: "raw",
      gradeHouse: "",
      gradeLabel: "",
      gradeCertNo: "",
      gradedAt: "",
    }),
    [shelfId, prefilledValues],
  );

  const form = useForm({
    resolver: zodResolver(itemSchema),
    defaultValues,
  });

  const debounce = useDebounce(1000);

  const queryClient = useQueryClient();

  const { data: item } = useQuery<ItemWithMetadata>({
    queryKey: ["shelf", shelfId, "items", itemId],
    queryFn: () => getItem(itemId!, shelfId),
    enabled: Boolean(isOpen && itemId && shelfId),
    refetchOnMount: "always",
    initialData: () =>
      queryClient.getQueryData<ItemWithMetadata>([
        "shelf",
        shelfId,
        "items",
        itemId,
      ]),
  });

  useRefetchItemWhenMetadataIdle(queryClient, item, shelfId);

  const { data: shelf } = useQuery<Shelf>({
    queryKey: ["shelf", shelfId],
    queryFn: () => getShelf(shelfId),
    enabled: Boolean(isOpen && shelfId),
    initialData: () => queryClient.getQueryData<Shelf>(["shelf", shelfId]),
  });

  // Lite list for the picker — skip bestItem; reuse grid cache while it loads.
  const { data: shelves } = useQuery<ShelfWithItemCount[]>({
    queryKey: ["shelves", "picker"],
    queryFn: () => getShelves(null, { lite: true }),
    enabled: isOpen,
    placeholderData: () =>
      queryClient.getQueryData<ShelfWithItemCount[]>(["shelves", "picker"]) ??
      queryClient.getQueryData<ShelfWithItemCount[]>(["shelves"]),
  });

  const hasPrefilledScanImage =
    !itemId &&
    typeof prefilledValues?.imageUrl === "string" &&
    prefilledValues.imageUrl.trim().length > 0;
  const prefilledScanImageUrl = hasPrefilledScanImage
    ? prefilledValues?.imageUrl?.trim() || null
    : null;

  // useWatch (abonnement par champ) au lieu de form.watch : API compatible
  // avec le compilateur React et re-rendus limités au champ concerné.
  const currentShelfId = useWatch({ control: form.control, name: "shelfId" });
  const watchedPresence = useWatch({
    control: form.control,
    name: "presence",
  });
  const watchedAbsenceReason = useWatch({
    control: form.control,
    name: "absenceReason",
  });
  const watchedVariant = useWatch({ control: form.control, name: "variant" });

  const orderDuplicateWarning = useMemo(() => {
    if (watchedPresence !== "away") return null;
    if (watchedAbsenceReason !== "ordered") return null;
    const printKey =
      item?.printKey?.trim() || prefilledValues?.printKey?.trim() || "";
    if (!printKey) return null;
    const peers = findOwnedIdentityPeers(identityPeerItems, {
      printKey,
      variant: watchedVariant ?? item?.variant ?? prefilledValues?.variant,
      language: item?.language ?? prefilledValues?.language,
      setCode: item?.setCode ?? prefilledValues?.setCode,
      excludeId: item?.id ?? itemId ?? null,
    });
    if (peers.length === 0) return null;
    return t("items.absence.orderDuplicateWarning", {
      name: peers[0]!.name,
      count: peers.length,
    });
  }, [
    watchedPresence,
    watchedAbsenceReason,
    watchedVariant,
    identityPeerItems,
    item,
    itemId,
    prefilledValues,
    t,
  ]);

  const clearAbsenceToOwned = useCallback(() => {
    form.setValue("presence", "owned", { shouldDirty: true });
    form.setValue("absenceReason", "", { shouldDirty: true });
    form.setValue("absenceRecipient", "", { shouldDirty: true });
    form.setValue("absenceSource", "", { shouldDirty: true });
    form.setValue("absenceCarrier", "", { shouldDirty: true });
    form.setValue("absenceTracking", "", { shouldDirty: true });
    form.setValue("absenceOrderRef", "", { shouldDirty: true });
    form.setValue("absenceOrderUrl", "", { shouldDirty: true });
    form.setValue("absenceNote", "", { shouldDirty: true });
    form.setValue("absencePrice", "", { shouldDirty: true });
    form.setValue("absenceExpectedAt", "", { shouldDirty: true });
    form.setValue("absenceSince", "", { shouldDirty: true });
  }, [form]);

  const [tradeRecoverOpen, setTradeRecoverOpen] = useState(false);
  const [tradeRecoverBusy, setTradeRecoverBusy] = useState(false);

  const handleRecoverPast = useCallback(() => {
    if (watchedAbsenceReason === "exchanged" && item?.id && !tradeRecoverOpen) {
      setTradeRecoverOpen(true);
      return;
    }
    clearAbsenceToOwned();
  }, [watchedAbsenceReason, item?.id, tradeRecoverOpen, clearAbsenceToOwned]);

  const tradeItemId = item?.id;
  const finishTradeRecover = useCallback(
    async (breakLinks: boolean) => {
      if (!tradeItemId) {
        clearAbsenceToOwned();
        setTradeRecoverOpen(false);
        return;
      }
      setTradeRecoverBusy(true);
      try {
        if (breakLinks) {
          const { links } = await getItemTrades(tradeItemId, shelfId);
          for (const link of links) {
            await unlinkItemTrade(tradeItemId, { linkId: link.id }, shelfId);
          }
        }
        clearAbsenceToOwned();
        setTradeRecoverOpen(false);
      } catch {
        toast.error(t("items.trade.unlinkFailed"));
      } finally {
        setTradeRecoverBusy(false);
      }
    },
    [tradeItemId, shelfId, clearAbsenceToOwned, t],
  );

  // Radix SelectValue stays blank until a matching SelectItem exists — seed the
  // current shelf so the trigger never flashes empty while the list loads.
  // When the scan knows a shelf type, keep the picker on compatible shelves.
  const shelfOptions = useMemo(() => {
    type Opt = { id: string; name: string; type?: Shelf["type"] | null };
    const byId = new Map<string, Opt>();
    const typeFilter = shelfType ?? null;
    for (const entry of shelves ?? []) {
      if (typeFilter && entry.type && entry.type !== typeFilter) continue;
      byId.set(entry.id, {
        id: entry.id,
        name: entry.name,
        type: entry.type,
      });
    }
    const cachedCurrent =
      queryClient.getQueryData<Shelf>(["shelf", shelfId]) ??
      queryClient
        .getQueryData<ShelfWithItemCount[]>(["shelves"])
        ?.find((entry) => entry.id === shelfId);
    const seed = (
      id: string | null | undefined,
      name?: string | null,
      type?: Shelf["type"] | null,
    ) => {
      if (!id || byId.has(id)) return;
      byId.set(id, {
        id,
        name: name?.trim() || id,
        type: type ?? null,
      });
    };
    seed(
      shelfId,
      shelf?.name ?? cachedCurrent?.name,
      shelf?.type ?? cachedCurrent?.type ?? shelfType,
    );
    seed(
      currentShelfId,
      shelf?.name ?? cachedCurrent?.name,
      shelf?.type ?? cachedCurrent?.type ?? shelfType,
    );
    seed(item?.shelfId, item?.shelf?.name, item?.shelf?.type);
    // Always keep the currently selected / prefilled shelf visible even if
    // type filter would hide it (user can still change type via that shelf).
    seed(prefilledValues?.shelfId, null, typeFilter);
    return Array.from(byId.values()).sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );
  }, [
    shelves,
    shelfId,
    shelf?.name,
    shelf?.type,
    shelfType,
    prefilledValues?.shelfId,
    currentShelfId,
    item?.shelfId,
    item?.shelf?.name,
    item?.shelf?.type,
    queryClient,
  ]);

  const selectedShelf = shelves?.find((s) => s.id === currentShelfId);
  const activeShelfType = selectedShelf?.type || shelfType;
  const activeShelf = selectedShelf || shelf;

  const activeShelfForMedia = useMemo(
    () => ({
      type: activeShelfType,
      name:
        activeShelf?.name ??
        shelves?.find((entry) => entry.id === currentShelfId)?.name ??
        shelves?.find((entry) => entry.id === shelfId)?.name ??
        item?.shelf?.name ??
        shelf?.name ??
        currentShelfId ??
        shelfId,
      // Cover Affiche ranking targets this frame (square LD/vinyl vs DVD portrait).
      cardFormat:
        activeShelf?.cardFormat ??
        item?.shelf?.cardFormat ??
        shelf?.cardFormat ??
        null,
    }),
    [
      activeShelf?.cardFormat,
      activeShelf?.name,
      activeShelfType,
      currentShelfId,
      item?.shelf?.cardFormat,
      item?.shelf?.name,
      shelf?.cardFormat,
      shelf?.name,
      shelfId,
      shelves,
    ],
  );

  const itemAspectRatio = useMemo(() => {
    return getAspectRatio(
      activeShelf?.cardFormat,
      activeShelf?.type || shelfType,
    );
  }, [activeShelf, shelfType]);

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isReceivingAwaited, setIsReceivingAwaited] = useState(false);
  const [awaitedPrompt, setAwaitedPrompt] = useState<{
    match: ReceivableShelfItem;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    payload: any;
  } | null>(null);
  const [nameSuggestion, setNameSuggestion] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [guessedShelfId, setGuessedShelfId] = useState<string | null>(
    prefilledValues?.shelfSure ? prefilledValues.shelfId || null : null,
  );

  // Sure shelf from scan hydrate / barcode guess — apply once when empty.
  useEffect(() => {
    if (!isOpen || item) return;
    const sureId =
      (prefilledValues?.shelfSure && prefilledValues.shelfId) ||
      guessedShelfId ||
      null;
    if (!sureId) return;
    const current = form.getValues("shelfId");
    if (current && current === sureId) return;
    if (
      current &&
      current !== (prefilledValues?.shelfId || "") &&
      current !== shelfId
    ) {
      return;
    }
    form.setValue("shelfId", sureId, { shouldDirty: false });
  }, [
    form,
    guessedShelfId,
    isOpen,
    item,
    prefilledValues?.shelfId,
    prefilledValues?.shelfSure,
    shelfId,
  ]);

  // Bootstrap catalogue title when the form still shows a raw printKey.
  useEffect(() => {
    if (!isOpen || item) return;
    const printKey = prefilledValues?.printKey?.trim();
    if (!printKey) return;
    const currentName = (form.getValues("name") || "").trim();
    const looksLikeKey =
      !currentName || currentName.toLowerCase() === printKey.toLowerCase();
    if (!looksLikeKey) return;
    // Hydrate already resolved a human title — keep it.
    if (
      prefilledValues?.name &&
      prefilledValues.name.trim().toLowerCase() !== printKey.toLowerCase()
    ) {
      if (currentName.toLowerCase() === printKey.toLowerCase()) {
        form.setValue("name", prefilledValues.name, { shouldDirty: false });
      }
      return;
    }

    let cancelled = false;
    const type = shelfType || "tcg";
    const params = new URLSearchParams({ printKey, type });
    if (prefilledValues?.language) {
      params.set("language", prefilledValues.language);
    }
    void axios
      .get(`/api/prints?${params.toString()}`)
      .then((res) => {
        if (cancelled) return;
        const candidate = res.data?.candidate as
          { name?: string; title?: string } | null | undefined;
        const title = candidate?.name?.trim() || candidate?.title?.trim() || "";
        if (!title) return;
        const stillKey =
          (form.getValues("name") || "").trim().toLowerCase() ===
            printKey.toLowerCase() || !(form.getValues("name") || "").trim();
        if (stillKey) {
          form.setValue("name", title, { shouldDirty: false });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [
    form,
    isOpen,
    item,
    prefilledValues?.language,
    prefilledValues?.name,
    prefilledValues?.printKey,
    shelfType,
  ]);

  const watchedName = useWatch({ control: form.control, name: "name" });
  const watchedCondition = useWatch({
    control: form.control,
    name: "condition",
  });
  const usesSavedCoverContext =
    Boolean(item) &&
    currentShelfId === item?.shelfId &&
    (watchedCondition ?? item?.condition) === item?.condition;
  const isNameMatchingSuggestion = useMemo(() => {
    if (!nameSuggestion) return false;
    const val = (watchedName || "").trim().toLowerCase();
    if (val === nameSuggestion.trim().toLowerCase()) return true;
    return suggestions.some((s) => s.trim().toLowerCase() === val);
  }, [watchedName, nameSuggestion, suggestions]);
  const [showDropdown, setShowDropdown] = useState(false);
  const displayedNameSuggestions = useMemo(
    () => (showDropdown ? rankSuggestions(suggestions, watchedName ?? "") : []),
    [showDropdown, suggestions, watchedName],
  );
  const [matches, setMatches] = useState<GameMatch[]>([]);
  const [selectedMatch, setSelectedMatch] = useState<GameMatch | null>(null);

  const [activeTab, setActiveTab] = useState<
    "general" | "poster" | "background" | SideImageTab | "info"
  >("general");
  /** « Tout afficher » par onglet d'image (filtre par rôle levé). */
  const [showAllImages, setShowAllImages] = useState<
    Partial<Record<ImageRole, boolean>>
  >({});

  const [showUrlInput, setShowUrlInput] = useState(false);
  const [urlInputValue, setUrlInputValue] = useState("");

  const [showBgUrlInput, setShowBgUrlInput] = useState(false);
  const [bgUrlInputValue, setBgUrlInputValue] = useState("");
  const lastInitializedShelfIdRef = useRef<string | null>(null);
  const prefilledPreviewRequestRef = useRef<string | null>(null);

  const [fetchedMetadata, setFetchedMetadata] = useState<MetadataResult | null>(
    null,
  );
  const [posterPage, setPosterPage] = useState(1);
  const [bgPage, setBgPage] = useState(1);

  const sessionKey = itemModalSessionKey({
    isOpen,
    itemId,
    item,
    prefilledValues,
    shelfId,
  });
  const [sessionState, setSessionState] = useState<{
    key: string;
    init: ReturnType<typeof buildItemModalSessionInit>;
  } | null>(null);
  /**
   * Affiche tile / file pick in this modal session only. Enrichment must not
   * mark `imageUrl` dirty (that stuck SensCritique as "selected" after refresh).
   */
  const [userPickedCoverUrl, setUserPickedCoverUrl] = useState<string | null>(
    null,
  );
  if (sessionKey !== sessionState?.key) {
    if (sessionKey) {
      const init = buildItemModalSessionInit({
        item,
        prefilledValues,
        shelfId,
        activeShelfForMedia,
        uiLocale: locale,
      });
      setSessionState({ key: sessionKey, init });
      setUserPickedCoverUrl(null);
      setSuggestions(init.suggestions);
      setNameSuggestion(init.nameSuggestion);
      setActiveTab(defaultTab || "general");
      setFetchedMetadata(init.fetchedMetadata);
      setGuessedShelfId(null);
      setMatches([]);
      setSelectedMatch(null);
      setPosterPage(1);
      setBgPage(1);
    } else if (!isOpen && sessionState !== null) {
      setSessionState(null);
      setUserPickedCoverUrl(null);
    }
  }

  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);
  /**
   * Which image is being reframed, and which field it belongs to. The field
   * matters: the same artwork can be both the cover and the background, and
   * writing the result to `imageUrl` regardless meant cropping the background
   * silently replaced the cover.
   */
  const [cropTarget, setCropTarget] = useState<{
    url: string;
    field: MediaImageField;
  } | null>(null);

  /**
   * Whether the dedicated cover tab is available. When it is, the General tab
   * must not offer a second cover picker: the two disagreed — the inline one
   * showed the provider's remote original rather than the crop actually in
   * force, and listed the same image twice (remote + localized), so touching it
   * silently discarded the collector's framing. On a bare manual creation there
   * are no tabs at all, and then it is the only picker there is.
   */
  /**
   * Variants this object exists in, asked of the provider that owns the print.
   *
   * Not read from stored facts: `Metadata.facts` is rebuilt from field evidence
   * after every store, so a structured fact would have to survive two separate
   * allow-lists to reach the client — and it would be a copy that drifts. What a
   * print exists as belongs to the provider.
   *
   * Rendered next to `condition` because the two are easy to confuse and must
   * not be: the variant says *which* thing this is, the condition says how it
   * has aged.
   */
  const printVariant = usePrintVariant(
    isOpen ? item?.printKey : null,
    item?.shelf?.type ?? shelfType,
  );
  const variantOptions = normalizeVariantOptions(printVariant?.finishes);

  const hasCoverTab = Boolean(
    item ||
    fetchedMetadata ||
    prefilledValues?.imageUrl ||
    prefilledValues?.barcode,
  );
  /**
   * When the crop on screen was applied. Re-cropping overwrites the same
   * filename, so without a changing URL the browser and next/image keep serving
   * the previous version — the thumbnail only refreshed on a full page reload.
   *
   * A timestamp, not a counter. A counter restarts at 1 in every modal, so the
   * first crop of each session asked for `?v=1` again — the one URL already in
   * the browser's cache from the session before, which is exactly when a
   * collector re-crops. That made cropping look broken while the file on disk
   * was perfectly correct.
   */
  const [cropVersion, setCropVersion] = useState(0);

  const applyMetadataPreviewToForm = useCallback(
    (
      metadata: MetadataResult,
      options: {
        forceOverwrite?: boolean;
        barcodeContext?: string;
      } = {},
    ) => {
      const forceOverwrite = options.forceOverwrite ?? false;
      const barcodeContext = options.barcodeContext;

      const filteredMetadata =
        filterMetadataForShelfPlatform(metadata, activeShelfForMedia) ??
        metadata;
      setFetchedMetadata(filteredMetadata);

      const currentBarcode = (
        barcodeContext ||
        form.getValues("barcode") ||
        ""
      ).trim();
      const shelfPlatformKey =
        activeShelfType === "games"
          ? detectShelfGamePlatformKey(activeShelfForMedia?.name)
          : undefined;
      const userInitiatedBarcodeLookup = Boolean(barcodeContext?.trim());

      if (
        metadata.barcode &&
        !currentBarcode &&
        (!shelfPlatformKey || userInitiatedBarcodeLookup)
      ) {
        form.setValue("barcode", metadata.barcode, {
          shouldDirty: true,
        });
      }

      if (metadata.description?.trim()) {
        if (forceOverwrite || !form.getValues("description")?.trim()) {
          form.setValue("description", metadata.description.trim(), {
            shouldDirty: true,
          });
        }
      }

      // Seed Affiche from the same ranking as the fiche — include item.imageUrl
      // so honored user pins win; otherwise follow dynamic ranking / metadata.
      const rankedCover = getCoverImage(
        {
          imageUrl: item?.imageUrl ?? null,
          updatedAt: item?.updatedAt,
          condition: item?.condition ?? null,
          language: item?.language ?? prefilledValues?.language ?? null,
          metadata: filteredMetadata,
          shelf: activeShelfForMedia,
        },
        locale,
      );
      const coverCandidate = rankedCover || filteredMetadata.imageUrl;
      if (coverCandidate) {
        const currentImageUrl = form.getValues("imageUrl");
        const canReplaceScanImage =
          activeShelfType === "games" &&
          hasPrefilledScanImage &&
          typeof currentImageUrl === "string" &&
          currentImageUrl.trim() === prefilledScanImageUrl;
        // Keep an in-session Affiche click; otherwise follow ranked cover without
        // dirtying the field (dirty metadata pins stuck SensCritique as selected).
        if (
          userPickedCoverUrl &&
          !forceOverwrite &&
          !canReplaceScanImage &&
          currentImageUrl
        ) {
          // user pick wins
        } else {
          setUserPickedCoverUrl(null);
          form.setValue("imageUrl", coverCandidate, {
            shouldDirty: Boolean(forceOverwrite || canReplaceScanImage),
          });
        }
      }

      const bgAttachment =
        metadata.attachments?.find((a) => a.type === "background") ||
        metadata.attachments?.find((a) => a.type === "screenshot") ||
        metadata.attachments?.find((a) => a.type === "artwork");
      if (bgAttachment?.url) {
        if (forceOverwrite || !form.getValues("backgroundImageUrl")) {
          form.setValue("backgroundImageUrl", bgAttachment.url, {
            shouldDirty: true,
          });
        }
      }
    },
    [
      activeShelfForMedia,
      activeShelfType,
      form,
      hasPrefilledScanImage,
      item?.condition,
      item?.language,
      prefilledValues?.language,
      item?.imageUrl,
      item?.updatedAt,
      locale,
      prefilledScanImageUrl,
      userPickedCoverUrl,
    ],
  );

  const {
    fetchMetadataPreview,
    fetchNameSuggestions,
    isFetchingMetadata,
    cancelMetadataRequests,
  } = useItemModalMetadataMutations({
    activeShelfType,
    activeShelfName: activeShelf?.name ?? null,
    printKey: item?.printKey ?? prefilledValues?.printKey ?? null,
    applyMetadataPreviewToForm,
    onSuggestionsLoaded: (cleanSuggestions, primary) => {
      setSuggestions(cleanSuggestions);
      setNameSuggestion(primary);
    },
  });

  useEffect(() => {
    if (!isOpen) {
      cancelMetadataRequests();
      prefilledPreviewRequestRef.current = null;
    }
  }, [isOpen, cancelMetadataRequests]);

  useEffect(() => {
    if (watchedCondition !== "loose") return;
    if (itemConditionsForShelfType(activeShelfType).includes("loose")) return;
    form.setValue("condition", "used");
  }, [activeShelfType, form, watchedCondition]);

  const handleNameChange = useCallback(
    (name: string) => {
      if (!name.trim()) {
        setSuggestions([]);
        setNameSuggestion(null);
        return;
      }
      const barcode = form.getValues("barcode") || "";
      debounce(() => {
        fetchMetadataPreview(name, barcode);
        fetchNameSuggestions(name);
      });
    },
    [form, debounce, fetchMetadataPreview, fetchNameSuggestions],
  );

  const availableBackgrounds = useMemo(() => {
    const metadata = filterMetadataForShelfPlatform(
      item?.metadata || fetchedMetadata,
      activeShelfForMedia,
    );
    if (!metadata) return [];

    const urls = new Set<string>();
    const list: {
      /**
       * The URL the form stores. Never carries a query: what the thumbnail
       * loads is {@link displayUrlFor} of this, applied at render time, and a
       * cache-busting `?v=` reaching `url` would be persisted by a save.
       */
      url: string;
      type: string;
      label: string;
      source?: string | null;
      role?: string | null;
      galleryProvider?: string | null;
      gallerySourceNames?: string[];
      galleryDetail?: string | null;
      proofUrl?: string | null;
      /** Tuile « Meilleure source » (fond automatique). */
      isAppChoice?: boolean;
    }[] = [];

    const displayLocale: AttachmentDisplayLocale =
      locale === "en" ? "en" : "fr";

    backgroundPickerAttachmentsForItem(
      metadata,
      activeShelfForMedia,
      locale,
    ).forEach((a) => {
      if (!a.url || urls.has(a.url)) return;
      urls.add(a.url);
      const gallery = getAttachmentGalleryLabels(
        {
          type: a.type,
          role: a.role,
          title: a.title,
          url: a.url,
          source: a.source,
          providerLabel: a.providerLabel,
          sourceNames: a.sourceNames,
          gridStyleCoverLabelsSource: a.gridStyleCoverLabelsSource,
          flatCoverScansSource: attachmentTraitsOf(a).flatCoverScansSource,
          coverProvenance: attachmentTraitsOf(a).coverProvenance,
          platformKey: (a as { platformKey?: string | null }).platformKey,
        },
        displayLocale,
      );
      list.push({
        url: a.url,
        type: a.type,
        label: gallery.caption,
        source: a.source,
        role: a.role,
        galleryProvider: gallery.provider,
        gallerySourceNames: gallery.sourceNames,
        galleryDetail: gallery.detail,
      });
    });

    return list;
  }, [item?.metadata, fetchedMetadata, locale, activeShelfForMedia]);

  const currentBackgroundUrl = useWatch({
    control: form.control,
    name: "backgroundImageUrl",
  });
  const currentBackImage = useWatch({
    control: form.control,
    name: "backImageUrl",
  });
  const currentSpineImage = useWatch({
    control: form.control,
    name: "spineImageUrl",
  });

  const currentTopImage = useWatch({
    control: form.control,
    name: "topImageUrl",
  });
  const currentEndImage = useWatch({
    control: form.control,
    name: "endImageUrl",
  });
  const sideImageValues = {
    back: currentBackImage,
    spine: currentSpineImage,
    top: currentTopImage,
    end: currentEndImage,
  };
  const sideMetadata = useMemo(
    () =>
      item && currentShelfId === item.shelfId
        ? item.metadata
        : filterMetadataForShelfPlatform(
            item?.metadata ?? fetchedMetadata,
            activeShelfForMedia,
          ),
    [item, currentShelfId, fetchedMetadata, activeShelfForMedia],
  );
  const sidePlatformKey =
    (currentShelfId === item?.shelfId ? sideMetadata?.platformKey : null) ??
    detectShelfGamePlatformKey(activeShelfForMedia?.name) ??
    sideMetadata?.platformKey;

  /**
   * Dos et tranches connus de la fiche, pour les onglets du boîtier. Une carte
   * est plate : elle n'a ni dos de boîte ni tranche, les onglets restent cachés.
   */
  const boxFaceCandidates = useMemo(() => {
    const empty = { back: [], spine: [], top: [], end: [], all: [] } as {
      back: BoxFaceCandidate[];
      spine: BoxFaceCandidate[];
      /** Aucune source ne range de tranche haute : l'utilisateur la dépose. */
      top: BoxFaceCandidate[];
      end: BoxFaceCandidate[];
      /** Toutes les images de la fiche, pour « Tout afficher ». */
      all: BoxFaceCandidate[];
    };
    if (item?.kind === "card") return empty;
    const displayLocale: AttachmentDisplayLocale =
      locale === "en" ? "en" : "fr";
    const seen = new Set<string>();
    for (const a of sideMetadata?.attachments ?? []) {
      if (!a.url || seen.has(a.url)) continue;
      const input = {
        type: a.type,
        role: a.role,
        title: a.title,
        url: a.url,
        source: a.source,
        platformKey: (a as { platformKey?: string | null }).platformKey,
      };
      if (!BOX_FACE_GALLERY_TYPES.has(a.type)) continue;
      const kind = resolveAttachmentDisplayKind(input);
      seen.add(a.url);
      const gallery = getAttachmentGalleryLabels(
        {
          ...input,
          providerLabel: attachmentTraitsOf(a).providerLabel,
          flatCoverScansSource: attachmentTraitsOf(a).flatCoverScansSource,
          coverProvenance: attachmentTraitsOf(a).coverProvenance,
        },
        displayLocale,
      );
      const candidate: BoxFaceCandidate = {
        url: a.url,
        label: gallery.caption,
        sourceNames: gallery.sourceNames,
        detail: gallery.detail,
        proofUrl: (a as { sourceUrl?: string | null }).sourceUrl ?? null,
      };
      empty.all.push(candidate);
      if (kind === "back" || kind === "spine") empty[kind].push(candidate);
      if (kind === "cartEnd") empty.end.push(candidate);
    }
    return empty;
  }, [item?.kind, sideMetadata, locale]);

  /** Ce que le boîtier prendrait sans choix de l'utilisateur (« Meilleure source »). */
  const boxFaceAutoUrls = useMemo(() => {
    if (item?.kind === "card") return { back: null, spine: null };
    const faces = resolveBoxFaces(sideMetadata?.attachments ?? [], {
      preferredPlatformKey: sidePlatformKey,
    });
    return { back: faces.back ?? null, spine: faces.spine ?? null };
  }, [item?.kind, sideMetadata, sidePlatformKey]);
  /**
   * Onglets Dos / Tranche / Dessus : les faces éditables du support que
   * l'objet présente (registre des supports, ADR-048) — toujours là pour une
   * boîte ou un livre, même vides : c'est là que l'utilisateur dépose la
   * tranche ou le dos qu'aucune source ne fournit.
   */
  const faceTabs = editableFaceTabs({
    shelfType: activeShelfType,
    condition: watchedCondition,
    platformKey: sidePlatformKey,
    isCard: item?.kind === "card",
    known: {
      back: boxFaceCandidates.back.length > 0 || Boolean(currentBackImage),
      spine: boxFaceCandidates.spine.length > 0 || Boolean(currentSpineImage),
    },
    cartridgeHasEndLabel: Boolean(
      cartridgeModelSpec(sidePlatformKey)?.endLabel,
    ),
  });
  const showBackTab = faceTabs.includes("back");
  const showSpineTab = faceTabs.includes("spine");
  /**
   * Édition brillante : offerte pour un objet dessiné en modèle (boîtier,
   * livre, cartouche, disque) dont la source ne donne pas déjà ses finitions.
   */
  const offersShinyEdition =
    item?.kind !== "card" &&
    variantOptions.length <= 1 &&
    supportHasModel(
      editingSupport({
        shelfType: activeShelfType,
        condition: watchedCondition,
        platformKey: sidePlatformKey,
        known: {
          back: boxFaceCandidates.back.length > 0 || Boolean(currentBackImage),
          spine:
            boxFaceCandidates.spine.length > 0 || Boolean(currentSpineImage),
        },
      }),
    );
  const showTopTab = faceTabs.includes("top");
  const showEndTab = faceTabs.includes("end");
  // Revenir à la face si un changement de support masque l’onglet actif.
  if (
    (activeTab === "back" && !showBackTab) ||
    (activeTab === "spine" && !showSpineTab) ||
    (activeTab === "top" && !showTopTab) ||
    (activeTab === "end" && !showEndTab)
  ) {
    setActiveTab("poster");
  }

  /**
   * Re-cropping rewrites the same filename, so the URL alone tells the browser
   * nothing changed and the thumbnail stays stale until a reload. Display only —
   * the form keeps the clean URL, and every comparison goes through
   * `urlsReferToSameLocalizedImage`, which drops the query.
   *
   * Applied to **every** tile, at the point it is rendered. Stamping it only on
   * the row whose URL had just changed meant a crop refreshed the thumbnail
   * exactly once: as soon as one was saved, the stored attachment *was* the
   * `_edited` file, so every later re-crop left the row's URL untouched and the
   * gallery kept showing the first framing.
   */
  const displayUrlFor = useCallback(
    (url: string): string => {
      const mediaForPreview = {
        imageUrl: item?.imageUrl ?? null,
        metadata: item?.metadata ?? fetchedMetadata ?? null,
        shelf: activeShelfForMedia,
      };
      const preview = preferLocalDisplayCoverUrl(url, mediaForPreview);
      return cropVersion && isEditDerivativeUrl(preview)
        ? `${preview}?v=${cropVersion}`
        : preview;
    },
    [
      activeShelfForMedia,
      cropVersion,
      fetchedMetadata,
      item?.imageUrl,
      item?.metadata,
    ],
  );

  /** Le fond que la fiche affiche sans choix de l'utilisateur (image héro). */
  // Même calcul que la fiche (`item.backgroundImageUrl || getHeroImageLight(item)`).
  const itemMetadataForHero = item?.metadata ?? null;
  const itemImageForHero = item?.imageUrl ?? null;
  const autoBackgroundUrl = useMemo(
    () =>
      itemMetadataForHero || itemImageForHero
        ? getHeroImageLight({
            metadata: itemMetadataForHero,
            imageUrl: itemImageForHero,
          })
        : null,
    [itemMetadataForHero, itemImageForHero],
  );

  const finalBackgrounds = useMemo(() => {
    const list: (typeof availableBackgrounds)[number][] = [
      ...availableBackgrounds,
    ];

    if (currentBackgroundUrl && typeof currentBackgroundUrl === "string") {
      /**
       * A crop and the file it came from are one gallery row, not two. Matching
       * on the exact URL made cropping a background add a second, unlabelled
       * tile beside the original instead of re-framing it in place — the same
       * twin-matching the poster tab already does.
       */
      const rowIndex = list.findIndex((img) =>
        urlsReferToSameLocalizedImage(img.url, currentBackgroundUrl),
      );
      if (rowIndex >= 0) {
        if (list[rowIndex]!.url !== currentBackgroundUrl) {
          list[rowIndex] = { ...list[rowIndex]!, url: currentBackgroundUrl };
        }
      } else {
        list.unshift({
          url: currentBackgroundUrl,
          type: "custom",
          label: t("items.editTabs.chooseImage"),
        });
      }
    }

    // « Meilleure source » en tête, comme Face / Dos / Tranche : le choix
    // automatique (valeur vide) a sa tuile, sélectionnée par défaut.
    if (autoBackgroundUrl) {
      list.unshift({
        url: autoBackgroundUrl,
        type: "app-choice",
        label: t("items.editTabs.appChoiceCover"),
        galleryProvider: t("items.editTabs.appChoiceCover"),
        gallerySourceNames: [t("items.editTabs.appChoiceCover")],
        galleryDetail: t("items.editTabs.appChoiceCoverDetail"),
        isAppChoice: true,
      });
    }

    return list;
  }, [availableBackgrounds, autoBackgroundUrl, currentBackgroundUrl, t]);

  const availableImages = useMemo(() => {
    const printKey = item?.printKey ?? null;
    const rawMetadata = printKey
      ? metadataForPrintKeyImagePicker(
          item?.metadata,
          fetchedMetadata,
          printKey,
        )
      : itemId && item?.metadata
        ? item.metadata
        : (item?.metadata ?? fetchedMetadata);
    const metadata = filterMetadataForShelfPlatform(
      rawMetadata,
      activeShelfForMedia,
    );

    const urls = new Set<string>();
    const attachments: Array<{
      type: AttachmentType;
      url: string;
      platformKey?: string | null;
      source?: string | null;
      role?: string | null;
      title?: string | null;
      isFullWrapCoverSource?: boolean;
      isGameMediaGallerySource?: boolean;
      isMusicGallerySource?: boolean;
      providerImageScoreAdjustment?: number;
      coverProvenance?: string | null;
      providerLabel?: string | null;
      sourceNames?: string[] | null;
      width?: number | null;
      height?: number | null;
      meanLuminance?: number | null;
      darkPixelRatio?: number | null;
      sourceUrl?: string | null;
      artKind?: string | null;
      watermarked?: boolean | null;
    }> = [];

    const displayLocale: AttachmentDisplayLocale =
      locale === "en" ? "en" : "fr";

    const addAttachment = (entry: {
      type: AttachmentType | string;
      url: string;
      platformKey?: string | null;
      source?: string | null;
      role?: string | null;
      title?: string | null;
      isFullWrapCoverSource?: boolean;
      isGameMediaGallerySource?: boolean;
      isMusicGallerySource?: boolean;
      providerImageScoreAdjustment?: number;
      coverProvenance?: string | null;
      providerLabel?: string | null;
      sourceNames?: string[] | null;
      width?: number | null;
      height?: number | null;
      meanLuminance?: number | null;
      darkPixelRatio?: number | null;
      sourceUrl?: string | null;
      artKind?: string | null;
      watermarked?: boolean | null;
    }) => {
      if (!entry.url) return;
      const existingIndex = attachments.findIndex((attachment) =>
        urlsReferToSameLocalizedImage(attachment.url, entry.url),
      );
      if (existingIndex >= 0) {
        const existing = attachments[existingIndex]!;
        // Honor pin (`user`) often shares the provider file URL — upgrade the
        // row so the chip shows Booknode / SensCritique, not "Perso".
        if (
          existing.source === "user" &&
          entry.source &&
          entry.source !== "user"
        ) {
          attachments[existingIndex] = {
            ...existing,
            ...entry,
            type: entry.type as AttachmentType,
            url: entry.url,
          };
        }
        return;
      }
      urls.add(entry.url);
      attachments.push({
        type: entry.type as AttachmentType,
        url: entry.url,
        source: entry.source,
        role: entry.role,
        title: entry.title,
        isFullWrapCoverSource: entry.isFullWrapCoverSource,
        isGameMediaGallerySource: entry.isGameMediaGallerySource,
        isMusicGallerySource: entry.isMusicGallerySource,
        providerImageScoreAdjustment: entry.providerImageScoreAdjustment,
        platformKey: entry.platformKey,
        coverProvenance: entry.coverProvenance,
        providerLabel: entry.providerLabel,
        sourceNames: entry.sourceNames,
        width: entry.width,
        height: entry.height,
        meanLuminance: entry.meanLuminance,
        darkPixelRatio: entry.darkPixelRatio,
        sourceUrl: entry.sourceUrl,
        artKind: entry.artKind,
        watermarked: entry.watermarked,
      });
    };

    // URLs that already exist as real metadata attachments, with their true
    // type/source. The currently-selected cover is almost always one of these;
    // re-injecting it below as a transient "barcode"/"image" entry would give it
    // a different score and rank, so the whole list reordered every time the
    // selection changed. Only inject the scanned/selected cover when it is NOT
    // already a metadata attachment (e.g. a fresh scan not yet in metadata).
    const metadataImageUrls = new Set<string>();
    if (metadata?.imageUrl) metadataImageUrls.add(metadata.imageUrl);
    for (const attachment of metadata?.attachments || []) {
      if (attachment.url) metadataImageUrls.add(attachment.url);
    }

    // The stored cover is cropped to a new "_edited" file, so its URL no longer
    // matches the gallery attachment it was derived from. Index attachments by
    // their crop-normalized URL so the cover still inherits its real provenance
    // (source + region role) instead of looking like an orphan.
    const stripCrop = stripEditSuffixFromUrl;
    const attachmentByNormalizedUrl = new Map<string, MetadataAttachment>();
    for (const attachment of metadata?.attachments || []) {
      if (attachment.url) {
        attachmentByNormalizedUrl.set(stripCrop(attachment.url), attachment);
      }
    }

    // A freshly-scanned cover (prefill, usually a remote URL not yet enriched)
    // is the only thing that should read as "Scan".
    const scannedCover = prefilledValues?.imageUrl;
    if (
      scannedCover &&
      typeof scannedCover === "string" &&
      !metadataImageUrls.has(scannedCover)
    ) {
      addAttachment({
        url: scannedCover,
        type: activeShelfType === "games" ? "image" : "cover",
        source: "barcode",
      });
    }

    // A persisted local cover keeps the provenance of the attachment it was
    // cropped from (so its region badge survives); it falls back to the user's
    // own selection — never "Scan".
    const persistedCover = item?.imageUrl;
    if (
      persistedCover &&
      typeof persistedCover === "string" &&
      persistedCover !== scannedCover &&
      !metadataImageUrls.has(persistedCover)
    ) {
      const matching = attachmentByNormalizedUrl.get(stripCrop(persistedCover));
      addAttachment({
        url: persistedCover,
        type:
          matching?.type || (activeShelfType === "games" ? "image" : "cover"),
        // Provider covers are localized to `/uploads` before metadata lands —
        // do not invent "user"/"Perso" without a real gallery row.
        source: matching?.source || null,
        role: matching?.role,
        title: matching?.title,
        ...attachmentTraitsOf(matching),
      });
    }

    // The current cover is usually a cropped derivative of one gallery image.
    // Once that crop is shown as the cover, its uncropped twin is a redundant
    // duplicate — drop it from the list. (It comes back automatically when the
    // user selects a different cover, since the gallery is rebuilt uncropped.)
    const currentCover = item?.imageUrl;
    const isRedundantTwinOfCover = (url: string) =>
      typeof currentCover === "string" &&
      url !== currentCover &&
      stripCrop(url) === stripCrop(currentCover);

    if (metadata) {
      if (metadata.imageUrl && !isRedundantTwinOfCover(metadata.imageUrl)) {
        const matchingAttachment = metadata.attachments?.find(
          (a) => a.url === metadata.imageUrl,
        );
        addAttachment({
          url: metadata.imageUrl,
          type: "cover",
          source: matchingAttachment?.source || "metadata",
          role: matchingAttachment?.role,
          title: matchingAttachment?.title,
          sourceUrl: matchingAttachment?.sourceUrl,
          artKind: matchingAttachment?.artKind,
          watermarked: matchingAttachment?.watermarked,
          ...attachmentTraitsOf(matchingAttachment),
        });
      }

      for (const attachment of metadata.attachments || []) {
        if (
          attachment.url &&
          ["cover", "artwork", "image"].includes(attachment.type) &&
          !isRedundantTwinOfCover(attachment.url)
        ) {
          addAttachment({
            url: attachment.url,
            type: attachment.type,
            source: attachment.source,
            role: attachment.role,
            title: attachment.title,
            sourceUrl: attachment.sourceUrl,
            artKind: attachment.artKind,
            watermarked: attachment.watermarked,
            ...attachmentTraitsOf(attachment),
          });
        }
      }
    }

    const mediaForCover = {
      imageUrl: item?.imageUrl ?? prefilledValues?.imageUrl ?? null,
      updatedAt: item?.updatedAt,
      coverMode: "auto",
      condition: watchedCondition ?? item?.condition ?? null,
      language: item?.language ?? prefilledValues?.language ?? null,
      metadata,
      shelf: activeShelfForMedia,
    };

    const orderedCovers = mergeCoverAttachmentsForPicker(
      mediaForCover,
      attachments,
      locale,
    );

    // "Par défaut" = same cover as the fiche (local twin preferred over CDN
    // proxy URLs that paint blank Affiche tiles).
    const defaultCoverUrl =
      usesSavedCoverContext && item?.automaticCoverUrl !== undefined
        ? item.automaticCoverUrl
        : getCoverImage(mediaForCover, locale);

    const rows = orderedCovers.map((attachment) => {
      const gallery = getAttachmentGalleryLabels(
        {
          type: attachment.type,
          role: attachment.role,
          title: attachment.title,
          url: attachment.url,
          source: attachment.source,
          providerLabel: attachment.providerLabel,
          sourceNames: attachment.sourceNames,
          gridStyleCoverLabelsSource:
            attachment.gridStyleCoverLabelsSource ??
            attachmentTraitsOf(attachment).gridStyleCoverLabelsSource,
          flatCoverScansSource:
            attachmentTraitsOf(attachment).flatCoverScansSource,
          coverProvenance: attachmentTraitsOf(attachment).coverProvenance,
          platformKey:
            attachment.platformKey ??
            (activeShelfType === "games"
              ? detectShelfGamePlatformKey(activeShelfForMedia?.name)
              : null),
        },
        displayLocale,
      );
      const label =
        attachment.source === "barcode"
          ? t("items.editTabs.scannedImage")
          : gallery.caption;

      return {
        url: attachment.url,
        type: attachment.type,
        label,
        source: attachment.source,
        role: attachment.role,
        galleryProvider: gallery.provider,
        gallerySourceNames: gallery.sourceNames,
        galleryDetail: gallery.detail,
        proofUrl: sanitizePublicCitationUrl(attachment.sourceUrl),
        isAppChoice: false as boolean,
      };
    });

    // Dedicated auto tile (same preview bytes as engine top when dumps exist).
    if (defaultCoverUrl) {
      const proof = sanitizePublicCitationUrl(
        findAttachmentForUrl(orderedCovers, defaultCoverUrl)?.sourceUrl,
      );
      rows.unshift({
        url: defaultCoverUrl,
        type: "cover",
        label: t("items.editTabs.appChoiceCover"),
        source: "app-choice",
        role: "app-choice",
        galleryProvider: null,
        gallerySourceNames: [t("items.editTabs.appChoiceCover")],
        galleryDetail: t("items.editTabs.appChoiceCoverDetail"),
        proofUrl: proof,
        isAppChoice: true,
      });
    }

    return rows;
  }, [
    itemId,
    item,
    prefilledValues?.language,
    fetchedMetadata,
    prefilledValues?.imageUrl,
    activeShelfForMedia,
    activeShelfType,
    watchedCondition,
    usesSavedCoverContext,
    locale,
    t,
  ]);

  const currentImageUrl = useWatch({ control: form.control, name: "imageUrl" });
  const currentCoverMode = useWatch({
    control: form.control,
    name: "coverMode",
  });
  // Checkmark = in-session Affiche pick, else the same cover as the fiche.
  const afficheSelectedCoverUrl = useMemo(() => {
    if (currentImageUrl instanceof File) return null;
    if (userPickedCoverUrl) return userPickedCoverUrl;
    if (usesSavedCoverContext && item?.automaticCoverUrl !== undefined) {
      return currentCoverMode === "auto"
        ? item.automaticCoverUrl
        : item.imageUrl;
    }
    return (
      getCoverImage(
        {
          imageUrl: item?.imageUrl ?? null,
          coverMode: currentCoverMode ?? item?.coverMode ?? null,
          updatedAt: item?.updatedAt,
          condition: watchedCondition ?? item?.condition ?? null,
          language: item?.language ?? prefilledValues?.language ?? null,
          metadata: item?.metadata ?? fetchedMetadata ?? null,
          shelf: activeShelfForMedia,
        },
        locale,
      ) || (typeof currentImageUrl === "string" ? currentImageUrl : null)
    );
  }, [
    activeShelfForMedia,
    currentCoverMode,
    currentImageUrl,
    fetchedMetadata,
    item?.condition,
    item?.language,
    prefilledValues?.language,
    item?.coverMode,
    item?.imageUrl,
    item?.automaticCoverUrl,
    item?.metadata,
    item?.updatedAt,
    locale,
    userPickedCoverUrl,
    usesSavedCoverContext,
    watchedCondition,
  ]);
  const automaticCartridgeTopUrl = useMemo(() => {
    if (!showEndTab) return null;
    const attachments = sideMetadata?.attachments ?? [];
    return resolveCartridgeEnd(attachments, {
      faceUrl: resolveDisplayedShellFace(
        attachments,
        afficheSelectedCoverUrl,
        sidePlatformKey,
      ),
      faceFingerprint: cartridgeFaceFingerprint,
      preferredPlatformKey: sidePlatformKey,
      preferredRegion: regionOrderForUiLocale(locale)[0],
    });
  }, [
    afficheSelectedCoverUrl,
    cartridgeFaceFingerprint,
    locale,
    showEndTab,
    sideMetadata,
    sidePlatformKey,
  ]);

  // Keep form.imageUrl aligned with the fiche when the user has not picked
  // a cover in this session (clears enrichment-dirtied SensCritique pins).
  useEffect(() => {
    if (!isOpen || userPickedCoverUrl) return;
    if (currentImageUrl instanceof File) return;
    if (
      typeof afficheSelectedCoverUrl !== "string" ||
      !afficheSelectedCoverUrl
    ) {
      return;
    }
    if (
      typeof currentImageUrl === "string" &&
      urlsReferToSameLocalizedImage(currentImageUrl, afficheSelectedCoverUrl)
    ) {
      return;
    }
    form.setValue("imageUrl", afficheSelectedCoverUrl, { shouldDirty: false });
  }, [
    afficheSelectedCoverUrl,
    currentImageUrl,
    form,
    isOpen,
    userPickedCoverUrl,
  ]);
  // Preview URL for a freshly picked file. Derived from the File rather than
  // pushed through setState from an effect, so choosing an image costs one
  // render instead of two; the effect owns the revoke, and each URL it sees
  // gets its own cleanup when the File changes.
  const pendingUploadPreviewUrl = useMemo(
    () =>
      currentImageUrl instanceof File
        ? URL.createObjectURL(currentImageUrl)
        : null,
    [currentImageUrl],
  );

  useEffect(() => {
    if (!pendingUploadPreviewUrl) return;
    return () => URL.revokeObjectURL(pendingUploadPreviewUrl);
  }, [pendingUploadPreviewUrl]);

  const finalImages = useMemo(() => {
    const printKey = item?.printKey ?? null;
    const rawMetadata = printKey
      ? metadataForPrintKeyImagePicker(
          item?.metadata,
          fetchedMetadata,
          printKey,
        )
      : itemId && item?.metadata
        ? item.metadata
        : (item?.metadata ?? fetchedMetadata);
    const metadata = filterMetadataForShelfPlatform(
      rawMetadata,
      activeShelfForMedia,
    );
    const displayLocale: AttachmentDisplayLocale =
      locale === "en" ? "en" : "fr";
    const list = [...availableImages];

    /**
     * A crop and the file it came from are the same gallery row, so twin-matching
     * treats one as "already there" and the row keeps whichever URL it happened
     * to hold. That row must show the *selected* framing, in both directions:
     * cropping showed no change at all, and reverting kept showing the crop
     * because saving repoints the stored attachment at the cropped file.
     * The row keeps its own provenance — only the URL follows the selection.
     */
    if (
      typeof currentImageUrl === "string" &&
      currentImageUrl.startsWith("/uploads/")
    ) {
      const rowIndex = list.findIndex((img) =>
        urlsReferToSameLocalizedImage(img.url, currentImageUrl),
      );
      if (rowIndex >= 0 && list[rowIndex]!.url !== currentImageUrl) {
        list[rowIndex] = { ...list[rowIndex]!, url: currentImageUrl };
      }
    }

    if (pendingUploadPreviewUrl) {
      list.unshift({
        url: pendingUploadPreviewUrl,
        type: "image",
        label: t("items.editTabs.chooseImage"),
        source: "user",
        role: null,
        galleryProvider: "Perso",
        gallerySourceNames: ["Perso"],
        galleryDetail: null,
        proofUrl: null,
        isAppChoice: false,
      });
      return list;
    }

    if (
      currentImageUrl &&
      typeof currentImageUrl === "string" &&
      !availableImages.some((img) =>
        urlsReferToSameLocalizedImage(img.url, currentImageUrl),
      )
    ) {
      const provenance = findAttachmentForUrl(
        metadata?.attachments || [],
        currentImageUrl,
      );
      const gallery = provenance
        ? getAttachmentGalleryLabels(
            {
              type: provenance.type,
              role: provenance.role,
              title: provenance.title,
              url: provenance.url ?? currentImageUrl,
              source: provenance.source,
              providerLabel: attachmentTraitsOf(provenance).providerLabel,
              gridStyleCoverLabelsSource:
                attachmentTraitsOf(provenance).gridStyleCoverLabelsSource,
              flatCoverScansSource:
                attachmentTraitsOf(provenance).flatCoverScansSource,
              coverProvenance: attachmentTraitsOf(provenance).coverProvenance,
              platformKey: (provenance as { platformKey?: string | null })
                .platformKey,
            },
            displayLocale,
          )
        : getAttachmentGalleryLabels(
            {
              type: "cover",
              url: currentImageUrl,
            },
            displayLocale,
          );

      list.unshift({
        url: currentImageUrl,
        type: provenance?.type ?? "image",
        label: gallery?.caption ?? t("items.editTabs.chooseImage"),
        source: provenance?.source ?? null,
        role: provenance?.role ?? null,
        galleryProvider: gallery?.provider ?? null,
        gallerySourceNames: gallery?.sourceNames ?? [],
        galleryDetail: gallery?.detail ?? null,
        proofUrl: null,
        isAppChoice: false,
      });
    }

    return list;
  }, [
    availableImages,
    currentImageUrl,
    pendingUploadPreviewUrl,
    itemId,
    item,
    fetchedMetadata,
    activeShelfForMedia,
    locale,
    t,
  ]);

  /**
   * Nature de chaque image de la fiche, lue avec tous ses champs (titre,
   * plateforme) : les tuiles n'en portent qu'une partie.
   */
  const imageRoleFits = useCallback(
    (
      img: { url: string; type?: string; isAppChoice?: boolean },
      role: ImageRole,
      selectedUrl: unknown,
    ): boolean => {
      if (img.isAppChoice || img.type === "custom") return true;
      if (
        typeof selectedUrl === "string" &&
        urlsReferToSameLocalizedImage(selectedUrl, img.url)
      ) {
        return true;
      }
      const metadata = filterMetadataForShelfPlatform(
        item?.metadata ?? fetchedMetadata,
        activeShelfForMedia,
      );
      const attachment = findAttachmentForUrl(
        metadata?.attachments ?? [],
        img.url,
      );
      // Image sans provenance (envoi, URL saisie) : c'est un choix, on la garde.
      if (!attachment) return true;
      const kind = resolveAttachmentDisplayKind({
        type: attachment.type,
        role: attachment.role,
        title: attachment.title,
        url: attachment.url,
        source: attachment.source,
        platformKey: (attachment as { platformKey?: string | null })
          .platformKey,
      });
      return kindFitsImageRole(kind, role);
    },
    [item?.metadata, fetchedMetadata, activeShelfForMedia],
  );

  const visiblePosterImages = useMemo(
    () =>
      showAllImages.face
        ? finalImages
        : finalImages.filter((img) =>
            imageRoleFits(img, "face", currentImageUrl),
          ),
    [finalImages, showAllImages.face, imageRoleFits, currentImageUrl],
  );
  const hiddenPosterCount = finalImages.length - visiblePosterImages.length;

  const visibleBackgrounds = useMemo(
    () =>
      showAllImages.background
        ? finalBackgrounds
        : finalBackgrounds.filter((img) =>
            imageRoleFits(img, "background", currentBackgroundUrl),
          ),
    [
      finalBackgrounds,
      showAllImages.background,
      imageRoleFits,
      currentBackgroundUrl,
    ],
  );
  const hiddenBackgroundCount =
    finalBackgrounds.length - visibleBackgrounds.length;
  const totalBgPages = useMemo(
    () => Math.ceil(visibleBackgrounds.length / 12) || 1,
    [visibleBackgrounds.length],
  );
  const currentBgPage = useMemo(
    () => Math.min(bgPage, totalBgPages),
    [bgPage, totalBgPages],
  );

  const totalPosterPages = useMemo(
    () => Math.ceil(visiblePosterImages.length / 12) || 1,
    [visiblePosterImages.length],
  );
  const currentPosterPage = useMemo(
    () => Math.min(posterPage, totalPosterPages),
    [posterPage, totalPosterPages],
  );

  const router = useRouter();

  const { mutate: mutateDelete } = useMutation({
    mutationFn: deleteItem,
    onSuccess: () => {
      toast.success(t("items.itemDeleted").replace("{name}", item?.name || ""));
      setShowDeleteConfirm(false);
      queryClient.invalidateQueries({ queryKey: ["shelf", item?.shelfId] });
      handleClose();

      router.push(shelfPath(shelf || { id: item?.shelfId || shelfId || "" }));
    },
    onError: () => {
      toast.error(t("items.deleteFailed"));
    },
  });

  const { reset } = form;

  const handleBarcodeChange = useCallback(
    async (barcode: string) => {
      if (barcode.trim() === "") {
        setSuggestions([]);
        setNameSuggestion(null);
        setMatches([]);
        setSelectedMatch(null);
        setGuessedShelfId(null);
        return;
      }

      try {
        const params = new URLSearchParams({ q: barcode });
        if (activeShelfType) params.set("type", activeShelfType);
        // Scan progressif : les vagues ne font que montrer la suggestion ;
        // le formulaire (nom, jaquette, étagère) n'est rempli qu'avec le
        // résultat final, complet et trié.
        const data = (await fetchBarcodeProgressive(params, (partial) => {
          const preview = partial as {
            matches?: GameMatch[];
            displayName?: string;
            cleanName?: string;
          } | null;
          const name = barcodeLookupTitle(preview);
          if (!name) return;
          setNameSuggestion(name);
          const first = preview?.matches?.[0];
          if (first?.suggestions?.length) setSuggestions(first.suggestions);
        })) as BarcodeApiPayload | null;
        const displayName = data?.displayName || data?.cleanName;
        const metadataTitle = data?.cleanName || data?.displayName;

        // Set guessed shelf
        if (shelves && shelves.length > 0) {
          const platformKey = data?.platformKey;
          // Indices de format / marque d'abord, puis tous les noms de la
          // réponse (lecture commune à tous les écrans de scan).
          const allSearchNames = barcodeShelfSearchNames(data);

          const shelfGuess = guessShelfFromBarcodeLookup({
            platformKey,
            searchNames: allSearchNames,
            shelves,
            preferredShelfId: form.getValues("shelfId") || shelfId || null,
          });

          const nextGuessId = shelfGuess?.shelfId ?? null;
          setGuessedShelfId(nextGuessId);
          // Auto-apply barcode shelf guess (QuickScan parity) when the form
          // still holds the initial / empty shelf.
          if (nextGuessId && shelfGuess?.isGuessed !== false) {
            const current = form.getValues("shelfId");
            if (
              !current ||
              current === shelfId ||
              current === (prefilledValues?.shelfId || "")
            ) {
              form.setValue("shelfId", nextGuessId, { shouldDirty: false });
            }
          }
        }

        if (
          data?.matches &&
          Array.isArray(data.matches) &&
          data.matches.length > 1
        ) {
          const dataMatches = data.matches as GameMatch[];
          setMatches(dataMatches);

          let chosenMatch = dataMatches[0];
          if (prefilledValues?.name) {
            const matchByName = dataMatches.find(
              (m) =>
                m.name.toLowerCase().trim() ===
                  prefilledValues.name?.toLowerCase().trim() ||
                m.suggestions?.some(
                  (s: string) =>
                    s.toLowerCase().trim() ===
                    prefilledValues.name?.toLowerCase().trim(),
                ),
            );
            if (matchByName) {
              chosenMatch = matchByName;
            }
          }

          setSelectedMatch(chosenMatch);
          setSuggestions(chosenMatch.suggestions);
          const bestSuggestion = chosenMatch.name;
          setNameSuggestion(bestSuggestion);

          if (!form.getValues("name") || prefilledValues?.name) {
            form.setValue("name", bestSuggestion);
          }
          // Apply barcode cover directly only when the form does not already
          // carry the cover selected in the quick-scan step.
          if (chosenMatch.coverUrl && !form.getValues("imageUrl")) {
            form.setValue("imageUrl", chosenMatch.coverUrl, {
              shouldDirty: true,
            });
          }
          fetchMetadataPreview(metadataTitle || bestSuggestion, barcode, true);
        } else {
          setMatches([]);
          setSelectedMatch(null);

          if (
            data?.suggestions &&
            Array.isArray(data.suggestions) &&
            data.suggestions.length > 0
          ) {
            setSuggestions(data.suggestions);
            const bestSuggestion = displayName || data.suggestions[0];
            setNameSuggestion(bestSuggestion);

            if (!form.getValues("name") || prefilledValues?.name) {
              form.setValue("name", bestSuggestion);
            }
            // Apply barcode cover from first match if available and no image set
            const firstMatchCover = data.matches?.[0]?.coverUrl || null;
            if (firstMatchCover && !form.getValues("imageUrl")) {
              form.setValue("imageUrl", firstMatchCover, { shouldDirty: true });
            }
            fetchMetadataPreview(
              metadataTitle || bestSuggestion,
              barcode,
              true,
            );
          } else if (displayName) {
            setSuggestions(
              data.suggestions?.length ? data.suggestions : [displayName],
            );
            setNameSuggestion(displayName);

            if (!form.getValues("name") || prefilledValues?.name) {
              form.setValue("name", displayName);
            }
            // Apply barcode cover from first match if available and no image set
            const firstMatchCover = data.matches?.[0]?.coverUrl || null;
            if (firstMatchCover && !form.getValues("imageUrl")) {
              form.setValue("imageUrl", firstMatchCover, {
                shouldDirty: true,
              });
            }
            fetchMetadataPreview(metadataTitle || displayName, barcode, true);
          } else {
            setSuggestions([]);
            setNameSuggestion(null);
          }
        }
      } catch (error) {
        rawLog.error("Erreur de recherche:", error);
        setSuggestions([]);
        setNameSuggestion(null);
        setMatches([]);
        setSelectedMatch(null);
        setGuessedShelfId(null);
      }
    },
    [
      form,
      activeShelfType,
      fetchMetadataPreview,
      shelves,
      shelfId,
      prefilledValues,
    ],
  );

  // Latest-callback refs. Assigned after commit — writing a ref during render
  // is not allowed — which is early enough: the only readers are post-commit
  // microtasks in the session-bootstrap effect below.
  const handleBarcodeChangeRef = useRef(handleBarcodeChange);
  const fetchMetadataPreviewRef = useRef(fetchMetadataPreview);
  useEffect(() => {
    handleBarcodeChangeRef.current = handleBarcodeChange;
    fetchMetadataPreviewRef.current = fetchMetadataPreview;
  });

  const handleLogoChange = async (file: File | string | null) => {
    if (file != null) {
      if (file instanceof File) {
        if (!file.type.startsWith("image/")) {
          toast.error(t("items.invalidImageFile"));
          form.setValue("imageUrl", null);
          setUserPickedCoverUrl(null);
          return;
        }
        setUserPickedCoverUrl(null);
        form.setValue("imageUrl", file);
      } else {
        setUserPickedCoverUrl(file);
        form.setValue("imageUrl", file);
      }
      // Une image envoyée ou collée est un choix explicite : le moteur ne doit
      // plus la remplacer au prochain rafraîchissement (`coverMode.ts`).
      form.setValue("coverMode", "pinned", { shouldDirty: true });
    } else {
      setUserPickedCoverUrl(null);
      form.setValue("imageUrl", null);
    }
  };

  const lookupReceivableCandidates = useCallback(
    async (query: {
      printKey?: string | null;
      barcode?: string | null;
    }): Promise<ReceivableShelfItem[]> => {
      if (receivableItems.length > 0) return [...receivableItems];
      const printKey = query.printKey?.trim();
      const barcode = query.barcode?.trim();
      if (!printKey && !barcode) return [];
      try {
        const { data } = await axios.get<ReceivableShelfItem[]>("/api/items", {
          params: barcode
            ? { q: barcode, barcodeExact: "true", includeMetadata: "false" }
            : { q: printKey, includeMetadata: "false" },
        });
        return Array.isArray(data) ? data : [];
      } catch {
        return [];
      }
    },
    [receivableItems],
  );

  const finishCreateSubmit = useCallback(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async (updatedItem: any, valuesShelfId: string) => {
      await onSubmit(updatedItem);
      if (itemId) {
        void invalidateItemQueries(queryClient, itemId, [
          shelfId,
          valuesShelfId,
        ]);
      }
      onClose();
    },
    [itemId, onClose, onSubmit, queryClient, shelfId],
  );

  const handleSubmit = async (values: FormValues) => {
    setIsSubmitting(true);
    try {
      // Keep the Affiche pick URL as-is (Booknode CDN stays Booknode). Do not
      // rewrite to a same-role `/uploads` twin — that made Enregistrer stick the
      // BDovore row after reopen. Proxy fetch is budgeted in localize + API.
      const imageUrl = await localizeImageFieldForSubmit(values.imageUrl);
      const backgroundImageUrl = await localizeImageFieldForSubmit(
        values.backgroundImageUrl,
        { trim: false },
      );
      const backImageUrl = await localizeImageFieldForSubmit(
        values.backImageUrl,
        { trim: false },
      );
      const topImageUrl = await localizeImageFieldForSubmit(
        values.topImageUrl,
        { trim: false },
      );
      const endImageUrl = await localizeImageFieldForSubmit(
        values.endImageUrl,
        { trim: false },
      );
      const spineImageUrl = await localizeImageFieldForSubmit(
        values.spineImageUrl,
        { trim: false },
      );

      const {
        purchasePrice,
        absencePrice,
        gradeHouse,
        gradeLabel,
        gradeCertNo,
        gradedAt,
        absenceReason,
        absenceSince,
        absenceRecipient,
        absenceSource,
        absenceCarrier,
        absenceTracking,
        absenceOrderRef,
        absenceOrderUrl,
        absenceNote,
        absenceExpectedAt,
        purchasedAt,
        ...restValues
      } = values;

      // Form payload forwarded to the parent's onSubmit. It carries a scalar
      // `shelfId` (and a raw `id`), which Prisma's *checked* create/update input
      // types don't accept (they expect `shelf: { connect }`); the parent
      // adapts it before hitting Prisma. `any` is load-bearing at that boundary.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const updatedItem: any = {
        ...restValues,
        id: item ? item?.id : undefined,
        ...coverFieldsForSubmit({
          imageUrl,
          coverMode: restValues.coverMode,
          imageTouched:
            form.getFieldState("imageUrl").isDirty ||
            (values.imageUrl !== (item?.imageUrl ?? null) &&
              values.imageUrl !== afficheSelectedCoverUrl),
        }),
        backgroundImageUrl: backgroundImageUrl,
        backImageUrl: backImageUrl ?? null,
        spineImageUrl: spineImageUrl ?? null,
        topImageUrl: topImageUrl ?? null,
        endImageUrl: endImageUrl ?? null,
        purchasePriceCents: parsePriceCents(purchasePrice),
        purchasedAt: purchasedAt?.trim() || null,
        absenceReason: absenceReason?.trim() || null,
        absenceSince: absenceSince?.trim() || null,
        absenceRecipient: absenceRecipient?.trim() || null,
        absenceSource: absenceSource?.trim() || null,
        absenceCarrier: absenceCarrier?.trim() || null,
        absenceTracking: absenceTracking?.trim() || null,
        absenceOrderRef: absenceOrderRef?.trim() || null,
        absenceOrderUrl: absenceOrderUrl?.trim() || null,
        absenceNote: absenceNote?.trim() || null,
        absencePriceCents: parsePriceCents(absencePrice),
        absenceExpectedAt: absenceExpectedAt?.trim() || null,
        gradeHouse: gradeHouse?.trim() || null,
        gradeLabel: gradeLabel?.trim() || null,
        gradeCertNo: gradeCertNo?.trim() || null,
        gradedAt: gradedAt?.trim() || null,
        // Create-from-scan: persist the preview so the item page keeps gallery /
        // facts while background enrichment runs (otherwise only the chosen cover survives).
        // Print identity must travel with the create (ScanFAB / PrintPicker) —
        // local catalogue adapters resolve only by printKey, never by name.
        ...(item
          ? {}
          : {
              metadataPreview:
                fetchedMetadata ?? prefilledValues?.metadataPreview ?? null,
              ...(prefilledValues?.printKey
                ? { printKey: prefilledValues.printKey }
                : {}),
              ...(prefilledValues?.skuKey
                ? {
                    kind: "sealed",
                    skuKey: prefilledValues.skuKey,
                    skuName: prefilledValues.name ?? undefined,
                    skuLanguage: prefilledValues.language ?? undefined,
                  }
                : {}),
              ...(prefilledValues?.language
                ? { language: prefilledValues.language }
                : {}),
              ...(prefilledValues?.setCode
                ? { setCode: prefilledValues.setCode }
                : {}),
            }),
      };

      if (!item) {
        const createQuery = {
          printKey: prefilledValues?.printKey ?? null,
          variant: values.variant ?? prefilledValues?.variant ?? null,
          language: prefilledValues?.language ?? null,
          setCode: prefilledValues?.setCode ?? null,
          barcode: values.barcode?.trim() || null,
        };
        const candidates = await lookupReceivableCandidates(createQuery);
        const match = resolveReceivableForCreate(candidates, createQuery);
        if (match) {
          setAwaitedPrompt({ match, payload: updatedItem });
          return;
        }
      }

      await finishCreateSubmit(updatedItem, values.shelfId);
    } catch (error) {
      if (!isAbortError(error)) {
        rawLog.error("Error submitting form:", error);
        toast.error(t("items.saveFailed"));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const confirmReceiveAwaited = useCallback(async () => {
    if (!awaitedPrompt) return;
    setIsReceivingAwaited(true);
    try {
      const updated = await saveItem({
        id: awaitedPrompt.match.id,
        presence: "owned",
        currentShelfId: shelfId,
      } as Parameters<typeof saveItem>[0]);
      await invalidateItemQueries(queryClient, updated.id, [
        shelfId,
        updated.shelfId,
      ]);
      toast.success(t("scanner.receiveSuccess"));
      setAwaitedPrompt(null);
      onClose();
    } catch (error) {
      if (!isAbortError(error)) {
        rawLog.error(error);
        toast.error(t("scanner.receiveFailed"));
      }
    } finally {
      setIsReceivingAwaited(false);
    }
  }, [awaitedPrompt, onClose, queryClient, shelfId, t]);

  const confirmAddAsNewAwaited = useCallback(async () => {
    if (!awaitedPrompt) return;
    const { payload } = awaitedPrompt;
    setAwaitedPrompt(null);
    setIsSubmitting(true);
    try {
      await finishCreateSubmit(payload, String(payload.shelfId || shelfId));
    } catch (error) {
      if (!isAbortError(error)) {
        rawLog.error("Error submitting form:", error);
        toast.error(t("items.saveFailed"));
      }
    } finally {
      setIsSubmitting(false);
    }
  }, [awaitedPrompt, finishCreateSubmit, shelfId, t]);

  const handleDelete = async () => {
    if (!item?.id) return;
    setIsDeleting(true);
    try {
      await mutateDelete(item.id);
    } finally {
      setIsDeleting(false);
    }
  };

  const [removingMediaUrl, setRemovingMediaUrl] = useState<string | null>(null);

  const handleRemoveMediaImage = useCallback(
    async (url: string, field: MediaImageField = "imageUrl") => {
      const target = url.trim();
      if (!target || removingMediaUrl) return;
      setRemovingMediaUrl(target);

      const clearLocalSelection = (nextCover: string | null) => {
        const current = form.getValues(field);
        if (
          typeof current === "string" &&
          urlsReferToSameLocalizedImage(current, target)
        ) {
          form.setValue(field, field === "imageUrl" ? nextCover : null, {
            shouldDirty: true,
          });
        }
        if (
          userPickedCoverUrl &&
          urlsReferToSameLocalizedImage(userPickedCoverUrl, target)
        ) {
          setUserPickedCoverUrl(nextCover);
        }
      };

      try {
        if (!itemId) {
          setFetchedMetadata((previous) => {
            if (!previous) return previous;
            const attachments = filterAttachmentsRemovingUrl(
              previous.attachments ?? [],
              target,
            );
            const nextImageUrl =
              previous.imageUrl &&
              urlsReferToSameLocalizedImage(previous.imageUrl, target)
                ? (attachments.find((attachment) =>
                    ["cover", "artwork", "image"].includes(attachment.type),
                  )?.url ?? null)
                : (previous.imageUrl ?? null);
            clearLocalSelection(nextImageUrl);
            return {
              ...previous,
              attachments,
              imageUrl: nextImageUrl ?? undefined,
            };
          });
          toast.success(t("items.editTabs.removeImageSuccess"));
          return;
        }

        const response = await removeItemMediaImage(itemId, target, shelfId);
        if (response.item) {
          await syncItemQueries(queryClient, response.item, [shelfId]);
        }
        if (response.clearedCover || field === "imageUrl") {
          const current = form.getValues("imageUrl");
          if (
            typeof current === "string" &&
            urlsReferToSameLocalizedImage(current, target)
          ) {
            form.setValue("imageUrl", response.nextImageUrl, {
              shouldDirty: true,
            });
          }
        }
        // Un dos / une tranche choisis sur l'image retirée reviennent en auto.
        for (const boxField of Object.values(SIDE_IMAGE_FIELDS)) {
          const current = form.getValues(boxField);
          if (
            typeof current === "string" &&
            urlsReferToSameLocalizedImage(current, target)
          ) {
            form.setValue(boxField, null, { shouldDirty: true });
          }
        }
        if (response.clearedBackground || field === "backgroundImageUrl") {
          const current = form.getValues("backgroundImageUrl");
          if (
            typeof current === "string" &&
            urlsReferToSameLocalizedImage(current, target)
          ) {
            form.setValue(
              "backgroundImageUrl",
              response.nextBackgroundImageUrl,
              { shouldDirty: true },
            );
          }
        }
        if (
          userPickedCoverUrl &&
          urlsReferToSameLocalizedImage(userPickedCoverUrl, target)
        ) {
          setUserPickedCoverUrl(response.nextImageUrl);
        }
        setFetchedMetadata((previous) => {
          if (!previous) return previous;
          return {
            ...previous,
            attachments: filterAttachmentsRemovingUrl(
              previous.attachments ?? [],
              target,
            ),
            imageUrl:
              previous.imageUrl &&
              urlsReferToSameLocalizedImage(previous.imageUrl, target)
                ? (response.nextImageUrl ?? undefined)
                : previous.imageUrl,
          };
        });
        toast.success(t("items.editTabs.removeImageSuccess"));
      } catch (error) {
        if (!isAbortError(error)) {
          rawLog.error("Error removing media image:", error);
          toast.error(t("items.editTabs.removeImageFailed"));
        }
      } finally {
        setRemovingMediaUrl(null);
      }
    },
    [
      form,
      itemId,
      queryClient,
      removingMediaUrl,
      shelfId,
      t,
      userPickedCoverUrl,
    ],
  );

  const handleClose = () => {
    reset();
    cancelMetadataRequests();
    setSuggestions([]);
    setNameSuggestion(null);
    setActiveTab(defaultTab || "general");
    setSessionState(null);
    setFetchedMetadata(null);
    lastInitializedShelfIdRef.current = null;
    onClose();
  };

  useEffect(() => {
    if (!sessionState) return;

    reset(sessionState.init.formValues);
    lastInitializedShelfIdRef.current =
      sessionState.init.lastInitializedShelfId;

    const asyncInit = sessionState.init.asyncInit;
    if (!asyncInit) return;

    void Promise.resolve().then(() => {
      if (asyncInit.kind === "barcode") {
        return handleBarcodeChangeRef.current(asyncInit.barcode);
      }
      fetchMetadataPreviewRef.current(asyncInit.name, "");
    });
    // Bootstrap only when the modal session identity changes. Do not depend on
    // fetchMetadataPreview / handleBarcodeChange — those recreate when the
    // selected shelf type changes and would reset shelfId mid-edit.
  }, [sessionState, reset]);

  // Re-fetch metadata preview when shelf/platform changes.
  useEffect(() => {
    if (!isOpen || !sessionState?.key || !lastInitializedShelfIdRef.current)
      return;
    if (currentShelfId !== lastInitializedShelfIdRef.current) {
      lastInitializedShelfIdRef.current = currentShelfId;
      const name = form.getValues("name");
      const barcode = form.getValues("barcode") || "";
      if (name) {
        fetchMetadataPreview(name, barcode, true);
      }
    }
  }, [currentShelfId, isOpen, sessionState?.key, fetchMetadataPreview, form]);

  // Barcode-prefilled items can initialize before shelves are loaded. Once the
  // shelf type/platform is known, fetch the full metadata image set.
  useEffect(() => {
    if (
      !isOpen ||
      item ||
      !activeShelfType ||
      fetchedMetadata ||
      isFetchingMetadata
    ) {
      return;
    }

    const name = form.getValues("name") || prefilledValues?.name || "";
    const barcode = form.getValues("barcode") || prefilledValues?.barcode || "";
    if (!name.trim()) return;

    const requestKey = [
      activeShelfType,
      activeShelf?.name || "",
      name.trim().toLowerCase(),
      barcode.trim(),
    ].join("|");

    if (prefilledPreviewRequestRef.current === requestKey) return;
    prefilledPreviewRequestRef.current = requestKey;
    fetchMetadataPreview(name, barcode, false);
  }, [
    activeShelf?.name,
    activeShelfType,
    fetchedMetadata,
    fetchMetadataPreview,
    form,
    isFetchingMetadata,
    isOpen,
    item,
    prefilledValues?.barcode,
    prefilledValues?.name,
  ]);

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
              {/* Sidebar for tabs (when editing, when metadata available, or when coming from a scan) */}
              {hasCoverTab && (
                <div className="w-[calc(100%-2rem)] mx-auto mt-3 bg-zinc-200/50 dark:bg-zinc-900/60 border border-border/60 p-1 flex gap-1 rounded-xl shrink-0 overflow-x-auto backdrop-blur-md">
                  <button
                    type="button"
                    onClick={() => setActiveTab("general")}
                    className={cn(
                      "group flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg select-none cursor-pointer whitespace-nowrap transition-all flex-1 border border-transparent",
                      activeTab === "general"
                        ? "bg-white text-zinc-950 dark:bg-zinc-800 dark:text-zinc-50 shadow-sm border-zinc-200/50 dark:border-zinc-700/50"
                        : "text-muted-foreground hover:text-foreground hover:bg-zinc-300/30 dark:hover:bg-zinc-800/40",
                    )}
                  >
                    <Settings
                      className={cn(
                        "size-4 shrink-0 transition-all duration-500 ease-out group-hover:rotate-45",
                        activeTab === "general"
                          ? "text-amber-500"
                          : "text-muted-foreground group-hover:text-amber-500",
                      )}
                    />
                    <span className="hidden sm:inline">
                      {t("items.editTabs.general")}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab("poster")}
                    className={cn(
                      "group flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg select-none cursor-pointer whitespace-nowrap transition-all flex-1 border border-transparent",
                      activeTab === "poster"
                        ? "bg-white text-zinc-950 dark:bg-zinc-800 dark:text-zinc-50 shadow-sm border-zinc-200/50 dark:border-zinc-700/50"
                        : "text-muted-foreground hover:text-foreground hover:bg-zinc-300/30 dark:hover:bg-zinc-800/40",
                    )}
                  >
                    <ImageIcon
                      className={cn(
                        "size-4 shrink-0 transition-all duration-500 ease-out group-hover:scale-110 group-hover:rotate-3",
                        activeTab === "poster"
                          ? "text-emerald-500"
                          : "text-muted-foreground group-hover:text-emerald-500",
                      )}
                    />
                    <span className="hidden sm:inline">
                      {t("items.editTabs.poster")}
                    </span>
                  </button>

                  {(
                    [
                      showBackTab && (["back", BookOpen] as const),
                      showSpineTab && (["spine", PanelLeft] as const),
                      showTopTab && (["top", PanelTop] as const),
                      showEndTab && (["end", PanelTop] as const),
                    ].filter(Boolean) as (readonly [
                      SideImageTab,
                      typeof BookOpen,
                    ])[]
                  ).map(([tab, TabIcon]) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setActiveTab(tab)}
                      className={cn(
                        "group flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg select-none cursor-pointer whitespace-nowrap transition-all flex-1 border border-transparent",
                        activeTab === tab
                          ? "bg-white text-zinc-950 dark:bg-zinc-800 dark:text-zinc-50 shadow-sm border-zinc-200/50 dark:border-zinc-700/50"
                          : "text-muted-foreground hover:text-foreground hover:bg-zinc-300/30 dark:hover:bg-zinc-800/40",
                      )}
                    >
                      <TabIcon
                        className={cn(
                          "size-4 shrink-0",
                          activeTab === tab
                            ? "text-violet-500"
                            : "text-muted-foreground group-hover:text-violet-500",
                        )}
                      />
                      <span className="hidden sm:inline">
                        {t(`items.editTabs.${tab}`)}
                      </span>
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={() => setActiveTab("background")}
                    className={cn(
                      "group flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg select-none cursor-pointer whitespace-nowrap transition-all flex-1 border border-transparent",
                      activeTab === "background"
                        ? "bg-white text-zinc-950 dark:bg-zinc-800 dark:text-zinc-50 shadow-sm border-zinc-200/50 dark:border-zinc-700/50"
                        : "text-muted-foreground hover:text-foreground hover:bg-zinc-300/30 dark:hover:bg-zinc-800/40",
                    )}
                  >
                    <ImageIcon
                      className={cn(
                        "size-4 shrink-0 transition-all duration-500 ease-out group-hover:-rotate-6 group-hover:scale-105",
                        activeTab === "background"
                          ? "text-blue-500"
                          : "text-muted-foreground group-hover:text-blue-500",
                      )}
                    />
                    <span className="hidden sm:inline">
                      {t("items.editTabs.background")}
                    </span>
                  </button>
                </div>
              )}

              {/* Tab content */}
              <div className="flex-1 overflow-y-auto p-4 md:p-6 min-h-0">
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
                            <Select
                              value={field.value}
                              onValueChange={field.onChange}
                            >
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
                                  placeholder={t(
                                    itemsBarcodePlaceholderKey(shelfType),
                                  )}
                                  {...field}
                                  onChange={(e) => {
                                    field.onChange(e);
                                    debounce(() =>
                                      handleBarcodeChange(e.target.value),
                                    );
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
                                        form.setValue(
                                          "imageUrl",
                                          m.coverUrl || null,
                                          { shouldDirty: true },
                                        );
                                        form.setValue(
                                          "backgroundImageUrl",
                                          null,
                                          { shouldDirty: true },
                                        );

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

                                    const metadata =
                                      filterMetadataForShelfPlatform(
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
                                      const seeded =
                                        collectMetadataTitleSuggestions(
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
                                      field.value ||
                                        form.getValues("name") ||
                                        "",
                                    );
                                  }}
                                  onBlur={() => {
                                    field.onBlur();
                                    setTimeout(
                                      () => setShowDropdown(false),
                                      200,
                                    );
                                  }}
                                />

                                {isFetchingMetadata && (
                                  <Loader2 className="absolute right-3.5 size-4 animate-spin text-muted-foreground z-10" />
                                )}
                              </div>

                              {displayedNameSuggestions.length > 0 && (
                                <div className="absolute top-full left-0 right-0 mt-1 bg-popover border border-border/60 rounded-xl shadow-lg max-h-48 overflow-y-auto z-50 py-1 divide-y divide-border/30 animate-in fade-in slide-in-from-top-1 duration-100">
                                  {displayedNameSuggestions.map(
                                    (suggestion) => (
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
                                    ),
                                  )}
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
                                {itemConditionsForShelfType(
                                  activeShelfType,
                                ).map((condition) => {
                                  const isActive = field.value === condition;
                                  return (
                                    <ToggleGroupItem
                                      key={condition}
                                      value={condition}
                                      aria-label={condition}
                                      className={cn(
                                        "flex flex-auto py-2.5 px-3 gap-1.5 text-xs font-bold rounded-lg transition-all duration-200 border border-transparent hover:bg-zinc-100/50 dark:hover:bg-zinc-800/30 text-muted-foreground cursor-pointer select-none",
                                        isActive
                                          ? conditionToggleActiveClass(
                                              condition,
                                            )
                                          : "bg-transparent hover:text-foreground",
                                      )}
                                    >
                                      <ConditionIcon condition={condition} />
                                      <span className="shrink-0 font-medium">
                                        {t(`items.conditions.${condition}`)}
                                      </span>
                                    </ToggleGroupItem>
                                  );
                                })}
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
                                {(["standard", "shiny"] as const).map(
                                  (option) => (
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
                                  ),
                                )}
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
                            urlPlaceholderText={t(
                              "items.editTabs.urlPlaceholder",
                            )}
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
                              document
                                .getElementById("poster-file-upload")
                                ?.click()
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
                              .slice(
                                (currentPosterPage - 1) * 12,
                                currentPosterPage * 12,
                              )
                              .map((img, i) => {
                                const selectedCoverUrl =
                                  pendingUploadPreviewUrl ??
                                  afficheSelectedCoverUrl;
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
                                  const nextMode = isAppChoice
                                    ? "auto"
                                    : "pinned";
                                  form.setValue("coverMode", nextMode, {
                                    shouldDirty: true,
                                  });
                                  setUserPickedCoverUrl(
                                    isAppChoice ? null : img.url,
                                  );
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
                                      (img.galleryProvider
                                        ? [img.galleryProvider]
                                        : [])
                                    }
                                    detail={img.galleryDetail}
                                    proofUrl={
                                      "proofUrl" in img ? img.proofUrl : null
                                    }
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
                                      void handleRemoveMediaImage(
                                        img.url,
                                        "imageUrl",
                                      )
                                    }
                                    removing={removingMediaUrl === img.url}
                                    cropTitle={t("items.cropImage.action")}
                                    removeTitle={t(
                                      "items.editTabs.removeImage",
                                    )}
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
                                }) ||
                                  `Page ${currentPosterPage} sur ${totalPosterPages}`}
                              </span>
                              <div className="flex gap-2">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={currentPosterPage === 1}
                                  onClick={() =>
                                    setPosterPage((prev) =>
                                      Math.max(prev - 1, 1),
                                    )
                                  }
                                  className="h-8 text-xs rounded-lg cursor-pointer"
                                >
                                  {t("common.previous") || "Précédent"}
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={
                                    currentPosterPage >= totalPosterPages
                                  }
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
                              document
                                .getElementById("background-file-upload")
                                ?.click()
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
                              .slice(
                                (currentBgPage - 1) * 12,
                                currentBgPage * 12,
                              )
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
                                      (img.galleryProvider
                                        ? [img.galleryProvider]
                                        : [])
                                    }
                                    detail={img.galleryDetail}
                                    proofUrl={
                                      "proofUrl" in img ? img.proofUrl : null
                                    }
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
                                    removeTitle={t(
                                      "items.editTabs.removeImage",
                                    )}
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
                                }) ||
                                  `Page ${currentBgPage} sur ${totalBgPages}`}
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
                                    setBgPage((prev) =>
                                      Math.min(prev + 1, totalBgPages),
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
