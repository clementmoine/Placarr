import { createLog } from "@/lib/log";

const isUrlLog = createLog("isUrl");
export function isUrl(string: string) {
  let url;

  try {
    url = new URL(string);
  } catch (e) {
    isUrlLog.info("Invalid URL:", e);
    return false;
  }

  return url.protocol === "http:" || url.protocol === "https:";
}
