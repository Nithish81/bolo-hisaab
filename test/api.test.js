'use strict';
const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const fs = require('fs');

// Fresh data file + random port, and no keys
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hisaab-'));
process.env.DATA_FILE = path.join(dir, 'db.json');
process.env.PORT = String(30000 + Math.floor(Math.random() * 20000));
delete process.env.LLM_API_KEY;
delete process.env.SARVAM_API_KEY;
const server = require('../server/index.js');
const base = () => 'http://127.0.0.1:' + process.env.PORT;
const call = async (method, url, body) => {
  const res = await fetch(base() + url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
};

test.after(() => server.close());

test('starts with demo data and no keys', async () => {
  const s = await call('GET', '/api/state');
  assert.strictEqual(s.status, 200);
  assert.ok(s.body.workers.length >= 5);
  assert.strictEqual(s.body.ai.llm.enabled, false);
});

test('main page is the app, not a default page', async () => {
  const res = await fetch(base() + '/');
  const html = await res.text();
  assert.ok(html.includes('Bolo Hisaab'));
});

test('AI endpoints say key not set', async () => {
  const r = await call('POST', '/api/ai/parse', { transcript: 'x' });
  assert.strictEqual(r.status, 501);
  assert.strictEqual(r.body.code, 'KEY_NOT_SET');
});

test('record a day → receipts → worker answers → balance', async () => {
  const w = await call('POST', '/api/workers', { name: 'Gopal', lang: 'te', wage: 600 });
  assert.strictEqual(w.status, 200);
  const day = await call('POST', '/api/days', { date: '2026-11-28', transcript: 'Gopal full day, 200 advance', items: [{ workerId: w.body.id, work: 1, advance: 200 }] });
  assert.strictEqual(day.status, 200);
  const token = day.body.receipts[0].id;
  const view = await call('GET', '/api/receipts/' + token);
  assert.strictEqual(view.body.balanceAfter, 400);
  assert.strictEqual(view.body.worker.lang, 'te');
  const ans = await call('POST', '/api/receipts/' + token + '/respond', { status: 'wrong', comment: 'advance was 100' });
  assert.strictEqual(ans.body.status, 'wrong');
  const detail = await call('GET', '/api/workers/' + w.body.id);
  assert.strictEqual(detail.body.balance.balance, 400);
  const settle = await call('POST', '/api/settle', { workerId: w.body.id, amount: 400 });
  assert.strictEqual(settle.body.receipts[0].balanceAfter, 0);
});

test('per-acre work is paid by area; receipts name the work in the worker\'s language', async () => {
  const w = await call('POST', '/api/workers', { name: 'Venkat', lang: 'hi', wage: 1000, workId: 'k_guntuka' });
  const day = await call('POST', '/api/days', { date: '2026-11-28', items: [{ workerId: w.body.id, workId: 'k_guntuka', acres: 2.5, work: 1 }] });
  const v = await call('GET', '/api/receipts/' + day.body.receipts[0].id);
  assert.strictEqual(v.body.entries[0].amount, 2500);
  assert.strictEqual(v.body.entries[0].workNames.hi, 'गुंटुका चलाना (हैरो)');
  const k = await call('POST', '/api/works', { names: { te: 'మిరప కోత' }, rate: 3000, unit: 'acre', catNames: { te: 'మిరప' } });
  assert.strictEqual(k.status, 200);
  const st = await call('GET', '/api/state');
  assert.ok(st.body.categories.some((c) => c.names.te === 'మిరప'));
  const bad = await call('POST', '/api/days', { date: '2026-11-28', items: [{ workerId: w.body.id, workId: 'nope', work: 1 }] });
  assert.strictEqual(bad.status, 400);
});

test('payday: pay many at once, bonus does not cut wages, undo restores balance', async () => {
  const a = await call('POST', '/api/workers', { name: 'Anil', lang: 'te', wage: 500 });
  const b = await call('POST', '/api/workers', { name: 'Bhanu', lang: 'hi', wage: 500 });
  await call('POST', '/api/days', { date: '2026-12-01', items: [{ workerId: a.body.id, work: 4 }, { workerId: b.body.id, work: 2 }] });
  const p = await call('POST', '/api/pay', { date: '2026-12-05', transcript: 'Anil 1500, Bhanu full, Bhanu 300 bonus', items: [
    { workerId: a.body.id, amount: 1500 }, { workerId: b.body.id, amount: 1000 }, { workerId: b.body.id, amount: 300, bonus: true },
  ] });
  assert.strictEqual(p.status, 200);
  assert.strictEqual(p.body.day.source, 'payday');
  const st = await call('GET', '/api/state');
  const A = st.body.workers.find((w) => w.id === a.body.id);
  const B = st.body.workers.find((w) => w.id === b.body.id);
  assert.strictEqual(A.balance, 500);
  assert.strictEqual(A.lastPaid, '2026-12-05');
  assert.strictEqual(B.balance, 0);          // the bonus is a gift, not a wage payment
  assert.strictEqual(B.bonus, 300);
  const rv = await call('GET', '/api/receipts/' + p.body.receipts[1].id);
  assert.strictEqual(p.body.receipts.length, 2);
  assert.ok(rv.body.entries.some((e) => e.type === 'bonus' && e.amount === 300));
  // advance = paying before the work: balance goes negative
  await call('POST', '/api/pay', { items: [{ workerId: b.body.id, amount: 700 }] });
  const st2 = await call('GET', '/api/state');
  assert.strictEqual(st2.body.workers.find((w) => w.id === b.body.id).balance, -700);
  // undo the first payday batch
  await call('POST', '/api/days/' + p.body.day.id + '/void');
  const st3 = await call('GET', '/api/state');
  assert.strictEqual(st3.body.workers.find((w) => w.id === a.body.id).balance, 2000);
  assert.strictEqual((await call('POST', '/api/pay', { items: [{ workerId: a.body.id, amount: 0 }] })).status, 400);
  assert.strictEqual((await call('POST', '/api/pay', { items: [{ workerId: 'nobody', amount: 10 }] })).status, 400);
});
