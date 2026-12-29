/**
 * Contrat commun à tous les jeux qui fabriquent des masques : celui de l'éditeur
 * passe toujours avant. `officialMaskGuard.test.ts` exige un appel par provider.
 */
import { expect, it } from "vitest";

export type OfficialMaskCase = {
  /**
   * Masques montrés pour une carte qui a le masque de l'éditeur, alors qu'un
   * masque calculé (`computed`) existe aussi pour elle.
   */
  shown: () => readonly (string | null | undefined)[];
  computed: string;
  /** Pose un masque calculé sur cette carte ; `false` s'il a été refusé. */
  write: () => Promise<boolean>;
};

/** `null` : l'éditeur ne publie aucun masque pour ce jeu. */
export function officialMaskContract(official: OfficialMaskCase | null): void {
  if (!official) {
    it("n'a aucun masque d'éditeur à protéger", () => undefined);
    return;
  }
  it("montre le masque de l'éditeur, jamais le calculé", () => {
    const shown = official.shown().filter(Boolean);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown).not.toContain(official.computed);
  });
  it("n'écrit pas de masque calculé sur une carte de l'éditeur", async () => {
    await expect(official.write()).resolves.toBe(false);
  });
}
