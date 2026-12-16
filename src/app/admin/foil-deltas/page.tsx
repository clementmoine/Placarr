"use client";

import dynamic from "next/dynamic";

/**
 * Banc de comparaison du spike « écarts clients Unity » : le rendu WebGL
 * actuel et le rendu proposé, côte à côte, sur la même carte.
 * Constat : docs/backlog/2026-12-16-foil-ecarts-clients-unity.md.
 *
 * Rendu côté navigateur seulement : la liste des matériaux dépend des
 * métadonnées foil, que le serveur et le navigateur ne chargent pas au même
 * moment.
 */
const FoilDeltasBench = dynamic(
  () => import("./FoilDeltasBench").then((module) => module.FoilDeltasBench),
  { ssr: false },
);

export default function FoilDeltasPage() {
  return <FoilDeltasBench />;
}
