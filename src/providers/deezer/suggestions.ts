import { httpGet } from "@/lib/http/httpClient";
import { createLog } from "@/lib/log";

const deezerLog = createLog("Deezer");

export async function getDeezerSuggestions(name: string): Promise<string[]> {
  try {
    const searchUrl = `https://api.deezer.com/search/album?q=${encodeURIComponent(name)}`;
    const res = await httpGet<{
      data?: Array<{ title?: string; artist?: { name?: string } }>;
    }>(searchUrl);
    return (res.data?.data || [])
      .slice(0, 5)
      .map((album: { title?: string; artist?: { name?: string } }) => {
        const artistName = album.artist?.name || "";
        return (
          artistName ? `${artistName} - ${album.title}` : album.title
        ) as string;
      });
  } catch (error) {
    deezerLog.warn("Suggestions failed:", error);
    return [];
  }
}
