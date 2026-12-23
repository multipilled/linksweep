// Linksweep: what each address is, which ones are the same, and the text formats. No browser calls, so it can be tested on its own.
// SPDX-License-Identifier: MIT
export const TYPES = [
  ["page", "Pages"], ["image", "Images"], ["video", "Videos"], ["audio", "Audio"], ["document", "Documents"], ["archive", "Archives"], ["app", "Programs"],
  ["embed", "Embedded"], ["feed", "Feeds"], ["caption", "Subtitles"], ["contact", "Email and phone"], ["magnet", "Magnets"], ["code", "Code and styles"], ["font", "Fonts"], ["segment", "Stream pieces"], ["other", "Other"],
];
export const NAME = Object.fromEntries(TYPES);
export const QUIET = new Set(["code", "font", "segment"]);      // folded away until asked for

const EXT = {};
const put = (t, s) => s.split(" ").forEach((e) => { EXT[e] = t; });
put("image", "jpg jpeg jpe jfif pjpeg png apng gif webp avif bmp svg svgz ico cur tif tiff heic heif jxl psd raw cr2 nef dng");
put("video", "mp4 m4v webm mov mkv avi wmv flv f4v mpg mpeg ogv 3gp 3g2 m3u8 mpd ismv vob m2ts");
put("audio", "mp3 m4a aac ogg oga opus wav flac wma aiff aif mid midi weba m4b ape alac");
put("document", "pdf doc docx odt rtf txt md epub mobi azw3 djvu xls xlsx ods csv tsv ppt pptx odp key pages numbers ps tex cbz cbr");
put("archive", "zip rar 7z tar gz tgz bz2 xz zst lz cab iso img bin cue nrg dmg jar war 001 r00 par2 sfv nsp xci pkg vpk chd");
put("app", "exe msi msix appx apk xapk apks aab ipa deb rpm appimage crx xpi bat ps1 sh torrent");
put("code", "js mjs cjs css map json wasm xml ts tsx jsx scss less");
put("font", "woff woff2 ttf otf eot");
put("caption", "vtt srt ass ssa sub ttml");
put("page", "html htm xhtml php php5 phtml asp aspx jsp jspx cfm cgi do action shtml");

const TRACK = /^(utm_\w+|fbclid|gclid|gclsrc|dclid|msclkid|yclid|twclid|ttclid|igshid|igsh|mc_cid|mc_eid|_hsenc|_hsmi|mkt_tok|vero_id|oly_enc_id|oly_anon_id|_openstat|wickedid|s_cid|ref_src|ref_url|si|spm)$/i;

export function untrack(url) {
  try {
    const u = new URL(url);
    const bad = [...u.searchParams.keys()].filter((k) => TRACK.test(k));
    if (!bad.length) return url;
    bad.forEach((k) => u.searchParams.delete(k));
    return u.href.replace(/\?(?=#|$)/, "");
  } catch { return url; }
}

const SITE2 = /^(co|com|org|net|gov|edu|ac|go|ne|or)\.[a-z]{2}$/;
export function site(host) {
  if (/^[\d.]+$|:|^localhost$/.test(host)) return host;
  const p = host.replace(/^www\./, "").split(".");
  return p.length <= 2 ? p.join(".") : p.slice(SITE2.test(p.slice(-2).join(".")) ? -3 : -2).join(".");
}

/** What someone types or pastes ("https://www.a.com/x, b.com c") -> site names: a.com, b.com, c. "name.*" takes any ending. */
export function siteList(text) {
  const out = [];
  for (let w of String(text).toLowerCase().split(/[\s,;|]+/)) {
    w = w.replace(/^[a-z][a-z0-9+.-]*:\/\//, "").replace(/^[^/@]*@/, "").replace(/[/?#].*$/, "").replace(/:\d+$/, "").replace(/^(\*\.|www\.)+/, "").replace(/\.+$/, "");
    if (!w || w.length > 200) continue;
    const any = w.endsWith(".*");
    try { w = new URL("http://" + (any ? w.slice(0, -2) : w)).hostname; } catch { continue; }
    if (!/^[a-z0-9_-]+(\.[a-z0-9_-]+)*$/.test(w)) continue;
    w += any ? ".*" : "";
    if (!out.includes(w)) out.push(w);
  }
  return out;
}
/** Does a host belong to one of these sites? "a.com" also takes its subdomains; a name without a dot, or "name.*", takes any ending. */
export function onSites(host, sites) {
  const h = host.toLowerCase().replace(/:\d+$/, "");
  return !!h && sites.some((s) => {
    if (h === s || h.endsWith("." + s)) return true;
    const n = s.endsWith(".*") ? s.slice(0, -2) : s.includes(".") ? "" : s;
    return !!n && ("." + h).includes("." + n + ".");
  });
}

export function parts(url) {
  let u;
  try { u = new URL(url); } catch { return { host: "", name: url, ext: "" }; }
  if (!/^(https?|ftp|file|blob):$/.test(u.protocol)) return { host: "", name: "", ext: "" };   // mailto:, tel:, magnet:
  const last = u.pathname.split("/").filter(Boolean).pop() || "";
  let name = last;
  try { name = decodeURIComponent(last); } catch { /* keep the raw name */ }
  let m = /\.([a-z0-9]{1,6})$/i.exec(name), ext = m && !/^\d+$/.test(m[1]) || (m && EXT[m[1]]) ? m[1].toLowerCase() : "";
  if (!EXT[ext]) {        // "get?file=clip.mp4" or "/image.jpg/large"
    const q = [...u.searchParams.values()].concat(u.pathname.split("/").reverse()).map((v) => /\.([a-z0-9]{2,5})$/i.exec(v)).find((x) => x && EXT[x[1].toLowerCase()] && EXT[x[1].toLowerCase()] !== "page" && EXT[x[1].toLowerCase()] !== "code");
    const f = u.searchParams.get("format") || u.searchParams.get("fm");
    if (q) ext = q[1].toLowerCase(); else if (f && EXT[f.toLowerCase()] === "image") ext = f.toLowerCase();
  }
  return { host: u.host, name, ext };
}

// Pages and players that are one video each: they belong with the videos, and JDownloader can take them
const PLAYER = /^https?:\/\/(?:[\w-]+\.)*(?:(?:turbo(?:vid)?|saint2?)\.(?:cr|to|su|pk)\/(?:embed|v|d)\/|bunkrr?\.\w+\/(?:v|e)\/|redgifs\.com\/(?:watch|ifr)\/|youtube(?:-nocookie)?\.com\/(?:watch\?|embed\/|shorts\/)|youtu\.be\/[\w-]|(?:player\.)?vimeo\.com\/(?:video\/)?\d|streamable\.com\/(?:[eo]\/)?\w+$|dailymotion\.com\/(?:embed\/)?video\/|streamtape\.\w+\/[ev]\/|dood\w*\.\w+\/[ed]\/|voe\.sx\/e\/|mixdrop\.\w+\/[ef]\/|filemoon\.\w+\/[ed]\/)/i;

export function type(kind, where, ext, url) {
  if (/^(mailto|tel|sms|sip|geo):/i.test(url)) return "contact";
  if (/^magnet:/i.test(url)) return "magnet";
  if (kind !== "image" && kind !== "code" && where !== "loaded file" && PLAYER.test(url)) return "video";
  const byExt = EXT[ext];
  if (where === "loaded file" && /^(ts|m4s|cmfv|cmfa|aac)$/.test(ext)) return "segment";
  if (kind === "code" || kind === "font" || kind === "caption" || kind === "feed") return kind;
  if (kind === "video" || kind === "audio") return byExt === "audio" || byExt === "video" || byExt === "image" ? byExt : kind;
  if (kind === "image") return byExt === "video" ? "video" : "image";
  if (byExt && byExt !== "page") return byExt === "code" && kind === "link" ? "page" : byExt;
  if (/[?&/](?:rss|atom|feed)(?:[/?&.]|$)/i.test(url)) return "feed";
  if (kind === "embed") return "embed";
  if (kind === "link" || where === "text" || where === "hidden player") return "page";
  return "other";
}

/** Instagram's and Facebook's picture servers write the copy's size into "stp": p640x640 = shrunk, c0.138.1074.1074a = cropped, neither = the full picture. */
export function copyOf(url) {
  let stp = ""; try { stp = new URL(url).searchParams.get("stp") || ""; } catch { /* unreadable */ }
  const m = /(?:^|_)[ps](\d+)x(\d+)(?:_|$)/.exec(stp); return { side: m ? Math.max(+m[1], +m[2]) : Infinity, cropped: /(?:^|_)c\d/.test(stp) };
}
/** The full picture behind a known kind of thumbnail address, or the address as it was. Only rules that hold for the whole site. */
export function fullSize(url) {
  let u; try { u = new URL(url); } catch { return url; }
  const h = u.hostname, p = u.pathname, drop = (...n) => { n.forEach((k) => u.searchParams.delete(k)); return u.href.replace(/\?(?=#|$)/, ""); };
  if (!/^https?:$/.test(u.protocol)) return url;
  if (/\.(?:md|th)\.(?:jpe?g|png|gif|webp)$/i.test(p)) { u.pathname = p.replace(/\.(?:md|th)(\.\w+)$/i, "$1"); return u.href; }        // Chevereto picture hosts
  if (h === "pbs.twimg.com" && p.startsWith("/media/")) { if (/:\w+$/.test(p)) u.pathname = p.replace(/:\w+$/, ":orig"); else if (u.searchParams.has("name")) u.searchParams.set("name", "orig"); return u.href; }
  if (h === "preview.redd.it") { const n = p.split("/").pop().replace(/^.*-v0-/, ""); if (/^\w+\.(?:jpe?g|png|gif)$/i.test(n)) return "https://i.redd.it/" + n; }
  if (h === "upload.wikimedia.org" && /\/thumb\//.test(p)) { u.pathname = p.replace(/\/thumb\//, "/").replace(/\/[^/]+$/, ""); return u.href; }
  if (h === "media.discordapp.net") return drop("width", "height", "format", "quality");
  if (/^i\d\.wp\.com$/.test(h)) return drop("w", "h", "resize", "fit", "quality", "strip", "zoom", "crop");
  if (/(?:^|\.)(?:bp\.blogspot\.com|blogger\.googleusercontent\.com)$/.test(h) && /\/[swh]\d+[^/]*\/[^/]+$/.test(p)) { u.pathname = p.replace(/\/[swh]\d+[^/]*(\/[^/]+)$/, "/s0$1"); return u.href; }
  if (/^lh\d\.googleusercontent\.com$/.test(h) && /=[swh]\d+[^/]*$/.test(p)) { u.pathname = p.replace(/=[swh]\d+[^/]*$/, "=s0"); return u.href; }
  return url;
}
const SIGNED = /(?:^|\.)(?:cdninstagram\.com|fbcdn\.net)$/;

const key = (url, strip) => {
  let s = strip ? untrack(url) : url;
  s = s.replace(/#(?![!/]).*$/, "");
  return s.replace(/^(https?:\/\/[^/?#]+)$/i, "$1/");
};

const FROM = { "image size": "Image", drawing: "Image", "download link": "Download link", "loaded file": "Loaded by page", "waiting to load": "Not loaded yet", "page code": "Page code", "share preview": "Preview tag", "page header": "Page header", "video cover": "Video cover", embedded: "Frame", "hidden player": "Click to load" };
const RANK = ["download link", "link", "player", "image", "image size", "text"];
/** The most telling place an address was found in, in plain words. */
export function foundIn(from) { const f = RANK.find((k) => from.has(k)) || [...from][0] || ""; return FROM[f] || f.charAt(0).toUpperCase() + f.slice(1); }

/** Frames from the collector -> one tidy list. */
export function tidy(frames, pageUrl, { merge = true, strip = true, largest = true } = {}) {
  const siteOf = (u) => { try { return site(new URL(u).hostname); } catch { return ""; } }, home = new Set([pageUrl, ...frames.filter((f) => f.top).map((f) => f.url)].map(siteOf));
  const selfKeys = new Set([pageUrl, ...frames.filter((f) => f.top).map((f) => f.url)].map((u) => key(u, strip))), map = new Map(), out = [];
  let order = 0;
  frames.forEach((fr, fi) => {
    for (const i of fr.items) {
      order++;
      const up = largest && (i.k === "image" || i.k === "link" || !i.k) ? fullSize(i.u) : i.u, grown = up !== i.u, url = strip ? untrack(up) : up, k = key(up, strip), p = parts(url), t = type(i.k, i.f, p.ext, url);
      const small = largest && !!i.s && !grown, iw = grown ? 0 : i.w, ih = grown ? 0 : i.h;
      const old = merge ? map.get(k) : null;
      if (old) {
        old.n++; old.from.add(i.f);
        if (i.t.length > old.text.length) old.text = i.t;
        if (iw * ih > old.w * old.h) { old.w = iw; old.h = ih; } else if (!old.h && iw > old.w) old.w = iw;
        if (grown && !old.thumb) old.thumb = i.u;
        if (!small && i.f !== "loaded file") old.small = false;   // the browser having loaded the small copy does not make it wanted
        if (old.type === "other" || (old.type === "page" && t !== "page" && t !== "other") || (old.type === "embed" && t !== "other")) old.type = t;
        continue;
      }
      let host = p.host, s = "", path = "";
      try { const u = new URL(url); s = site(u.hostname); path = u.pathname + u.search + u.hash; try { path = decodeURI(path); } catch { /* keep it encoded */ } } catch { /* unreadable */ }
      const row = { id: out.length, url, text: i.t, type: t, ext: p.ext, name: i.n || p.name, host, path, site: s, page: fr.page || "", same: !!s && home.has(s), w: iw, h: ih, n: 1, from: new Set([i.f]), order, frame: fi, date: i.d || "", post: i.c || "", thumb: i.p || (grown ? i.u : ""), small, self: selfKeys.has(k), blob: /^blob:/i.test(url) };
      out.push(row);
      if (merge) map.set(k, row);
    }
  });
  // Copies on signed picture servers can't be rewritten, so keep the best one of each picture the page offers
  if (largest) {
    const best = new Map(), rank = (r) => { const c = copyOf(r.url); return (c.cropped ? 0 : 1e9) + Math.min(c.side, 1e8) + (r.w * r.h) / 1e9; };
    for (const r of out) {
      if (r.type !== "image" || !SIGNED.test(r.host)) continue;
      const n = r.path.split(/[?#]/)[0].split("/").pop(), b = best.get(n);
      if (!b) { best.set(n, r); continue; }
      const [win, lose] = rank(r) > rank(b) ? [r, b] : [b, r]; best.set(n, win); lose.small = true; win.small = false; if (win.text.length < lose.text.length) win.text = lose.text; if (!win.thumb) win.thumb = lose.thumb || lose.url;
    }
  }
  for (const r of out) r.where = foundIn(r.from) + (r.date ? ", " + r.date : "");
  return out.filter((r) => !r.small && !(r.self && r.type === "page"));
}

const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
export const SORTS = {
  order: (a, b) => a.order - b.order,
  name: (a, b) => natural.compare(a.text || a.name || a.url, b.text || b.name || b.url),
  // Site first (www. ignored), then the path, so everything from one place sits together in folder order
  address: (a, b) => (!a.site - !b.site) || natural.compare(a.site, b.site) || natural.compare(a.host.replace(/^www\./, ""), b.host.replace(/^www\./, "")) || natural.compare(a.path, b.path),
  ext: (a, b) => (!a.ext - !b.ext) || natural.compare(a.ext, b.ext) || a.order - b.order,
  where: (a, b) => natural.compare(a.where, b.where) || a.order - b.order,
  size: (a, b) => (b.w * (b.h || b.w) || 0) - (a.w * (a.h || a.w) || 0) || a.order - b.order,
  count: (a, b) => b.n - a.n || a.order - b.order,
};

export function matcher(q) {
  q = q.trim();
  if (!q) return () => true;
  const rx = /^\/(.+)\/([a-z]*)$/i.exec(q);
  if (rx) { try { const r = new RegExp(rx[1], rx[2].replace(/[gy]/g, "") || "i"); return (r0) => r.test(r0.url) || r.test(r0.text); } catch { return () => false; } }
  const words = q.toLowerCase().split(/\s+/), yes = words.filter((w) => w[0] !== "-"), no = words.filter((w) => w[0] === "-" && w.length > 1).map((w) => w.slice(1));
  return (r) => { const s = (r.url + " " + r.text).toLowerCase(); return yes.every((w) => s.includes(w)) && !no.some((w) => s.includes(w)); };
}

const cell = (v) => { v = String(v ?? ""); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
const md = (s) => s.replace(/[\\[\]]/g, "\\$&"), esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const FORMATS = {
  txt: (rows) => rows.map((r) => r.url).join("\r\n") + "\r\n",
  csv: (rows, page) => "\ufeff" + [["Type", "Address", "Text", "File", "Extension", "Site", "Width", "Height", "Times found", "Found in", "Page", "Date", "Post"], ...rows.map((r) => [NAME[r.type], r.url, r.text, r.name, r.ext, r.host, r.w || "", r.h || "", r.n, [...r.from].join("; "), r.page || page.url, r.date, r.post])].map((l) => l.map(cell).join(",")).join("\r\n") + "\r\n",
  markdown: (rows) => rows.map((r) => `- [${md(r.text || r.name || r.url)}](${r.url.replace(/[()]/g, encodeURIComponent)})`).join("\n") + "\n",
  html: (rows) => rows.map((r) => `<a href="${esc(r.url)}">${esc(r.text || r.name || r.url)}</a>`).join("<br>\n") + "\n",
  json: (rows) => JSON.stringify(rows.map((r) => ({ type: r.type, url: r.url, text: r.text, extension: r.ext, site: r.host, width: r.w, height: r.h, times: r.n, foundIn: [...r.from] })), null, 1),
};
/** Direct files the browser can save itself: not pages, players or in-page media. */
export const forSaving = (rows) => rows.filter((r) => /^https?:/i.test(r.url) && EXT[r.ext] && EXT[r.ext] !== "page" && !/^(m3u8|mpd|ismv)$/.test(r.ext) && !/^(page|embed|segment)$/.test(r.type));
/** What JDownloader can take: web, FTP and magnet addresses, not the in-page "blob:" ones. */
export const forJD = (rows) => rows.filter((r) => /^(https?|ftp|magnet):/i.test(r.url));
