/**
 * Code produit d'un jeu : l'identifiant que l'éditeur imprime sur la boîte et
 * le support (`NTR-YHZP-EUR` → `YHZP`, `SLES-52856`). Il désigne une sortie
 * précise (la lettre de région en fait partie) et se retrouve tel quel dans
 * plusieurs catalogues : c'est le pont entre un code-barres, un nom No-Intro,
 * des titres régionaux et des jaquettes.
 *
 * Espace d'identifiants partagé, comme `imdb` : chaque provider qui le connaît
 * l'écrit dans `externalIds[PRODUCT_CODE_EXTERNAL_ID]`, chaque provider qui sait
 * chercher par code le lit dans le contexte. Le core ne l'interprète pas.
 */
import type { MetadataAdapterContext } from "@/types/providerModule";

export const PRODUCT_CODE_EXTERNAL_ID = "productCode";

/** Région au format des numéros de série (`EUR`, `NOE`, `USA`, `FRA`…). */
const SERIAL_REGION_SEGMENT = /^[A-Z]{3}$/;

/**
 * Code produit canonique tiré d'un numéro de série imprimé.
 * - format Sony `SLES-52856` / `SLUS 01234` → `SLES-52856` ;
 * - format Nintendo `NTR-YHZP-EUR`, `CTR-P-AREP`, `RVL-RMCP-EUR` → `YHZP` / `AREP` / `RMCP` ;
 * - code nu (`YHZP`, `AREP`) → inchangé.
 * Honest empty : rien de reconnaissable → `null`.
 */
export function productCodeFromSerial(
  raw: string | null | undefined,
): string | null {
  const compact = (raw ?? "")
    .toUpperCase()
    .replace(/\([^)]*\)/g, " ")
    .trim()
    .replace(/\s+/g, "-");
  if (!compact) return null;

  const sony = compact.match(/^([A-Z]{4})-?(\d{3,5})$/);
  if (sony) return `${sony[1]}-${sony[2]}`;

  const parts = compact.split("-").filter(Boolean);
  if (parts.length === 1) {
    return /^[A-Z0-9]{4,5}$/.test(parts[0]) && /[A-Z]/.test(parts[0])
      ? parts[0]
      : null;
  }

  // Préfixe système (2–3 lettres : `NTR`, `CTR`, `LA`), segments courts
  // (« P »), région finale : le code est le dernier segment de 4–5
  // caractères qui porte une lettre.
  if (!/^[A-Z]{2,3}$/.test(parts[0])) return null;
  const body =
    parts.length >= 3 && SERIAL_REGION_SEGMENT.test(parts[parts.length - 1])
      ? parts.slice(1, -1)
      : parts.slice(1);
  for (let i = body.length - 1; i >= 0; i--) {
    const segment = body[i];
    if (/^[A-Z0-9]{4,5}$/.test(segment) && /[A-Z]/.test(segment)) {
      return segment;
    }
  }
  return null;
}

/** Code produit connu pour cet objet (contexte direct, puis contexte partagé). */
export function productCodeFromContext(
  ctx: Pick<MetadataAdapterContext, "externalIds" | "match">,
): string | null {
  const direct = ctx.externalIds?.[PRODUCT_CODE_EXTERNAL_ID];
  const shared = ctx.match?.externalIds?.[PRODUCT_CODE_EXTERNAL_ID];
  return productCodeFromSerial(direct ?? shared ?? null);
}
