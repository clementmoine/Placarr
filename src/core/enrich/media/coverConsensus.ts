/**
 * Accord visuel des sources sur la couverture (ADR-042).
 *
 * Quand au moins deux sources distinctes donnent la même image (empreinte
 * perceptuelle proche), cette image est l'accord. Une couverture d'une autre
 * source qui ne ressemble à aucune image de l'accord — planche intérieure,
 * couverture d'un autre livre envoyée par un utilisateur — passe après lui.
 * Rien n'est retiré : sans accord, personne n'est jugé ; le choix de
 * l'utilisateur n'est jamais déclassé.
 *
 * Module sans dépendance serveur : le classement côté client l'utilise.
 */
import { attachmentSemantics } from "@/core/enrich/media/attachmentDisplayTypes";
import { isCoverCandidateKind } from "@/core/enrich/media/attachmentDisplayLabels";
import { normalizeAttachmentSource } from "@/core/enrich/media/attachmentDisplayScoring";
import type { ScoredAttachmentInput } from "@/core/enrich/media/attachmentDisplayTypes";
import { urlsReferToSameLocalizedImage } from "@/core/enrich/media/coverUrl";

export function hammingDistance(a: string, b: string): number {
  let count = 0;
  const length = Math.min(a.length, b.length);
  for (let i = 0; i < length; i++) {
    if (a[i] !== b[i]) count++;
  }
  return count + Math.abs(a.length - b.length);
}

// Au-delà de cette distance, deux images sont considérées distinctes. Les copies
// d'une même jaquette (tailles/encodages différents) tombent bien en dessous ;
// deux visuels réellement différents sont très au-dessus.
export const PERCEPTUAL_DUPLICATE_MAX_DISTANCE = 8;

/**
 * Deux images sont la même : même fichier, ou empreintes perceptuelles proches.
 * Sans empreinte des deux côtés, seul le fichier tranche.
 */
export function isSameImage(
  a: { url: string; hash?: string | null },
  b: { url: string; hash?: string | null },
  maxDistance: number = PERCEPTUAL_DUPLICATE_MAX_DISTANCE,
): boolean {
  if (urlsReferToSameLocalizedImage(a.url, b.url)) return true;
  return Boolean(
    a.hash && b.hash && hammingDistance(a.hash, b.hash) <= maxDistance,
  );
}

type ConsensusCandidate = ScoredAttachmentInput & {
  perceptualHash?: string | null;
};

function votingCover(
  attachment: ConsensusCandidate,
): { source: string; hash: string } | null {
  const hash = attachment.perceptualHash;
  const source = normalizeAttachmentSource(attachment.source);
  if (!hash || !source || source === "user") return null;
  // Seules les couvertures votent : planches et dos (`image`) d'une source
  // pourraient sinon « s'accorder » avec la même planche ailleurs.
  if (attachment.type !== "cover") return null;
  if (!isCoverCandidateKind(attachmentSemantics(attachment).kind)) return null;
  return { source, hash };
}

function consensusVoters(attachments: readonly ConsensusCandidate[]) {
  return attachments.flatMap((attachment) => {
    const vote = votingCover(attachment);
    return vote ? [{ url: attachment.url, ...vote }] : [];
  });
}

type Voter = ReturnType<typeof consensusVoters>[number];

function agreeingVoters(voters: readonly Voter[], maxDistance: number) {
  return voters.filter((voter) =>
    voters.some(
      (other) =>
        other.source !== voter.source &&
        hammingDistance(other.hash, voter.hash) <= maxDistance,
    ),
  );
}

/** URL des couvertures sur lesquelles au moins deux sources s'accordent. */
export function coverConsensusAgreeingUrls(
  attachments: readonly ConsensusCandidate[],
  maxDistance: number = PERCEPTUAL_DUPLICATE_MAX_DISTANCE,
): Set<string> {
  return new Set(
    agreeingVoters(consensusVoters(attachments), maxDistance).map(
      (voter) => voter.url,
    ),
  );
}

/** URL des couvertures qui s'écartent de l'accord d'au moins deux sources. */
export function coverConsensusOutlierUrls(
  attachments: readonly ConsensusCandidate[],
  maxDistance: number = PERCEPTUAL_DUPLICATE_MAX_DISTANCE,
): Set<string> {
  const voters = consensusVoters(attachments);
  const agreeing = agreeingVoters(voters, maxDistance);
  if (agreeing.length === 0) return new Set();

  return new Set(
    voters
      .filter(
        (voter) =>
          !agreeing.some(
            (member) => hammingDistance(member.hash, voter.hash) <= maxDistance,
          ),
      )
      .map((voter) => voter.url),
  );
}
