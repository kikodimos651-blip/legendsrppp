// ==========================================================
//  Balkan Legends Roleplay - backend (Netlify Functions + Netlify Blobs)
//  Sve rute su pod /api/*. Podaci (shop, novosti, videi, staff, admini,
//  zahtjevi, postavke, dnevnik) se čuvaju u Netlify Blobs.
// ==========================================================
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { createExtra } from './extra.mjs';
import { createCommunity } from './community.mjs';
const scrypt = promisify(crypto.scrypt);

// Osnivači: puni pristup, mogu dodavati admine. Dodatni se mogu dodati u
// Netlify varijabli FOUNDER_EMAILS (zarezom odvojeni).
export const DEFAULT_FOUNDERS = ['dimoskiko09@gmail.com'];

export const PERMS = ['orders', 'apps', 'tickets', 'members', 'voice', 'news', 'citynews', 'videos', 'shop', 'jobs', 'settings', 'staff'];
const SETTING_MAX = { join: 120, discord: 200, tiktok: 200, youtube: 200, tagline: 220, announcement: 240 };
const ORDER_STATUS = { pending: 1, approved: 1, rejected: 1, completed: 1 };
const MAX_PENDING = 5;
const SESSION_TTL = 7 * 24 * 3600; // 7 dana

const DEFAULT_SETTINGS = {
  join: 'cfx.re/join/leml4m7',
  tiktok: 'https://www.tiktok.com/@dimoskiko',
  discord: '', youtube: '',
  tagline: 'Balkanski FiveM roleplay server. Napravi lika, uđi u grad i izgradi svoju legendu.',
  announcement: '',
};

const DEFAULT_SHOP = [
  ['VIP paketi', 'Mjesečno', [
    ['Bronze VIP', '5 € / mj', 'Prioritet u redu, 1 posebna boja chata, +10% XP'],
    ['Silver VIP', '10 € / mj', 'Sve iz Bronze, 2 slota za likove, +20% XP, 25.000 $ bonus'],
    ['Gold VIP', '20 € / mj', 'Sve iz Silver, VIP auto na izbor, +35% XP, 75.000 $ bonus'],
    ['Diamond VIP', '35 € / mj', 'Sve iz Gold, 5 slotova likova, +50% XP, 200.000 $ bonus, custom tablice']]],
  ['Auta', 'Jednokratno', [
    ['Sportski paket', '8 €', 'Jedan sportski auto na izbor, sa tablicama po želji'],
    ['Muscle paket', '10 €', 'Jedan muscle auto, tuning radionica besplatno'],
    ['Terenac paket', '12 €', 'Jedan terenac sa blindiranim felgama'],
    ['Super paket', '25 €', 'Jedan super auto iz ekskluzivne liste'],
    ['Balkan paket', '18 €', 'Tri auta iz regionalnog izbora, uključeni custom lakovi']]],
  ['Biznisi', 'In-game biznis', [
    ['Gradska pekara', '150.000 $', 'Mali biznis, stalan prihod, idealan za početak'],
    ['Autoperionica', '220.000 $', 'Prihod od igrača koji dolaze sa vozilima'],
    ['Benzinska pumpa', '400.000 $', 'Gorivo i trgovina, visoka zarada'],
    ['Noćni klub', '750.000 $', 'Eventi, DJ i VIP prostorija'],
    ['Auto salon', '1.200.000 $', 'Prodaja vozila igračima, najveći biznis']]],
];

const DEFAULT_JOBS = [
  { label: 'Ribar', icon: 'fish', soon: false, location: 'Del Perro Pier', desc: 'Lovi ribu na moru i prodaj ulov na pijaci.', pay: 5000 },
  { label: 'Rudar', icon: 'pick', soon: true },
  { label: 'Pilićar', icon: 'egg', soon: false, location: 'Farma Grapeseed', desc: 'Hvataj kokoške, kolji, preradi, zapakuj i prodaj pakete piletine.', pay: 5000 },
  { label: 'Kamiondžija', icon: 'truck', soon: false, location: 'Los Santos Freight (luka)', desc: 'Preuzmi službeni kamion, utovari teret u skladištu i dostavi ga po cijeloj mapi. Rangovi, XP i bonusi.', pay: 10000 },
  { label: 'Jabučar', icon: 'apple', soon: true },
  { label: 'Lovac', icon: 'target', soon: true },
];
const JOB_ICONS = ['fish', 'pick', 'egg', 'truck', 'apple', 'target', 'job'];

const DEFAULT_BP = {
  enabled: true, season: 'SEZONA 1', seasonEnd: '2027-03-01 00:00', hoursPerLevel: 3, maxLevel: 100,
  account: 'money', autoClaim: true, rewards: '5000, 7000',
  tiers: [{ every: 25, name: 'LEGENDARY' }, { every: 10, name: 'EPIC' }, { every: 5, name: 'RARE' }],
};

const DEFAULT_STAFF = [
  { name: 'KIKODIMOS', title: 'OSNIVAČ', rank_type: 'founder' },
  { name: 'ANTE', title: 'OSNIVAČ', rank_type: 'founder' },
  { name: 'EMANUEL', title: 'VOĐA STAFFA', rank_type: 'head' },
];

// ---------------- pomoćne ----------------
const now = () => Math.floor(Date.now() / 1000);
const clip = (s, n) => String(s ?? '').trim().slice(0, n);
const bool = (v) => v === true || v === 1 || v === '1' || v === 'true';
const int = (v, d = 0) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : d; };
const nextId = (arr) => arr.reduce((m, x) => Math.max(m, x.id || 0), 0) + 1;
const httpsUrl = (u, max = 400) => { u = clip(u, max); return /^https:\/\/[^\s"'<>]+$/.test(u) ? u : ''; };
const linkUrl = (u, max) => { u = clip(u, max); if (!u) return ''; if (!/^https?:\/\//.test(u)) u = 'https://' + u; return /^https?:\/\/[^\s"'<>]+$/.test(u) ? u : ''; };
const b64u = (buf) => Buffer.from(buf).toString('base64url');

export function ytId(u) {
  u = String(u || '').trim();
  if (/^[\w-]{11}$/.test(u)) return u;
  const m = u.match(/youtu\.be\/([\w-]{11})/) || u.match(/[?&]v=([\w-]{11})/) || u.match(/\/(?:shorts|embed|live)\/([\w-]{11})/);
  return m ? m[1] : null;
}

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const fail = (status, msg) => { throw new HttpError(status, msg); };

function json(status, data, extra = {}) {
  return new Response(JSON.stringify(data ?? {}), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra },
  });
}

// ==========================================================
export function createApp({ store, verifyGoogle, fetchImpl = fetch, env = {} }) {
  const FOUNDERS = new Set([...DEFAULT_FOUNDERS, ...String(env.FOUNDER_EMAILS || '').split(',')]
    .map((e) => e.trim().toLowerCase()).filter(Boolean));
  const CLIENT_ID = env.GOOGLE_CLIENT_ID || '';

  // ---- baza (Netlify Blobs) ----
  async function get(key, def) {
    const v = await store.get(key, { type: 'json' });
    return v == null ? def : v;
  }
  const set = (key, v) => store.setJSON(key, v);
  // Siguran upis kad više ljudi mijenja isto u isto vrijeme (npr. dvije prijave u istoj sekundi):
  // pročitaj + izmijeni + upiši samo ako se u međuvremenu ništa nije promijenilo, inače ponovi.
  async function update(key, def, fn) {
    for (let i = 0; i < 8; i++) {
      const r = await store.getWithMetadata(key, { type: 'json' });
      const val = r && r.data != null ? r.data : JSON.parse(JSON.stringify(def));
      const out = await fn(val);
      const w = await store.setJSON(key, val, r && r.etag ? { onlyIfMatch: r.etag } : { onlyIfNew: true });
      if (!w || w.modified !== false) return out;
      await new Promise((res) => setTimeout(res, 30 + Math.random() * 150));
    }
    fail(503, 'Server je trenutno zauzet. Pokušaj ponovo.');
  }

  async function getSettings() { return { ...DEFAULT_SETTINGS, ...(await get('settings', {})) }; }
  async function getShop() {
    let s = await get('shop', null);
    if (!s) {
      let iid = 0;
      s = DEFAULT_SHOP.map(([title, tag, items], ci) => ({
        id: ci + 1, title, tag, sort: (ci + 1) * 10,
        items: items.map(([name, price, desc], ii) => ({ id: ++iid, name, price, desc, active: true, sort: (ii + 1) * 10 })),
      }));
      await set('shop', s);
    }
    return s;
  }
  async function getStaff() {
    let s = await get('staff', null);
    if (!s) {
      s = DEFAULT_STAFF.map((m, i) => ({ id: i + 1, ...m, email: '', perms: [], public: true, sort: (i + 1) * 10 }));
      await set('staff', s);
    }
    return s;
  }
  const getNews = () => get('news', []);
  const getVideos = () => get('videos', []);
  const getOrders = () => get('orders', []);

  async function log(actor, action, detail) {
    const entry = { t: now(), actor_name: actor.name + ' (' + actor.email + ')', action, detail: clip(detail, 300) };
    await update('log', [], (l) => { l.unshift(entry); l.splice(300); });
  }

  // ---- sesije (potpisani token, ključ se sam napravi i čuva u Blobs) ----
  let secretCache = null;
  async function secret() {
    if (secretCache) return secretCache;
    if (env.SESSION_SECRET && env.SESSION_SECRET.length >= 16) return (secretCache = env.SESSION_SECRET);
    let s = await store.get('system-secret');
    if (!s) {
      await store.set('system-secret', crypto.randomBytes(48).toString('hex'), { onlyIfNew: true });
      s = await store.get('system-secret'); // ako su dva zahtjeva krenula istovremeno, svi koriste isti ključ
    }
    return (secretCache = s);
  }
  async function sign(payload) {
    const body = b64u(JSON.stringify(payload));
    const mac = crypto.createHmac('sha256', await secret()).update(body).digest('base64url');
    return body + '.' + mac;
  }
  async function verifyToken(tok) {
    if (!tok || typeof tok !== 'string' || tok.length > 2000) return null;
    const [body, mac] = tok.split('.');
    if (!body || !mac) return null;
    const exp = crypto.createHmac('sha256', await secret()).update(body).digest();
    const got = Buffer.from(mac, 'base64url');
    if (got.length !== exp.length || !crypto.timingSafeEqual(got, exp)) return null;
    try {
      const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
      return p.exp > now() ? p : null;
    } catch { return null; }
  }
  async function session(req) { return verifyToken(req.headers.get('x-token')); }

  // ---- nalozi (prijava emailom i lozinkom) ----
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const keyOf = (email) => crypto.createHash('sha256').update(String(email).toLowerCase()).digest('hex').slice(0, 40);
  const getAcct = (email) => get('acct-' + keyOf(email), null);

  // ---- profilne slike ----
  const AV_TYPES = { jpeg: [0xff, 0xd8, 0xff], png: [0x89, 0x50, 0x4e, 0x47] };
  async function avatarUrl(email) {
    if (!email) return '';
    const m = await get('avm/' + keyOf(email), null);
    return m ? '/api/avatar/' + keyOf(email) + '?v=' + m.v : '';
  }
  const setAcct = (a) => set('acct-' + keyOf(a.email), a);
  async function hashPw(pw, salt) {
    salt = salt || crypto.randomBytes(16).toString('hex');
    const h = await scrypt(String(pw).normalize('NFKC'), salt, 64);
    return { salt, hash: h.toString('hex') };
  }
  async function checkPw(pw, salt, hash) {
    const h = (await hashPw(pw, salt)).hash;
    const a = Buffer.from(h, 'hex'), b = Buffer.from(String(hash), 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  function samePw(a, b) {
    const x = crypto.createHash('sha256').update(String(a).normalize('NFKC')).digest();
    const y = crypto.createHash('sha256').update(String(b).normalize('NFKC')).digest();
    return crypto.timingSafeEqual(x, y);
  }
  // zaštita od pogađanja lozinke: 10 pogrešnih u 15 min = pauza
  async function rlCheck(k) { const r = await get('rl-' + keyOf(k), null); if (r && r.n >= 10 && now() - r.t < 900) fail(429, 'Previše pogrešnih pokušaja. Pokušaj ponovo za 15 minuta.'); }
  async function rlFail(k) { const r = await get('rl-' + keyOf(k), null); const fresh = r && now() - r.t < 900; await set('rl-' + keyOf(k), { n: fresh ? r.n + 1 : 1, t: fresh ? r.t : now() }); }
  async function rlClear(k) { await set('rl-' + keyOf(k), { n: 0, t: 0 }); }
  const checkNewPw = (pw) => { pw = String(pw || ''); if (pw.length < 8) fail(400, 'Lozinka mora imati najmanje 8 znakova.'); if (pw.length > 200) fail(400, 'Lozinka je predugačka.'); return pw; };

  // ---- uloge ----
  async function buildActor(s) {
    const email = String(s.email || '').toLowerCase();
    const via = s.via || 'google';
    const founder = FOUNDERS.has(email) && (via === 'google' || via === 'founder');
    const member = (await getStaff()).find((m) => m.email && m.email.toLowerCase() === email);
    // staff prava vrijede za Google prijavu ili za nalog kojem je lozinku postavio osnivač/staff
    let trusted = via === 'google';
    if (!trusted && via === 'pw' && member) { const ac = await getAcct(email); trusted = !!(ac && ac.staffManaged); }
    const perms = founder ? [...PERMS] : trusted ? (member?.perms || []).filter((p) => PERMS.includes(p)) : [];
    return {
      email, founder, member, perms,
      name: member?.name || s.name || email,
      title: founder ? 'Osnivač' : member?.title || '',
      panel: founder || perms.length > 0,
    };
  }
  const actorInfo = (a) => ({ name: a.name, title: a.title, founder: a.founder, perms: a.perms, panel: a.panel, email: a.email });
  const need = (a, p) => { if (!(a.founder || a.perms.includes(p))) fail(403, 'Nemaš pravo za ovo.'); };

  // ---- broj igrača iz javne FiveM liste servera (cfx.re), bez ikakvog resursa na serveru ----
  let cfxCache = { t: 0, code: '', v: null };
  async function cfxStatus(joinLink) {
    const m = String(joinLink || '').match(/cfx\.re\/join\/([a-z0-9]+)/i) || String(joinLink || '').match(/^([a-z0-9]{4,8})$/i);
    if (!m) return null;
    const code = m[1].toLowerCase();
    if (cfxCache.code === code && Date.now() - cfxCache.t < 30000) return cfxCache.v;
    let v = null;
    try {
      const r = await fetchImpl('https://servers-frontend.fivem.net/api/servers/single/' + code, {
        signal: AbortSignal.timeout(3500),
        headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (BalkanLegendsWebsite)' },
      });
      if (r.ok) {
        const d = (await r.json()).Data || {};
        v = { online: true, players: Number(d.clients ?? (d.players || []).length) || 0, max: Number(d.sv_maxclients ?? d.svMaxclients) || 0 };
      } else if (r.status === 404) {
        v = { online: false, players: 0, max: 0 };
      }
    } catch { v = null; }
    cfxCache = { t: Date.now(), code, v };
    return v;
  }

  // ---- battle pass i poslovi (uređuju se u admin panelu) ----
  async function getBp() { return { ...DEFAULT_BP, ...(await get('bp', {})) }; }
  async function bpPublic() {
    const b = await getBp();
    const pattern = String(b.rewards).split(/[,;\s]+/).map((x) => parseInt(x, 10)).filter((x) => x >= 0);
    const pat = pattern.length ? pattern : [5000];
    const tiers = (b.tiers || []).slice().sort((x, y) => y.every - x.every);
    const rewards = [];
    for (let lvl = 1; lvl <= b.maxLevel; lvl++) {
      let tier = 'COMMON';
      for (const t of tiers) if (t.every > 0 && lvl % t.every === 0) { tier = t.name; break; }
      rewards.push({ level: lvl, amount: pat[(lvl - 1) % pat.length], tier });
    }
    return {
      config: {
        enabled: b.enabled, season: b.season, seasonEnd: b.seasonEnd, secondsPerLevel: Math.round(b.hoursPerLevel * 3600),
        maxLevel: b.maxLevel, account: b.account, autoClaim: b.autoClaim, rewards,
      },
      leaderboard: [],
    };
  }
  async function getJobs() {
    let j = await get('jobs', null);
    if (!j) { j = DEFAULT_JOBS.map((x, i) => ({ id: i + 1, sort: (i + 1) * 10, location: '', desc: '', pay: 0, ...x })); await set('jobs', j); }
    return j;
  }
  async function jobsPublic() {
    const j = (await getJobs()).slice().sort((a, b) => a.sort - b.sort || a.id - b.id);
    return {
      jobs: j.map((x) => ({ id: x.id, label: x.label, icon: x.icon, soon: x.soon, location: x.location, desc: x.desc, pay: x.pay > 0 ? { amount: x.pay, label: 'Prosječna' } : null })),
      payLevels: [], esx: [],
    };
  }

  // ---- javni podaci ----
  async function publicShop() {
    return (await getShop()).slice().sort((a, b) => a.sort - b.sort || a.id - b.id).map((c) => ({
      key: 'c' + c.id, id: c.id, title: c.title, tag: c.tag,
      items: c.items.filter((i) => i.active).sort((a, b) => a.sort - b.sort || a.id - b.id)
        .map((i) => ({ id: i.id, name: i.name, price: i.price, desc: i.desc })),
    })).filter((c) => c.items.length);
  }
  async function publicStaff() {
    const list = (await getStaff()).filter((m) => m.public).sort((a, b) => a.sort - b.sort || a.id - b.id);
    const out = [];
    for (const m of list) out.push({ name: m.name, role: m.title, rank: m.rank_type, avatar: await avatarUrl(m.email) });
    return out;
  }
  async function newsList() {
    return (await getNews()).slice().sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.id - a.id);
  }
  async function videoList() {
    return (await getVideos()).slice().sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || b.id - a.id);
  }

  async function ytTitle(id) {
    try {
      const r = await fetchImpl('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id), { signal: AbortSignal.timeout(4000) });
      if (!r.ok) return '';
      return clip((await r.json()).title, 150);
    } catch { return ''; }
  }

  // ==========================================================
  //  ADMIN AKCIJE (isti nazivi kao u in-game panelu)
  // ==========================================================
  const sortBy = (a, b) => a.sort - b.sort || a.id - b.id;
  const admin = {
    async overview(a) {
      const out = { online: '–' };
      const st = await cfxStatus((await getSettings()).join);
      out.online = !st ? 'nepoznato' : st.online ? st.players + ' / ' + st.max : 'offline';
      if (a.founder || a.perms.includes('orders')) {
        const o = await getOrders();
        out.pending = o.filter((x) => x.status === 'pending').length;
        out.ordersTotal = o.length;
        out.recent = o.filter((x) => x.status === 'pending').slice(0, 5);
      }
      if (a.founder || a.perms.includes('shop')) out.items = (await getShop()).reduce((n, c) => n + c.items.length, 0);
      if (a.founder || a.perms.includes('news')) out.news = (await getNews()).length;
      if (a.founder || a.perms.includes('videos')) out.videos = (await getVideos()).length;
      if (a.founder || a.perms.includes('staff')) out.staff = (await getStaff()).length;
      await extra.overview(a, out);
      await community.overview(a, out);
      return out;
    },

    // --- kupovine ---
    async 'orders.list'(a, d) {
      need(a, 'orders');
      let o = await getOrders();
      if (d.status && ORDER_STATUS[d.status]) o = o.filter((x) => x.status === d.status);
      return { orders: o.slice(0, 200) };
    },
    async 'orders.set'(a, d) {
      need(a, 'orders');
      if (!ORDER_STATUS[d.status]) fail(400, 'Nepoznat status.');
      await update('orders', [], (o) => {
        const x = o.find((y) => y.id === int(d.id));
        if (!x) fail(404, 'Zahtjev ne postoji.');
        x.status = d.status; x.note = clip(d.note, 250); x.handled_by = a.name;
      });
      await log(a, 'orders.set', '#' + int(d.id) + ' -> ' + d.status);
      return { ok: true };
    },

    // --- novosti ---
    async 'news.list'(a) { need(a, 'news'); return { news: await newsList() }; },
    async 'news.save'(a, d) {
      need(a, 'news');
      const title = clip(d.title, 120), body = clip(d.body, 4000);
      if (!title || !body) fail(400, 'Naslov i tekst su obavezni.');
      if (d.image && !httpsUrl(d.image)) fail(400, 'Slika mora biti https link.');
      const n = await getNews();
      let x = d.id ? n.find((y) => y.id === int(d.id)) : null;
      if (d.id && !x) fail(404, 'Objava ne postoji.');
      if (!x) { x = { id: nextId(n), t: now(), author: a.name }; n.push(x); }
      Object.assign(x, { title, body, image: httpsUrl(d.image), pinned: bool(d.pinned) });
      await set('news', n);
      await log(a, 'news.save', title);
      return { id: x.id };
    },
    async 'news.delete'(a, d) {
      need(a, 'news');
      const n = await getNews();
      await set('news', n.filter((y) => y.id !== int(d.id)));
      await log(a, 'news.delete', '#' + int(d.id));
      return { ok: true };
    },

    // --- videi ---
    async 'videos.list'(a) { need(a, 'videos'); return { videos: await videoList() }; },
    async 'videos.add'(a, d) {
      need(a, 'videos');
      const id = ytId(d.url);
      if (!id) fail(400, 'YouTube link nije prepoznat.');
      if ((await getVideos()).some((x) => x.yt_id === id)) fail(400, 'Taj video je već dodan.');
      const title = clip(d.title, 150) || (await ytTitle(id)) || 'YouTube video';
      const x = await update('videos', [], (v) => {
        if (v.some((y) => y.yt_id === id)) fail(400, 'Taj video je već dodan.');
        const n = { id: nextId(v), yt_id: id, title, descr: clip(d.desc, 300), featured: bool(d.featured), t: now() };
        v.push(n);
        return n;
      });
      await log(a, 'videos.add', title);
      return { id: x.id, title };
    },
    async 'videos.save'(a, d) {
      need(a, 'videos');
      const v = await getVideos();
      const x = v.find((y) => y.id === int(d.id));
      if (!x) fail(404, 'Video ne postoji.');
      x.title = clip(d.title, 150) || x.title; x.descr = clip(d.desc, 300); x.featured = bool(d.featured);
      await set('videos', v);
      await log(a, 'videos.save', x.title);
      return { ok: true };
    },
    async 'videos.delete'(a, d) {
      need(a, 'videos');
      await set('videos', (await getVideos()).filter((y) => y.id !== int(d.id)));
      await log(a, 'videos.delete', '#' + int(d.id));
      return { ok: true };
    },

    // --- shop ---
    async 'shop.list'(a) {
      need(a, 'shop');
      const s = (await getShop()).slice().sort(sortBy).map((c) => ({ ...c, key: 'c' + c.id, items: c.items.slice().sort(sortBy) }));
      return { shop: s };
    },
    async 'shop.catSave'(a, d) {
      need(a, 'shop');
      const title = clip(d.title, 60);
      if (!title) fail(400, 'Upiši naziv kategorije.');
      const s = await getShop();
      let c = d.id ? s.find((x) => x.id === int(d.id)) : null;
      if (d.id && !c) fail(404, 'Kategorija ne postoji.');
      if (!c) { c = { id: nextId(s), items: [], sort: (s.length + 1) * 10 }; s.push(c); }
      c.title = title; c.tag = clip(d.tag, 40);
      if (d.sort != null && d.sort !== '') c.sort = int(d.sort, c.sort);
      await set('shop', s);
      await log(a, 'shop.catSave', title);
      return { id: c.id };
    },
    async 'shop.catDelete'(a, d) {
      need(a, 'shop');
      await set('shop', (await getShop()).filter((c) => c.id !== int(d.id)));
      await log(a, 'shop.catDelete', '#' + int(d.id));
      return { ok: true };
    },
    async 'shop.itemSave'(a, d) {
      need(a, 'shop');
      const name = clip(d.name, 100), price = clip(d.price, 40);
      if (!name || !price) fail(400, 'Naziv i cijena su obavezni.');
      const s = await getShop();
      const cat = s.find((c) => c.id === int(d.cat_id));
      if (!cat) fail(404, 'Kategorija ne postoji.');
      const allItems = s.flatMap((c) => c.items);
      let it = d.id ? cat.items.find((x) => x.id === int(d.id)) : null;
      if (d.id && !it) fail(404, 'Artikal ne postoji.');
      if (!it) { it = { id: nextId(allItems) }; cat.items.push(it); }
      Object.assign(it, { name, price, desc: clip(d.desc, 300), active: d.active == null ? true : bool(d.active), sort: int(d.sort, 100) });
      await set('shop', s);
      await log(a, 'shop.itemSave', name + ' (' + price + ')');
      return { id: it.id };
    },
    async 'shop.itemDelete'(a, d) {
      need(a, 'shop');
      const s = await getShop();
      s.forEach((c) => { c.items = c.items.filter((x) => x.id !== int(d.id)); });
      await set('shop', s);
      await log(a, 'shop.itemDelete', '#' + int(d.id));
      return { ok: true };
    },

    // --- staff i admini ---
    async 'staff.list'(a) {
      need(a, 'staff');
      const st = (await getStaff()).slice().sort(sortBy);
      for (const m of st) { if (m.email) { const ac = await getAcct(m.email); m.hasPassword = !!(ac && ac.staffManaged); } }
      return { staff: st, founders: [...FOUNDERS], permList: PERMS, players: [] };
    },
    async 'staff.save'(a, d) {
      need(a, 'staff');
      const name = clip(d.name, 60), title = clip(d.title, 40);
      if (!name || !title) fail(400, 'Ime i titula su obavezni.');
      const email = clip(d.email, 120).toLowerCase();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Email nije ispravan.');
      let perms = (Array.isArray(d.perms) ? d.perms : []).filter((p) => PERMS.includes(p));
      const s = await getStaff();
      let m = d.id ? s.find((x) => x.id === int(d.id)) : null;
      if (d.id && !m) fail(404, 'Član ne postoji.');
      if (email && s.some((x) => x !== m && x.email === email)) fail(400, 'Taj email je već u staffu.');
      if (!a.founder) {
        // samo osnivač daje pravo "Upravljanje staffom" i mijenja one koji ga imaju
        if (m && (m.perms || []).includes('staff')) fail(403, 'Samo osnivač može mijenjati člana s pravom upravljanja staffom.');
        if (m && m.email && m.email === a.email) fail(403, 'Ne možeš mijenjati sam sebe.');
        if (email && email === a.email) fail(403, 'Ne možeš mijenjati sam sebe.');
        if (FOUNDERS.has(email)) fail(403, 'Osnivača ne možeš mijenjati.');
        perms = perms.filter((p) => p !== 'staff');
      }
      if (!email) perms = [];
      let newPw = null;
      if (d.password) {
        if (!email) fail(400, 'Lozinka se postavlja samo članu koji ima email.');
        if (FOUNDERS.has(email)) fail(403, 'Lozinka osnivača se mijenja u Netlify varijabli FOUNDER_PASSWORD.');
        newPw = checkNewPw(d.password);
      }
      if (!m) { m = { id: nextId(s) }; s.push(m); }
      Object.assign(m, {
        name, title, email, perms,
        rank_type: ['staff', 'head', 'founder'].includes(d.rank) ? d.rank : 'staff',
        public: d.public == null ? true : bool(d.public), sort: int(d.sort, 100),
      });
      await set('staff', s);
      if (newPw) {
        const old = await getAcct(email);
        await setAcct({ email, name, ...(await hashPw(newPw)), staffManaged: true, created: old?.created || now() });
      }
      await log(a, 'staff.save', name + (email ? ' <' + email + '>' : '') + ' [' + perms.join(',') + ']' + (newPw ? ' + lozinka' : ''));
      return { id: m.id };
    },
    async 'staff.delete'(a, d) {
      need(a, 'staff');
      const s = await getStaff();
      const m = s.find((x) => x.id === int(d.id));
      if (!m) return { ok: true };
      if (!a.founder && ((m.perms || []).includes('staff') || m.email === a.email)) fail(403, 'Samo osnivač može ukloniti ovog člana.');
      await set('staff', s.filter((x) => x !== m));
      await log(a, 'staff.delete', m.name);
      return { ok: true };
    },

    // --- poslovi ---
    async 'jobs.list'(a) { need(a, 'jobs'); return { jobs: (await getJobs()).slice().sort(sortBy), icons: JOB_ICONS }; },
    async 'jobs.save'(a, d) {
      need(a, 'jobs');
      const label = clip(d.label, 60);
      if (!label) fail(400, 'Upiši naziv posla.');
      const j = await getJobs();
      let x = d.id ? j.find((y) => y.id === int(d.id)) : null;
      if (d.id && !x) fail(404, 'Posao ne postoji.');
      if (!x) { x = { id: nextId(j) }; j.push(x); }
      Object.assign(x, {
        label, icon: JOB_ICONS.includes(d.icon) ? d.icon : 'job', soon: bool(d.soon),
        location: clip(d.location, 80), desc: clip(d.desc, 400), pay: Math.max(0, int(d.pay, 0)), sort: int(d.sort, 100),
      });
      await set('jobs', j);
      await log(a, 'jobs.save', label);
      return { id: x.id };
    },
    async 'jobs.delete'(a, d) {
      need(a, 'jobs');
      await set('jobs', (await getJobs()).filter((y) => y.id !== int(d.id)));
      await log(a, 'jobs.delete', '#' + int(d.id));
      return { ok: true };
    },

    // --- battle pass ---
    async 'bp.get'(a) { need(a, 'jobs'); return { bp: await getBp() }; },
    async 'bp.save'(a, d) {
      need(a, 'jobs');
      const b = d.bp || {};
      const hours = Number(String(b.hoursPerLevel).replace(',', '.'));
      if (!(hours > 0 && hours <= 1000)) fail(400, 'Sati po nivou moraju biti veći od 0.');
      const maxLevel = int(b.maxLevel, 0);
      if (maxLevel < 1 || maxLevel > 500) fail(400, 'Broj nivoa mora biti 1–500.');
      const rewards = clip(b.rewards, 300);
      if (!/\d/.test(rewards)) fail(400, 'Upiši bar jednu nagradu (npr. 5000, 7000).');
      const end = clip(b.seasonEnd, 16);
      if (end && !/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(end)) fail(400, 'Kraj sezone upiši kao 2027-03-01 00:00.');
      await set('bp', {
        enabled: bool(b.enabled), season: clip(b.season, 40) || 'SEZONA', seasonEnd: end, hoursPerLevel: hours, maxLevel,
        account: b.account === 'bank' ? 'bank' : 'money', autoClaim: bool(b.autoClaim), rewards, tiers: DEFAULT_BP.tiers,
      });
      await log(a, 'bp.save', clip(b.season, 40));
      return { ok: true };
    },

    // --- postavke ---
    async 'settings.get'(a) { need(a, 'settings'); return { settings: await getSettings() }; },
    async 'settings.save'(a, d) {
      need(a, 'settings');
      const inp = d.settings || {}, cur = await get('settings', {});
      for (const k of Object.keys(SETTING_MAX)) {
        if (inp[k] == null) continue;
        let v = clip(inp[k], SETTING_MAX[k]);
        if (['discord', 'tiktok', 'youtube'].includes(k) && v) { v = linkUrl(v, SETTING_MAX[k]); if (!v) fail(400, 'Neispravan link: ' + k); }
        cur[k] = v;
      }
      await set('settings', cur);
      await log(a, 'settings.save', Object.keys(inp).join(', '));
      return { ok: true };
    },

    // --- dnevnik ---
    async 'log.list'(a) { need(a, 'staff'); return { log: (await get('log', [])).slice(0, 200) }; },
  };

  // rolovi, članovi, tiketi
  const community = createCommunity({
    store, get, set, update, now, clip, bool, int, nextId, fail, need, log, sortBy,
    json, readJson: (r) => readJson(r), session, buildActor, keyOf, avatarUrl,
  });
  // prijave, vijesti iz grada, prijedlozi videa, voice
  const extra = createExtra({
    store, get, set, now, clip, bool, int, nextId, httpsUrl, ytId, ytTitle, fail, need, log, getVideos, sortBy,
    json, readJson: (r) => readJson(r), session, buildActor, env, update, avatarUrl, community,
  });
  Object.assign(admin, extra.admin, community.admin);

  // ==========================================================
  //  RUTER
  // ==========================================================
  async function readJson(req) {
    try { const d = await req.json(); return d && typeof d === 'object' ? d : {}; } catch { return {}; }
  }

  async function route(req) {
    const url = new URL(req.url);
    const path = url.pathname.replace(/^\/api/, '').replace(/\/+$/, '') || '/';
    const m = req.method.toUpperCase();
    const cdn = (s) => ({ 'Netlify-CDN-Cache-Control': 'public, s-maxage=' + s + ', stale-while-revalidate=30' });

    const ex = (await community.route(req, m, path)) || (await extra.route(req, m, path));
    if (ex) return ex;

    if (m === 'GET' && path === '/config') return json(200, { googleClientId: CLIENT_ID, founderPassword: !!env.FOUNDER_PASSWORD });

    if (m === 'POST' && path === '/register') {
      const d = await readJson(req);
      const email = clip(d.email, 120).toLowerCase(), name = clip(d.name, 60);
      if (!EMAIL_RE.test(email)) fail(400, 'Upiši ispravan email.');
      if (!name) fail(400, 'Upiši ime (npr. ime lika ili nadimak).');
      const pw = checkNewPw(d.password);
      if (FOUNDERS.has(email)) fail(403, 'Ovaj email je osnivač. Prijavi se lozinkom osnivača (kartica Prijava).');
      if ((await getStaff()).some((x) => x.email === email)) fail(403, 'Ovaj email je u staffu. Lozinku ti postavlja osnivač u admin panelu.');
      if (await getAcct(email)) fail(409, 'Nalog sa ovim emailom već postoji. Prijavi se.');
      const w = await store.setJSON('acct-' + keyOf(email), { email, name, ...(await hashPw(pw)), staffManaged: false, created: now() }, { onlyIfNew: true });
      if (w && w.modified === false) fail(409, 'Nalog sa ovim emailom već postoji. Prijavi se.');
      await community.touchMember(email, name);
      const token = await sign({ email, name, via: 'pw', exp: now() + SESSION_TTL });
      return json(201, { token });
    }

    if (m === 'POST' && path === '/login-password') {
      const d = await readJson(req);
      const email = clip(d.email, 120).toLowerCase(), pw = String(d.password || '');
      if (!EMAIL_RE.test(email) || !pw) fail(400, 'Upiši email i lozinku.');
      await rlCheck(email);
      if (FOUNDERS.has(email)) {
        if (!env.FOUNDER_PASSWORD) fail(503, 'Lozinka osnivača još nije postavljena. Na Netlify-u dodaj varijablu FOUNDER_PASSWORD i uradi Trigger deploy.');
        if (!samePw(pw, env.FOUNDER_PASSWORD)) { await rlFail(email); fail(401, 'Pogrešan email ili lozinka.'); }
        await rlClear(email);
        return json(200, { token: await sign({ email, name: 'Osnivač', via: 'founder', exp: now() + SESSION_TTL }) });
      }
      const ac = await getAcct(email);
      if (!ac || !(await checkPw(pw, ac.salt, ac.hash))) { await rlFail(email); fail(401, 'Pogrešan email ili lozinka.'); }
      await rlClear(email);
      await community.touchMember(email, ac.name);
      return json(200, { token: await sign({ email, name: ac.name, via: 'pw', exp: now() + SESSION_TTL }) });
    }

    if (m === 'POST' && path === '/password') {
      const s = await session(req);
      if (!s) fail(401, 'Prijava je istekla.');
      if (s.via !== 'pw') fail(400, 'Lozinka se mijenja samo za prijavu emailom.');
      const d = await readJson(req);
      await rlCheck(s.email);
      const ac = await getAcct(s.email);
      if (!ac || !(await checkPw(String(d.old || ''), ac.salt, ac.hash))) { await rlFail(s.email); fail(401, 'Stara lozinka nije tačna.'); }
      Object.assign(ac, await hashPw(checkNewPw(d.password)));
      await setAcct(ac);
      return json(200, { ok: true });
    }

    if (m === 'GET' && path === '/status') {
      const s = await getSettings();
      const live = (await cfxStatus(s.join)) || { online: null, players: 0, max: 0 };
      const bp = await getBp();
      return json(200, { ...live, season: bp.enabled ? bp.season : '', join: s.join, discord: s.discord, tiktok: s.tiktok, youtube: s.youtube, tagline: s.tagline, announcement: s.announcement }, cdn(15));
    }
    if (m === 'GET' && path === '/battlepass') return json(200, await bpPublic());
    if (m === 'GET' && path === '/jobs') return json(200, await jobsPublic());
    if (m === 'GET' && path === '/shop') return json(200, { shop: await publicShop() });
    if (m === 'GET' && path === '/staff') return json(200, { staff: await publicStaff() });
    if (m === 'GET' && path === '/news') return json(200, { news: (await newsList()).slice(0, 20) });
    if (m === 'GET' && path === '/videos') return json(200, { videos: (await videoList()).slice(0, 60) });

    if (m === 'POST' && path === '/login') {
      if (!CLIENT_ID) fail(500, 'Google prijava nije podešena (GOOGLE_CLIENT_ID).');
      const d = await readJson(req);
      let g;
      try { g = await verifyGoogle(String(d.credential || ''), CLIENT_ID); } catch { fail(401, 'Google prijava nije uspjela. Pokušaj ponovo.'); }
      if (!g || !g.email || !g.email_verified) fail(401, 'Google nalog nema potvrđen email.');
      if (!FOUNDERS.has(g.email.toLowerCase())) await community.touchMember(g.email, g.name);
      const token = await sign({ email: g.email.toLowerCase(), name: clip(g.name, 80), pic: httpsUrl(g.picture), via: 'google', exp: now() + SESSION_TTL });
      return json(200, { token });
    }

    if (m === 'GET' && path === '/profile') {
      const s = await session(req);
      if (!s) fail(401, 'Prijava je istekla.');
      const a = await buildActor(s);
      const orders = (await getOrders()).filter((o) => o.email === s.email).slice(0, 20)
        .map((o) => ({ id: o.id, product: o.product, price: o.price, status: o.status, note: o.note, char_name: o.char_name }));
      const av = await avatarUrl(s.email);
      return json(200, { ...(await extra.profile(s)), ...(await community.profile(s)), char: s.name || s.email, name: s.name, email: s.email, picture: av || s.pic || '', hasAvatar: !!av, via: s.via || 'google', orders, admin: actorInfo(a) });
    }

    // profilna slika: upload (slika je već smanjena u browseru na 256x256)
    if (m === 'POST' && path === '/avatar') {
      const s = await session(req);
      if (!s) fail(401, 'Prijava je istekla.');
      const d = await readJson(req);
      const k = keyOf(s.email);
      if (d.remove) {
        await store.delete('av/' + k); await store.delete('avm/' + k);
        return json(200, { ok: true, avatar: '' });
      }
      const mm = String(d.image || '').match(/^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/);
      if (!mm) fail(400, 'Slika mora biti JPG ili PNG.');
      const buf = Buffer.from(mm[2], 'base64');
      if (buf.length < 100 || buf.length > 400000) fail(400, 'Slika je prevelika ili oštećena.');
      if (!AV_TYPES[mm[1]].every((b, i) => buf[i] === b)) fail(400, 'Fajl nije ispravna slika.');
      await store.set('av/' + k, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
      const v = Date.now().toString(36);
      await set('avm/' + k, { v, type: 'image/' + mm[1] });
      return json(200, { ok: true, avatar: '/api/avatar/' + k + '?v=' + v });
    }
    if (m === 'GET' && /^\/avatar\/[a-f0-9]{40}$/.test(path)) {
      const k = path.slice(8);
      const meta = await get('avm/' + k, null);
      const data = meta && (await store.get('av/' + k, { type: 'arrayBuffer' }));
      if (!data) return new Response('', { status: 404 });
      return new Response(data, { status: 200, headers: { 'Content-Type': meta.type, 'Cache-Control': 'public, max-age=604800, immutable', 'X-Content-Type-Options': 'nosniff' } });
    }

    if (m === 'POST' && path === '/orders') {
      const s = await session(req);
      if (!s) fail(401, 'Prijava je istekla.');
      const d = await readJson(req);
      const charName = clip(d.charName, 100);
      if (!charName) fail(400, 'Upiši ime lika u igri.');
      const shop = await getShop();
      let item = null;
      for (const c of shop) { item = c.items.find((i) => i.id === int(d.itemId) && i.active); if (item) break; }
      if (!item) fail(400, 'Nepoznat proizvod.');
      const x = await update('orders', [], (o) => {
        if (o.filter((y) => y.email === s.email && y.status === 'pending').length >= MAX_PENDING) {
          fail(429, 'Već imaš previše otvorenih zahtjeva. Sačekaj da ih staff obradi.');
        }
        const n = { id: nextId(o), email: s.email, google_name: s.name, char_name: charName, discord: clip(d.discord, 60), product: item.name, price: item.price, status: 'pending', note: '', handled_by: '', t: now() };
        o.unshift(n); o.splice(2000);
        return n;
      });
      return json(201, { success: true, orderId: x.id, message: 'Zahtjev je evidentiran. Staff će provjeriti uplatu i javiti ti se.' });
    }

    if (m === 'POST' && path === '/admin') {
      const s = await session(req);
      if (!s) fail(401, 'Prijava je istekla.');
      const a = await buildActor(s);
      if (!a.panel) fail(403, 'Nemaš pristup admin panelu.');
      const d = await readJson(req);
      const fn = Object.prototype.hasOwnProperty.call(admin, d.action) ? admin[d.action] : null;
      if (!fn) fail(400, 'Nepoznata akcija.');
      return json(200, { ok: true, data: await fn(a, d.data && typeof d.data === 'object' ? d.data : {}) });
    }

    if (m === 'POST' && path === '/logout') return json(200, { success: true });

    return json(404, { error: 'not_found' });
  }

  return async function handler(req) {
    try { return await route(req); }
    catch (e) {
      if (e instanceof HttpError) return json(e.status, { ok: false, error: e.message });
      console.error(e);
      return json(500, { ok: false, error: 'Greška na serveru. Pokušaj ponovo.' });
    }
  };
}
