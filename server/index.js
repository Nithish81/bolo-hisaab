'use strict';
/*
 * Bolo Hisaab server — plain Node.js, no dependencies.
 * Serves the web app from /public and a small JSON API under /api.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { Store } = require('./store');
const { seed } = require('./seed');
const ai = require('./ai');

const PORT = Number(process.env.PORT) || 3000;
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, '..', 'data', 'db.json');
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const DEMO_SEED = (process.env.DEMO_SEED || 'true') !== 'false';

// ---------- ledgers ----------
// 'main' = the owner's own ledger. A phone that opens the app with ?try gets its own demo
// ledger (id d + 10 hex), so visitors never mix their data with each other or with the owner.
// Requests say which ledger with the x-ledger header; worker receipt links carry it in the token.
const db = require('./db');
const { AsyncLocalStorage } = require('async_hooks');
const DATA_DIR = path.dirname(DATA_FILE);
const DEMO_ID = /^d[0-9a-f]{10}$/;
const MAX_DEMOS = 300;
const ledgers = new Map();
const remote = db.enabled() ? (id, doc) => db.saveLedger(id, doc) : null;

// The main ledger sends nothing to Neon until start() has read Neon's copy: a fresh server
// (Render starts with an empty disk) must never overwrite the saved ledger with demo data.
const mainStore = new Store(DATA_FILE, { ledgerId: 'main', remote: null });
const hadFile = mainStore.load();
if (!hadFile && DEMO_SEED && !db.enabled()) { seed(mainStore); mainStore.save(); console.log('Fresh start: loaded demo workers'); }
ledgers.set('main', mainStore);

const loading = new Map();
async function getLedger(id) {
  if (!id || id === 'main' || !DEMO_ID.test(id)) return mainStore;
  if (ledgers.has(id)) return ledgers.get(id);
  if (loading.has(id)) return loading.get(id);
  const p = (async () => {
    const st = new Store(path.join(DATA_DIR, 'demo-' + id + '.json'), { ledgerId: id, tokenPrefix: id + '.', remote });
    let ok = false;
    if (db.enabled()) { try { const doc = await db.loadLedger(id); if (doc) ok = st.loadText(doc); } catch (e) { console.error('Neon load failed:', e.message); } }
    if (!ok) ok = st.load();
    if (!ok) { seed(st); await st.save(); }
    if (ledgers.size > MAX_DEMOS) { const oldest = Array.from(ledgers.keys()).find((k) => k !== 'main'); ledgers.delete(oldest); }
    ledgers.set(id, st);
    return st;
  })();
  loading.set(id, p);
  try { return await p; } finally { loading.delete(id); }
}
function ledgerIdFor(req, url) {
  const m = url.pathname.match(/^\/api\/receipts\/([^/]+)/);
  if (m) { const pre = decodeURIComponent(m[1]).split('.')[0]; return DEMO_ID.test(pre) ? pre : 'main'; }
  return String(req.headers['x-ledger'] || 'main');
}
const als = new AsyncLocalStorage();
// `store` always means the ledger of the request being handled
const store = new Proxy({}, {
  get(_, k) { const s = als.getStore() || mainStore; const v = s[k]; return typeof v === 'function' ? v.bind(s) : v; },
  set(_, k, v) { (als.getStore() || mainStore)[k] = v; return true; },
});

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};

// ---------- tiny router ----------
const routes = [];
function route(method, pattern, handler) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, handler });
}

function send(res, status, body, headers) {
  const isBuf = Buffer.isBuffer(body);
  const data = isBuf ? body : JSON.stringify(body);
  res.writeHead(status, Object.assign({ 'content-type': isBuf ? 'application/octet-stream' : 'application/json; charset=utf-8', 'cache-control': 'no-store' }, headers || {}));
  res.end(data);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > 1e6) { reject(new Error('body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(Object.assign(new Error('invalid JSON'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

const LANG_CODES = new Set(['te', 'hi', 'ta', 'kn', 'mr', 'bn', 'en']);
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });

// ---------- API ----------
route('GET', '/api/health', () => ({ ok: true, storage: db.enabled() ? 'neon' : 'file', ledger: store.ledgerId }));

route('GET', '/api/state', () => ({
  settings: store.data.settings,
  workers: store.summary(),
  categories: store.data.categories,
  works: store.data.works.filter((k) => !k.archived),
  days: store.data.days.slice(-60).reverse(),
  // a disputed receipt carries what it said, so the owner sees "3 కాదు, 2.5" without another call
  receipts: store.data.receipts.slice(-300).map((r) => (r.status === 'wrong' ? Object.assign({}, r, { facts: store.receiptFacts(r) }) : r)),
  ai: ai.status(),
}));

route('PUT', '/api/settings', async (req) => {
  const b = await readBody(req);
  if (b.employerName !== undefined) store.data.settings.employerName = String(b.employerName).slice(0, 80);
  if (b.employerLang !== undefined) store.data.settings.employerLang = String(b.employerLang).slice(0, 12);
  await store.save();
  return store.data.settings;
});

route('POST', '/api/workers', async (req) => {
  const b = await readBody(req);
  if (!String(b.name || '').trim()) throw bad('name is required');
  if (b.lang && !LANG_CODES.has(b.lang)) throw bad('unknown language');
  const w = store.addWorker(b);
  await store.save();
  return w;
});

route('POST', '/api/categories', async (req) => {
  const c = store.addCategory(await readBody(req));
  await store.save();
  return c;
});

route('POST', '/api/works', async (req) => {
  const k = store.addWork(await readBody(req));
  await store.save();
  return k;
});

route('PUT', '/api/works/:id', async (req, p) => {
  const k = store.updateWork(p.id, await readBody(req));
  if (!k) throw Object.assign(new Error('work not found'), { status: 404 });
  await store.save();
  return k;
});

route('PUT', '/api/workers/:id', async (req, p) => {
  const b = await readBody(req);
  if (b.lang && !LANG_CODES.has(b.lang)) throw bad('unknown language');
  const w = store.updateWorker(p.id, b);
  if (!w) throw Object.assign(new Error('worker not found'), { status: 404 });
  await store.save();
  return w;
});

route('GET', '/api/workers/:id', (req, p) => {
  const w = store.worker(p.id);
  if (!w) throw Object.assign(new Error('worker not found'), { status: 404 });
  return {
    worker: w,
    balance: store.balance(w.id),
    entries: store.data.entries.filter((e) => e.workerId === w.id).sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt)),
    receipts: store.data.receipts.filter((r) => r.workerId === w.id).reverse(),
  };
});

route('POST', '/api/days', async (req) => {
  const b = await readBody(req);
  if (!isDate(b.date)) throw bad('date must be YYYY-MM-DD');
  if (!Array.isArray(b.items) || !b.items.length) throw bad('nothing to save');
  for (const it of b.items) if (it.workId && !store.work(it.workId)) throw bad('unknown work type');
  const result = store.recordDay({ date: b.date, transcript: b.transcript, lang: b.lang, items: b.items, source: b.source });
  await store.save();
  return result;
});

route('POST', '/api/days/:id/void', async (req, p) => {
  const d = store.voidDay(p.id);
  if (!d) throw Object.assign(new Error('day not found'), { status: 404 });
  await store.save();
  return d;
});

route('POST', '/api/days/:id/unvoid', async (req, p) => {
  const d = store.unvoidDay(p.id);
  if (!d) throw Object.assign(new Error('day not found'), { status: 404 });
  await store.save();
  return d;
});

route('POST', '/api/settle', async (req) => {
  const b = await readBody(req);
  const w = store.worker(b.workerId);
  if (!w) throw bad('unknown worker');
  const amount = Math.round(Number(b.amount) || 0);
  if (amount <= 0) throw bad('amount must be more than 0');
  const date = isDate(b.date) ? b.date : new Date().toISOString().slice(0, 10);
  const result = store.recordDay({ date, transcript: b.note || 'Settlement', items: [{ workerId: w.id, work: null, payment: amount }], source: 'settle' });
  await store.save();
  return result;
});

// Payday: pay one or many workers at once (wages and/or a bonus). One batch = one undo.
route('POST', '/api/pay', async (req) => {
  const b = await readBody(req);
  if (!Array.isArray(b.items) || !b.items.length) throw bad('nothing to pay');
  // one receipt per worker: wages and bonus said for the same person are merged
  const byWorker = new Map();
  for (const it of b.items) {
    if (!store.worker(it.workerId)) throw bad('unknown worker');
    const amount = Math.round(Number(it.amount) || 0);
    if (amount <= 0) throw bad('amount must be more than 0');
    if (!byWorker.has(it.workerId)) byWorker.set(it.workerId, { workerId: it.workerId, work: null, payment: 0, bonus: 0 });
    byWorker.get(it.workerId)[it.bonus ? 'bonus' : 'payment'] += amount;
  }
  const items = Array.from(byWorker.values());
  const date = isDate(b.date) ? b.date : new Date().toISOString().slice(0, 10);
  const result = store.recordDay({ date, transcript: String(b.transcript || 'Payday').slice(0, 2000), lang: b.lang, items, source: 'payday' });
  await store.save();
  return result;
});

// Public: what the worker opens on their phone
route('GET', '/api/receipts/:token', (req, p) => {
  const v = store.receiptView(p.token);
  if (!v) throw Object.assign(new Error('receipt not found'), { status: 404 });
  return v;
});

// Owner fixes a line the worker said was wrong → new receipt for the worker
route('POST', '/api/receipts/:token/fix', async (req, p) => {
  const b = await readBody(req);
  const out = store.fixReceipt(p.token, {
    workerId: null, work: b.work === '' || b.work == null ? null : Number(b.work), workId: b.workId || null,
    acres: b.acres, wage: b.wage, advance: b.advance, payment: b.payment, bonus: b.bonus,
  });
  if (!out) throw bad('receipt not found');
  if (out.error) throw bad('nothing to save');
  await store.save();
  return out;
});

route('POST', '/api/receipts/:token/respond', async (req, p) => {
  const b = await readBody(req);
  if (!['correct', 'wrong'].includes(b.status)) throw bad('status must be correct or wrong');
  const r = store.respond(p.token, b.status, b.comment, { reason: b.reason, correct: b.correct });
  if (!r) throw Object.assign(new Error('receipt not found'), { status: 404 });
  await store.save();
  return { ok: true, status: r.status };
});

route('GET', '/api/ai/status', () => ai.status());

route('POST', '/api/ai/parse', async (req) => {
  const b = await readBody(req);
  return ai.llmParse(String(b.transcript || ''), store.data.workers.filter((w) => w.active !== false));
});

route('POST', '/api/ai/translate', async (req) => {
  const b = await readBody(req);
  const from = String(b.from || ''), to = String(b.to || '');
  if (!b.text || !from || !to) throw bad('text, from and to are required');
  return ai.translate(String(b.text), from, to);
});

route('POST', '/api/ai/tts', async (req, p, res) => {
  const b = await readBody(req);
  const audio = await ai.tts(String(b.text || ''), String(b.lang || 'en'));
  send(res, 200, audio, { 'content-type': 'audio/wav' });
  return undefined; // already sent
});

route('POST', '/api/demo/reset', async (req) => {
  const b = await readBody(req);
  await store.reset(b.kind === 'construction' || b.kind === 'farm' ? b.kind : undefined);
  if (b.seed !== false) { seed(store); await store.save(); }
  return { ok: true };
});

// ---------- static files ----------
function serveStatic(req, res) {
  let urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (urlPath === '/' || !path.extname(urlPath)) urlPath = '/index.html'; // SPA fallback
  const file = path.normalize(path.join(PUBLIC_DIR, urlPath));
  if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('Not found'); }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (!url.pathname.startsWith('/api/')) return serveStatic(req, res);
  for (const r of routes) {
    if (r.method !== req.method) continue;
    const m = url.pathname.match(r.re);
    if (!m) continue;
    const params = {};
    r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
    try {
      const st = await getLedger(ledgerIdFor(req, url));
      const out = await als.run(st, () => r.handler(req, params, res));
      if (out !== undefined) send(res, 200, out);
    } catch (e) {
      if (e.code === 'KEY_NOT_SET') return send(res, 501, { error: e.message, code: 'KEY_NOT_SET' });
      const status = e.status || 500;
      if (status === 500) console.error(e);
      send(res, status, { error: e.message || 'server error' });
    }
    return;
  }
  send(res, 404, { error: 'not found' });
});

async function start() {
  if (db.enabled()) {
    try {
      await db.init();
      const doc = await db.loadLedger('main');
      if (doc) { mainStore.loadText(doc); await mainStore.save(); console.log('  storage: Neon (loaded main ledger)'); }
      else {
        if (!hadFile && DEMO_SEED) { seed(mainStore); console.log('Fresh start: loaded demo workers'); }
        await mainStore.save();
        await db.saveLedger('main', JSON.stringify(mainStore.data)); console.log('  storage: Neon (first copy of main ledger saved)');
      }
      mainStore.remote = remote;   // from now on every save also goes to Neon
    } catch (e) {
      // Neon could not be read: work from the local file only, and never push this copy over Neon's
      if (!hadFile && DEMO_SEED) { seed(mainStore); await mainStore.save(); }
      console.error('  storage: Neon unreachable, using the local file only —', e.message);
    }
  }
  server.listen(PORT, '0.0.0.0', onListen);
}
function onListen() {
  const st = ai.status();
  console.log(`Bolo Hisaab running on http://localhost:${PORT}`);
  console.log(`  parser: ${st.llm.message}`);
  console.log(`  voice:  ${st.tts.message}`);
  console.log(`  storage: ${db.enabled() ? 'Neon + local file' : 'local file'}`);
}
start();

module.exports = server;
