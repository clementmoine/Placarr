import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/http/httpClient", () => ({
  httpGet: http.get,
  httpPost: http.post,
}));

import { createSavePageNow } from "./savePageNow";

const URL_A = "https://a.example/1.jpg?x=1&y=2";

beforeEach(() => {
  http.post.mockReset();
  vi.stubEnv("ARCHIVE_ORG_ACCESS_KEY", "acces");
  vi.stubEnv("ARCHIVE_ORG_SECRET_KEY", "secret");
});
afterEach(() => vi.unstubAllEnvs());

describe("createSavePageNow", () => {
  it("envoie l'adresse et les clés dans l'en-tête, sans liens sortants", async () => {
    http.post.mockResolvedValue({ status: 200, data: { job_id: "spn2-1" } });
    expect(await createSavePageNow().submit(URL_A)).toEqual({
      status: "accepted",
      jobId: "spn2-1",
    });
    const [url, body, options] = http.post.mock.calls[0]!;
    expect(url).toBe("https://web.archive.org/save");
    const form = new URLSearchParams(body);
    expect(form.get("url")).toBe(URL_A);
    expect(form.has("capture_outlinks")).toBe(false);
    expect(options.headers.Authorization).toBe("LOW acces:secret");
  });

  it("n'appelle rien sans clés", async () => {
    vi.stubEnv("ARCHIVE_ORG_SECRET_KEY", "");
    expect(await createSavePageNow().submit(URL_A)).toEqual({
      status: "unauthorized",
    });
    expect(http.post).not.toHaveBeenCalled();
  });

  it.each([
    [{ status: 401, data: {} }, "unauthorized"],
    [{ status: 429, data: "", headers: {} }, "paused"],
    [{ status: 502, data: "<html>" }, "paused"],
    [
      {
        status: 200,
        data: { status: "error", status_ext: "error:max-daily-bandwidth" },
      },
      "paused",
    ],
    [
      {
        status: 200,
        data: { status: "error", status_ext: "error:blocked-url" },
      },
      "failed",
    ],
  ])("lit la réponse %j", async (response, status) => {
    http.post.mockResolvedValue(response);
    expect((await createSavePageNow().submit(URL_A)).status).toBe(status);
  });

  it("ne recopie pas le message d'une erreur réseau", async () => {
    http.post.mockRejectedValue(new Error("LOW acces:secret"));
    expect(
      JSON.stringify(await createSavePageNow().submit(URL_A)),
    ).not.toContain("secret");
  });

  it.each([
    [{ status: 200, data: { processing: 0, available: 3 } }, 3],
    [{ status: 200, data: { processing: 3, available: 0 } }, 0],
    [{ status: 503, data: "<html>" }, null],
  ])("lit les places libres du compte %j", async (response, free) => {
    http.get.mockResolvedValue(response);
    expect(await createSavePageNow().freeSlots()).toBe(free);
  });

  it("lit l'état de plusieurs captures", async () => {
    http.post.mockResolvedValue({
      status: 200,
      data: [
        {
          job_id: "1",
          status: "success",
          timestamp: "20261230120000",
          original_url: URL_A,
        },
        { job_id: "2", status: "pending" },
        { job_id: "3", status: "error", status_ext: "error:not-found" },
      ],
    });
    const states = await createSavePageNow().states(["1", "2", "3"]);
    expect(states.get("1")).toEqual({
      status: "saved",
      timestamp: "20261230120000",
      originalUrl: URL_A,
    });
    expect(states.has("2")).toBe(false);
    expect(states.get("3")).toEqual({
      status: "failed",
      reason: "error:not-found",
    });
  });
});
