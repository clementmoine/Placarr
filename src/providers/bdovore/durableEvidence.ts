/**
 * Bdovore promote/reuse of durable series SearchYield (typed getjson Serie hits)
 * via ProviderEvidence — bridges Next scan and worker refresh.
 */
import { defineSearchHitsEvidence } from "@/providers/shared/searchEvidence";

/** Typed series SearchYield hit. */
export type BdovoreSeriesEvidenceHit = {
  id: string;
  label: string;
};

function isBdovoreSeriesSearchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.pathname.includes("/getjson") &&
      parsed.searchParams.get("data")?.toLowerCase() === "serie" &&
      Boolean(parsed.searchParams.get("term")?.trim())
    );
  } catch {
    return (
      url.includes("/getjson") &&
      /data=Serie/i.test(url) &&
      url.includes("term=")
    );
  }
}

const searchEvidence = defineSearchHitsEvidence<BdovoreSeriesEvidenceHit>({
  providerId: "bdovore",
  searchUrl: isBdovoreSeriesSearchUrl,
  hits: { required: { id: "nonEmptyString", label: "nonEmptyString" } },
});

/** Fresh series SearchYield for a `/getjson?data=Serie&term=` URL, or null. */
export const readBdovoreSeriesEvidence = searchEvidence.read;

/** Persist typed series hits so worker can skip repeating the same getjson GET. */
export const promoteBdovoreSeriesEvidence = searchEvidence.promote;
