// Linksweep: a whole forum thread (or any list split into numbered pages) as one list. SPDX-License-Identifier: MIT

// How sites number their pages: /page-7 (XenForo), /page/7, ?page=7, ?start=175 (phpBB counts posts), /thread-12-7-1.html (Discuz)
const WAYS = [
  { find: (u) => /^(.*?)\/page-(\d+)\/?$/.exec(u.pathname), base: (m, u) => m[1] + "/" + u.search, make: (u, m, n) => { u.pathname = `${m[1]}/page-${n}`; } },
  { find: (u) => /^(.*?)\/page\/(\d+)\/?$/.exec(u.pathname), base: (m, u) => m[1] + "/" + u.search, make: (u, m, n) => { u.pathname = `${m[1]}/page/${n}`; } },
  { find: (u) => /^(.*\/thread-\d+-)(\d+)(-\d+\.html)$/.exec(u.pathname), base: (m) => m[1] + m[3], make: (u, m, n) => { u.pathname = m[1] + n + m[3]; } },
  ...["page", "p", "pg", "paged", "pagenumber", "pageno"].map((k) => ({ find: (u) => (/^\d+$/.test(u.searchParams.get(k) || "") ? [0, 0, u.searchParams.get(k)] : null), base: (m, u) => bare(u, k), make: (u, m, n) => { u.searchParams.set(k, n); } })),
  { step: true, find: (u) => (/^\d+$/.test(u.searchParams.get("start") || "") ? [0, 0, u.searchParams.get("start")] : null), base: (m, u) => bare(u, "start"), make: (u, m, n) => { u.searchParams.set("start", n); } },
];
const bare = (u, k) => { const c = new URL(u.href); [k, "sid"].forEach((x) => c.searchParams.delete(x)); c.searchParams.sort(); return tail(c.pathname) + c.search; };
const tail = (p) => (/\.\w{2,5}$/.test(p) ? p : p.replace(/\/*$/, "/"));
const plain = (u) => { const c = new URL(u.href); c.searchParams.delete("sid"); c.searchParams.sort(); return tail(c.pathname) + c.search; };

/** From a page's links: { now, last, url(n) } when the page is one of several, or null. */
export function pager(links, address) {
  let here; try { here = new URL(address); } catch { return null; }
  if (!/^https?:$/.test(here.protocol)) return null; here.hash = "";
  let best = null;
  for (const way of WAYS) {
    const mine = way.find(here), home = mine ? way.base(mine, here) : plain(here), numbers = new Set(); let sample = null;
    for (const l of links) {
      let u; try { u = new URL(l); } catch { continue; }
      if (u.origin !== here.origin) continue; const m = way.find(u); if (!m) continue;
      if (tail(way.base(m, u).split("?")[0]) + (way.base(m, u).split("?")[1] ? "?" + way.base(m, u).split("?")[1] : "") !== tail(home.split("?")[0]) + (home.split("?")[1] ? "?" + home.split("?")[1] : "")) continue;
      numbers.add(+m[2]); if (+m[2] > 0) sample ||= u.href;
    }
    if (mine) { numbers.add(+mine[2]); if (+mine[2] > 0) sample ||= here.href; }
    const real = [...numbers].filter((n) => n > 0 && n < 1e6).sort((a, b) => a - b); if (!sample || !real.length) continue;
    const size = way.step ? real.reduce((a, b) => { while (b) [a, b] = [b, a % b]; return a; }) : 1; if (way.step && size < 5) continue;
    const last = way.step ? real.at(-1) / size + 1 : real.at(-1), now = mine ? (way.step ? Math.floor(+mine[2] / size) + 1 : Math.max(1, +mine[2])) : 1;
    if (last < 2 || (best && best.last >= last)) continue;
    const url = (n) => { const u = new URL(sample); u.hash = ""; u.searchParams.delete("sid"); if (n === 1 && !mine) return here.href; way.make(u, way.find(u), way.step ? (n - 1) * size : n); return u.href; };
    best = { now, last, url };
  }
  return best;
}

/** Runs in the forum's own tab, with the person's own sign-in: fetches one page and leaves it for collect.js to read. */
export async function fetchPage(url) {
  try {
    if (new URL(url).origin !== location.origin) return null;
    const r = await fetch(url, { credentials: "include", signal: AbortSignal.timeout(45000) }), html = await r.text();
    const guard = html.length < 80000 && /just a moment|ddos-guard|checking your browser|cf-chl|verify you are human/i.test(html.slice(0, 20000));
    globalThis.__linksweepPage = r.ok && !guard ? { html, url: r.url } : null;
    return { status: r.status, url: r.url, guard };
  } catch (e) { return { status: 0, error: String((e && e.message) || e) }; }
}
