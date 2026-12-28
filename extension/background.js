// Linksweep: runs the collector in the tab you clicked in, keeps the result for this browser session only, and opens the results page.
// SPDX-License-Identifier: MIT

const canRead = (url) => /^(https?|file|ftp):/i.test(url || "");

function scrollThrough() {
  // Runs in the page: scrolls to the end so lazy pictures and endless lists load, then goes back. Stops after 15 s or when nothing new appears.
  return new Promise((done) => {
    const start = Date.now(), home = scrollY;
    let last = 0, still = 0;
    const step = () => {
      scrollBy(0, innerHeight * 0.9);
      const h = document.documentElement.scrollHeight, end = scrollY + innerHeight >= h - 4;
      still = end && h === last ? still + 1 : 0;
      last = h;
      if (still >= 4 || Date.now() - start > 15000) { scrollTo(0, home); setTimeout(done, 300); } else setTimeout(step, 180);
    };
    step();
  });
}

// The browser answers only when every frame of a page has answered, and one stuck ad frame never does. So each frame also hands in its links
// by itself, and Linksweep goes on once the page is there and nothing new has come for a moment.
const inject = (what) => chrome.scripting.executeScript({ injectImmediately: true, ...what });
const within = (ms, work) => Promise.race([work, new Promise((ok) => setTimeout(ok, ms))]);
const arrived = () => document.readyState !== "loading" || new Promise((ok) => { addEventListener("DOMContentLoaded", () => ok(true), { once: true }); setTimeout(ok, 3000); });
const waiting = new Map();
async function readFrames(tabId, selection) {
  const ticket = crypto.randomUUID(), came = new Map(), begun = Date.now(), target = { tabId, allFrames: true }; let latest = begun, every = null, failed = null;
  waiting.set(ticket, (frame, result) => { came.set(frame, result); latest = Date.now(); });
  inject({ target, func: (s, t) => { globalThis.__linksweepSelection = s; globalThis.__linksweepTicket = t; }, args: [selection, ticket] }).catch(() => {});
  inject({ target, files: ["collect.js"] }).then((r) => { every = r.map((x) => x.result).filter(Boolean); }, (e) => { failed = e; });
  while (!every && !failed && !(came.has(0) && Date.now() - latest > 1200) && Date.now() - begun < 15000) await new Promise((ok) => setTimeout(ok, 50));
  waiting.delete(ticket); if (failed && !came.size) throw failed;
  return every || [...came].sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}

async function sweep(tab, { selection = false, scroll = false } = {}) {
  const base = { tabId: tab.id, url: tab.url || "", title: tab.title || "", when: Date.now(), selection };
  if (tab.url && !canRead(tab.url)) return { ...base, error: "restricted", frames: [] };
  try {
    const target = { tabId: tab.id };
    await within(4000, inject({ target, func: arrived }));
    if (scroll) await within(20000, inject({ target, func: scrollThrough }));
    const frames = await readFrames(tab.id, selection);
    const top = frames.find((f) => f.top) || {};
    return { ...base, url: top.url || base.url, title: top.title || base.title, frames };
  } catch (e) {
    return { ...base, error: String((e && e.message) || e), frames: [] };
  }
}

async function open(tab, opts) {
  await show(await sweep(tab, opts), tab);
}

/** Several tabs into one list. Needs the permission to read websites, which the browser asks for the first time. */
async function openMany(tabs, tab) {
  const all = await Promise.all(tabs.filter((t) => canRead(t.url)).map((t) => sweep(t)));
  const good = all.filter((d) => !d.error);
  await show({ tabId: tab.id, url: good[0]?.url || tab.url || "", title: `${good.length} tabs`, when: Date.now(), pages: good.length, failed: tabs.length - good.length,
    error: good.length ? undefined : "restricted", frames: good.flatMap((d) => d.frames.map((f) => ({ ...f, page: d.title || d.url }))) }, tab);
}

/** The browser gives lists 10 MB of memory. When it runs out, the oldest lists make room; a list too big on its own is cut short and says so. */
async function keep(id, data) {
  for (;;) {
    try { return await chrome.storage.session.set({ [id]: data }); } catch (e) {
      if (!/quota/i.test(e.message)) throw e;
      const old = Object.entries(await chrome.storage.session.get()).filter(([k, v]) => k !== id && v && v.when).sort((a, b) => a[1].when - b[1].when)[0];
      if (old) { await chrome.storage.session.remove(old[0]); continue; }
      const f = data.frames.reduce((a, b) => (b.items.length > a.items.length ? b : a));
      if (f.items.length < 100) throw e;
      f.items = f.items.slice(0, f.items.length >> 1); data.cut = true;
    }
  }
}

async function show(data, tab) {
  const id = crypto.randomUUID();
  await keep(id, data);
  const place = tab.index >= 0 ? { index: tab.index + 1, openerTabId: tab.id } : {};
  await chrome.tabs.create({ url: `results.html?id=${id}`, ...place });
}

chrome.action.onClicked.addListener((tab) => open(tab));

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: "page", title: "Sweep this page for links", contexts: ["page", "link", "image", "video", "audio"] });
    chrome.contextMenus.create({ id: "selection", title: "Sweep only the selection", contexts: ["selection"] });
    chrome.contextMenus.create({ id: "tabs", title: "Sweep every tab in this window", contexts: ["action"] });
    chrome.contextMenus.create({ id: "picked", title: "Sweep only the tabs I have highlighted", contexts: ["action"] });
  });
});
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== "tabs" && info.menuItemId !== "picked") return open(tab, { selection: info.menuItemId === "selection" });
  if (!(await chrome.permissions.request({ origins: ["<all_urls>"] }))) return;
  openMany(await chrome.tabs.query({ windowId: tab.windowId, ...(info.menuItemId === "picked" ? { highlighted: true } : {}) }), tab);
});

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m && m.do === "frame" && sender.id === chrome.runtime.id) { waiting.get(m.ticket)?.(sender.frameId, m.result); return; }
  if (!m || m.do !== "again" || sender.id !== chrome.runtime.id) return;
  (async () => {
    let tab;
    try { tab = await chrome.tabs.get(m.tabId); } catch { return reply({ error: "closed" }); }
    const data = await sweep(tab, { scroll: m.scroll, selection: false });
    if (!data.error) await keep(m.id, data);
    reply(data);
  })();
  return true;
});
