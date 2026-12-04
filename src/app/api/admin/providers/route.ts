import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/auth";
import { buildCapabilityCoverageMatrix } from "@/core/catalog/coverage";
import { type MediaType, type Capability } from "@/core/catalog/catalog";

import {
  PROVIDERS,
  isProviderConfigured,
  capabilityCoverage,
  getProviderModule,
} from "@/core/catalog/catalog";

const TYPES: MediaType[] = [
  "games",
  "movies",
  "musics",
  "books",
  "boardgames",
  "hardware",
  "tcg",
  "toys",
];
const CAPABILITIES: Capability[] = [
  "identify",
  "price",
  "rating",
  "ageRating",
  "cover",
  "description",
  "screenshots",
  "releaseDate",
  "duration",
  "people",
  "players",
  "pageCount",
  "tracksCount",
  "platformArt",
];

/**
 * Vue d'ensemble des providers pour l'admin :
 *   - liste des providers + rôle + clé requise + état de configuration
 *   - matrice de couverture (type × capacité) avec repérage des trous
 *     (0 source) et des single-source dangereux (1 source configurée).
 */
export async function GET() {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  const providers = PROVIDERS.map((p) => ({
    ...p,
    configured: isProviderConfigured(p),
    accountLink: Boolean(getProviderModule(p.id)?.accountLink),
  }));

  const providerAuthKinds = new Map(
    PROVIDERS.map((provider) => [provider.id, provider.auth.kind]),
  );

  const coverage = buildCapabilityCoverageMatrix(
    TYPES,
    CAPABILITIES,
    capabilityCoverage,
    (providerId) => {
      const info = PROVIDERS.find((provider) => provider.id === providerId);
      return info ? isProviderConfigured(info) : false;
    },
    providerAuthKinds,
  );

  return NextResponse.json({ providers, coverage });
}
