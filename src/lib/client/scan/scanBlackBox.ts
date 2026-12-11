/**
 * Boîte noire du scan : les dernières étapes d'une session de scan, notées
 * dans le stockage du navigateur, qui survit à la page.
 *
 * Quand iOS tue la page (mémoire dépassée : « Un problème récurrent est
 * survenu »), aucun code ne tourne plus ; au chargement suivant, une session
 * restée ouverte dit à quelle étape le scan est mort. Elle est rendue une seule
 * fois puis effacée. Jamais une erreur pour le scan : un stockage refusé
 * désactive seulement la boîte noire.
 */

export const SCAN_BLACK_BOX_MAX_CRUMBS = 40;
const STORAGE_KEY = "placarr.scan.blackbox";

export type ScanCrumbDetail = Record<string, string | number | boolean | null>;

export type ScanCrumb = { at: number; step: string; detail?: ScanCrumbDetail };

export type ScanBlackBoxRecord = {
  startedAt: number;
  open: boolean;
  userAgent: string;
  crumbs: ScanCrumb[];
};

type Store = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};

export function createScanBlackBox(
  store: Store | null,
  now: () => number = Date.now,
  userAgent = "",
) {
  let current: ScanBlackBoxRecord | null = null;

  const read = (): ScanBlackBoxRecord | null => {
    try {
      const raw = store?.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as ScanBlackBoxRecord) : null;
    } catch {
      return null;
    }
  };
  const write = (record: ScanBlackBoxRecord) => {
    try {
      store?.setItem(STORAGE_KEY, JSON.stringify(record));
    } catch {
      // Stockage plein ou refusé : la boîte noire se tait, le scan continue.
    }
  };
  const remove = () => {
    try {
      store?.removeItem(STORAGE_KEY);
    } catch {
      // Idem.
    }
  };

  return {
    /** La session laissée ouverte par une page morte, rendue une fois. */
    takeCrashed(): ScanBlackBoxRecord | null {
      if (current) return null;
      const stored = read();
      if (!stored?.open) return null;
      remove();
      return stored;
    },
    open() {
      const at = now();
      current = { startedAt: at, open: true, userAgent, crumbs: [] };
      current.crumbs.push({ at, step: "open" });
      write(current);
    },
    crumb(step: string, detail?: ScanCrumbDetail) {
      if (!current) return;
      current.crumbs.push(
        detail ? { at: now(), step, detail } : { at: now(), step },
      );
      if (current.crumbs.length > SCAN_BLACK_BOX_MAX_CRUMBS) {
        current.crumbs.splice(
          0,
          current.crumbs.length - SCAN_BLACK_BOX_MAX_CRUMBS,
        );
      }
      write(current);
    },
    /** Fermeture propre (scan fermé, page quittée) : rien à rapporter. */
    close() {
      current = null;
      remove();
    },
  };
}

function browserStore(): Store | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

let shared: ReturnType<typeof createScanBlackBox> | null = null;

/** La boîte noire de cet onglet. */
export function scanBlackBox() {
  shared ??= createScanBlackBox(
    browserStore(),
    Date.now,
    typeof navigator === "undefined" ? "" : navigator.userAgent,
  );
  return shared;
}
