import { httpGet } from "@/lib/http/httpClient";
import { softRetryNull } from "@/lib/http/softRetry";
import { CHROME_USER_AGENT } from "@/lib/http/userAgents";

export async function downloadScan(url: string): Promise<Buffer | null> {
  return softRetryNull(async () => {
    const res = await httpGet<ArrayBuffer>(url, {
      headers: {
        "User-Agent": CHROME_USER_AGENT,
        Referer: "https://www.pokecardex.com/",
        Accept: "image/jpeg,image/webp,image/*;q=0.8,*/*;q=0.5",
      },
      responseType: "arraybuffer",
      timeout: 40_000,
      // Adresse candidate : son absence est une réponse, pas un échec.
      probe: true,
      noDedup: true,
      validateStatus: (status: number) => status === 200,
    });
    const data = res.data;
    if (!data || data.byteLength < 500) return null;
    return Buffer.from(data);
  });
}
