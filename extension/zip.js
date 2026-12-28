// Linksweep: gathers files into one ZIP, stored as they are (pictures and videos don't shrink). SPDX-License-Identifier: MIT
const TABLE = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1; return n >>> 0; });
export function crc32(bytes) { let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

export class Zip {
  constructor() { this.parts = []; this.index = []; this.size = 0; this.count = 0; this.names = new Set(); }
  /** path uses "/" for folders; day is "2026-12-01" or "". */
  add(path, bytes, day) {
    let name = path; for (let i = 2; this.names.has(name.toLowerCase()); i++) name = path.replace(/(\.[^./]*)?$/, ` (${i})$1`); this.names.add(name.toLowerCase());
    const n = new TextEncoder().encode(name), [y, m, d] = (day || new Date().toISOString().slice(0, 10)).split("-").map(Number), date = ((Math.max(y, 1980) - 1980) << 9) | (m << 5) | d, crc = crc32(bytes), at = this.size;
    const head = (sign, extra) => {
      const b = new Uint8Array((extra ? 46 : 30) + n.length), v = new DataView(b.buffer); let o = 0; const u16 = (x) => { v.setUint16(o, x, true); o += 2; }, u32 = (x) => { v.setUint32(o, x, true); o += 4; };
      u32(sign); if (extra) u16(20); u16(20); u16(0x0800); u16(0); u16(12 << 11); u16(date); u32(crc); u32(bytes.length); u32(bytes.length); u16(n.length); u16(0);
      if (extra) { u16(0); u16(0); u16(0); u32(0); u32(at); } b.set(n, o); return b;
    };
    const local = head(0x04034b50, false); this.index.push(head(0x02014b50, true));
    this.parts.push(local, new Blob([bytes])); this.size += local.length + bytes.length; this.count++;       // a Blob, so big accounts can rest on disk
  }
  blob() {
    const dir = this.index.reduce((a, b) => a + b.length, 0), end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, this.count, true); end.setUint16(10, this.count, true); end.setUint32(12, dir, true); end.setUint32(16, this.size, true);
    return new Blob([...this.parts, ...this.index, end.buffer], { type: "application/zip" });
  }
}

/**
 * Same shape as the file-by-file saver: add() while more is coming, end() waits, halt() stops early and keeps what is there.
 * save(blob, n) hands over a finished ZIP; past `limit` bytes a next one is started, since one ZIP of this kind ends at 4 GB.
 */
export function zipper({ tick, save, limit = 1.5e9 }) {
  const queue = [], s = { done: 0, bad: 0, total: 0, last: 0, stop: false, saved: true, bytes: 0 }; let busy = 0, over = false, zip = new Zip(), keys = [], part = 0, finish, chain = Promise.resolve();
  const all = new Promise((ok) => (finish = ok)), stopper = new AbortController();
  const flush = () => { if (!zip.count) return; const z = zip, k = keys, n = ++part; zip = new Zip(); keys = []; chain = chain.then(async () => { if (!(await save(z.blob(), n, k))) s.saved = false; }); };
  const get = async (x) => { const r = await fetch(x.url, { credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.any([stopper.signal, AbortSignal.timeout(300000)]) }); if (!r.ok) throw new Error(String(r.status)); const b = new Uint8Array(await r.arrayBuffer()); if (!b.length) throw new Error("empty"); return b; };
  const next = () => {
    while (busy < 4 && queue.length && !s.stop) {
      const x = queue.shift(); busy++;
      get(x).catch(() => (s.stop ? null : new Promise((ok) => setTimeout(ok, 1500)).then(() => get(x)).catch(() => null))).then((b) => {
        if (b) { zip.add(x.path.replace(/^Linksweep\//, ""), b, x.day); keys.push(x.key); s.done++; s.bytes += b.length; if (zip.size > limit) flush(); } else if (!s.stop) s.bad++;
        busy--; tick(s); next();
      });
    }
    if (!busy && (s.stop || (over && !queue.length)) && finish) { const f = finish; finish = null; flush(); chain.then(() => f(s)); }
  };
  return { add(list) { queue.push(...list); s.total += list.length; tick(s); next(); }, end() { over = true; next(); return all; }, halt() { s.stop = true; stopper.abort(); next(); } };
}
