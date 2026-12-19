import {
  EDITABLE_STORED_FACES,
  faceFinishFromBody,
  faceImageUrlsFromBody,
  withItemFaceFinish,
  withItemFaceUrls,
  type ItemFaces,
} from "@/core/collect/itemFaces";
import { downloadRemoteImage } from "@/core/enrich/storage";

/**
 * Faces après l'édition (images, chaque image distante téléchargée comme la
 * couverture, et édition brillante) ; `null` quand le formulaire n'en change
 * aucune.
 */
export async function editedItemFaces(
  current: unknown,
  body: Record<string, unknown>,
): Promise<ItemFaces | null> {
  const urls = faceImageUrlsFromBody(body);
  const finish = faceFinishFromBody(body);
  if (Object.keys(urls).length === 0 && finish === undefined) return null;
  for (const face of EDITABLE_STORED_FACES) {
    const url = urls[face];
    if (url) urls[face] = await downloadRemoteImage(url, { budgetMs: 8_000 });
  }
  const faces = withItemFaceUrls(current, urls);
  return finish === undefined
    ? faces
    : withItemFaceFinish(faces, "front", finish);
}
