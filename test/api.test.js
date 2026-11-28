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
