// A pretend Instagram for the tests: same shapes of data, made-up content.
export const ig = { mode: "ok", signed: true, calls: [] };
const H = "http://www.instagram.test:8765", day = (d) => Date.UTC(2026, 11, d) / 1000;
const pic = (id) => ({ candidates: [{ url: `${H}/m/${id}_small.jpg`, width: 320, height: 400 }, { url: `${H}/m/${id}_big.jpg?sig=${Math.random()}`, width: 1440, height: 1800 }, { url: `${H}/m/${id}_mid.jpg`, width: 720, height: 900 }] });
// as signed-out pages send them: no sizes, a cropped square listed first
const bare = (id) => ({ candidates: ["c0.138.1074.1074a_dst-jpg_e35_tt6", "dst-jpg_e35_p720x720_tt6", "dst-jpg_e35_tt6", "dst-jpg_e35_p320x320_tt6"].map((stp) => ({ url: `${H}/m/${id}_n.jpg?stp=${stp}`, width: null, height: null })) });
const vid = (id) => [{ url: `${H}/m/${id}.mp4?sig=${Math.random()}`, width: 720, height: 1280 }, { url: `${H}/m/${id}_small.mp4`, width: 360, height: 640 }];
const user = { username: "some.one", pk: "42" };
const M = (id, code, d, more = {}) => ({ pk: String(id), id: `${id}_42`, code, taken_at: day(d), user, media_type: 1, image_versions2: pic(id), caption: { text: `Post ${code}` }, ...more });
const film = (id) => ({ media_type: 2, video_versions: vid(id) });
const posts = () => [
  M(100, "AAA", 1, { media_type: 8, caption: { text: "Two lines\nof   caption" }, carousel_media: [{ pk: "101", media_type: 1, image_versions2: pic(101) }, { pk: "102", image_versions2: pic(102), ...film(102) }] }),
  M(103, "BBB", 2, { product_type: "clips", ...film(103) }),
  M(104, "CCC", 3, { image_versions2: bare(104), original_width: 1074, original_height: 1350 }), M(105, "DDD", 4, { product_type: "feed", ...film(105) }), M(106, "EEE", 5, { original_width: ig.mode === "small" ? 4000 : 1440 }), M(107, "FFF", 6, { product_type: "clips", ...film(107) })];
const reels = () => [M(103, "BBB", 2, { product_type: "clips", ...film(103) }), M(108, "GGG", 7, { product_type: "clips", ...film(108) })];
const one = M(500, "ONE", 9, { product_type: "clips", ...film(500) });
const stranger = () => M(900, "ZZZ", 1, { user: { username: "stranger" } });

export function fake(q, r) {
  const u = new URL(q.url, H), p = u.pathname, json = (o, c = 200) => { r.statusCode = c; r.setHeader("content-type", "application/json"); r.end(JSON.stringify(o)); };
  if (p.startsWith("/m/")) { r.setHeader("content-type", p.endsWith("mp4") ? "video/mp4" : "image/jpeg"); return r.end(Buffer.alloc(2000, 7)); }
  let body = ""; q.on("data", (d) => (body += d)); q.on("end", () => {
    const cookie = q.headers.cookie || "", page = { status: "ok" };
    if (p === "/graphql/query" && u.searchParams.has("reels")) { const { video_versions, ...no } = one; return json({ data: { c: { edges: [{ node: { media: no } }] } } }); }
    if (p === "/graphql/query") { const n = +u.searchParams.get("n"), l = posts().slice(n * 2 + 2, n * 2 + 4); return json({ data: { deep: { edges: [...l, stranger()].map((node) => ({ node })) } } }); }
    if (p.startsWith("/api/")) {
      ig.calls.push({ p, ok: q.headers["x-ig-app-id"] === "936619743392459" && q.headers["x-csrftoken"] === "tok" && /ds_user_id=7/.test(cookie) });
      if (ig.mode === "changed") { r.statusCode = 404; r.setHeader("content-type", "text/html"); return r.end("<!DOCTYPE html><html>not found</html>"); }
      if (ig.mode === "check") return json({ message: "challenge_required", challenge: { url: "/challenge/" }, status: "fail" }, 400);
      if (ig.mode === "storypages" && /reels_media|highlights_tray/.test(p)) return json({ status: "fail" }, 404);
      if (p === "/api/v1/feed/reels_media/") { const ids = u.searchParams.getAll("reel_ids"); if (ig.mode === "storybare") return json({ ...page, reels: Object.fromEntries(ids.filter((id) => id !== "highlight:3").map((id) => [id, { id, items: [{ ...M(id === "42" ? 201 : 300 + +id.split(":")[1], undefined, 20), media_type: 2 }] }])) });
        return json({ ...page, reels: Object.fromEntries(ids.map((id) => [id, { id, items: id === "42" ? [M(201, undefined, 20, film(201)), M(202, undefined, 20)] : [M(300 + +id.split(":")[1], undefined, 10)] }])) }); }
      if (p === "/api/v1/highlights/42/highlights_tray/") return json({ ...page, tray: [1, 2, 3, 4, 5, 6].map((n) => ({ id: `highlight:${n}`, title: `Trip ${n}` })) });
      const info = /^\/api\/v1\/media\/(\d+)\/info\/$/.exec(p); if (info) return ig.mode === "coveronly" ? json({ status: "fail" }, 404) : json({ ...page, items: [+info[1] === 500 ? one : M(+info[1], undefined, 20, film(+info[1]))] });
      if (p === "/api/v1/feed/user/42/") {
        const at = +(u.searchParams.get("max_id") || 0);
        if (/^(onereel|reeltab|coveronly)$/.test(ig.mode)) return json({ ...page, user, items: [M(104, "CCC", 3)], more_available: false });
        if (ig.mode === "private") return json({ ...page, items: [], num_results: 0, more_available: false, user: { ...user, is_private: true } });
        if (ig.mode === "slow" && at) return json({ message: "Please wait a few minutes before you try again.", status: "fail" }, 429);
        if (ig.mode === "long") return json({ ...page, user, items: Array.from({ length: 12 }, (_, i) => M(10000 + at * 12 + i, `L${at}x${i}`, 1)), more_available: true, next_max_id: String(at + 1) });
        const l = posts().slice(at * 3, at * 3 + 3); return json({ ...page, user, items: l, more_available: at < 1, next_max_id: at < 1 ? "1" : undefined });
      }
      if (p === "/api/v1/clips/user/") { const f = new URLSearchParams(body), at = +(f.get("max_id") || 0); if (ig.mode === "reeltab") return json({ status: "fail" }, 404);
        if (/^(onereel|coveronly)$/.test(ig.mode)) { const { video_versions, ...no } = one; return json({ ...page, items: [{ media: no }], paging_info: { more_available: false, max_id: "" } }); }
        return json({ ...page, items: f.get("target_user_id") === "42" ? [{ media: reels()[at] }] : [], paging_info: { more_available: at < 1, max_id: String(at + 1) } }); }
      return json({ status: "fail" }, 404);
    }
    const st = /^\/stories\/(?:highlights\/(\d+)|some\.one)\/$/.exec(p);
    if (st) { ig.calls.push({ p, ok: true, quiet: q.headers.accept === "*/*" }); r.setHeader("content-type", "text/html"); const n = st[1] ? 300 + +st[1] : 201; return r.end(`<script type="application/json" data-x="1">${JSON.stringify({ a: [{ items: [M(n, undefined, 20, film(n))] }, stranger(), M(100, "AAA", 1)] }).replace(/</g, "\\u003c")}</script>`); }
    if (ig.mode === "gone" && q.headers.accept === "*/*") { r.statusCode = 404; return r.end("gone"); }
    r.setHeader("content-type", "text/html"); r.setHeader("set-cookie", ["csrftoken=tok; path=/", ...(ig.signed ? ["ds_user_id=7; path=/"] : [])]);
    r.end(`<title>Some One</title><link rel=icon href=data:,><body style="height:1500px"><a href="/some.one/p/AAA/">a</a><a href="/stories/highlights/1/">Trip 1</a><a href="/stories/highlights/2/">Trip 2</a><a href="/some.one/reels/" onclick="event.preventDefault();history.pushState({},'',this.href);fetch('/graphql/query?reels=1')">Reels</a><script type="application/json">{"x":{"profile_id":"42"},"edges":${JSON.stringify([...posts().slice(0, 2), stranger()].map((node) => ({ node }))).replace(/</g, "\\u003c")}}</script>
<script>let n=0,busy=0;addEventListener("scroll",async()=>{if(busy||n>1||/reels/.test(location.pathname))return;busy=1;const u="/graphql/query?n="+n++;if(n%2)await fetch(u).then(r=>r.json());else await new Promise(ok=>{const x=new XMLHttpRequest;x.open("GET",u);x.onload=ok;x.send()});document.body.style.height=1500+n*1500+"px";busy=0});</script>`.replace('{"x":{"profile_id":"42"}', '{"profile_id":"42"'));
  });
}
