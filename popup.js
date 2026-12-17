const countEl = document.getElementById("count");
const radios = [...document.querySelectorAll("input[name=mode]")];
chrome.storage.sync.get({ mode: "flag" }, (v) => { radios.forEach((r) => (r.checked = r.value === (v.mode === "hide" ? "hide" : "flag"))); });
radios.forEach((r) => r.addEventListener("change", () => { if (r.checked) chrome.storage.sync.set({ mode: r.value }); }));
function refresh() {
  chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
    if (!tab) return;
    chrome.tabs.sendMessage(tab.id, { type: "semia-count" }, { frameId: 0 }, (res) => {
      countEl.textContent = chrome.runtime.lastError || !res ? "n/d" : String(res.count);
    });
  });
}
refresh();
setInterval(refresh, 1000);
