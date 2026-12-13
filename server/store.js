'use strict';
/*
 * Tiny JSON-file store. One file (data/db.json), writes are queued and
 * written atomically (tmp file + rename) so a crash never corrupts it.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const EMPTY = () => Object.assign({ version: 2, settings: { employerName: '', employerLang: 'te' }, workers: [], entries: [], receipts: [], days: [] }, defaultWorks());

/*
 * Crops (categories) and the work done under each, with a rate per day or per acre.
 * Rates from a real family farm in Nagaram village, Hanumakonda district, Telangana (INR).
 */
function defaultWorks() {
  const categories = [
    { id: 'c_general', names: { te: 'సాధారణం', hi: 'सामान्य', en: 'General' } },
    { id: 'c_maize', names: { te: 'మొక్కజొన్న', hi: 'मक्का', en: 'Maize' } },
    { id: 'c_paddy', names: { te: 'వరి', hi: 'धान', en: 'Paddy' } },
    { id: 'c_cotton', names: { te: 'పత్తి', hi: 'कपास', en: 'Cotton' } },
  ];
  const works = [
    { id: 'k_guntuka', catId: 'c_general', names: { te: 'గుంటుక కొట్టుడు', hi: 'गुंटुका चलाना (हैरो)', en: 'Harrowing (guntuka)' }, aliases: ['గుంటక', 'guntuka', 'guntaka', 'harrow'], rate: 1000, unit: 'acre' },
    { id: 'k_mandhu', catId: 'c_general', names: { te: 'మందు కొట్టుడు', hi: 'दवा छिड़काव', en: 'Spraying (mandhu)' }, aliases: ['మందు', 'mandhu', 'spray', 'दवा'], rate: 600, unit: 'acre' },
    { id: 'k_nagali', catId: 'c_maize', names: { te: 'నాగలి దున్నుడు', hi: 'हल चलाना', en: 'Ploughing (nagali)' }, aliases: ['నాగలి', 'nagali', 'plough', 'plow', 'हल'], rate: 2000, unit: 'acre' },
    { id: 'k_gorru', catId: 'c_paddy', names: { te: 'గొర్రు కొట్టుడు', hi: 'गोर्रू (बुआई मशीन) चलाना', en: 'Seed drilling (gorru)' }, aliases: ['గొర్రు', 'gorru'], rate: 2000, unit: 'acre' },
    { id: 'k_naatu', catId: 'c_paddy', names: { te: 'నాటు వేసుడు', hi: 'धान रोपाई', en: 'Transplanting (naatu)' }, aliases: ['నాటు', 'naatu', 'natu', 'రోపాయి', 'रोपाई', 'transplant'], rate: 500, unit: 'day' },
    { id: 'k_cotton_day', catId: 'c_cotton', names: { te: 'రోజు కూలి', hi: 'दिहाड़ी', en: 'Daily wage' }, aliases: ['పత్తి ఏరుడు', 'దిహాడీ'], rate: 500, unit: 'day' },
    { id: 'k_kalupu', catId: 'c_cotton', names: { te: 'కలుపు తీయుడు (గడ్డి కలుపు)', hi: 'निराई (घास निकालना)', en: 'Weeding (kalupu)' }, aliases: ['కలుపు', 'గడ్డి కలుపు', 'కలుపు తీయుడు', 'kalupu', 'weeding', 'निराई'], rate: 300, unit: 'day' },
  ];
  return { categories, works };
}

/*
 * Work types for a building site. Starting day rates from published 2026 rate lists
 * (a mason + helper team ≈ ₹1,450–2,150 a day); every contractor changes them in one tap.
 */
function constructionWorks() {
  const categories = [
    { id: 'c_site', names: { te: 'నిర్మాణం', hi: 'निर्माण', en: 'Construction' } },
  ];
  const works = [
    { id: 'k_mason', catId: 'c_site', names: { te: 'తాపీ మేస్త్రీ', hi: 'राजमिस्त्री', en: 'Mason' }, aliases: ['మేస్త్రీ', 'తాపీ', 'mason', 'mistri', 'mestri', 'मिस्त्री', 'राजमिस्त्री'], rate: 1000, unit: 'day' },
    { id: 'k_helper', catId: 'c_site', names: { te: 'కూలీ (హెల్పర్)', hi: 'मज़दूर (हेल्पर)', en: 'Helper' }, aliases: ['హెల్పర్', 'helper', 'labour', 'labor', 'हेल्पर', 'मज़दूर', 'मजदूर'], rate: 700, unit: 'day' },
    { id: 'k_centring', catId: 'c_site', names: { te: 'సెంట్రింగ్', hi: 'सेंटरिंग', en: 'Centring' }, aliases: ['centring', 'centering', 'shuttering', 'సెంట్రింగ్', 'सेंटरिंग'], rate: 950, unit: 'day' },
    { id: 'k_painter', catId: 'c_site', names: { te: 'పెయింటర్', hi: 'पेंटर', en: 'Painter' }, aliases: ['painter', 'painting', 'పెయింటింగ్', 'पेंटिंग'], rate: 850, unit: 'day' },
    { id: 'k_electrician', catId: 'c_site', names: { te: 'ఎలక్ట్రీషియన్', hi: 'इलेक्ट्रीशियन', en: 'Electrician' }, aliases: ['electrician', 'electrical', 'wiring', 'ఎలక్ట్రీషియన్', 'बिजली'], rate: 1000, unit: 'day' },
  ];
  return { categories, works };
}

class Store {
  constructor(file, opts) {
    this.file = file;
    this.data = null;
    this.writing = Promise.resolve();
    opts = opts || {};
    this.ledgerId = opts.ledgerId || 'main';
    this.tokenPrefix = opts.tokenPrefix || '';   // demo ledgers: receipt links carry the ledger id
    this.remote = opts.remote || null;           // async (ledgerId, jsonText) => void (Neon)
    this.remoteTimer = null;
  }

  load() {
    try {
      return this.loadText(fs.readFileSync(this.file, 'utf8'));
    } catch (e) {
      this.data = EMPTY();
      return false; // fresh database
    }
  }

  loadText(text) {
    try {
      this.data = JSON.parse(text);
      const base = EMPTY();
      for (const k of Object.keys(base)) if (this.data[k] === undefined) this.data[k] = base[k];
      this.data.version = base.version;
      return true;
    } catch (e) {
      this.data = EMPTY();
      return false;
    }
  }

  // Permanent copy (Neon): the latest state is sent shortly after each save, never blocking the app
  pushRemote() {
    if (!this.remote) return;
    clearTimeout(this.remoteTimer);
    this.remoteTimer = setTimeout(() => {
      const doc = JSON.stringify(this.data);
      this.remote(this.ledgerId, doc).catch((e) => {
        console.error('permanent save failed, retrying in 5 s:', e.message);
        this.remoteTimer = setTimeout(() => this.pushRemote(), 5000);
      });
    }, 300);
  }

  save() {
    const snapshot = JSON.stringify(this.data, null, 2);
    this.writing = this.writing.then(() => new Promise((resolve) => {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = this.file + '.tmp';
      fs.writeFile(tmp, snapshot, (err) => {
        if (err) { console.error('save failed', err); return resolve(); }
        fs.rename(tmp, this.file, (err2) => { if (err2) console.error('rename failed', err2); resolve(); });
      });
    }));
    this.pushRemote();
    return this.writing;
  }

  // kind: 'farm' (default) or 'construction'. The owner's language and name are kept.
  reset(kind) {
    const keep = this.data && this.data.settings;
    this.data = EMPTY();
    if (kind === 'construction') Object.assign(this.data, constructionWorks());
    if (keep && kind) this.data.settings = Object.assign(this.data.settings, keep);
    return this.save();
  }

  // ----- crops & work types -----
  work(id) { return this.data.works.find((k) => k.id === id); }

  addCategory(input) {
    const names = cleanNames(input.names || { te: input.name, en: input.name });
    if (!Object.keys(names).length) throw Object.assign(new Error('name is required'), { status: 400 });
    const c = { id: Store.id('c'), names };
    this.data.categories.push(c);
    return c;
  }

  addWork(input) {
    let catId = input.catId;
    if (!catId && (input.catName || input.catNames)) catId = this.addCategory({ names: input.catNames || { te: input.catName, en: input.catName } }).id;
    if (!this.data.categories.some((c) => c.id === catId)) catId = 'c_general';
    const names = cleanNames(input.names || { te: input.name, en: input.name });
    if (!Object.keys(names).length) throw Object.assign(new Error('name is required'), { status: 400 });
    const k = { id: Store.id('k'), catId, names, aliases: cleanList(input.aliases), rate: Math.max(0, Number(input.rate) || 0), unit: input.unit === 'acre' ? 'acre' : 'day' };
    this.data.works.push(k);
    return k;
  }

  updateWork(id, input) {
    const k = this.work(id);
    if (!k) return null;
    if (input.names) k.names = Object.assign({}, k.names, cleanNames(input.names));
    if (input.aliases !== undefined) k.aliases = cleanList(input.aliases);
    if (input.rate !== undefined) k.rate = Math.max(0, Number(input.rate) || 0);
    if (input.unit !== undefined) k.unit = input.unit === 'acre' ? 'acre' : 'day';
    if (input.catId && this.data.categories.some((c) => c.id === input.catId)) k.catId = input.catId;
    if (input.archived !== undefined) k.archived = !!input.archived;
    return k;
  }

  static id(prefix) { return prefix + '_' + crypto.randomBytes(5).toString('hex'); }
  static token() { return crypto.randomBytes(6).toString('base64url'); }

  // ----- workers -----
  worker(id) { return this.data.workers.find((w) => w.id === id); }

  addWorker(input) {
    const w = {
      id: Store.id('w'),
      name: String(input.name || '').trim(),
      aliases: cleanList(input.aliases),
      lang: input.lang || 'hi',
      wage: Math.max(0, Number(input.wage) || 0),
      workId: input.workId || null,
      phone: String(input.phone || '').trim(),
      createdAt: new Date().toISOString(),
      active: true,
    };
    this.data.workers.push(w);
    return w;
  }

  updateWorker(id, input) {
    const w = this.worker(id);
    if (!w) return null;
    if (input.name !== undefined) w.name = String(input.name).trim();
    if (input.aliases !== undefined) w.aliases = cleanList(input.aliases);
    if (input.lang !== undefined) w.lang = input.lang;
    if (input.wage !== undefined) w.wage = Math.max(0, Number(input.wage) || 0);
    if (input.phone !== undefined) w.phone = String(input.phone).trim();
    if (input.workId !== undefined) w.workId = input.workId || null;
    if (input.active !== undefined) w.active = !!input.active;
    return w;
  }

  // ----- ledger -----
  balance(workerId, uptoCreatedAt) {
    let earned = 0, advances = 0, paid = 0, days = 0, bonus = 0, lastPaid = null;
    for (const e of this.data.entries) {
      if (e.workerId !== workerId || e.voided) continue;
      if (uptoCreatedAt && e.createdAt > uptoCreatedAt) continue;
      if (e.type === 'work') { earned += e.amount; days += e.acres ? (e.units || 1) : e.units; }
      else if (e.type === 'advance') advances += e.amount;
      else if (e.type === 'payment') paid += e.amount;
      else if (e.type === 'bonus') bonus += e.amount;   // a gift on top of wages: doesn't reduce what is owed
      if ((e.type === 'payment' || e.type === 'advance') && (!lastPaid || e.date > lastPaid)) lastPaid = e.date;
    }
    return { earned, advances, paid, days, bonus, lastPaid, balance: earned - advances - paid };
  }

  /**
   * Record one spoken day. items: [{workerId, work, advance, payment, wage?}]
   * Creates ledger entries plus one receipt per worker.
   */
  recordDay({ date, transcript, lang, items, source }) {
    const now = new Date().toISOString();
    const day = { id: Store.id('d'), date, transcript: transcript || '', lang: lang || '', source: source || 'voice', createdAt: now, receiptIds: [] };
    const receipts = [];
    for (const it of items || []) {
      const w = this.worker(it.workerId);
      if (!w) continue;
      const entries = this._itemEntries(w, it, date, day.id, now);
      if (!entries.length) continue;
      const r = this._receipt(w, date, entries, now);
      receipts.push(r);
      day.receiptIds.push(r.id);
    }
    this.data.days.push(day);
    return { day, receipts };
  }

  // ledger entries for one worker's line of a day
  _itemEntries(w, it, date, dayId, now) {
      const entries = [];
      const day = { id: dayId };
      const k = it.workId ? this.work(it.workId) : null;
      const wage = it.wage != null && it.wage !== '' ? Math.max(0, Number(it.wage) || 0) : (k ? k.rate : w.wage);
      const acres = k && k.unit === 'acre' ? Math.max(0, Number(it.acres) || 0) : 0;
      if (acres) {
        // per-acre work: paid by area, counts as one day on site
        entries.push(this._entry(w.id, date, 'work', 1, acres * wage, day.id, now, { workId: k.id, acres, rate: wage }));
      } else if (it.work !== null && it.work !== undefined && it.work !== '') {
        const units = Math.max(0, Number(it.work) || 0);
        entries.push(this._entry(w.id, date, 'work', units, units * wage, day.id, now, k ? { workId: k.id, rate: wage } : { rate: wage }));
      }
      const adv = Math.max(0, Number(it.advance) || 0);
      if (adv) entries.push(this._entry(w.id, date, 'advance', 0, adv, day.id, now));
      const pay = Math.max(0, Number(it.payment) || 0);
      if (pay) entries.push(this._entry(w.id, date, 'payment', 0, pay, day.id, now));
      const bonus = Math.max(0, Number(it.bonus) || 0);
      if (bonus) entries.push(this._entry(w.id, date, 'bonus', 0, bonus, day.id, now));
      return entries;
  }

  /**
   * Owner fixes a line the worker said was wrong: the old entries are cancelled, new ones are
   * written into the same day, and the worker gets a new receipt. The old receipt shows "fixed".
   */
  fixReceipt(token, item) {
    const r = this.data.receipts.find((x) => x.id === token);
    if (!r || r.status === 'void') return null;
    const w = this.worker(r.workerId);
    const day = this.data.days.find((d) => d.receiptIds.includes(r.id));
    if (!w || !day) return null;
    const now = new Date().toISOString();
    for (const e of this.data.entries) if (r.entryIds.includes(e.id)) e.voided = true;
    const entries = this._itemEntries(w, item || {}, r.date, day.id, now);
    if (!entries.length) return { error: 'nothing' };
    const nr = this._receipt(w, r.date, entries, now);
    nr.fixOf = r.id;
    r.fixedBy = nr.id;
    r.fixedAt = now;
    day.receiptIds.push(nr.id);
    return { receipt: nr, old: r };
  }

  // what a receipt said, in numbers (for "3 కాదు, 2.5 అంటున్నారు")
  receiptFacts(r) {
    const f = { units: 0, acres: 0, earned: 0, advance: 0, payment: 0, bonus: 0, workId: null, rate: 0 };
    for (const e of this.data.entries) {
      if (!r.entryIds.includes(e.id)) continue;
      if (e.type === 'work') { f.units += e.acres ? 0 : e.units; f.acres += e.acres || 0; f.earned += e.amount; f.workId = f.workId || e.workId || null; f.rate = e.rate || f.rate; }
      else if (e.type === 'advance') f.advance += e.amount;
      else if (e.type === 'payment') f.payment += e.amount;
      else if (e.type === 'bonus') f.bonus += e.amount;
    }
    return f;
  }

  _entry(workerId, date, type, units, amount, dayId, now, extra) {
    const e = Object.assign({ id: Store.id('e'), workerId, date, type, units, amount: Math.round(amount), dayId, createdAt: now }, extra || {});
    this.data.entries.push(e);
    return e;
  }

  _receipt(worker, date, entries, now) {
    const bal = this.balance(worker.id);
    const r = {
      id: this.tokenPrefix + Store.token(),
      workerId: worker.id,
      date,
      entryIds: entries.map((e) => e.id),
      balanceAfter: bal.balance,
      status: 'pending',
      comment: '',
      createdAt: now,
      respondedAt: null,
    };
    this.data.receipts.push(r);
    return r;
  }

  receiptView(token) {
    const r = this.data.receipts.find((x) => x.id === token);
    if (!r) return null;
    const w = this.worker(r.workerId);
    const entries = this.data.entries.filter((e) => r.entryIds.includes(e.id));
    return {
      id: r.id, date: r.date, status: r.status, comment: r.comment, respondedAt: r.respondedAt,
      reason: r.reason || '', correct: r.correct == null ? null : r.correct, fixedBy: r.fixedBy || null, fixOf: r.fixOf || null,
      balanceAfter: r.balanceAfter,
      worker: w ? { name: nativeName(w), lang: w.lang } : { name: '?', lang: 'en' },
      entries: entries.map((e) => {
        const k = e.workId ? this.work(e.workId) : null;
        return { type: e.type, units: e.units, amount: e.amount, acres: e.acres || 0, workNames: k ? k.names : null, workId: e.workId || null, rate: e.rate || 0 };
      }),
    };
  }

  respond(token, status, comment, extra) {
    const r = this.data.receipts.find((x) => x.id === token);
    if (!r) return null;
    r.status = status === 'correct' ? 'correct' : 'wrong';
    r.comment = String(comment || '').slice(0, 1000);
    const x = extra || {};
    r.reason = r.status === 'wrong' ? (REASONS.includes(x.reason) ? x.reason : (r.comment ? 'other' : '')) : '';
    const c = Number(String(x.correct == null ? '' : x.correct).replace(/[^\d.]/g, ''));
    r.correct = r.status === 'wrong' && isFinite(c) && c > 0 && c < 1e8 ? c : null;
    r.respondedAt = new Date().toISOString();
    return r;
  }

  voidDay(dayId) {
    const day = this.data.days.find((d) => d.id === dayId);
    if (!day) return null;
    if (day.voided) return day;
    // remember exactly what this cancel changed, so Undo puts back only that
    const snap = { entries: [], receipts: {} };
    for (const e of this.data.entries) if (e.dayId === dayId && !e.voided) { e.voided = true; snap.entries.push(e.id); }
    for (const r of this.data.receipts) if (day.receiptIds.includes(r.id) && r.status !== 'void') { snap.receipts[r.id] = r.status; r.status = 'void'; }
    day.voided = true;
    day.voidSnap = snap;
    return day;
  }

  /** Undo a cancelled day (the Undo button right after "Cancel day"). */
  unvoidDay(dayId) {
    const day = this.data.days.find((d) => d.id === dayId);
    if (!day) return null;
    if (!day.voided || !day.voidSnap) return day;
    const snap = day.voidSnap;
    for (const e of this.data.entries) if (snap.entries.includes(e.id)) e.voided = false;
    for (const r of this.data.receipts) if (r.id in snap.receipts) r.status = snap.receipts[r.id];
    day.voided = false;
    delete day.voidSnap;
    return day;
  }

  summary() {
    return this.data.workers.map((w) => {
      const b = this.balance(w.id);
      const pending = this.data.receipts.filter((r) => r.workerId === w.id && r.status === 'pending').length;
      const disputed = this.data.receipts.filter((r) => r.workerId === w.id && r.status === 'wrong' && !r.fixedBy).length;
      return Object.assign({}, w, b, { pending, disputed });
    });
  }
}

// what a worker can say is wrong on a receipt
const REASONS = ['days', 'acres', 'amount', 'work', 'money', 'other'];

// Show the worker's name in their own script when we know it (e.g. Lakshmi → లక్ష్మి)
const SCRIPT = { te: /[\u0C00-\u0C7F]/, hi: /[\u0900-\u097F]/, mr: /[\u0900-\u097F]/, ta: /[\u0B80-\u0BFF]/, kn: /[\u0C80-\u0CFF]/, bn: /[\u0980-\u09FF]/ };
function nativeName(w) {
  const re = SCRIPT[w.lang];
  if (!re || re.test(w.name)) return w.name;
  const alias = (w.aliases || []).find((a) => re.test(a));
  return alias || w.name;
}

function cleanNames(n) {
  const out = {};
  for (const [l, v] of Object.entries(n || {})) { const t = String(v || '').trim(); if (t) out[l] = t.slice(0, 80); }
  return out;
}

function cleanList(v) {
  if (Array.isArray(v)) return v.map((s) => String(s).trim()).filter(Boolean);
  if (typeof v === 'string') return v.split(',').map((s) => s.trim()).filter(Boolean);
  return [];
}

module.exports = { Store, defaultWorks, constructionWorks };
