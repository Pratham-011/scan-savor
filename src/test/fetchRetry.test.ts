import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchJsonWithRetry } from "@/lib/fetchRetry";

const json = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const html = () => new Response("<html>Starting…</html>", { status: 200, headers: { "content-type": "text/html" } });
const fast = { delays: [1], totalMs: 2000, attemptMs: 500 };

afterEach(() => vi.unstubAllGlobals());

describe("fetchJsonWithRetry", () => {
  it("returns a normal answer straight away", async () => {
    const f = vi.fn().mockResolvedValue(json(200, { ok: 1 }));
    vi.stubGlobal("fetch", f);
    const res = await fetchJsonWithRetry("https://x/menu", {}, fast);
    expect(await res.json()).toEqual({ ok: 1 });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("waits out a waking server: starting page, 503, network error, then the menu", async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(html())
      .mockResolvedValueOnce(json(503))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(json(200, { menu: [] }));
    vi.stubGlobal("fetch", f);
    const res = await fetchJsonWithRetry("https://x/menu", {}, fast);
    expect(res.status).toBe(200);
    expect(f).toHaveBeenCalledTimes(4);
  });

  it("never retries a real not-found", async () => {
    const f = vi.fn().mockResolvedValue(json(404, { message: "Menu not found" }));
    vi.stubGlobal("fetch", f);
    const res = await fetchJsonWithRetry("https://x/menu", {}, fast);
    expect(res.status).toBe(404);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("gives up after the time limit", async () => {
    const f = vi.fn().mockResolvedValue(json(503));
    vi.stubGlobal("fetch", f);
    await expect(fetchJsonWithRetry("https://x/menu", {}, { delays: [20], totalMs: 150, attemptMs: 100 })).rejects.toThrow("HTTP 503");
    expect(f.mock.calls.length).toBeGreaterThan(1);
  });

  it("aborts an attempt that hangs and tries again", async () => {
    let n = 0;
    vi.stubGlobal("fetch", vi.fn((_url: string, init: RequestInit) => {
      n += 1;
      if (n === 1) {
        return new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
      }
      return Promise.resolve(json(200, { ok: 1 }));
    }));
    const res = await fetchJsonWithRetry("https://x/menu", {}, { delays: [1], totalMs: 3000, attemptMs: 1000 });
    expect(res.status).toBe(200);
    expect(n).toBe(2);
  });
});
