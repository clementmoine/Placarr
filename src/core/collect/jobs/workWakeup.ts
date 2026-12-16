import { setMaxListeners } from "node:events";

import { sleep } from "@/lib/async";
import { openPgListener } from "@/lib/db/pgListener";
import { prisma } from "@/lib/db/prisma";
import { createLog } from "@/lib/log";

const log = createLog("WorkWakeup");

const WORK_AVAILABLE_CHANNEL = "placarr_background_work";

/**
 * Interrogation de secours pendant que l'écoute fonctionne. Elle ne sert plus
 * qu'aux notifications perdues et aux reports lointains : 30 s de retard y
 * sont sans effet, et le repos tombe à deux requêtes par minute et par slot.
 */
export const FALLBACK_POLL_MS = 30_000;

/** Une minuterie Node peut partir une milliseconde trop tôt. */
const TIMER_MARGIN_MS = 5;
const MAX_RECONNECT_MS = 30_000;

/**
 * Prévient les workers qu'un job est prenable, maintenant ou à `runAfter`.
 *
 * L'attente est calculée par Postgres, seule horloge que la prise regarde :
 * un job daté par Node peut être en avance de quelques millisecondes, et un
 * worker réveillé trop tôt ne le verrait pas. Un échec ne remonte jamais :
 * l'interrogation de secours trouvera le job.
 */
export async function notifyWorkAvailable(
  runAfter: Date = new Date(0),
  channel: string = WORK_AVAILABLE_CHANNEL,
): Promise<void> {
  try {
    await prisma.$executeRaw`
      SELECT pg_notify(${channel}, GREATEST(0, CEIL(
        ${runAfter.getTime()}::double precision
        - EXTRACT(EPOCH FROM clock_timestamp()) * 1000
      ))::bigint::text)
    `;
  } catch (error) {
    log.warn("Réveil des workers non envoyé", error);
  }
}

export type WorkWakeup = {
  /** À lire AVANT de prendre : un réveil arrivé pendant la prise compte. */
  signal: () => AbortSignal;
  /** Attend le prochain réveil depuis `signal`, ou l'interrogation suivante. */
  wait: (signal: AbortSignal) => Promise<void>;
  wake: () => void;
  /** Réveille tout le monde une dernière fois et ferme l'écoute. */
  close: () => void;
};

/**
 * Réveil des slots d'un worker. Tant que l'écoute est tombée, les slots
 * interrogent la file toutes les `pollMs` ; l'écoute se rouvre seule.
 */
export function startWorkWakeup(options: {
  pollMs: number;
  channel?: string;
  openListener?: typeof openPgListener;
}): WorkWakeup {
  const { pollMs } = options;
  const channel = options.channel ?? WORK_AVAILABLE_CHANNEL;
  const openListener = options.openListener ?? openPgListener;
  const fallbackMs = Math.max(pollMs, FALLBACK_POLL_MS);

  let listening = false;
  let closed = false;
  let failures = 0;
  let listener: { close: () => void } | undefined;
  let reconnectTimer: NodeJS.Timeout | undefined;
  const dueTimers = new Set<NodeJS.Timeout>();

  const nextRound = () => {
    const round = new AbortController();
    // Chaque slot en attente s'y abonne : leur nombre n'est pas une fuite.
    setMaxListeners(0, round.signal);
    return round;
  };
  let round = nextRound();

  const wake = () => {
    if (closed) return;
    const previous = round;
    round = nextRound();
    previous.abort();
  };

  const onNotification = (payload: string) => {
    const delayMs = Number(payload) || 0;
    if (delayMs <= 0) return wake();
    // Plus loin que l'interrogation de secours : c'est elle qui le prendra.
    if (delayMs > fallbackMs) return;
    const timer = setTimeout(() => {
      dueTimers.delete(timer);
      wake();
    }, delayMs + TIMER_MARGIN_MS);
    timer.unref();
    dueTimers.add(timer);
  };

  const connect = () => {
    listener = openListener(channel, {
      onListening: () => {
        if (failures > 0) log.info("Écoute de la file rétablie");
        failures = 0;
        listening = true;
        // Rattrape ce qui a été enfilé pendant que personne n'écoutait.
        wake();
      },
      onNotification,
      onClosed: (error) => {
        if (closed) return;
        if (failures === 0) {
          log.warn(
            `Écoute de la file perdue, interrogation toutes les ${pollMs} ms`,
            error,
          );
        }
        listening = false;
        const delayMs = Math.min(1_000 * 2 ** failures, MAX_RECONNECT_MS);
        failures += 1;
        reconnectTimer = setTimeout(connect, delayMs);
        reconnectTimer.unref();
        // Les slots endormis pour 30 s repassent à l'interrogation rapprochée.
        wake();
      },
    });
  };
  connect();

  return {
    signal: () => round.signal,
    wait: async (signal) => {
      if (closed) return;
      await sleep(listening ? fallbackMs : pollMs, signal).catch(
        () => undefined,
      );
    },
    wake,
    close: () => {
      if (closed) return;
      wake();
      closed = true;
      round.abort();
      clearTimeout(reconnectTimer);
      for (const timer of dueTimers) clearTimeout(timer);
      dueTimers.clear();
      listener?.close();
    },
  };
}
