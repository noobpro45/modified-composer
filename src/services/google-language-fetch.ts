const REQUEST_TIMEOUT_MS = 12_000;
const RETRY_DELAYS_MS = [400, 1200];

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason instanceof Error ? signal.reason : new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason instanceof Error ? signal.reason : new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function fetchJsonOnce(url: string, signal?: AbortSignal): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("Google Translate request timed out")), REQUEST_TIMEOUT_MS);
  const onParentAbort = () => controller.abort(signal?.reason);
  signal?.addEventListener("abort", onParentAbort, { once: true });
  try {
    const response = await fetch(url, { cache: "no-store", signal: controller.signal });
    if (!response.ok) {
      const error = new Error(`Google Translate returned ${response.status}`);
      (error as Error & { status?: number }).status = response.status;
      throw error;
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onParentAbort);
  }
}

async function fetchGoogleJson(url: string, signal?: AbortSignal): Promise<unknown> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    if (signal?.aborted) {
      throw signal.reason instanceof Error ? signal.reason : new DOMException("Aborted", "AbortError");
    }
    try {
      return await fetchJsonOnce(url, signal);
    } catch (error) {
      if (signal?.aborted) throw error;
      const status = (error as Error & { status?: number }).status;
      if (status !== undefined && status !== 429) throw error;
      lastError = error;
      if (attempt < RETRY_DELAYS_MS.length) {
        const jitter = Math.floor(Math.random() * 200);
        await sleep(RETRY_DELAYS_MS[attempt] + jitter, signal);
      }
    }
  }
  throw lastError;
}

export { fetchGoogleJson };
