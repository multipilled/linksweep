// Linksweep results page. Page text is only ever set as text, never as HTML. SPDX-License-Identifier: MIT
import { TYPES, NAME, QUIET, SORTS, FORMATS, tidy, matcher, forJD, forSaving, siteList, onSites, foundIn } from "./sort.js";
import { zipper } from "./zip.js";
import { pager, fetchPage } from "./thread.js";

const $ = (id) => document.getElementById(id), make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const num = (n) => n.toLocaleString(), links = (n) => `${num(n)} link${n === 1 ? "" : "s"}`;
const JA = { page: "頁", image: "画像", video: "動画", audio: "音声", document: "書類", archive: "圧縮", app: "実行", embed: "埋込", feed: "配信", caption: "字幕", contact: "連絡", magnet: "磁石", code: "符号", font: "書体", segment: "断片", other: "他" };
const ja = (t, cls = "ja") => { const e = make("span", cls, t); e.lang = "ja"; e.setAttribute("aria-hidden", "true"); return e; };
const PACE = 600, BUSY = 8000;      // milliseconds between a thread's pages, and when a forum is busy
const id = new URLSearchParams(location.search).get("id"), CHUNK = 300, JD = "http://127.0.0.1:9666/";
const COLS = [["order", "#", "The order links appear on the page"], ["name", "Name", "Link text or file name, A to Z"], ["address", "Address", "Site first, then folder and file"], ["ext", "File", "File type"], ["size", "Size", "Picture and video size"], ["where", "Found in", "Where on the page it was"]];
const stored = await chrome.storage.local.get(["set", "sent", "got"]);
const set = { group: "type", sort: "order", dir: 1, merge: true, largest: true, strip: true, thumbs: true, hideSent: false, autostart: false, autoAudio: true, autoOn: true, autoSites: [], ...stored.set };
if (!SORTS[set.sort]) set.sort = "order";
let judged = new Set(), auto = new Set();       // addresses auto-select has already decided on, and the ones it picked
let data, rows = [], shown = [], line = [], picked = new Set(), last = null, cur = null;
const folded = new Set(QUIET), limit = new Map(), only = { type: new Set(), ext: new Set(), site: new Set() };

// Links already sent or saved are remembered as short fingerprints on this computer, never as addresses
const print = (s) => { let a = 0x811c9dc5, b = 0x9e3779b1; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 1597334677); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
let sent = new Set(stored.sent || []);
const got = new Set(stored.got || []);                                 // files saved from accounts, by name, since their addresses keep changing
const remember = (list) => { list.forEach((r) => { sent.add(print(r.url)); r.sent = true; }); if (sent.size > 20000) sent = new Set([...sent].slice(-20000)); chrome.storage.local.set({ sent: [...sent] }); };

let toastTimer;
function toast(text, ms = 3500) { const t = $("toast"); t.textContent = text; t.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), ms); }
const save = () => chrome.storage.local.set({ set });

function load() {
  const keep = new Set([...picked].map((r) => r.url));
  rows = tidy(data.frames, data.url, set);
  rows.forEach((r) => { r.saved = !!r.post && got.has(mark(r.name)); r.sent = r.saved || sent.has(print(r.url)); });
  picked = new Set(rows.filter((r) => keep.has(r.url))); last = cur = null; autoPick();
  document.title = `${links(rows.length)} · ${data.title || data.url}`;
  $("title").textContent = data.title || data.url || "This page";
  $("source").textContent = data.pages ? "" : data.url; if (!data.pages && /^https?:/i.test(data.url)) $("source").href = data.url;
  $("package").placeholder = data.title || "Page title";
  const parted = data.pages || data.frames.some((f) => f.part); $("group").querySelector("[value=page]").hidden = !parted; $("group").querySelector("[value=page]").textContent = data.pages ? "Tab" : "Page"; if (set.group === "page" && !parted) set.group = $("group").value = "type";
  for (const b of ["again", "scroll"]) $(b).hidden = !!data.pages;
  if (!sweeping) offerThread();
  notes(); draw(); autoList();
}

// ---- a whole thread ------------------------------------------------------------------------------------------------
let sweeping = null, thread = null;
function offerThread() {
  const top = !data.pages && data.frames.filter((f) => f.top || f.part);
  if (top && !thread) { thread = pager(top.flatMap((f) => f.items.filter((i) => i.k === "link").map((i) => i.u)), data.url); if (thread) { $("threadFrom").value = 1; $("threadTo").value = thread.last; } }
  $("thread").hidden = !thread; if (thread) { $("threadName").textContent = `This has ${num(thread.last)} pages, you're on ${num(thread.now)}`; threadLabel(); }
}
const threadLabel = () => { if (!sweeping) { const n = $("threadTo").value - $("threadFrom").value + 1; $("threadGo").textContent = n > 0 ? `Sweep ${num(n)} page${n === 1 ? "" : "s"}` : "Sweep"; } };
async function sweepThread(e) {
  e.preventDefault(); if (sweeping) { sweeping.stop = true; sweeping.wake(); return; }
  const from = Math.max(1, +$("threadFrom").value || 1), all = +$("threadTo").value >= thread.last; let to = Math.max(from, Math.min(+$("threadTo").value || thread.last, thread.last)), n = from, end = "", read = 0, timer = 0;
  const me = (sweeping = { stop: false, wake() {} }), bar = $("threadBar"), say = (t) => { $("threadState").textContent = t; }, wait = (ms) => new Promise((ok) => { me.wake = ok; setTimeout(ok, ms); });
  const run = async (what) => { try { return (await chrome.scripting.executeScript({ target: { tabId: data.tabId }, ...what }))[0].result; } catch { return null; } };
  $("threadGo").textContent = "Stop"; $("threadGo").classList.remove("main"); bar.hidden = false;
  for (let tries = 0; n <= to && !me.stop; ) {
    say(`Reading page ${num(n)} of ${num(to)}… ${links(rows.length)} so far.`); bar.firstChild.style.width = `${(100 * (n - from)) / (to - from + 1)}%`;
    const got = await run({ func: fetchPage, args: [thread.url(n)] });
    if (!got) { end = "The forum's tab was closed or has moved to another site. Open the thread and click Linksweep there again."; break; }
    if (got.guard || got.status === 429 || got.status === 503 || got.status === 0) {       // busy: wait longer each time, then give up politely
      if (++tries > 3) { end = got.guard ? "The forum wants to check your browser first. Open the thread, pass its check, then go on." : got.status ? "The forum asked to slow down. Wait a few minutes, then go on." : "The forum didn't answer. Check the connection, then go on."; break; }
      say(`Page ${num(n)}: the forum is busy, waiting a moment…`); await wait(BUSY * tries); continue;
    }
    if (got.status === 401 || got.status === 403) { end = `The forum doesn't show page ${num(n)} to you. Sign in there, then go on.`; break; }
    tries = 0; const page = got.status < 400 ? await run({ files: ["collect.js"] }) : null;
    if (page) {
      page.top = false; page.part = n; page.page = `Page ${n}`; read++;
      if (n === thread.now) data.frames = data.frames.filter((f) => f.part);        // the same page again, now in its place
      data.frames = [...data.frames.filter((f) => f.part !== n), page].sort((a, b) => (a.part || 0) - (b.part || 0));
      const more = pager(page.items.filter((i) => i.k === "link").map((i) => i.u), page.url); if (more && more.last > thread.last && more.last < thread.last + 200) { thread.last = more.last; if (all) to = more.last; }
      clearTimeout(timer); timer = setTimeout(load, read % 5 === 1 ? 0 : 600);
    }
    n++; $("threadFrom").value = Math.min(n, to); if (n <= to && !me.stop) await wait(PACE + Math.random() * PACE);
  }
  clearTimeout(timer); const done = n > to; bar.firstChild.style.width = done ? "100%" : bar.firstChild.style.width; sweeping = null; $("threadGo").classList.add("main"); $("threadTo").value = to; if (done) $("threadFrom").value = 1; load();
  const kinds = [["image", "pictures"], ["video", "videos"]].map(([t, w]) => [rows.filter((r) => r.type === t).length, w]).filter(([c]) => c).map(([c, w]) => `${num(c)} ${w}`);
  say(`${done ? "Done: " : me.stop ? "Stopped. " : ""}${read ? `read ${num(read)} page${read === 1 ? "" : "s"}, ${links(rows.length)}${kinds.length ? `, with ${kinds.join(" and ")}` : ""}.` : ""} ${end}`.trim()); if (!done) $("threadGo").textContent = `Go on from page ${num(n)}`;
  chrome.storage.session.set({ [id]: data }).catch(() => {});
}

/** Picks audio files and links to the user's own sites. Each address is decided once, so a link you unpick stays unpicked. */
const byAudio = (r) => set.autoAudio && r.type === "audio", bySite = (r) => set.autoOn && onSites(r.host, set.autoSites);
function autoPick() {
  const fresh = rows.filter((r) => !judged.has(r.url) && !QUIET.has(r.type) && !r.sent && (byAudio(r) || bySite(r)));
  fresh.forEach((r) => { judged.add(r.url); auto.add(r.url); picked.add(r); });
}
function setSites(list) {
  const was = set.autoSites.length;
  set.autoSites = list; for (const r of rows) if (auto.has(r.url) && !byAudio(r) && !onSites(r.host, list)) { auto.delete(r.url); judged.delete(r.url); picked.delete(r); }   // a removed site takes its picks with it
  if (list.length > was) set.autoOn = $("autoOn").checked = true; save(); autoPick(); notes(); draw(); autoList();
}
function autoList() {
  $("autoSites").replaceChildren(...set.autoSites.map((s) => {
    const n = rows.filter((r) => !QUIET.has(r.type) && onSites(r.host, [s])).length, b = make("button", "site"); b.type = "button"; b.title = `Remove ${s}`; b.setAttribute("aria-label", `Remove ${s}`);
    b.append(s, make("b", "", num(n)), make("i", "", "×")); b.onclick = () => setSites(set.autoSites.filter((x) => x !== s)); return b;
  }));
  $("autoSites").hidden = !set.autoSites.length;
}

function notes() {
  const box = $("notes"); box.replaceChildren();
  const say = (text, label, run) => { const p = make("p", "", text); if (label) { const b = make("button", "", label); b.onclick = run; p.append(b); } box.append(p); };
  const on = rows.filter((r) => auto.has(r.url) && picked.has(r));
  const mine = on.filter(bySite), from = [...new Set(mine.map((r) => r.site))], heard = on.length - mine.length;
  if (on.length) say(`Auto-selected ${[mine.length && `${links(mine.length)} from ${from.slice(0, 4).join(", ")}${from.length > 4 ? " and more" : ""}`, heard && `${num(heard)} audio file${heard === 1 ? "" : "s"}`].filter(Boolean).join(", and ")}.`, "Unpick them", () => { on.forEach((r) => picked.delete(r)); auto = new Set(); notes(); marks(); });
  if (data.selection) say("Only the part you selected.");
  if (data.failed) say(`${data.failed} tab${data.failed === 1 ? "" : "s"} could not be read.`);
  const outside = data.frames.reduce((n, f) => n + (f.part ? 0 : f.outside), 0), read = data.frames.filter((f) => !f.top && !f.part).length;
  if (!data.pages && outside > read) say(`${outside - read} embedded frame${outside - read === 1 ? "" : "s"} from other sites could not be read.`, "Allow and read them", async () => {
    if (await chrome.permissions.request({ origins: ["<all_urls>"] })) again(false);
  });
  if (data.cut) say("There were too many links to keep in memory, so this list is cut short.");
  else if (data.frames.some((f) => f.full)) say("This page is huge: only the first 60,000 addresses are listed.");
}

// ---- filters -------------------------------------------------------------------------------------------------------
const siteName = (r) => r.site || "No site", extName = (r) => r.ext || "none";
const KEY = { type: (r) => r.type, ext: extName, site: siteName };
const pass = (r, skip) => Object.keys(only).every((k) => k === skip || !only[k].size || only[k].has(KEY[k](r)));
const tally = (list, k) => { const m = new Map(); list.forEach((r) => m.set(KEY[k](r), (m.get(KEY[k](r)) || 0) + 1)); return m; };
function toggle(k, v, alone) {
  const s = only[k];
  if (alone) { const was = s.size === 1 && s.has(v); s.clear(); if (!was) s.add(v); } else s.has(v) ? s.delete(v) : s.add(v);
  if (k === "type") { only.ext.clear(); if (s.has(v)) folded.delete(v); }
  limit.clear(); draw();
}
function chip(k, v, text, n, kanji) {
  const b = make("button"); if (kanji) b.append(ja(kanji)); b.append(text + " ", make("b", "", num(n)));
  b.setAttribute("aria-pressed", only[k].has(v)); b.title = "Click to add or remove. Shift+click to show only this."; b.onclick = (e) => toggle(k, v, e.shiftKey); return b;
}
function allChip(k, n) { const b = make("button", "every"); b.append("All ", make("b", "", num(n))); b.setAttribute("aria-pressed", !only[k].size); b.onclick = () => { only[k].clear(); if (k === "type") only.ext.clear(); limit.clear(); draw(); }; return b; }

function filters(base) {
  const forType = base.filter((r) => pass(r, "type") || (only.ext.size && Object.keys(only).every((k) => k === "type" || k === "ext" || !only[k].size || only[k].has(KEY[k](r)))));
  const t = tally(forType, "type"); $("types").replaceChildren(allChip("type", forType.length), ...TYPES.filter(([k]) => t.has(k) || only.type.has(k) || k === "audio").map(([k, name]) => chip("type", k, name, t.get(k) || 0, JA[k])));
  const forExt = base.filter((r) => pass(r, "ext")), e = [...tally(forExt, "ext")].filter(([k]) => k !== "none").sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  for (const k of only.ext) if (k !== "none" && !e.some((x) => x[0] === k)) e.push([k, 0]);
  const none = forExt.filter((r) => !r.ext).length, box = $("exts");
  box.hidden = e.length + (none ? 1 : 0) < 2 && !only.ext.size;
  box.replaceChildren(allChip("ext", forExt.length), ...e.slice(0, 40).map(([k, n]) => chip("ext", k, k.toUpperCase(), n)), ...(none ? [chip("ext", "none", "No file type", none)] : []));
  const s = [...tally(base.filter((r) => pass(r, "site")), "site")].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])), q = $("siteSearch").value.trim().toLowerCase();
  for (const k of only.site) if (!s.some((x) => x[0] === k)) s.push([k, 0]);
  $("siteList").replaceChildren(...s.filter(([k]) => k.toLowerCase().includes(q)).slice(0, 300).map(([k, n]) => { const l = make("label"), c = make("input"); c.type = "checkbox"; c.checked = only.site.has(k); c.onchange = () => toggle("site", k); l.append(c, make("span", "", k), make("b", "", num(n)));
    if (k !== "No site") { const on = set.autoSites.includes(k), st = make("button", "star", on ? "★" : "☆"); st.type = "button"; st.setAttribute("aria-pressed", on); st.title = on ? `Stop auto-selecting ${k}` : `Always auto-select links from ${k}`; st.setAttribute("aria-label", st.title); st.onclick = (e) => { e.preventDefault(); setSites(on ? set.autoSites.filter((x) => x !== k) : [...set.autoSites, k]); }; l.append(st); }
    return l; }));
  $("sitesLabel").textContent = !only.site.size ? "All sites" : only.site.size === 1 ? [...only.site][0] : `${num(only.site.size)} sites`; $("sitesLabel").classList.toggle("set", !!only.site.size);
}

function columns() {
  $("cols").replaceChildren(make("span"), make("span", "gap"), ...COLS.map(([k, name, tip]) => {
    const b = make("button", "c-" + k, name), on = set.sort === k; b.title = tip + (on ? ". Click to reverse." : ". Click to sort."); b.setAttribute("aria-pressed", on);
    if (on) b.append(make("i", "", set.dir > 0 ? "▲" : "▼"));
    b.onclick = () => { if (on) set.dir = -set.dir; else { set.sort = k; set.dir = 1; } limit.clear(); save(); draw(); }; return b;
  }));
}

// ---- the list ------------------------------------------------------------------------------------------------------
const GROUP = { type: (r) => r.type, host: (r) => r.host || "No site", ext: (r) => (r.ext ? r.ext.toUpperCase() : "No file type"), page: (r) => r.page, where: (r) => foundIn(r.from) };
function draw() {
  const match = matcher($("search").value), base = rows.filter((r) => match(r) && !(set.hideSent && r.sent));
  filters(base); columns();
  const by = SORTS[set.sort], g = GROUP[set.group], groups = new Map(), list = $("list"), top = list.scrollTop;
  for (const r of base.filter((r) => pass(r)).sort((a, b) => set.dir * by(a, b))) { const k = g ? g(r) : ""; (groups.get(k) || groups.set(k, []).get(k)).push(r); }
  const order = [...groups];
  if (set.group === "type") order.sort((a, b) => TYPES.findIndex((t) => t[0] === a[0]) - TYPES.findIndex((t) => t[0] === b[0]));
  else if (set.group === "host" && set.sort === "address") order.sort((a, b) => set.dir * by(a[1][0], b[1][0]));
  else if (g && set.group !== "page") order.sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const bits = document.createDocumentFragment(); shown = []; line = [];
  for (const [k, items] of order) {
    shown.push(...items);
    const sec = make("section"), shut = g && folded.has(k); sec.items = items;
    if (g) {
      const title = set.group === "type" ? NAME[k] : k, h = make("div", "head"), c = make("input"), f = make("button", "", shut ? "Show" : "Hide");
      c.type = "checkbox"; c.setAttribute("aria-label", `Pick all: ${title}`); c.onchange = () => { items.forEach((r) => (c.checked ? picked.add(r) : picked.delete(r))); marks(); };
      f.onclick = () => { shut ? folded.delete(k) : folded.add(k); draw(); };
      h.append(c, ...(set.group === "type" ? [ja(JA[k], "ja big")] : []), make("h2", "", title), make("span", "", num(items.length)), f); sec.append(h);
    }
    if (!shut) {
      line.push(...items); const max = limit.get(k) || CHUNK;
      for (const r of items.slice(0, max)) sec.append(row(r));
      if (items.length > max) { const b = make("button", "next", `Show ${num(Math.min(CHUNK * 3, items.length - max))} more of ${num(items.length - max)}`); b.onclick = () => { limit.set(k, max + CHUNK * 3); draw(); }; sec.append(b); }
    }
    bits.append(sec);
  }
  if (!shown.length) {
    const p = make("p", "empty", rows.length ? "No links match these filters. " : "No links were found on this page."); p.prepend(ja("今夜は収穫なし", "ja none"));
    if (rows.length) { const b = make("button", "", "Clear filters"); b.onclick = clearFilters; p.append(b); } bits.append(p);
  }
  list.replaceChildren(bits); list.scrollTop = top; document.body.classList.toggle("nothumbs", !set.thumbs); $("cols").style.setProperty("--bar", list.offsetWidth - list.clientWidth + "px"); marks();
}
function clearFilters() { Object.values(only).forEach((s) => s.clear()); $("search").value = $("siteSearch").value = ""; set.hideSent = $("hideSent").checked = false; limit.clear(); draw(); }

function row(r) {
  const e = make("div", "row"); e.row = r; r.el = e;
  const c = make("input"); c.type = "checkbox"; c.tabIndex = -1; c.setAttribute("aria-label", `Pick ${r.text || r.name || r.url}`);
  const th = make("div", "thumb");
  const shot = r.thumb || (r.type === "image" ? r.url : "");
  if (set.thumbs && /^https?:/i.test(shot)) { const i = make("img"); i.loading = "lazy"; i.decoding = "async"; i.referrerPolicy = "no-referrer"; i.alt = ""; i.draggable = false; i.onerror = () => th.replaceChildren(r.ext || "image"); i.src = shot; th.append(i); }
  else { th.textContent = r.ext; if (!r.ext) th.classList.add("none"); }
  const name = make("div", "name"); name.append(make("b", "", r.text || (r.type === "page" ? r.path.replace(/^\/|\/$/g, "") : r.name) || r.host || r.url)); name.title = r.text || r.name || "";
  if (r.sent) name.append(make("em", "", r.saved ? "Saved" : "Sent"));
  const a = make("a", "addr"); a.draggable = false; a.title = r.url;
  if (r.host) a.append(make("strong", "", r.host.replace(/^www\./, "")), make("span", "", r.path === "/" ? "" : r.path)); else a.append(make("span", "", r.url));
  if (/^(https?|ftp):/i.test(r.url)) { a.href = r.url; a.target = "_blank"; a.rel = "noreferrer"; a.tabIndex = -1; }
  const size = make("span", "size", r.w && r.h ? `${r.w} × ${r.h}` : r.w ? `${r.w} wide` : ""), where = make("span", "where", r.where + (r.n > 1 ? `, ${r.n} times` : "")); where.title = [...r.from].join(", ");
  e.append(c, th, make("span", "no", num(r.order)), name, a, make("span", "ext", r.blob ? "In page" : r.ext.toUpperCase()), size, where);
  return e;
}

function marks() {
  for (const e of document.querySelectorAll(".row")) { const on = picked.has(e.row); e.classList.toggle("on", on); e.classList.toggle("cur", e.row === cur); e.firstChild.checked = on; }
  for (const s of document.querySelectorAll("section")) { const c = s.querySelector(".head input"); if (!c) continue; const n = s.items.filter((r) => picked.has(r)).length; c.checked = n === s.items.length; c.indeterminate = n > 0 && n < s.items.length; }
  const vis = shown.filter((r) => picked.has(r)).length, all = $("all"), n = picked.size, hid = n - vis;
  all.checked = shown.length > 0 && vis === shown.length; all.indeterminate = vis > 0 && vis < shown.length;
  $("picked").textContent = n ? `${num(n)} picked${hid ? ` (${num(hid)} hidden by filters)` : ""}` : `Pick all ${num(shown.length)}`;
  $("total").textContent = shown.length === rows.length ? links(rows.length) : `${num(shown.length)} of ${links(rows.length)}`;
  for (const b of ["txt", "csv", "files", "jd", "open", "none"]) $(b).disabled = !n; $("invert").disabled = !shown.length;
  document.querySelectorAll("[data-copy]").forEach((b) => (b.disabled = !n));
}

// ---- picking: click, Shift+click, drag, keyboard -------------------------------------------------------------------
const span = (a, b) => { const i = line.indexOf(a), j = line.indexOf(b); return i < 0 || j < 0 ? [b] : line.slice(Math.min(i, j), Math.max(i, j) + 1); };
let drag = null, moved = false, lastOn = true;
$("list").addEventListener("pointerdown", (e) => {
  moved = false;
  const el = e.target.closest(".row"); if (!el || e.button || e.shiftKey || (e.target.closest("a") && !e.ctrlKey && e.pointerType !== "mouse")) return;
  drag = { from: el.row, on: !picked.has(el.row), before: new Set(picked) };
});
$("list").addEventListener("pointerover", (e) => {
  if (!drag || !(e.buttons & 1)) return; const el = e.target.closest(".row"); if (!el || (el.row === drag.from && !moved)) return;
  moved = true; picked = new Set(drag.before); span(drag.from, el.row).forEach((r) => (drag.on ? picked.add(r) : picked.delete(r))); last = drag.from; lastOn = drag.on; cur = el.row; marks();
});
addEventListener("pointerup", () => { drag = null; });
$("list").addEventListener("click", (e) => {
  const el = e.target.closest(".row"); if (!el) return;
  if (moved) { if (e.target.closest("a")) e.preventDefault(); moved = false; setTimeout(marks); return; }
  if (e.target.closest("a") && !e.shiftKey) return;               // an address opens; Shift+click on it picks
  if (e.target.closest("a")) e.preventDefault();
  const r = el.row;
  if (e.shiftKey && last && line.includes(last)) span(last, r).forEach((x) => (lastOn ? picked.add(x) : picked.delete(x)));
  else { lastOn = !picked.has(r); lastOn ? picked.add(r) : picked.delete(r); last = r; }
  cur = r; marks();
});
$("list").addEventListener("dragstart", (e) => e.preventDefault());

// A larger look at a picture while the pointer rests on its preview
let peekTimer; const peek = $("peek");
$("list").addEventListener("pointerover", (e) => {
  clearTimeout(peekTimer); peek.hidden = true; const i = e.target.closest(".thumb img"); if (!i || e.buttons) return;
  peekTimer = setTimeout(() => { peek.referrerPolicy = "no-referrer"; peek.src = i.src; const b = i.getBoundingClientRect(); peek.style.left = b.right + 12 + "px"; peek.style.top = Math.max(8, Math.min(b.top - 120, innerHeight - 368)) + "px"; peek.hidden = false; }, 250);
});
$("list").addEventListener("pointerleave", () => { clearTimeout(peekTimer); peek.hidden = true; });

// ---- what to do with them ------------------------------------------------------------------------------------------
const chosen = () => { const s = shown.filter((r) => picked.has(r)), in_ = new Set(s); return [...s, ...[...picked].filter((r) => !in_.has(r)).sort((a, b) => set.dir * SORTS[set.sort](a, b))]; };
const fileName = (ext) => `${(data.title || "links").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "links"} links.${ext}`;
function download(fmt, ext, mime) {
  const list = chosen(), a = make("a"); a.href = URL.createObjectURL(new Blob([FORMATS[fmt](list, data)], { type: mime + ";charset=utf-8" })); a.download = fileName(ext); a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000); remember(list); draw(); toast(`Saved ${links(list.length)}.`);
}

// ---- saving the files themselves -----------------------------------------------------------------------------------
const clean = (s, n) => String(s).replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").replace(/^[. ]+|[. ]+$/g, "").slice(0, n).trim();
/** Downloads/Linksweep/<page>/<name> */
function place(top, name, ext) {
  const base = clean(name, 150) || "file";
  return ["Linksweep", clean(top, 60) || "links", base.toLowerCase().endsWith("." + ext) ? base : `${base}.${ext}`].join("/");
}
const mark = (name) => print("file " + name);
/** Saves files four at a time while more are still coming in. */
function saver(tick) {
  const queue = [], ends = new Map(), s = { done: 0, bad: 0, total: 0, last: 0, stop: false, asking: false }; let busy = 0, over = false, finish;
  const all = new Promise((ok) => (finish = ok)), over_ = (d) => { const f = ends.get(d.id); if (f && d.state && d.state.current !== "in_progress") f(d.state.current === "complete"); };
  chrome.downloads.onChanged.addListener(over_);
  const one = async (x) => {
    const start = chrome.downloads.download({ url: x.url, filename: x.path, conflictAction: "uniquify", saveAs: false });
    // Brave asks where to save every file unless that is switched off. No name after a while means its window is open.
    let named = false; const look = setInterval(async () => { const [d] = await chrome.downloads.search({ orderBy: ["-startTime"], limit: 1 }).catch(() => []) || []; const ask = !named && !!d && d.state === "in_progress" && !d.filename; if (ask !== s.asking) { s.asking = ask; s.asked ||= ask; $("askWhere").hidden = !ask && !s.asked; if (ask) { s.stop = true; } } }, 1500);
    let id; try { id = await start; } finally { named = true; }
    const good = await new Promise((ok) => { ends.set(id, ok); chrome.downloads.search({ id }).then(([d]) => { if (!d || d.state === "interrupted") ok(false); else if (d.state === "complete") ok(true); }); });
    clearInterval(look); s.asking = false; ends.delete(id); if (good) s.last = id; return good;
  };
  const next = () => {
    while (busy < (s.done ? 4 : 1) && queue.length && !s.stop) {       // the first one alone, so there is never a pile of windows
      const x = queue.shift(); busy++;
      one(x).catch(() => false).then((ok) => (ok || s.stop || s.asked ? ok : one(x).catch(() => false))).then((ok) => { ok === true ? (s.done++, x.key && got.add(x.key)) : s.bad++; busy--; tick(s); next(); });
    }
    if (!busy && (s.stop || (over && !queue.length))) { chrome.downloads.onChanged.removeListener(over_); chrome.storage.local.set({ got: [...got].slice(-100000) }); finish(s); }
  };
  return { add(list) { queue.push(...list); s.total += list.length; tick(s); next(); }, end() { over = true; next(); return all; }, halt() { s.stop = true; next(); } };
}
const today = () => new Date().toISOString().slice(0, 10), wantsZip = () => (set.saveAs || (navigator.brave ? "zip" : "folder")) === "zip";
/** Hands a finished ZIP to the browser, which may ask once where to put it. Gives the download's number, or 0 if it wasn't saved. */
async function putZip(blob, name, keys) {
  const url = URL.createObjectURL(blob); let id; try { id = await chrome.downloads.download({ url, filename: name, conflictAction: "uniquify" }); } catch { return 0; }
  const ok = await new Promise((done) => { const t = setInterval(async () => { const [d] = await chrome.downloads.search({ id }); if (!d || d.state !== "in_progress") { clearInterval(t); done(!!d && d.state === "complete"); } }, 400); });
  if (!ok) return 0; keys.forEach((k) => k && got.add(k)); chrome.storage.local.set({ got: [...got].slice(-100000) }); setTimeout(() => URL.revokeObjectURL(url), 60000); return id;
}

let saving = null;
async function saveFiles() {
  if (saving) return saving.halt();
  const list = forSaving(chosen()), left = picked.size - list.length, b = $("files");
  if (!list.length) return toast("None of the picked links is a file the browser can save. Try JDownloader for players and pages.", 6000);
  const asZip = list.length > 1 && wantsZip(), hosts = [...new Set(list.map((r) => new URL(r.url).protocol + "//" + new URL(r.url).hostname + "/*"))];      // gathering a ZIP means reading the files' own servers
  if (!(await chrome.permissions.request({ permissions: ["downloads"], origins: !asZip ? [] : hosts.length > 8 ? ["<all_urls>"] : hosts }))) return toast("Linksweep needs your OK to save files.");
  const top = data.title || "links", tick = (s) => (b.textContent = `Stop (${num(s.done + s.bad)} of ${num(s.total)})`);
  saving = !asZip ? saver(tick) : zipper({ tick, save: (blob, n, keys) => putZip(blob, `Linksweep/${clean(top, 60) || "links"} ${today()}${n > 1 ? ` part ${n}` : ""}.zip`, keys) });
  saving.add(list.map((r) => ({ url: r.url, path: place(top, r.name || r.host, r.ext), key: r.post ? mark(r.name) : "", day: r.date })));
  const s = await saving.end(); saving = null; b.textContent = "Download files"; if (!s.stop && !s.bad && s.saved !== false) remember(list); load();
  if (s.saved === false) return toast("The ZIP was not saved. Press Download files to gather it again.", 8000);
  toast(`Saved ${num(s.done)} file${s.done === 1 ? "" : "s"} to Downloads/Linksweep/${clean(top, 60)}${asZip ? ` ${today()}.zip` : ""}.${s.bad ? ` ${num(s.bad)} failed.` : ""}${left ? ` ${num(left)} picked link${left === 1 ? " is" : "s are"} not files.` : ""}`, 8000);
}

// ---- JDownloader ---------------------------------------------------------------------------------------------------
async function toJD() {
  const list = forJD(chosen()), left = picked.size - list.length, b = $("jd");
  if (!list.length) return toast("JDownloader can't take these: they only exist inside the page.");
  b.disabled = true; b.textContent = "Sending…";
  try {
    const up = await fetch(JD + "jdcheck.js", { signal: AbortSignal.timeout(4000) }).then((r) => r.text()).catch(() => "");
    if (!/jdownloader\s*=\s*true/.test(up)) return toast("JDownloader isn't answering. Start JDownloader 2 and try again.", 6000);
    const wait = setTimeout(() => toast("JDownloader is asking whether to accept links from this site. Answer it there.", 60000), 2500);
    const body = new URLSearchParams({ urls: list.map((r) => r.url).join("\r\n"), source: data.url, package: $("package").value.trim() || data.title || new URL(data.url).hostname });
    if (set.autostart) body.set("autostart", "true");
    const r = await fetch(JD + "flash/add", { method: "POST", body, signal: AbortSignal.timeout(180000) }).finally(() => clearTimeout(wait)), text = await r.text();
    if (!r.ok || /^failed/i.test(text)) return toast("JDownloader refused the links" + (text ? `: ${text.trim().slice(0, 120)}` : "."), 7000);
    remember(list); draw(); toast(`Sent ${links(list.length)} to JDownloader.${left ? ` ${num(left)} could not be sent.` : ""}`);
  } catch (e) { toast(e.name === "TimeoutError" ? "JDownloader didn't answer in time." : "The links could not be sent: " + e.message, 6000); } finally { b.textContent = "Send to JDownloader"; marks(); }
}
async function copy(fmt) { const list = chosen(); if (!list.length) return; await navigator.clipboard.writeText(FORMATS[fmt](list, data)); $("copy").open = false; toast(`Copied ${links(list.length)}.`); }

async function again(scroll) {
  $("more").open = false; toast(scroll ? "Scrolling through the page…" : "Reading the page again…", 30000);
  const me = await chrome.tabs.getCurrent(), back = () => chrome.tabs.update(me.id, { active: true });
  if (scroll) { await chrome.tabs.update(data.tabId, { active: true }).catch(() => {}); setTimeout(back, 16500); }
  const d = await chrome.runtime.sendMessage({ do: "again", tabId: data.tabId, id, scroll });
  if (scroll) back();
  if (!d || d.error) return toast(d && d.error === "closed" ? "That tab is closed." : "The page has changed. Go to its tab and click the Linksweep button again.", 6000);
  const before = rows.length; data = d; thread = null; load(); toast(`${links(rows.length)} found${rows.length > before ? `, ${num(rows.length - before)} new` : ""}.`);
}

// ---- wiring --------------------------------------------------------------------------------------------------------
$("askWhere").querySelector("button").onclick = () => chrome.tabs.create({ url: "chrome://settings/downloads" });
$("filesAs").value = wantsZip() ? "zip" : "folder"; $("filesAs").onchange = () => { set.saveAs = $("filesAs").value; save(); };
$("autoOn").checked = set.autoOn; $("autoOn").onchange = () => { set.autoOn = $("autoOn").checked; save(); for (const r of rows) if (!byAudio(r) && onSites(r.host, set.autoSites)) { judged.delete(r.url); auto.delete(r.url); } autoPick(); notes(); draw(); };
$("autoAudio").checked = set.autoAudio; $("autoAudio").onchange = () => {
  set.autoAudio = $("autoAudio").checked; save();
  for (const r of rows) if (r.type === "audio" && !bySite(r)) { judged.delete(r.url); if (auto.delete(r.url) && !set.autoAudio) picked.delete(r); }   // switched off, it takes its picks with it
  autoPick(); notes(); draw();
};
$("autoForm").onsubmit = (e) => {
  e.preventDefault(); const add = siteList($("autoAdd").value), neu = add.filter((s) => !set.autoSites.includes(s));
  if (!add.length) return toast("Type a site, like example.com.");
  $("autoAdd").value = ""; if (!neu.length) return toast("Already on your list.");
  setSites([...set.autoSites, ...neu]); toast(`Added ${neu.length === 1 ? neu[0] : `${neu.length} sites`}.`);
};
$("group").value = set.group; $("group").onchange = () => { set.group = $("group").value; limit.clear(); save(); draw(); };
for (const k of ["merge", "largest", "strip", "thumbs", "hideSent", "autostart"]) { $(k).checked = set[k]; $(k).onchange = () => { set[k] = $(k).checked; save(); /^(merge|largest|strip)$/.test(k) ? load() : draw(); }; }
let typing; for (const k of ["search", "siteSearch"]) $(k).oninput = () => { clearTimeout(typing); typing = setTimeout(() => { limit.clear(); draw(); }, 120); };
document.querySelectorAll("[data-sites]").forEach((b) => (b.onclick = () => { const m = b.dataset.sites; only.site.clear(); if (m) rows.forEach((r) => { if ((m === "same") === r.same) only.site.add(siteName(r)); }); limit.clear(); draw(); }));
$("all").onchange = () => { shown.forEach((r) => ($("all").checked ? picked.add(r) : picked.delete(r))); marks(); };
$("invert").onclick = () => { shown.forEach((r) => (picked.has(r) ? picked.delete(r) : picked.add(r))); marks(); };
$("none").onclick = () => { picked.clear(); marks(); };
$("txt").onclick = () => download("txt", "txt", "text/plain"); $("csv").onclick = () => download("csv", "csv", "text/csv"); $("jd").onclick = toJD; $("files").onclick = saveFiles; $("thread").onsubmit = sweepThread; $("threadFrom").oninput = $("threadTo").oninput = threadLabel;
document.querySelectorAll("[data-copy]").forEach((b) => (b.onclick = () => copy(b.dataset.copy)));
$("open").onclick = async () => {
  const list = chosen().filter((r) => /^(https?|ftp):/i.test(r.url));
  if (list.length > 15 && !confirm(`Open ${num(list.length)} tabs?`)) return;
  for (const r of list) await chrome.tabs.create({ url: r.url, active: false });
};
$("again").onclick = () => again(false); $("scroll").onclick = () => again(true);
$("forget").onclick = () => { sent.clear(); got.clear(); chrome.storage.local.remove(["sent", "got"]); rows.forEach((r) => (r.sent = r.saved = false)); draw(); toast("Forgotten."); };
$("keys").onclick = () => { $("more").open = false; $("help").showModal(); };
// The scene folds away while you scroll the list, and comes back at the top
$("list").addEventListener("scroll", () => { const y = $("list").scrollTop, h = document.body; if (y > 260) h.classList.add("tight"); else if (y < 4) h.classList.remove("tight"); }, { passive: true });
document.addEventListener("click", (e) => document.querySelectorAll("details[open]").forEach((d) => d.contains(e.target) || !e.target.isConnected || (d.open = false)));
document.addEventListener("keydown", (e) => {
  if ($("help").open) return;
  const at = document.activeElement, writing = /^(INPUT|SELECT|TEXTAREA)$/.test(at.tagName) && at.type !== "checkbox", mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (e.key === "Escape") { const d = document.querySelector("details[open]"); if (d) d.open = false; else if ($("search").value) { $("search").value = ""; draw(); } else { picked.clear(); marks(); } return; }
  if (writing) return;
  if (e.key === "/") { e.preventDefault(); $("search").focus(); }
  else if (mod && k === "a") { e.preventDefault(); shown.forEach((r) => picked.add(r)); marks(); }
  else if (mod && k === "c" && !String(getSelection())) { e.preventDefault(); copy("txt"); }
  else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && (at === document.body || at === $("list"))) {
    e.preventDefault(); const i = line.indexOf(cur), n = line[Math.max(0, Math.min(line.length - 1, i < 0 ? 0 : i + (e.key === "ArrowDown" ? 1 : -1)))]; if (!n || !n.el?.isConnected) return;
    if (e.shiftKey) { if (cur) picked.add(cur); picked.add(n); } cur = last = n; lastOn = true; marks(); n.el.scrollIntoView({ block: "nearest" });
  } else if (cur && at === $("list") && (e.key === " " || e.key === "Enter")) { e.preventDefault(); if (e.key === " ") { picked.has(cur) ? picked.delete(cur) : picked.add(cur); marks(); } else cur.el.querySelector("a[href]")?.click(); }
});

data = (await chrome.storage.session.get(id))[id];
if (!data || data.error) {
  const gone = !data; $("title").textContent = gone ? "This list is gone" : "This page can't be read"; $("source").textContent = gone ? "" : data.url; document.body.classList.add("bare");
  $("list").append(make("p", "empty", gone ? "Lists are kept only until the browser closes. Go back to the page and click the Linksweep button again."
    : data.error === "restricted" || /cannot be scripted|gallery|chrome:\/\//i.test(data.error) ? "Browsers don't let extensions read their own pages or the extension store. It works on normal websites." : data.error)); marks();
} else load();
