/**
 * fetch for the public menu that rides out a waking or briefly unavailable server.
 *
 * Free hosting can answer the first request after a quiet spell with a "starting" page, a 502/503 or no
 * response at all. Those are retried with a short backoff for up to `totalMs`. A real answer such as
 * 404 "Menu not found" is returned at once and never retried.
 */
export class NotJsonError extends Error {}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const RETRY_STATUS = new Set([408, 425, 429, 500, 502, 503, 504, 520, 521, 522, 523, 524]);

export async function fetchJsonWithRetry(
  url: string,
  init: RequestInit = {},
  { totalMs = 45_000, attemptMs = 15_000, delays = [400, 800, 1500, 2500, 4000] } = {}
): Promise<Response> {
  const deadline = Date.now() + totalMs;
  let lastError: unknown = null;

  for (let attempt = 0; ; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1000, Math.min(attemptMs, deadline - Date.now())));
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      const isJson = (res.headers.get('content-type') || '').includes('json');
      // A successful answer that is not JSON is a host "starting" page, not our API.
      if (res.ok && !isJson) throw new NotJsonError(`Unexpected ${res.headers.get('content-type') || 'response'}`);
      if (!RETRY_STATUS.has(res.status)) return res;
      lastError = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastError = err;
    } finally {
      clearTimeout(timer);
    }

    const wait = delays[Math.min(attempt, delays.length - 1)];
    if (Date.now() + wait >= deadline) break;
    await sleep(wait);
  }

  throw lastError instanceof Error ? lastError : new Error('Request failed');
}
