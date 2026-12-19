/**
 * Parse Narutopia.fr Elementor checklist pages (Kayou / Mythos / Heritage).
 *
 * Pattern: image (lazy data-src / srcset) → checkbox → heading (code ± name).
 * La page est lue dans l'ordre du document : chaque titre prend la face de la
 * dernière image vue et le widget HTML (Elementor `data-id`) qui la suit ;
 * deux titres sous la même image (code puis « VERSION NOBLE ») la partagent.
 */
import { load } from "cheerio";

import { elementLine } from "@/providers/shared/jsonLdHtml";

export type NarutopiaChecklistEntry = {
  heading: string;
  /** Printed / collector label when detectable. */
  code: string | null;
  /** Character / title fragment after the code (`NR-001-NARUTO` → NARUTO). */
  name: string | null;
  faceUrl: string | null;
  widgetId: string | null;
};

const HEADING_SELECTOR =
  "h2.elementor-heading-title, h3.elementor-heading-title, h4.elementor-heading-title";
const UPLOAD_IMAGE =
  /^https:\/\/narutopia\.fr\/wp-content\/uploads\/.+\.(?:webp|jpg|jpeg|png)$/i;

function preferFullWebp(urls: readonly string[]): string | null {
  if (!urls.length) return null;
  const full = urls.filter(
    (u) => /\.webp$/i.test(u) && !/-\d+x\d+\.webp$/i.test(u),
  );
  if (full.length) return full[full.length - 1]!;
  return urls[urls.length - 1]!;
}

/** Face d'une image : son `data-srcset` (pleine taille), sinon son `data-src`. */
function faceOfImage(
  srcset: string | undefined,
  dataSrc: string | undefined,
): string | null {
  if (srcset) {
    const urls = srcset
      .split(",")
      .map((p) => p.trim().split(/\s+/)[0]!)
      .filter(Boolean);
    const hit = preferFullWebp(urls);
    if (hit) return hit;
  }
  const src = dataSrc?.trim();
  return src && UPLOAD_IMAGE.test(src) ? src : null;
}

/** Split `SSR-001-NARUTO` / `C-001` / `R-104 A` / `Mythos - 113 V`. */
export function splitNarutopiaHeading(heading: string): {
  code: string | null;
  name: string | null;
} {
  const h = heading.trim().replace(/\s+/g, " ");
  if (!h) return { code: null, name: null };

  const kayou = h.match(/^([A-Z0-9][A-Z0-9+/.-]*?)-([A-Za-zÀ-ÿ].+)$/u);
  if (kayou && /[0-9]/.test(kayou[1]!)) {
    return { code: kayou[1]!.toUpperCase(), name: kayou[2]!.trim() };
  }

  const spaced = h.match(
    /^(Mythos|Secret|Legendray|Legendary|Mission)\s*[-–]?\s*(.+)$/i,
  );
  if (spaced) {
    return {
      code: `${spaced[1]} ${spaced[2]}`.replace(/\s+/g, " ").trim(),
      name: null,
    };
  }

  const rarityCode = h.match(/^([A-Z]{1,6}-\d{1,4}(?:\s*[A-Z]+)?)$/i);
  if (rarityCode) {
    return {
      code: rarityCode[1]!.replace(/\s+/g, " ").toUpperCase(),
      name: null,
    };
  }

  return { code: h, name: null };
}

export function parseNarutopiaChecklistHtml(
  html: string,
): NarutopiaChecklistEntry[] {
  const $ = load(html);
  const out: NarutopiaChecklistEntry[] = [];
  const seen = new Set<string>();
  let faceUrl: string | null = null;
  let widgetId: string | null = null;
  $("*").each((_, el) => {
    const node = $(el);
    const face = faceOfImage(node.attr("data-srcset"), node.attr("data-src"));
    if (face) {
      // Nouvelle image : nouvelle carte, le widget précédent ne vaut plus.
      faceUrl = face;
      widgetId = null;
    }
    // Identifiant Elementor (`data-id`) ; à défaut l'`id` du widget.
    const elementorId = node.attr("data-id") ?? node.attr("id");
    if (node.attr("data-widget_type") === "html.default" && elementorId) {
      widgetId = elementorId;
    }
    if (!node.is(HEADING_SELECTOR)) return;
    const heading = elementLine(node) ?? "";
    const headingWidget = widgetId;
    if (!heading || heading.length > 120) return;
    const lower = heading.toLowerCase();
    if (
      lower.includes("cochez") ||
      lower.includes("liste des") ||
      lower.includes("votre collection") ||
      lower.startsWith("- cartes")
    ) {
      return;
    }
    const { code, name } = splitNarutopiaHeading(heading);
    const key = `${code ?? heading}|${faceUrl ?? ""}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ heading, code, name, faceUrl, widgetId: headingWidget });
  });
  return out;
}
