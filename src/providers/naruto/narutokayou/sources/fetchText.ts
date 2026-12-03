import { httpGet } from "@/lib/http/httpClient";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";

export async function fetchText(url: string): Promise<string> {
  const res = await httpGet<string>(url, {
    headers: { "User-Agent": SAFARI_USER_AGENT },
    responseType: "text",
    timeout: 45_000,
    validateStatus: (status) => status === 200,
  });
  return res.data;
}

export async function fetchJson(url: string): Promise<unknown> {
  const res = await httpGet(url, {
    headers: { "User-Agent": SAFARI_USER_AGENT, Accept: "application/json" },
    responseType: "json",
    timeout: 60_000,
  });
  return (res as { data?: unknown }).data;
}
