/* 에피소드 겨울 골목 서버: 캐릭터, 순위, 붕어빵 선물, 하트. 화면은 이 저장소의 index.html을 가져와 보여 줘요 */
import {DurableObject} from 'cloudflare:workers';
const SRC = 'https://raw.githubusercontent.com/happypororo/episode-winter/main/';
const J = (d, s = 200) => new Response(JSON.stringify(d), {status: s, headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store'}});
const ID = /^[a-z0-9]{8,12}$/, B64 = /^[\w-]*$/, HIDE = 3;
const txt = (v, n) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, n) : '';
const b64 = (v, n) => typeof v === 'string' && v.length <= n && B64.test(v) ? v : '';
const day = t => Math.floor((t + 9 * 36e5) / 864e5); /* 한국 날짜 */
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const hash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');

export class Alley extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.ips = new Map();
    this.q(`CREATE TABLE IF NOT EXISTS folk(id TEXT PRIMARY KEY, k TEXT, n TEXT, b TEXT, d TEXT, ver INTEGER, made INTEGER, hid INTEGER DEFAULT 0, card BLOB)`);
    this.q(`CREATE TABLE IF NOT EXISTS ev(id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, day INTEGER, kind TEXT, who TEXT, whom TEXT, num INTEGER)`);
    this.q(`CREATE INDEX IF NOT EXISTS ev1 ON ev(kind, day)`); this.q(`CREATE INDEX IF NOT EXISTS ev2 ON ev(who, kind, ts)`);
    this.q(`CREATE TABLE IF NOT EXISTS gift(id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, a TEXT, z TEXT, f TEXT, w TEXT, seen INTEGER DEFAULT 0)`);
    this.q(`CREATE TABLE IF NOT EXISTS rep(who TEXT, whom TEXT, PRIMARY KEY(who, whom))`);
  }
  q(s, ...a) { return this.ctx.storage.sql.exec(s, ...a).toArray(); }
  one(s, ...a) { return this.q(s, ...a)[0]; }
  sum(kind, who, since) { return this.one(`SELECT COALESCE(SUM(num),0) s FROM ev WHERE kind=? AND who=? AND ts>?`, kind, who, since).s; }
  add(kind, who, whom, num) { const t = Date.now(); this.q(`INSERT INTO ev(ts,day,kind,who,whom,num) VALUES(?,?,?,?,?,?)`, t, day(t), kind, who, whom, num); }
  rank(d) {
    const w = d ? `AND e.day=${d}` : '', top = (kind, col) => this.q(`SELECT f.id, f.n, f.b, SUM(e.num) s FROM ev e JOIN folk f ON f.id=e.${col} WHERE e.kind='${kind}' ${w} AND f.hid=0 GROUP BY f.id ORDER BY s DESC, MAX(e.ts) LIMIT 5`);
    const team = {}; for (const r of this.q(`SELECT f.b, SUM(e.num) s FROM ev e JOIN folk f ON f.id=e.who WHERE e.kind='bake' ${w} AND f.hid=0 AND f.b<>'' GROUP BY f.b`)) team[r.b] = r.s;
    return {bake: top('bake', 'who'), gift: top('gift', 'who'), heart: top('heart', 'whom'), team: {seo: team['서초'] || 0, gang: team['강남'] || 0}};
  }
  world(me, see, had) {
    const v = this.one(`SELECT COALESCE(MAX(ver),0) v, COUNT(*) c, COALESCE(SUM(hid),0) h FROM folk`), ver = `${v.v}.${v.c}.${v.h}`, today = this.rank(day(Date.now())), all = this.rank(0);
    const o = {ver, count: v.c - v.h, today, all, crown: ['bake', 'gift', 'heart'].map(k => all[k][0]?.id).filter(Boolean), star: this.q(`SELECT whom FROM ev WHERE kind='heart' GROUP BY whom HAVING SUM(num)>=3`).map(r => r.whom)};
    if (ver !== had || see) {
      const ids = new Set([see, ...o.crown].filter(Boolean)), rows = this.q(`SELECT id, d, n, b FROM folk WHERE hid=0 ORDER BY ver DESC LIMIT 29`);
      for (const id of ids) if (!rows.some(r => r.id === id)) { const r = this.one(`SELECT id, d, n, b FROM folk WHERE id=? AND hid=0`, id); if (r) rows.unshift(r); }
      o.folks = rows.slice(0, 33).map(r => ({...JSON.parse(r.d), id: r.id, n: r.n, b: r.b}));
    }
    if (me) { o.gifts = this.q(`SELECT g.id, g.a, g.f, g.w, f.n FROM gift g JOIN folk f ON f.id=g.a WHERE g.z=? AND g.seen=0 AND f.hid=0 ORDER BY g.id LIMIT 10`, me); o.hearts = this.one(`SELECT COUNT(*) c FROM ev WHERE kind='heart' AND whom=?`, me).c; }
    return o;
  }
  slow(ip, kind, max, ms) { const k = kind + ip, t = Date.now(), a = (this.ips.get(k) || []).filter(x => x > t - ms); if (this.ips.size > 5000) this.ips.clear(); a.push(t); this.ips.set(k, a); return a.length > max; }
  async meta(id) { const r = this.one(`SELECT id, n, d, card IS NOT NULL c, ver FROM folk WHERE id=? AND hid=0`, id); if (!r) return null; const s = this.one(`SELECT COALESCE(SUM(num),0) s FROM ev WHERE kind='bake' AND who=?`, id).s; return {n: r.n, w: JSON.parse(r.d).w?.[0] || '', bake: s, card: !!r.c, ver: r.ver}; }
  async card(id) { return this.one(`SELECT card FROM folk WHERE id=? AND hid=0`, id)?.card || null; }
  async fetch(req) {
    const u = new URL(req.url), p = u.pathname.slice(5), ip = req.headers.get('cf-connecting-ip') || '', key = req.headers.get('x-key') || '', me = req.headers.get('x-me') || '';
    if (req.method === 'GET' && p === 'world') { if (this.slow(ip, 'w', 240, 6e4)) return J({e: 'slow'}, 429); const f = ID.test(me) && key && this.one(`SELECT k FROM folk WHERE id=?`, me), ok = f && f.k === await hash(key); return J(this.world(ok ? me : '', ID.test(u.searchParams.get('see') || '') ? u.searchParams.get('see') : '', u.searchParams.get('v'))); }
    if (req.method !== 'POST') return J({e: 'no'}, 404);
    if (+(req.headers.get('content-length') || 0) > 4e5) return J({e: 'big'}, 413);
    if (p === 'admin') {
      if (this.slow(ip, 'a', 20, 6e4)) return J({e: 'slow'}, 429);
      if (!this.env.ADMIN || await hash(req.headers.get('x-admin') || '') !== await hash(this.env.ADMIN)) return J({e: 'admin'}, 403);
      const d = await req.json().catch(() => ({})); if (d.act === 'hide' && ID.test(d.id || '')) this.q(`UPDATE folk SET hid=1, card=NULL WHERE id=?`, d.id); return J({ok: 1});
    }
    if (!ID.test(me) || !/^[a-f0-9]{32}$/.test(key)) return J({e: 'who'}, 400);
    const k = await hash(key), row = this.one(`SELECT k, hid FROM folk WHERE id=?`, me); if (row && row.k !== k) return J({e: 'taken'}, 409); if (row?.hid) return J({e: 'hidden'}, 403);
    if (p === 'card') { if (!row) return J({e: 'who'}, 400); if (this.slow(me, 'c', 12, 6e5)) return J({e: 'slow'}, 429); const a = await req.arrayBuffer(), h = new Uint8Array(a); if (a.byteLength > 3e5 || h[0] !== 255 || h[1] !== 216) return J({e: 'bad'}, 400); this.q(`UPDATE folk SET card=? WHERE id=?`, a, me); return J({ok: 1}); }
    const d = await req.json().catch(() => null); if (!d || typeof d !== 'object') return J({e: 'bad'}, 400);
    if (p === 'me') {
      const n = txt(d.n, 10); if (!n) return J({e: 'name'}, 400); if (!row && this.slow(ip, 'n', 25, 36e5)) return J({e: 'slow'}, 429); if (this.slow(me, 'm', 40, 6e5)) return J({e: 'slow'}, 429);
      const b = ['서초', '강남'].includes(d.b) ? d.b : '', keep = {w: (Array.isArray(d.w) ? d.w : []).map(x => txt(x, 40)).filter(Boolean).slice(0, 6), p: b64(d.p, 2200), tr: b64(d.tr, 2000), ck: b64(d.ck, 1600), tp: txt(d.tp, 12), wl: (Array.isArray(d.wl) ? d.wl : []).slice(0, 60).map(x => txt(x, 20)), x: [0, 1, 2].includes(d.x) ? d.x : 0};
      for (const q of ['a', 'c', 'h', 'o', 's', 'm']) keep[q] = txt(d[q], 8);
      const s = JSON.stringify(keep), t = Date.now(); if (row) this.q(`UPDATE folk SET n=?, b=?, d=?, ver=? WHERE id=?`, n, b, s, t, me); else this.q(`INSERT INTO folk(id,k,n,b,d,ver,made) VALUES(?,?,?,?,?,?,?)`, me, k, n, b, s, t, t); return J({ok: 1});
    }
    if (!row) return J({e: 'who'}, 400); const t = Date.now();
    if (p === 'bake') { const n = Math.min(6, Math.max(0, Math.floor(+d.num || 0))); if (!n) return J({e: 'bad'}, 400); if (this.sum('bake', me, t - 3e5) + n > 40 || this.sum('bake', me, t - 864e5) + n > 400) return J({e: 'slow'}, 429); this.add('bake', me, '', n); return J({ok: 1}); }
    if (p === 'seen') { this.q(`UPDATE gift SET seen=1 WHERE id=? AND z=?`, Math.floor(+d.gift || 0), me); return J({ok: 1}); }
    const to = ID.test(d.to || '') && d.to !== me ? d.to : ''; if (!to || !this.one(`SELECT 1 FROM folk WHERE id=? AND hid=0`, to)) return J({e: 'to'}, 400);
    if (p === 'gift') { if (this.sum('gift', me, t - 6e5) >= 15 || this.sum('gift', me, t - 864e5) >= 80) return J({e: 'slow'}, 429); this.q(`INSERT INTO gift(ts,a,z,f,w) VALUES(?,?,?,?,?)`, t, me, to, d.f === 'cus' ? 'cus' : 'bean', txt(d.w, 40)); this.add('gift', me, to, 1); return J({ok: 1}); }
    if (p === 'heart') { if (this.one(`SELECT 1 FROM ev WHERE kind='heart' AND who=? AND whom=? AND day=?`, me, to, day(t))) return J({e: 'again'}, 409); this.add('heart', me, to, 1); return J({ok: 1}); }
    if (p === 'report') { this.q(`INSERT OR IGNORE INTO rep VALUES(?,?)`, me, to); if (this.one(`SELECT COUNT(*) c FROM rep WHERE whom=?`, to).c >= HIDE) this.q(`UPDATE folk SET hid=1 WHERE id=?`, to); return J({ok: 1}); }
    return J({e: 'no'}, 404);
  }
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url), a = env.ALLEY.get(env.ALLEY.idFromName('main')), src = env.SRC || SRC;
    if (u.pathname.startsWith('/api/')) return a.fetch(req);
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('', {status: 405});
    if (u.pathname === '/robots.txt') return new Response('User-agent: *\nAllow: /\n');
    const pic = /^\/card\/([a-z0-9]{8,12})\.jpg$/.exec(u.pathname); if (pic) { const c = await a.card(pic[1]); return c ? new Response(c, {headers: {'content-type': 'image/jpeg', 'cache-control': 'public, max-age=300', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex'}}) : Response.redirect(u.origin + '/og.png', 302); }
    if (u.pathname === '/og.png') { const r = await fetch(src + 'og.png', {cf: {cacheTtl: 300}}); return new Response(r.body, {status: r.status, headers: {'content-type': 'image/png', 'cache-control': 'public, max-age=3600'}}); }
    const m = /^\/u\/([a-z0-9]{8,12})$/.exec(u.pathname); if (u.pathname !== '/' && !m) return Response.redirect(u.origin + '/', 302);
    const r = await fetch(src + 'index.html', {cf: {cacheTtl: 60}}); if (!r.ok) return new Response('잠시 뒤에 다시 열어 주세요', {status: 502, headers: {'content-type': 'text/plain; charset=utf-8'}});
    const f = m && await a.meta(m[1]), set = {'og:url': u.origin + u.pathname, 'og:image': f?.card ? `${u.origin}/card/${m[1]}.jpg?v=${f.ver}` : u.origin + '/og.png'};
    if (f) { set['og:title'] = `${f.n}님의 겨울 골목`; set['og:description'] = (f.w ? `“${f.w}” ` : '') + (f.bake ? `붕어빵 ${f.bake}개를 구웠어요. ` : '') + '놀러 오세요!'; }
    const html = (await r.text()).replace(/<meta property="(og:[a-z]+)" content="[^"]*">/g, (s, k) => set[k] ? `<meta property="${k}" content="${esc(set[k])}">` : s);
    return new Response(html, {headers: {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'same-origin', 'x-content-type-options': 'nosniff'}});
  }
};
