const UA = 'andel-watcher/1.0 (personal listing alert; low volume)';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** GET a URL with one retry. Returns the response body as text. */
export async function get(url, { accept = '*/*' } = {}) {
  let lastErr;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, Accept: accept },
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.text();
    } catch (err) {
      lastErr = err;
      if (attempt === 1) await sleep(3000);
    }
  }
  throw lastErr;
}
