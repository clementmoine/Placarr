/**
 * Texte d'une source décodé une fois, à l'entrée du cœur : plusieurs API
 * rendent leurs chaînes encore encodées pour le HTML (« l&#039;ombre »,
 * « Ratchet &amp; Clank »). Sans ce décodage, l'entité s'affiche telle quelle
 * et le même nom compte deux fois (encodé et décodé).
 *
 * Seuls les textes affichés ou comparés sont décodés ; les URL restent telles
 * que la source les a données.
 */
import { decodeHtmlEntities } from "@/lib/text/html";
import type { MetadataObservation } from "@/types/metadataObservation";
import type { MetadataResult } from "@/types/metadataProvider";

const ENTITY_RE = /&(?:#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);/i;

function decodeText<T extends string | null | undefined>(value: T): T {
  return typeof value === "string" && ENTITY_RE.test(value)
    ? (decodeHtmlEntities(value, "strict") as T)
    : value;
}

function decodeNamed<T extends { name: string }>(
  entries: T[] | undefined,
): T[] | undefined {
  return entries?.map((entry) => {
    const name = decodeText(entry.name);
    return name === entry.name ? entry : { ...entry, name };
  });
}

function decodeObservation(
  observation: MetadataObservation,
): MetadataObservation {
  switch (observation.kind) {
    case "title":
    case "alias": {
      const value = decodeText(observation.value);
      return value === observation.value
        ? observation
        : { ...observation, value };
    }
    case "fact": {
      const label = decodeText(observation.label);
      const value = decodeText(observation.value);
      return label === observation.label && value === observation.value
        ? observation
        : { ...observation, label, value };
    }
    case "image": {
      const title = decodeText(observation.title);
      return title === observation.title
        ? observation
        : { ...observation, title };
    }
    default:
      return observation;
  }
}

function hasEncodedText(result: MetadataResult): boolean {
  const texts: Array<string | null | undefined> = [
    result.title,
    result.description,
    ...(result.aliases ?? []),
    ...(result.regionalTitles ?? []).map((entry) => entry.text),
    ...(result.authors ?? []).map((entry) => entry.name),
    ...(result.publishers ?? []).map((entry) => entry.name),
    ...(result.attachments ?? []).map((attachment) => attachment.title),
    ...(result.facts ?? []).flatMap((fact) => [fact.label, fact.value]),
    ...(result.observations ?? []).flatMap((observation) =>
      observation.kind === "fact"
        ? [observation.label, observation.value]
        : observation.kind === "title" || observation.kind === "alias"
          ? [observation.value]
          : observation.kind === "image"
            ? [observation.title]
            : [],
    ),
  ];
  return texts.some((text) => typeof text === "string" && ENTITY_RE.test(text));
}

export function decodeMetadataResultEntities(
  result: MetadataResult,
): MetadataResult {
  if (!hasEncodedText(result)) return result;
  return {
    ...result,
    title: decodeText(result.title),
    description: decodeText(result.description),
    aliases: result.aliases?.map((alias) => decodeText(alias)),
    regionalTitles: result.regionalTitles?.map((entry) => {
      const text = decodeText(entry.text);
      return text === entry.text ? entry : { ...entry, text };
    }),
    authors: decodeNamed(result.authors),
    publishers: decodeNamed(result.publishers),
    attachments: result.attachments?.map((attachment) => {
      const title = decodeText(attachment.title);
      return title === attachment.title ? attachment : { ...attachment, title };
    }),
    facts: result.facts?.map((fact) => {
      const label = decodeText(fact.label);
      const value = decodeText(fact.value);
      return label === fact.label && value === fact.value
        ? fact
        : { ...fact, label, value };
    }),
    observations: result.observations?.map(decodeObservation),
  };
}
