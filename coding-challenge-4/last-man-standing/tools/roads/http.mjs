// Polite requests to the public OpenStreetMap servers: one at a time, spaced, with a timeout and retries.
const SPACING_MS = 1_100;
const TIMEOUT_MS = 30_000;
const ATTEMPTS = 4;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function getJson(url) {
  for (let attempt = 1; ; attempt++) {
    await sleep(SPACING_MS);
    try {
      const res = await fetch(url, { headers: { "User-Agent": "roads-builder/1.0" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      console.log(`  ${e.message} (attempt ${attempt})`);
      if (attempt === ATTEMPTS) throw e;
      await sleep(5_000 * attempt);
    }
  }
}
