/**
 * Commandes dans le conteneur Postgres déjà lancé (`docker compose exec -T db`),
 * avec un délai maximal par étape.
 *
 * Pourquoi `exec` et les flux standard plutôt que `docker compose run` et le
 * dossier `/backups` monté : quand le partage de fichiers de Docker Desktop
 * cesse de répondre, tout accès à un dossier monté depuis le Mac attend sans
 * fin (état `request_wait_answer`) et aucun nouveau conteneur ne démarre (il
 * reste « Created »). `exec` dans le conteneur qui tourne et les octets qui
 * passent par stdin / stdout n'en dépendent pas (10 décembre 2026).
 */
import { spawn } from "node:child_process";
import type { Readable, Writable } from "node:stream";

export type ExecOptions = {
  /** Ce que l'étape fait, pour les messages. */
  label: string;
  timeoutMs: number;
  /** Entrée de la commande (un dump à relire) ; rien par défaut. */
  stdin?: Readable;
  /** Sortie de la commande (le dump écrit) ; affichée par défaut. */
  stdout?: Writable;
};

/** Message d'un délai dépassé : la cause habituelle et quoi faire. */
export function timeoutMessage(label: string, timeoutMs: number): string {
  return (
    `${label} : pas de réponse de Docker en ${Math.round(timeoutMs / 1000)} s. ` +
    "Si `docker ps -a` montre des conteneurs « Created » qui ne démarrent pas, " +
    "le partage de fichiers de Docker Desktop est bloqué : redémarrer Docker Desktop."
  );
}

/** `docker compose exec -T db sh -c <script>` ; rejette au délai dépassé. */
export function execInDb(script: string, options: ExecOptions): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      "docker",
      ["compose", "exec", "-T", "db", "sh", "-c", script],
      {
        stdio: [
          options.stdin ? "pipe" : "ignore",
          options.stdout ? "pipe" : "inherit",
          "inherit",
        ],
      },
    );
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(timeoutMessage(options.label, options.timeoutMs)));
    }, options.timeoutMs);
    if (options.stdin && child.stdin) {
      // Une commande peut s'arrêter avant la fin de son entrée (`pg_restore
      // --list` ne lit que la table des matières) : c'est son code de sortie
      // qui dit si elle a réussi, pas la fermeture du flux.
      child.stdin.on("error", (error: NodeJS.ErrnoException) => {
        if (error.code !== "EPIPE") reject(error);
      });
      options.stdin.on("error", reject);
      options.stdin.pipe(child.stdin);
    }
    if (options.stdout && child.stdout) child.stdout.pipe(options.stdout);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`${options.label} : échec (code ${code})`));
    });
  });
}

/** Dossier des dumps sur le Mac (`PLACARR_BACKUP_DIR`, comme `compose.yml`). */
export function backupDir(
  env: Record<string, string | undefined> = process.env,
): string {
  return env.PLACARR_BACKUP_DIR?.trim() || "backups/postgres";
}

/** Nom d'un dump, au format de `backup.sh` (`placarr-YYYYmmdd-HHMMSS.dump`). */
export function dumpName(now: Date): string {
  const iso = now.toISOString();
  const day = iso.slice(0, 10).replaceAll("-", "");
  const time = iso.slice(11, 19).replaceAll(":", "");
  return `placarr-${day}-${time}.dump`;
}

export const DUMP_PATTERN = /^placarr-\d{8}-\d{6}\.dump$/;

/** Le dump le plus récent d'une liste de fichiers, ou `null`. */
export function latestDump(names: readonly string[]): string | null {
  return (
    names
      .filter((name) => DUMP_PATTERN.test(name))
      .sort()
      .at(-1) ?? null
  );
}

/** Nom de base sûr pour SQL et le shell (lettres, chiffres, `_`). */
export function assertDatabaseName(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error(`nom de base refusé : ${name}`);
  }
  return name;
}

/**
 * Base que la restauration écrase : `placarr_restore_test` par défaut ; la
 * base vivante seulement avec `FORCE=1`.
 */
export function restoreTarget(
  rawTarget: string | undefined,
  liveDb: string,
  force: boolean,
): string {
  const target = assertDatabaseName(rawTarget || "placarr_restore_test");
  if (target === liveDb && !force) {
    throw new Error(
      `refus d'écraser la base vivante « ${liveDb} » sans FORCE=1`,
    );
  }
  return target;
}
