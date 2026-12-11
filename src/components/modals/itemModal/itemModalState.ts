import type { useItemModalSetup } from "./useItemModalSetup";
import type { useItemModalSession } from "./useItemModalSession";
import type { useItemModalFaces } from "./useItemModalFaces";
import type { useItemModalCovers } from "./useItemModalCovers";
import type { useItemModalSubmit } from "./useItemModalSubmit";
import type { useItemModalLifecycle } from "./useItemModalLifecycle";
import type { ItemModalBase } from "./itemModalTypes";

/** Tout ce que la modale lit : les props puis ce que rend chaque hook, dans l'ordre. */
export type ItemModalState = ItemModalBase &
  ReturnType<typeof useItemModalSetup> &
  ReturnType<typeof useItemModalSession> &
  ReturnType<typeof useItemModalFaces> &
  ReturnType<typeof useItemModalCovers> &
  ReturnType<typeof useItemModalSubmit> &
  ReturnType<typeof useItemModalLifecycle>;
