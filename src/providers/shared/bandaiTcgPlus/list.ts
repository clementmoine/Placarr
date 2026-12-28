/**
 * Liste publique des cartes de BANDAI TCG+, un jeu et une langue à la fois.
 *
 * Trois choses à savoir avant de s'en servir :
 *
 * - la fiche par carte n'apprend rien de plus : ses notes sont vides et sa
 *   rareté est celle de la carte de base, versions spéciales comprises. La
 *   liste suffit ;
 * - une version n'est nommée nulle part. Deux entrées du même numéro ne se
 *   distinguent que par leur image ;
 * - le catalogue d'un pays montre aussi des cartes d'une autre langue : le
 *   One Piece français affiche en anglais tout ce qui n'a pas été imprimé en
 *   français. Seul le dossier de l'image dit la langue de la carte.
 */
import { sleep } from "@/lib/async";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { httpGet } from "@/lib/http/httpClient";
import { browserHeaders } from "@/lib/http/userAgents";

const API = "https://api.bandai-tcg-plus.com/api/user/card/list";
const PAGE_SIZE = 999;
const PAGE_DELAY_MS = 1_500;

export type BandaiTcgPlusCatalogue = {
  /** `game_title_id` de la liste. */
  gameId: number;
  /** Dossier des images imprimées dans la langue voulue (`OP-FR`). */
  imageFolder: string;
};

export type BandaiTcgPlusCard = {
  id: number;
  /** Numéro imprimé, `BT32-001`. Jamais la version. */
  number: string;
  name: string;
  image: string;
  back: string | null;
};

type RawCard = {
  id?: number;
  card_number?: string | null;
  card_name?: string | null;
  image_url?: string | null;
  backcard_image_url?: string | null;
};

type RawPage = { success?: { total?: number; cards?: RawCard[] } };

/** Adresse demandable : certains noms de fichiers portent des espaces. */
function imageAddress(raw: string | null | undefined): string | null {
  const value = raw?.trim();
  if (!value || !URL.canParse(value)) return null;
  return new URL(value).toString();
}

function isPrintedIn(url: string, imageFolder: string): boolean {
  return new URL(url).pathname.includes(`/card_image/${imageFolder}/`);
}

export async function readBandaiTcgPlusList(
  catalogue: BandaiTcgPlusCatalogue,
  opts: { pageDelayMs?: number } = {},
): Promise<{ cards: BandaiTcgPlusCard[]; otherLanguage: number }> {
  const raw: RawCard[] = [];
  let total = Infinity;
  while (raw.length < total) {
    if (raw.length > 0) await sleep(opts.pageDelayMs ?? PAGE_DELAY_MS);
    const url = `${API}?game_title_id=${catalogue.gameId}&limit=${PAGE_SIZE}&offset=${raw.length}`;
    const { data } = await httpGet<RawPage>(url, {
      headers: browserHeaders("json", "fr"),
      timeout: 60_000,
    });
    const page = data?.success?.cards ?? [];
    total = data?.success?.total ?? 0;
    // Une liste coupée effacerait des cartes connues : mieux vaut l'échec.
    if (page.length === 0) {
      throw new Error(
        `BANDAI TCG+ jeu ${catalogue.gameId} : ${raw.length} cartes lues sur ${total}`,
      );
    }
    raw.push(...page);
  }

  const cards: BandaiTcgPlusCard[] = [];
  let otherLanguage = 0;
  for (const card of raw) {
    const image = imageAddress(card.image_url);
    const number = card.card_number?.trim() ?? "";
    // « P » tout court : une promo dont le numéro n'a pas été saisi.
    if (!image || !card.id || !/\d/.test(number)) continue;
    if (!isPrintedIn(image, catalogue.imageFolder)) {
      otherLanguage += 1;
      continue;
    }
    cards.push({
      id: card.id,
      number,
      name: card.card_name?.trim() ?? "",
      image,
      back: imageAddress(card.backcard_image_url),
    });
  }
  return { cards, otherLanguage };
}

/** Relit la liste et la range ; l'ancienne reste en place si la lecture échoue. */
export async function refreshBandaiTcgPlusList(
  file: string,
  catalogue: BandaiTcgPlusCatalogue,
): Promise<{ cards: number; otherLanguage: number }> {
  const { cards, otherLanguage } = await readBandaiTcgPlusList(catalogue);
  writeJsonFile(file, cards);
  return { cards: cards.length, otherLanguage };
}

export function loadBandaiTcgPlusList(file: string): BandaiTcgPlusCard[] {
  return readJsonFileIfExists<BandaiTcgPlusCard[]>(file) ?? [];
}
