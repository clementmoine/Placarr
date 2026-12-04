/**
 * Lie une fois le compte eBay pour le Catalog API (recherche produit par
 * EAN/UPC), qu'eBay n'ouvre qu'aux jetons utilisateur.
 *
 * Usage :
 *   pnpm ebay:link --runame <RuName>            → affiche la page de consentement
 *   pnpm ebay:link --runame <RuName> "<URL>"    → URL de retour (ou code seul)
 *
 * Le RuName se lit sur developer.ebay.com/my/auth (Production). Le jeton de
 * renouvellement (~18 mois) est enregistré en base ; le worker en tire ses
 * jetons d'accès. Rien n'est affiché des jetons.
 */
import { getEbayEnv } from "@/providers/commerce/ebay/ebayConfig";
import {
  ebayUserConsentUrl,
  exchangeEbayAuthorizationCode,
} from "@/providers/commerce/ebay/oauth";

function parseArgs(argv: string[]): {
  ruName: string | null;
  input: string | null;
} {
  let ruName = process.env.EBAY_RUNAME?.trim() || null;
  let input: string | null = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--runame") ruName = argv[++i]?.trim() || null;
    else input = argv[i]?.trim() || null;
  }
  return { ruName, input };
}

/** Le code se lit dans l'URL de retour d'eBay ; une valeur nue est le code. */
export function authorizationCodeFrom(input: string): string | null {
  if (!/^https?:\/\//i.test(input)) return input || null;
  return new URL(input).searchParams.get("code");
}

async function main() {
  const credentials = getEbayEnv();
  const { ruName, input } = parseArgs(process.argv.slice(2));
  if (!credentials || !ruName) {
    console.error(
      "EBAY_CLIENT_ID / EBAY_CLIENT_SECRET et --runame (ou EBAY_RUNAME) sont requis.",
    );
    process.exit(1);
  }
  if (!input) {
    console.log("Ouvre cette page, connecte-toi à eBay et accepte :");
    console.log(ebayUserConsentUrl(credentials.clientId, ruName));
    console.log("Relance ensuite avec l'URL de la page d'arrivée.");
    return;
  }
  const code = authorizationCodeFrom(input);
  if (!code) {
    console.error("Pas de code dans cette URL.");
    process.exit(1);
  }
  const linked = await exchangeEbayAuthorizationCode(credentials, code, ruName);
  if (!linked) process.exit(1);
  console.log(
    `Compte eBay lié ; à relier avant le ${linked.refreshTokenExpiresAt.toISOString().slice(0, 10)}.`,
  );
  process.exit(0);
}

if (process.argv[1]?.endsWith("ebayLink.ts")) void main();
