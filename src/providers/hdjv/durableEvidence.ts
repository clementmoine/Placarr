/**
 * HDJV promote/reuse of durable SearchYield (typed ajax_recherche hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

/** Typed SearchYield hit (subset required for promote/reuse). */
export type HdjvSearchEvidenceHit = {
  label: string;
  title: string;
  support: string;
  ficheUrl: string;
  gameCode: string;
};

function isHdjvSearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.pathname.includes("ajax_recherche_jeu.php") &&
      Boolean(parsed.searchParams.get("q")?.trim()) &&
      Boolean(parsed.searchParams.get("support")?.trim())
    );
  } catch {
    return (
      url.includes("ajax_recherche_jeu.php") &&
      url.includes("q=") &&
      url.includes("support=")
    );
  }
}

export const hdjvSearchEvidence =
  defineSearchHitsEvidence<HdjvSearchEvidenceHit>({
    providerId: "hdjv",
    searchUrl: isHdjvSearchUrl,
    hits: {
      required: {
        label: "string",
        title: "string",
        support: "string",
        ficheUrl: "nonEmptyString",
        gameCode: "nonEmptyString",
      },
    },
  });
