'use strict';
/*
 * Tiny JSON-file store. One file (data/db.json), writes are queued and
 * written atomically (tmp file + rename) so a crash never corrupts it.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const EMPTY = () => ({ version: 1, settings: { employerName: '', employerLang: 'te' }, workers: [], entries: [], receipts: [], days: [] });

class Store {
  constructor(file) {
    this.file = file;
    this.data = null;
    this.writing = Promise.resolve();
  }

  load() {
    try {
      this.data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      const base = EMPTY();
      for (const k of Object.keys(base)) if (this.data[k] === undefined) this.data[k] = base[k];
      return true;
    } catch (e) {
      this.data = EMPTY();
      return false; // fresh database
    }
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
    return this.writing;
  }

  reset() { this.data = EMPTY(); return this.save(); }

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
    if (input.active !== undefined) w.active = !!input.active;
    return w;
  }

  // ----- ledger -----
  balance(workerId, uptoCreatedAt) {
    let earned = 0, advances = 0, paid = 0, days = 0;
    for (const e of this.data.entries) {
      if (e.workerId !== workerId || e.voided) continue;
      if (uptoCreatedAt && e.createdAt > uptoCreatedAt) continue;
      if (e.type === 'work') { earned += e.amount; days += e.units; }
      else if (e.type === 'advance') advances += e.amount;
      else if (e.type === 'payment') paid += e.amount;
    }
    return { earned, advances, paid, days, balance: earned - advances - paid };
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
      const entries = [];
      const wage = it.wage != null && it.wage !== '' ? Math.max(0, Number(it.wage) || 0) : w.wage;
      if (it.work !== null && it.work !== undefined && it.work !== '') {
        const units = Math.max(0, Number(it.work) || 0);
        entries.push(this._entry(w.id, date, 'work', units, units * wage, day.id, now));
      }
      const adv = Math.max(0, Number(it.advance) || 0);
      if (adv) entries.push(this._entry(w.id, date, 'advance', 0, adv, day.id, now));
      const pay = Math.max(0, Number(it.payment) || 0);
      if (pay) entries.push(this._entry(w.id, date, 'payment', 0, pay, day.id, now));
      if (!entries.length) continue;
      const r = this._receipt(w, date, entries, now);
      receipts.push(r);
      day.receiptIds.push(r.id);
    }
    this.data.days.push(day);
    return { day, receipts };
  }

  _entry(workerId, date, type, units, amount, dayId, now) {
    const e = { id: Store.id('e'), workerId, date, type, units, amount: Math.round(amount), dayId, createdAt: now };
    this.data.entries.push(e);
    return e;
  }

  _receipt(worker, date, entries, now) {
    const bal = this.balance(worker.id);
    const r = {
      id: Store.token(),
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
      balanceAfter: r.balanceAfter,
      worker: w ? { name: nativeName(w), lang: w.lang } : { name: '?', lang: 'en' },
      entries: entries.map((e) => ({ type: e.type, units: e.units, amount: e.amount })),
    };
  }

  respond(token, status, comment) {
    const r = this.data.receipts.find((x) => x.id === token);
    if (!r) return null;
    r.status = status === 'correct' ? 'correct' : 'wrong';
    r.comment = String(comment || '').slice(0, 1000);
    r.respondedAt = new Date().toISOString();
    return r;
  }

  voidDay(dayId) {
    const day = this.data.days.find((d) => d.id === dayId);
    if (!day) return null;
    day.voided = true;
    for (const e of this.data.entries) if (e.dayId === dayId) e.voided = true;
    for (const r of this.data.receipts) if (day.receiptIds.includes(r.id)) r.status = 'void';
    return day;
  }

  summary() {
    return this.data.workers.map((w) => {
      const b = this.balance(w.id);
      const pending = this.data.receipts.filter((r) => r.workerId === w.id && r.status === 'pending').length;
      const disputed = this.data.receipts.filter((r) => r.workerId === w.id && r.status === 'wrong').length;
      return Object.assign({}, w, b, { pending, disputed });
    });
  }
}

// Show the worker's name in their own script when we know it (e.g. Lakshmi → లక్ష్మి)
const SCRIPT = { te: /[\u0C00-\u0C7F]/, hi: /[\u0900-\u097F]/, mr: /[\u0900-\u097F]/, ta: /[\u0B80-\u0BFF]/, kn: /[\u0C80-\u0CFF]/, bn: /[\u0980-\u09FF]/ };
function nativeName(w) {
  const re = SCRIPT[w.lang];
  if (!re || re.test(w.name)) return w.name;
  const alias = (w.aliases || []).find((a) => re.test(a));
  return alias || w.name;
}

function cleanList(v) {
  if (Array.isArray(v)) return v.map((s) => String(s).trim()).filter(Boolean);
  if (typeof v === 'string') return v.split(',').map((s) => s.trim()).filter(Boolean);
  return [];
}

module.exports = { Store };
