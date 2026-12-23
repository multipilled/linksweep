// Linksweep: every post, reel, story and highlight of one Instagram account, read through the person's own signed-in tab.
// It asks for what their account can already see, slowly, one request at a time, and stops when Instagram objects.
// SPDX-License-Identifier: MIT
import { copyOf } from "./sort.js";
export const HOST = "www.instagram.com";
// Brisk for the first requests, as when someone opens a profile and scrolls, then calmer, with a rest now and then (milliseconds)
const PACE = { start: 800, later: 2200, rest: 20000 };
const NOT_PEOPLE = new Set("p reel reels tv explore direct accounts stories about legal developer web api graphql challenge emails session nametag directory lite guides ar fragment ajax static oauth privacy press".split(" "));

/** The account a page belongs to, or "". */
export function account(url) {
  let u; try { u = new URL(url); } catch { return ""; }
  if (u.host !== HOST && "www." + u.host !== HOST) return "";
  const p = u.pathname.split("/").filter(Boolean), name = (p[0] === "stories" ? (p[1] === "highlights" ? "" : p[1]) : p[0]) || "";
  if (!/^[a-z0-9._]{1,30}$/i.test(name) || NOT_PEOPLE.has(name.toLowerCase())) return "";
  return p[0] === "stories" || p.length === 1 || /^(reels|tagged|saved|p|reel)$/.test(p[1]) ? name.toLowerCase() : "";
}

// Instagram may leave width and height out, and mixes cropped squares in, so the address decides first and the numbers second
const worth = (c) => { const k = copyOf(c.url); return (k.cropped ? 0 : 1e12) + (k.side === Infinity ? 1e11 : 0) + ((c.width || 0) * (c.height || 0) || (k.side === Infinity ? 0 : k.side * k.side)); };
const usable = (list) => (list || []).filter((c) => c && c.url), big = (list) => usable(list).reduce((a, b) => (!a || worth(b) > worth(a) ? b : a), null);
/** A light copy for the preview, so a long list doesn't load hundreds of full pictures. */
const light = (list, full) => { const l = usable(list).map((c) => ({ c, w: c.width || copyOf(c.url).side })).filter((x) => x.w >= 150 && x.w <= 700).sort((a, b) => a.w - b.w); return l.length ? l[0].c.url : full; };

/** One post, reel or story -> its files in full size. `seen` keeps a reel that is also a post from being listed twice. */
export function files(entry, { user, label = "", seen = new Set() }) {
  const m = entry.media || entry, kids = m.carousel_media && m.carousel_media.length ? m.carousel_media : [m], out = [];
  const reel = m.product_type === "clips", when = m.taken_at ? new Date(m.taken_at * 1000).toISOString().slice(0, 10) : "", pk = String(m.pk || m.id || m.code || "").split("_")[0];
  const post = label ? `https://${HOST}/stories/${user}/${pk}/` : m.code ? `https://${HOST}/${reel ? "reel" : "p"}/${m.code}/` : "";
  kids.forEach((k, i) => {
    const id = String(k.pk || k.id || `${pk}-${i}`).split("_")[0]; if (seen.has(id)) return;
    const pic = big(k.image_versions2 && k.image_versions2.candidates) || (k.display_uri ? { url: k.display_uri } : null), vid = big(k.video_versions), f = vid || pic;
    if (!f || !/^https?:/i.test(f.url)) return;
    seen.add(id);
    const least = vid || !k.original_width ? 0 : k.original_width * 0.95, side = copyOf(f.url).side, short = !vid && (!!least && !!f.width ? f.width < Math.min(least, 1368) : side !== Infinity);
    const ext = (/\.([a-z0-9]{3,4})(?:$|\?)/i.exec(f.url.split("#")[0]) || [])[1] || (vid ? "mp4" : "jpg");
    out.push({ u: f.url, k: vid ? "video" : "image", f: label || (reel ? "Reel" : "Post"), t: String((m.caption && m.caption.text) || "").replace(/\s+/g, " ").trim().slice(0, 300), w: f.width || (short ? 0 : k.original_width) || 0, h: f.height || (short ? 0 : k.original_height) || 0, s: 0, less: short,
      d: when, c: post, p: pic ? light(k.image_versions2 && k.image_versions2.candidates, vid || !f.width ? pic.url : "") : "", n: [user, when, label ? pk : m.code || pk, kids.length > 1 ? String(i + 1).padStart(2, "0") : ""].filter(Boolean).join("_") + "." + ext.toLowerCase() });
  });
  return out;
}

// ---- runs inside the Instagram tab ---------------------------------------------------------------------------------
/** One request from the page itself, with the person's own session. */
export async function inPage(path, form, host) {
  if (location.host !== host) return null;
  const cookie = (n) => (document.cookie.match(new RegExp("(?:^|; )" + n + "=([^;]*)")) || [])[1] || "";
  if (!cookie("ds_user_id")) return { out: true };
  const headers = path.startsWith("/api/") ? { "X-IG-App-ID": "936619743392459", "X-CSRFToken": cookie("csrftoken"), "X-Requested-With": "XMLHttpRequest", "X-ASBD-ID": "129477", "X-IG-WWW-Claim": sessionStorage.getItem("www-claim-v2") || "0" } : {};
  try {
    const r = await fetch(path, { method: form ? "POST" : "GET", headers, credentials: "include", body: form ? new URLSearchParams(form) : undefined, signal: AbortSignal.timeout(40000) });
    return { status: r.status, url: r.url, text: await r.text() };
  } catch (e) { return { status: 0, url: path, text: "", error: String(e && e.message || e) }; }
}
/** Page world: keeps a copy of the data the page loads for itself. */
export function listen() {
  if (window.__linksweepIG) return;
  const box = (window.__linksweepIG = []), keep = (u, t) => { if (/graphql|\/api\/v1\//.test(u) && /"(?:image_versions2|video_versions|carousel_media)"/.test(t)) box.push(t); };
  const real = window.fetch;
  window.fetch = async function (...a) { const r = await real.apply(this, a); try { r.clone().text().then((t) => keep(r.url, t), () => {}); } catch { /* leave the page alone */ } return r; };
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u, ...x) { this.addEventListener("load", () => { try { if (!this.responseType || this.responseType === "text") keep(String(u), this.responseText); } catch { /* same */ } }); return open.call(this, m, u, ...x); };
  document.querySelectorAll('script[type="application/json"]').forEach((s) => keep("graphql", s.textContent));
}
/** The row of highlights as the page shows it. */
export function trayInPage() {
  const out = [];
  for (const a of document.querySelectorAll('a[href*="/stories/highlights/"]')) { const id = (/highlights\/(\d+)/.exec(a.getAttribute("href")) || [])[1]; if (id && !out.some((h) => h.id === id)) out.push({ id, title: (a.innerText || "").trim() }); }
  return out;
}
/** Page world: opens the account's Reels tab the way a click does. False when the account has none. */
export async function openReels(user) {
  if (location.pathname.toLowerCase() === `/${user}/reels/`) return true;
  const a = [...document.querySelectorAll('a[href$="/reels/"]')].find((x) => x.getAttribute("href").toLowerCase() === `/${user}/reels/`);
  if (!a) return false;
  (window.__linksweepIG || []).length = 0;       // what was loaded before belongs to the posts
  a.click(); for (let i = 0; i < 20 && !/\/reels\/$/.test(location.pathname); i++) await new Promise((r) => setTimeout(r, 250));
  await new Promise((r) => setTimeout(r, 1500)); return true;
}
/** Page world: scrolls a few steps like a reader would, then hands over what was loaded. */
export async function scrollOn() {
  const before = document.documentElement.scrollHeight;
  for (let i = 0; i < 4; i++) { window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" }); await new Promise((r) => setTimeout(r, 1800 + Math.random() * 1200)); if ((window.__linksweepIG || []).length > 2) break; }
  return { texts: (window.__linksweepIG || []).splice(0), grew: document.documentElement.scrollHeight > before };
}

// ---- runs in the results page --------------------------------------------------------------------------------------
export class Trouble extends Error { constructor(kind, text) { super(text); this.kind = kind; } }
function read(r) {
  if (!r) throw new Trouble("tab", "The Instagram tab was closed or has moved on. Open the account's page and click Linksweep there again.");
  if (r.out) throw new Trouble("signin", "Sign in to Instagram in this browser first, then collect again. Without signing in, Instagram only shows a few small previews.");
  let j = null; try { j = JSON.parse(r.text); } catch { /* a page, not data */ }
  const say = String((j && (j.message || j.feedback_message)) || "");
  if (/challenge|checkpoint/i.test(say) || (j && j.challenge) || /\/(challenge|accounts\/suspended)\//.test(r.url || "")) throw new Trouble("check", "Instagram wants to check that it's you. Open Instagram, finish that check, and wait a while before collecting again.");
  if (r.status === 429 || /feedback_required|wait a few minutes|try again later/i.test(say) || (j && j.is_spam)) throw new Trouble("slow", "Instagram asked to slow down, so collecting stopped. Leave it for an hour or more before you continue.");
  if ((j && j.require_login) || r.status === 401 || /\/accounts\/login/.test(r.url || "")) throw new Trouble("signin", "Instagram signed this tab out. Sign in again, then collect again.");
  if (r.status === 0) throw new Trouble("net", "Instagram didn't answer. Check the connection and try again.");
  if (!j) throw new Trouble("shape", `Instagram answered with something else than data (${r.status}).`);
  if (r.status >= 400 || j.status === "fail") throw new Trouble("shape", `Instagram refused the request (${r.status}${say ? ": " + say.slice(0, 80) : ""}).`);
  return j;
}
/** Every media entry inside any of Instagram's data, wherever it sits. */
export function dig(o, user, out = [], depth = 0, story = false) {
  if (!o || typeof o !== "object" || depth > 60) return out;
  if (!Array.isArray(o) && (o.pk || o.id) && (story ? !o.code || o.product_type === "story" : o.code) && (o.image_versions2 || o.video_versions || o.carousel_media)) {
    const names = [o.user, o.owner, ...(o.coauthor_producers || [])].map((x) => x && x.username).filter(Boolean).map((x) => x.toLowerCase());
    if (!names.length || names.includes(user)) out.push(o);
    return out;
  }
  for (const k in o) dig(o[k], user, out, depth + 1, story);
  return out;
}

/**
 * want: { posts, reels, stories, highlights }, max: entries per part (0 = all). run(fn, args, world) runs in the tab.
 * onFiles(items) gets files as they come, onState(text) says what is going on, pause(ms) waits.
 */
export async function collect({ user, want, max = 0, run, pause, onFiles, onState, show, stopped }) {
  const seen = new Set(), found = { posts: 0, reels: 0, stories: 0, highlights: 0 }, missed = [];
  let calls = 0, covers = 0;
  const ask = async (path, form) => {
    if (stopped()) throw new Trouble("stop", "Stopped.");
    if (calls++) await pause(calls % 40 === 0 ? PACE.rest : calls <= 15 ? PACE.start + Math.random() * PACE.start : PACE.later + Math.random() * PACE.later);
    if (stopped()) throw new Trouble("stop", "Stopped.");
    return run(inPage, [path, form || null, HOST]);
  };
  const add = (list, part, label) => { const f = list.flatMap((m) => files(m, { user, label, seen })); found[part] += f.length; if (f.length) onFiles(f); return f.length; };

  onState("Opening the account…");
  const page = await ask(`/${user}/`);
  if (page && !page.out && page.status === 404) throw new Trouble("gone", "Instagram says this account doesn't exist.");
  if (!page || page.out || page.status !== 200 || /\/(accounts\/login|challenge)/.test(page.url)) read(page);
  const id = (/"profile_id":"(\d+)"/.exec(page.text) || /profilePage_(\d+)/.exec(page.text) || [])[1];
  if (!id) throw new Trouble("shape", "Linksweep couldn't find this account's number on its page.");
  const shut = () => new Trouble("private", "This account is private and doesn't share its posts with you.");

  const isReel = (m) => m.product_type === "clips";
  /** Lists sometimes name a video but leave its address out: then ask for that one post, so its cover is never passed off as the video. */
  const bare = (m) => (m.carousel_media && m.carousel_media.length ? m.carousel_media.some(bare) : (m.media_type === 2 || isReel(m)) && !(m.video_versions && m.video_versions.length));
  const whole = async (list) => {
    const out = [];
    for (let m of list) {
      const pk = String(m.pk || m.id || "").split("_")[0];
      if (bare(m) && /^\d+$/.test(pk) && !seen.has(pk)) {
        onState(`Fetching the video of ${isReel(m) ? "a reel" : m.code && m.product_type !== "story" ? "a post" : "a story"}…`);
        try { const got = (read(await ask(`/api/v1/media/${pk}/info/`)).items || [])[0]; if (got) m = { ...m, ...got }; } catch (e) { if (e.kind !== "shape") throw e; }
        if (bare(m)) covers++;
      }
      out.push(m);
    }
    return out;
  };
  /** What a page of Instagram holds in its own data, fetched quietly: nothing is opened, so no story is marked as seen. */
  const onPage = async (path, inside) => {
    const r = await ask(path); if (!r || r.out || r.status !== 200) return [];
    if (!new URL(r.url, "https://" + HOST).pathname.startsWith(inside)) return [];
    return [...r.text.matchAll(/<script type="application\/json"[^>]*>([\s\S]*?)<\/script>/g)].flatMap((m) => { try { return dig(JSON.parse(m[1]), user, [], 0, true); } catch { return []; } });
  };
  /** Stories and highlights may fail on their own without costing the posts. */
  const soft = async (job) => { try { return await job(); } catch (e) { if (e.kind !== "shape") throw e; return null; } };
  const reelsOf = (j, key) => { const r = (j && j.reels && j.reels[key]) || ((j && j.reels_media) || []).find((x) => String(x.id) === String(key)); return (r && r.items) || []; };
  /** Reels count as reels wherever they turned up. */
  const take = async (list) => {
    const wanted = list.map((m) => m.media || m).filter((m) => (isReel(m) ? want.reels : want.posts));
    for (const m of await whole(wanted)) add([m], isReel(m) ? "reels" : "posts");
    return wanted.length;
  };
  let fed = want.posts;
  /** Follows one list page by page. */
  const pages = async (part, word, next) => {
    let cursor = "", n = 0, last = null;
    do {
      onState(`${word}: ${found[part]} files so far…`);
      const j = read(await next(cursor)), info = j.paging_info || j; let list = (j.items || []).map((m) => m.media || m); const any = list.length;
      if (part === "posts" && !last && !cursor) { const who = j.user && j.user.username; if (who && who.toLowerCase() !== user) throw new Trouble("shape", "Instagram answered for a different account."); if (!any && j.user && j.user.is_private) throw shut(); }
      if (part === "reels") list = list.map((m) => ({ ...m, product_type: "clips" })); else if (!want.reels) list = list.filter((m) => !isReel(m));
      // The posts carry whole videos, 33 at a time: quicker than asking for each bare reel by itself
      if (part === "reels" && !fed && list.filter(bare).length > 3) { fed = true; await soft(feed); }
      n += await take(max ? list.slice(0, max - n) : list);
      last = cursor; cursor = String(info.next_max_id || info.max_id || ""); if (!info.more_available || !any) cursor = "";
    } while (cursor && cursor !== last && !(max && n >= max));
  };
  /** Second way in: read along while the page loads and scrolls its own lists. */
  const along = async (tabName) => {
    onState(`Reading along on the ${tabName} tab…`); await show(true);
    try {
      await run(listen, [], "MAIN");
      if (tabName === "reels" && !(await run(openReels, [user], "MAIN"))) return false;
      for (let quiet = 0, n = 0; quiet < 3 && !stopped() && !(max && n >= max);) {
        const r = await run(scrollOn, [], "MAIN"); if (!r) throw new Trouble("tab", "The Instagram tab was closed or has moved on.");
        const got = r.texts.flatMap((t) => t.replace(/^for \(;;\);/, "").split("\n")).flatMap((t) => { try { return dig(JSON.parse(t), user); } catch { return []; } }), before = found.posts + found.reels;
        n += await take(tabName === "reels" ? got.filter((m) => isReel(m) || (m.media_type === 2 && !m.product_type)).map((m) => ({ ...m, product_type: "clips" })) : got); quiet = found.posts + found.reels > before || r.grew ? 0 : quiet + 1;
        onState(`Reading along: ${found.posts + found.reels} files so far…`);
      }
      return true;
    } finally { await show(false); }
  };

  let wrong = null;
  const feed = () => pages("posts", "Posts", (c) => ask(`/api/v1/feed/user/${id}/?count=33${c ? "&max_id=" + encodeURIComponent(c) : ""}`));
  if (want.posts) { try { await feed(); } catch (e) { if (e.kind !== "shape" || found.posts) throw e; wrong = e; await along("posts"); } }
  if (want.reels) {
    const had = found.reels;
    try { await pages("reels", "Reels", (c) => ask("/api/v1/clips/user/", { target_user_id: id, page_size: "12", include_feed_video: "true", ...(c ? { max_id: c } : {}) })); } catch (e) { if (e.kind !== "shape") throw e; wrong = e; }
    // An empty or refused list isn't proof there are none: the Reels tab itself decides
    if (!found.reels || (wrong && found.reels === had)) await along("reels");
  }
  if (want.stories) {
    onState("Stories…");
    const j = await soft(async () => read(await ask(`/api/v1/feed/reels_media/?reel_ids=${id}`))); let items = reelsOf(j, id);
    if (!items.length) items = await onPage(`/stories/${user}/`, "/stories/");
    add(await whole(items), "stories", "Story"); if (!j && !items.length) missed.push("stories");
  }
  if (want.highlights) {
    onState("Highlights…");
    const j = await soft(async () => read(await ask(`/api/v1/highlights/${id}/highlights_tray/`)));
    let tray = ((j && j.tray) || []).filter((h) => h && h.id).map((h) => ({ id: String(h.id).replace(/^highlight:/, ""), title: h.title }));
    if (!tray.length) {        // the page's own row of highlights, then the numbers in its data
      tray = (await run(trayInPage, [])) || [];
      for (const m of page.text.matchAll(/"highlight:(\d+)"|\/stories\/highlights\/(\d+)/g)) { const n = m[1] || m[2]; if (!tray.some((h) => h.id === n)) tray.push({ id: n, title: "" }); }
    }
    let empty = 0;
    for (let a = 0; a < tray.length; a += 5) {
      const part = tray.slice(a, a + 5), got = await soft(async () => read(await ask("/api/v1/feed/reels_media/?" + part.map((h) => "reel_ids=" + encodeURIComponent("highlight:" + h.id)).join("&"))));
      for (const h of part) {
        let items = reelsOf(got, "highlight:" + h.id); if (!items.length) items = await onPage(`/stories/highlights/${h.id}/`, "/stories/highlights/");
        if (!items.length) empty++; add(await whole(items), "highlights", "Highlight: " + String(h.title || h.id).replace(/\s+/g, " ").trim().slice(0, 60));
      }
      onState(`Highlights: ${Math.min(a + 5, tray.length)} of ${tray.length}, ${found.highlights} files`);
    }
    if (empty || (!j && !tray.length)) missed.push(tray.length > empty && empty ? `${empty} of ${tray.length} highlights` : "highlights");
  }
  if (wrong && !Object.values(found).some(Boolean)) throw wrong;
  return { found, missed, covers };
}
