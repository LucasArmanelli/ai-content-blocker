(() => {
  const MIN = 64;
  const seen = new WeakMap(); // img -> url checked
  const matched = new Set();
  const badges = new Map(); // img -> badge
  let mode = "flag";

  chrome.storage.sync.get({ mode: "flag" }, (v) => { mode = v.mode === "hide" ? "hide" : "flag"; applyAll(); });
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area === "sync" && ch.mode) { mode = ch.mode.newValue === "hide" ? "hide" : "flag"; applyAll(); }
  });

  function bigEnough(img) {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    return w >= MIN && h >= MIN;
  }

  function check(img) {
    const url = img.currentSrc || img.src;
    if (!url || !/^(https?:|data:|blob:|file:)/i.test(url)) return;
    if (!img.complete || !img.naturalWidth) return;
    if (!bigEnough(img)) return;
    if (seen.get(img) === url) return;
    seen.set(img, url);
    try {
      chrome.runtime.sendMessage({ type: "semia-check", url }, (res) => {
        if (chrome.runtime.lastError || !res) return;
        if ((img.currentSrc || img.src) !== url) return;
        if (res.ai) { img.dataset.semiaReasons = res.reasons.join("; "); mark(img); }
        else unmark(img);
      });
    } catch (e) { /* extension reloaded */ }
  }

  function mark(img) { matched.add(img); apply(img); }
  function unmark(img) { if (matched.delete(img)) { restore(img); removeBadge(img); } }

  function apply(img) {
    if (mode === "hide") { removeBadge(img); img.classList.add("semia-hidden"); }
    else { img.classList.remove("semia-hidden"); addBadge(img); }
  }
  function restore(img) { img.classList.remove("semia-hidden"); }
  function applyAll() { for (const img of matched) { if (!img.isConnected) { matched.delete(img); removeBadge(img); continue; } apply(img); } positionBadges(); }

  function addBadge(img) {
    if (badges.has(img)) return;
    const b = document.createElement("div");
    b.className = "semia-badge";
    b.textContent = "IA";
    b.title = "Possível imagem gerada por IA: " + (img.dataset.semiaReasons || "");
    (document.body || document.documentElement).appendChild(b);
    badges.set(img, b);
    positionBadge(img, b);
  }
  function removeBadge(img) { const b = badges.get(img); if (b) { b.remove(); badges.delete(img); } }
  function positionBadge(img, b) {
    const r = img.getBoundingClientRect();
    if (!img.isConnected || r.width === 0 || r.height === 0) { b.style.display = "none"; return; }
    b.style.display = "block";
    b.style.top = (r.top + window.scrollY + 4) + "px";
    b.style.left = (r.left + window.scrollX + 4) + "px";
  }
  let raf = 0;
  function positionBadges() {
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; for (const [img, b] of badges) { if (!img.isConnected) { removeBadge(img); matched.delete(img); } else positionBadge(img, b); } });
  }
  window.addEventListener("scroll", positionBadges, true);
  window.addEventListener("resize", positionBadges);
  setInterval(positionBadges, 1000);

  function scan(root) {
    if (root instanceof HTMLImageElement) check(root);
    if (root.querySelectorAll) root.querySelectorAll("img").forEach(check);
  }

  const mo = new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === "attributes" && m.target instanceof HTMLImageElement) check(m.target);
      for (const n of m.addedNodes) if (n.nodeType === 1) scan(n);
      for (const n of m.removedNodes) if (n.nodeType === 1) {
        if (n instanceof HTMLImageElement) { matched.delete(n); removeBadge(n); }
        if (n.querySelectorAll) n.querySelectorAll("img").forEach((i) => { matched.delete(i); removeBadge(i); });
      }
    }
    positionBadges();
  });
  mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "srcset"] });
  document.addEventListener("load", (e) => { if (e.target instanceof HTMLImageElement) check(e.target); }, true);
  scan(document);

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg && msg.type === "semia-count") {
      let n = 0; for (const img of matched) if (img.isConnected) n++;
      sendResponse({ count: n, mode });
    }
  });
})();
