// Linksweep collector. Injected on request, once per frame; its last expression is the result.
// It only reads the page: no changes, no requests. SPDX-License-Identifier: MIT
(() => {
  const T0 = performance.now(), LIMIT_MS = 4000, MAX = 60000;
  // Either the page as it stands, or one that was fetched for a thread: that one is parsed without running or loading anything
  const given = globalThis.__linksweepPage; globalThis.__linksweepPage = null;
  const doc = given ? new DOMParser().parseFromString(given.html, "text/html") : document, here = given ? given.url : location.href;
  const base = given ? (() => { try { return new URL(doc.querySelector("base[href]")?.getAttribute("href") || "", here).href; } catch { return here; } })() : document.baseURI;
  const items = [], seen = new Set();
  const selection = !!globalThis.__linksweepSelection;
  const ranges = [];
  if (selection) { const s = getSelection(); for (let i = 0; s && i < s.rangeCount; i++) ranges.push(s.getRangeAt(i)); }
  const chosen = (n) => !selection || ranges.some((r) => { try { return r.intersectsNode(n); } catch { return false; } });
  let dataImages = 0, outside = 0;

  const clean = (s) => (s || "").replace(/\s+/g, " ").trim().slice(0, 300);
  // small = a lesser copy of a picture the page also offers larger
  function add(raw, kind, where, text = "", w = 0, h = 0, small = 0) {
    raw = String(raw || "").trim();
    if (!raw || /^#(?![!/])/.test(raw) || items.length >= MAX) return;
    if (/^data:/i.test(raw)) { if (/^data:image/i.test(raw)) dataImages++; return; }
    if (/^(javascript|about|chrome|chrome-extension|moz-extension):/i.test(raw)) return;
    let u;
    try { u = new URL(raw, base).href; } catch { return; }
    if (!/^(https?|ftp|file|blob|mailto|tel|sms|magnet|sip|geo):/i.test(u)) return;
    text = clean(text);
    const key = kind + "|" + where + "|" + u + "|" + text;
    if (seen.has(key)) return;
    seen.add(key);
    items.push({ u, k: kind, f: where, t: text, w: Math.round(w) || 0, h: Math.round(h) || 0, s: small ? 1 : 0 });
  }

  // "a.jpg 1x, b.jpg 2x" / "a.jpg 480w, ..." Addresses may hold commas, so split only on a comma after a size or before a space.
  function srcset(value, kind, where, text) {
    const all = [...String(value || "").matchAll(/([^\s,]\S*[^\s,])(?:\s+([\d.]+)(w|x))?\s*(?:,\s*|$)/g)], best = Math.max(...all.map((m) => +m[2] || 1));
    for (const m of all) add(m[1], kind, where, text, m[3] === "w" ? +m[2] : 0, 0, (+m[2] || 1) < best);
    return all.length;
  }
  function css(value, el) {
    if (!value || value === "none") return;
    for (const m of value.matchAll(/url\((?:"([^"]*)"|'([^']*)'|([^)]*))\)/g)) add(m[1] || m[2] || m[3], "image", "background", el.getAttribute("aria-label") || el.title || "", el.clientWidth, el.clientHeight);
  }
  const label = (el) => el.getAttribute("aria-label") || el.innerText || el.title || el.querySelector?.("img[alt]")?.alt || el.textContent || "";
  const LAZY = /^data-(?:.*(?:src|srcset|url|href|image|img|poster|video|original|lazy|bg|background|full|large|zoom|hls|dash|mp4|webm|file|download).*)$/i;
  const LOOKS = /^(?:https?:)?\/\/[^\s]+$|^(?:\.{0,2}\/)?[^\s?#"'<>{}]+\.[a-z0-9]{2,5}(?:[?#][^\s]*)?$/i;

  // Addresses buried in click code or settings: loadMedia(this, '//host/embed/1'), data-…-iframe='["src","https:\/\/…"]'
  function buried(v, text) {
    if (v.length > 200000 || !/\/\/|\\\/\\\//.test(v)) return;
    v = v.replace(/\\u002f/gi, "/").replace(/\\u0026/gi, "&").replace(/\\\//g, "/").replace(/&amp;/g, "&");
    for (const m of v.matchAll(/(?:https?:\/\/|(?<=["'`(=\s,])\/\/)[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(?::\d+)?(?:[/?#][^\s"'`<>\\]*)?/gi)) add(m[0].replace(/[),;\]}]+$/, ""), "", "hidden player", text);
  }
  // Markup the page holds back until later: <template>, <noscript>, <iframe srcdoc>. Read from a copy that loads nothing.
  function held(html) { if (html && html.length < 2e6 && /\/|=/.test(html)) for (const e of new DOMParser().parseFromString(html, "text/html").querySelectorAll("*")) element(e); }

  function element(el) {
    const tag = el.localName;
    switch (tag) {
      case "a": case "area":
        if (el.hasAttribute("href")) add(el.getAttribute("href"), "link", el.hasAttribute("download") ? "download link" : "link", label(el));
        break;
      case "image": case "use": case "feimage": {
        const h = el.getAttribute("href") || el.getAttribute("xlink:href");
        if (h && !h.startsWith("#")) add(h, "image", "drawing");
        break;
      }
      case "img": {
        const alt = el.alt || el.title || "";
        const more = srcset(el.getAttribute("srcset"), "image", "image size", alt) || srcset(el.getAttribute("data-srcset"), "image", "image size", alt);
        add(el.getAttribute("src"), "image", "image", alt, el.naturalWidth || 0, el.naturalHeight || 0, more);
        const p = el.parentElement;
        let sized = more;
        if (p && p.localName === "picture") for (const s of p.querySelectorAll("source")) sized += srcset(s.getAttribute("srcset"), "image", "image size", alt);
        if (el.currentSrc) add(el.currentSrc, "image", "image", alt, el.naturalWidth || 0, el.naturalHeight || 0, sized);
        break;
      }
      case "video": case "audio": {
        const t = el.title || el.getAttribute("aria-label") || "";
        add(el.getAttribute("src"), tag, "player", t, el.videoWidth || 0, el.videoHeight || 0);
        if (el.currentSrc) add(el.currentSrc, tag, "player", t, el.videoWidth || 0, el.videoHeight || 0);
        if (el.getAttribute("poster")) add(el.getAttribute("poster"), "image", "video cover", t);
        break;
      }
      case "source": {
        const p = el.parentElement && el.parentElement.localName;
        if (el.getAttribute("src")) add(el.getAttribute("src"), p === "audio" || /^audio\//.test(el.type) ? "audio" : "video", "player");
        break;
      }
      case "track": add(el.getAttribute("src"), "caption", "player", el.label || el.srclang); break;
      case "iframe": case "frame": case "embed": {
        const s = el.getAttribute("src");
        if (el.hasAttribute("srcdoc")) held(el.getAttribute("srcdoc"));
        if (s) add(s, "embed", "embedded", el.title);
        try { if (s && new URL(s, base).origin !== new URL(here).origin) outside++; } catch { /* unreadable address */ }
        break;
      }
      case "object": add(el.getAttribute("data"), "embed", "embedded", el.title); break;
      case "template": held(el.innerHTML); break;
      case "noscript": held(el.textContent); break;
      case "script": add(el.getAttribute("src"), "code", "script"); break;
      case "link": {
        const rel = (el.getAttribute("rel") || "").toLowerCase(), as = (el.getAttribute("as") || "").toLowerCase(), type = (el.getAttribute("type") || "").toLowerCase();
        const kind = /icon|image_src|apple-touch/.test(rel) || as === "image" ? "image" : /stylesheet/.test(rel) || as === "style" || as === "script" || /modulepreload/.test(rel) ? "code"
          : as === "font" ? "font" : as === "video" ? "video" : as === "audio" ? "audio" : /rss|atom|feed/.test(type) ? "feed" : /preconnect|dns-prefetch/.test(rel) ? "" : "link";
        if (kind) add(el.getAttribute("href"), kind, "page header", el.title || rel);
        break;
      }
      case "meta": {
        const n = (el.getAttribute("property") || el.getAttribute("name") || el.getAttribute("itemprop") || "").toLowerCase(), c = el.getAttribute("content") || "";
        if (/image|thumbnail|logo/.test(n) && !/(width|height|alt|type)$/.test(n)) add(c, "image", "share preview");
        else if (/video|player:stream/.test(n) && LOOKS.test(c) && !/(width|height|type|duration|tag)$/.test(n)) add(c, "video", "share preview");
        else if (/audio/.test(n) && LOOKS.test(c)) add(c, "audio", "share preview");
        else if (/(^|:)url$|canonical/.test(n)) add(c, "link", "share preview");
        if ((el.httpEquiv || "").toLowerCase() === "refresh") { const m = /url\s*=\s*['"]?([^'"]+)/i.exec(c); if (m) add(m[1], "link", "redirect"); }
        break;
      }
      case "form": if (el.hasAttribute("action")) add(el.getAttribute("action"), "link", "form"); break;
      case "input": case "button": if (el.type === "image") add(el.getAttribute("src"), "image", "image", el.alt); if (el.hasAttribute("formaction")) add(el.getAttribute("formaction"), "link", "form"); break;
      case "blockquote": case "q": case "ins": case "del": if (el.hasAttribute("cite")) add(el.getAttribute("cite"), "link", "source"); break;
    }
    if (el.hasAttribute("background")) add(el.getAttribute("background"), "image", "background");
    for (const a of el.attributes) {
      if (/^on[a-z]/.test(a.name)) { buried(a.value, el.title || clean(el.innerText)); continue; }
      if (a.name.length < 5 || !a.name.startsWith("data-")) continue;
      const v = a.value.trim();
      if (!LAZY.test(a.name) || !LOOKS.test(v) && !/srcset/i.test(a.name)) { buried(v, el.title || ""); continue; }
      if (!v || v.length > 4000) continue;
      const kind = tag === "video" || tag === "audio" ? tag : tag === "source" && el.parentElement?.localName !== "picture" ? "video" : /img|image|srcset|poster|bg|background|zoom|original|thumb/i.test(a.name) || tag === "img" ? "image" : "";
      if (/srcset/i.test(a.name)) { if (tag !== "img") srcset(v, "image", "image size", el.alt || ""); }
      else if (LOOKS.test(v)) add(v, kind, "waiting to load", el.alt || el.title || "");
    }
  }

  // Whole tree, shadow roots included (closed ones too, where the browser lets an extension see them)
  const shadow = (el) => el.shadowRoot || (globalThis.chrome?.dom?.openOrClosedShadowRoot && el instanceof HTMLElement ? chrome.dom.openOrClosedShadowRoot(el) : null);
  const styled = [];
  (function walk(root) {
    for (const el of root.querySelectorAll("*")) {
      if (!chosen(el)) continue;
      element(el);
      if (el instanceof HTMLElement && !/^(script|style|link|meta|head|title|br|option|source|track)$/.test(el.localName)) styled.push(el);
      let s = null;
      try { s = shadow(el); } catch { /* not a host */ }
      if (s) walk(s);
    }
  })(doc);

  if (given) for (const el of styled) { if (el.hasAttribute("style")) css(el.getAttribute("style"), el); }
  else for (const el of styled) {
    if (performance.now() - T0 > LIMIT_MS) break;
    const c = getComputedStyle(el);
    css(c.backgroundImage, el);
    if (c.maskImage && c.maskImage !== "none") css(c.maskImage, el);
    if (c.listStyleImage && c.listStyleImage !== "none") css(c.listStyleImage, el);
    if (styled.length < 8000) for (const p of ["::before", "::after"]) { const b = getComputedStyle(el, p); if (b.content !== "none") { css(b.backgroundImage, el); css(b.content, el); } }
  }

  // Addresses written as plain text
  const URLS = /\b(?:https?:\/\/|www\.)[^\s<>"'`{}|\\^]+/gi, tail = /[.,;:!?)\]}'"*_]+$/;
  if (doc.body) {
    const w = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) {
      if (n.data.length < 8 || !/https?:|www\./i.test(n.data) || !chosen(n)) continue;
      const p = n.parentElement;
      if (!p || /^(script|style|noscript|template|textarea)$/.test(p.localName) || p.closest("a[href]")) continue;
      for (const m of n.data.matchAll(URLS)) add(m[0].replace(tail, "").replace(/^www\./i, "https://www."), "", "text");
    }
  }

  if (!selection) {
    // Media addresses inside the page's own code (players often keep the real file there)
    const MEDIA = /(?:https?:)?(?:\\?\/){2}[^\s"'<>`]{4,1500}?\.(?:mp4|webm|mov|m4v|mkv|m3u8|mpd|mp3|m4a|ogg|opus|wav|flac|jpe?g|png|webp|avif|gif)(?:[?#][^\s"'<>`]*)?(?=["'<>`\s\\]|$)/gi;
    for (const s of doc.querySelectorAll("script:not([src])")) {
      if (performance.now() - T0 > LIMIT_MS) break;
      const code = s.textContent;
      if (code.length > 3e6) continue;
      for (const m of code.matchAll(MEDIA)) add(m[0].replace(/\\u0026/gi, "&").replace(/\\u002f/gi, "/").replace(/\\\//g, "/").replace(/\\+$/, ""), "", "page code");
    }
    // Files the page has already loaded, which is where streams show up
    const BY = { img: "image", image: "image", video: "video", audio: "audio", css: "", link: "", script: "code", iframe: "embed", frame: "embed", track: "caption" };
    if (!given) for (const r of performance.getEntriesByType("resource")) add(r.name, BY[r.initiatorType] || "", "loaded file");
  }

  const result = { top: window === top, url: here, title: doc.title, items, dataImages, outside, full: items.length >= MAX, ms: Math.round(performance.now() - T0) };
  const ticket = globalThis.__linksweepTicket; globalThis.__linksweepTicket = null;
  if (ticket) chrome.runtime.sendMessage({ do: "frame", ticket, result }).catch(() => {});       // see readFrames in background.js
  return result;
})();
