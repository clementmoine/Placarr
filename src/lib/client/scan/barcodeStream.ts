/**
 * Scan progressif côté client : lit le flux NDJSON de `/api/barcode?stream=1`
 * (une ligne par vague de réponses), publie chaque résultat provisoire et
 * rend le résultat final, complet et trié.
 */
export type BarcodeStreamLine =
  | { phase: "partial"; result: unknown }
  | { phase: "final"; result: unknown }
  | { phase: "error"; error: string };

/** Découpe un flux de texte en lignes JSON, morceau par morceau. */
export function createNdjsonParser(onLine: (line: BarcodeStreamLine) => void): {
  push(chunk: string): void;
  end(): void;
} {
  let buffer = "";
  const flush = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    try {
      onLine(JSON.parse(trimmed) as BarcodeStreamLine);
    } catch {
      /* ligne tronquée ou illisible : ignorée */
    }
  };
  return {
    push(chunk) {
      buffer += chunk;
      let newline = buffer.indexOf("\n");
      while (newline >= 0) {
        flush(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf("\n");
      }
    },
    end() {
      flush(buffer);
      buffer = "";
    },
  };
}

export async function fetchBarcodeProgressive(
  params: URLSearchParams,
  onPartial: (result: unknown) => void,
  signal?: AbortSignal,
): Promise<unknown> {
  const query = new URLSearchParams(params);
  query.set("stream", "1");
  const response = await fetch(`/api/barcode?${query.toString()}`, {
    signal,
  });
  if (!response.ok || !response.body) {
    throw new Error(`Barcode lookup failed (${response.status})`);
  }
  let final: unknown = undefined;
  let failure: string | null = null;
  const parser = createNdjsonParser((line) => {
    if (line.phase === "partial") onPartial(line.result);
    else if (line.phase === "final") final = line.result;
    else failure = line.error;
  });
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parser.push(decoder.decode(value, { stream: true }));
  }
  parser.push(decoder.decode());
  parser.end();
  if (failure) throw new Error(failure);
  if (final === undefined) throw new Error("Barcode lookup ended early");
  return final;
}
