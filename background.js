importScripts("detect.js");

const cache = new Map(); // url -> Promise<result>
const MAX_CACHE = 2000;

async function readHead(resp) {
  if (!resp.body) return new Uint8Array(await resp.arrayBuffer());
  const reader = resp.body.getReader();
  const chunks = [];
  let total = 0;
  while (total < SemIADetect.LIMIT) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  try { reader.cancel(); } catch (e) {}
  const out = new Uint8Array(Math.min(total, SemIADetect.LIMIT));
  let off = 0;
  for (const c of chunks) { const n = Math.min(c.length, out.length - off); out.set(c.subarray(0, n), off); off += n; if (off >= out.length) break; }
  return out;
}

async function analyze(url) {
  try {
    const opts = { credentials: "include" };
    if (/^https?:/i.test(url)) opts.headers = { Range: "bytes=0-" + (SemIADetect.LIMIT - 1) };
    const resp = await fetch(url, opts);
    if (!resp.ok && resp.status !== 206) return { ai: false, reasons: [], error: "HTTP " + resp.status };
    const bytes = await readHead(resp);
    return await SemIADetect.detectAI(bytes);
  } catch (e) {
    return { ai: false, reasons: [], error: String(e && e.message || e) };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === "semia-check" && typeof msg.url === "string") {
    if (!cache.has(msg.url)) {
      if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
      cache.set(msg.url, analyze(msg.url));
    }
    cache.get(msg.url).then(sendResponse);
    return true;
  }
});
