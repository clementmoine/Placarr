/**
 * Établissement de connexion borné (ADR-039).
 *
 * Le délai d'axios couvre toute la requête : un host dont le DNS ne répond
 * pas, ou qui ignore la connexion TCP, faisait attendre la source jusqu'au
 * garde-fou de la file (20 s), sans jamais compter comme une panne. Ici, ce
 * qui précède le premier octet utile (DNS, TCP, TLS) a son propre délai :
 * passé ce délai, la requête échoue avec {@link CONNECT_TIMEOUT_CODE} et le
 * host est tenu pour injoignable.
 */
import http from "node:http";
import https from "node:https";
import type { Duplex } from "node:stream";

/** Délai pour établir une connexion (DNS + TCP + TLS). */
export const HTTP_CONNECT_TIMEOUT_MS = 5_000;

/** Code d'erreur d'une connexion qui ne s'est pas établie dans le délai. */
export const CONNECT_TIMEOUT_CODE = "ECONNECTTIMEOUT";

/** Échecs où le host n'a pas pu être joint du tout (aucune réponse possible). */
const HOST_UNREACHABLE_CODES = new Set([
  "ENOTFOUND",
  "EAI_AGAIN",
  "ECONNREFUSED",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ETIMEDOUT",
  CONNECT_TIMEOUT_CODE,
]);

/**
 * Vrai quand la requête n'a jamais atteint le host : nom introuvable,
 * connexion refusée ou jamais établie. Un host lent (délai global), une
 * connexion coupée en route ou une réponse, même 5xx, n'en sont pas.
 */
export function isHostUnreachableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: unknown; response?: unknown };
  if (e.response) return false;
  return typeof e.code === "string" && HOST_UNREACHABLE_CODES.has(e.code);
}

function guardConnection(socket: Duplex, timeoutMs: number, event: string) {
  const timer = setTimeout(() => {
    socket.destroy(
      Object.assign(new Error(`Connexion non établie en ${timeoutMs} ms`), {
        code: CONNECT_TIMEOUT_CODE,
      }),
    );
  }, timeoutMs);
  if (typeof timer.unref === "function") timer.unref();
  const clear = () => clearTimeout(timer);
  socket.once(event, clear);
  socket.once("close", clear);
  socket.once("error", clear);
  return socket;
}

type CreateConnection = (
  options: unknown,
  callback?: (error: Error | null, socket: Duplex) => void,
) => Duplex;

export class ConnectTimeoutHttpAgent extends http.Agent {
  constructor(private readonly connectTimeoutMs = HTTP_CONNECT_TIMEOUT_MS) {
    super({ keepAlive: true });
  }

  override createConnection: CreateConnection = (options, callback) =>
    guardConnection(
      (
        http.Agent.prototype.createConnection as unknown as CreateConnection
      ).call(this, options, callback),
      this.connectTimeoutMs,
      "connect",
    );
}

export class ConnectTimeoutHttpsAgent extends https.Agent {
  constructor(private readonly connectTimeoutMs = HTTP_CONNECT_TIMEOUT_MS) {
    super({ keepAlive: true });
  }

  override createConnection: CreateConnection = (options, callback) =>
    guardConnection(
      (
        https.Agent.prototype.createConnection as unknown as CreateConnection
      ).call(this, options, callback),
      this.connectTimeoutMs,
      "secureConnect",
    );
}

/** Agents partagés de la couche HTTP (un pool de connexions par process). */
export const connectTimeoutAgents = {
  http: new ConnectTimeoutHttpAgent(),
  https: new ConnectTimeoutHttpsAgent(),
};
