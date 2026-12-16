/**
 * SKU scellés Carddass assemblés à la main (`curated/sources/sealed-skus.json`, ADR-006).
 *
 * Chaque entrée porte ses valeurs et, dans `notes`, sa provenance et ses
 * réserves. `notes` est de la documentation : elle ne sort pas d'ici. Une
 * entrée mal formée lève au chargement, elle n'est jamais sautée.
 */
import { z } from "zod";

import { SEALED_KINDS } from "@/providers/shared/sealedProducts/kinds";

import { NARUTO_PACK_ID } from "../packs";
import type { NarutoSealedSpec } from "../sealed";
import sealedSkusJson from "../curated/sources/sealed-skus.json";

type StagingKind = NonNullable<NarutoSealedSpec["stagingKind"]>;

/** `satisfies` : un dossier ajouté au type doit l'être ici aussi. */
const stagingKind = z.enum({
  packshots: "packshots",
  "coleka-s28": "coleka-s28",
  "coleka-rampage-tornado": "coleka-rampage-tornado",
  "coleka-en-covers": "coleka-en-covers",
  toywiz: "toywiz",
  atomicempire: "atomicempire",
  "carddass-official": "carddass-official",
  "carddas-jp": "carddas-jp",
  "comicplanet-de": "comicplanet-de",
  "suruga-kaitori": "suruga-kaitori",
  wrappers: "wrappers",
  "jp-boosters": "jp-boosters",
  "tv-tokyo": "tv-tokyo",
} satisfies { [Kind in StagingKind]: Kind });

const count = z.number().int().positive();

/** Zod rend les champs dans l'ordre du schéma : le garder stable. */
const skuSchema = z.strictObject({
  slug: z.string().min(1),
  kind: z.enum(SEALED_KINDS),
  category: z.string().min(1),
  setCode: z.string().min(1).nullable(),
  name: z.string().min(1),
  /** Vide : sortie attestée sans packshot dans ce dossier. */
  stagingFile: z.string(),
  stagingKind: stagingKind.optional(),
  stagingBackFile: z.string().min(1).optional(),
  packshots: z
    .array(z.strictObject({ stagingFile: z.string().min(1), stagingKind }))
    .optional(),
  lang: z.string().min(1).optional(),
  declaredCardCount: count.nullable(),
  setKinds: count.nullish(),
  released: z.string().min(1).nullish(),
  attested: z.boolean().optional(),
  packsContained: count.nullish(),
  jan: z.string().min(1).nullish(),
  notes: z.string().min(1).optional(),
});

const fileSchema = z
  .strictObject({
    version: z.literal(1),
    pack: z.literal(NARUTO_PACK_ID),
    updatedAt: z.iso.date(),
    notes: z.string().min(1),
    /** Slug derrière lequel `sealed.ts` insère les displays EN déduits. */
    derivedDisplaysAfter: z.string().min(1),
    skus: z.array(skuSchema).min(1),
  })
  .superRefine((file, ctx) => {
    const seen = new Set<string>();
    for (const [index, { slug }] of file.skus.entries()) {
      if (seen.has(slug)) {
        ctx.addIssue({
          code: "custom",
          path: ["skus", index, "slug"],
          message: `slug en double : ${slug}`,
        });
      }
      seen.add(slug);
    }
    if (!seen.has(file.derivedDisplaysAfter)) {
      ctx.addIssue({
        code: "custom",
        path: ["derivedDisplaysAfter"],
        message: `slug inconnu : ${file.derivedDisplaysAfter}`,
      });
    }
  });

export type NarutoCuratedSkus = {
  /** Entrées jusqu'à `derivedDisplaysAfter` compris. */
  beforeDerived: NarutoSealedSpec[];
  afterDerived: NarutoSealedSpec[];
};

/** Valide le contenu du fichier ; lève en nommant l'entrée fautive. */
export function parseNarutoCuratedSkus(raw: unknown): NarutoCuratedSkus {
  const file = fileSchema.parse(raw);
  const specs = file.skus.map(({ notes: _notes, ...spec }) => spec);
  const cut =
    specs.findIndex((spec) => spec.slug === file.derivedDisplaysAfter) + 1;
  return { beforeDerived: specs.slice(0, cut), afterDerived: specs.slice(cut) };
}

export function loadNarutoCuratedSkus(): NarutoCuratedSkus {
  return parseNarutoCuratedSkus(sealedSkusJson);
}
