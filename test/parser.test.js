'use strict';
const test = require('node:test');
const assert = require('node:assert');
const P = require('../public/js/parser.js');
const I18N = require('../public/js/i18n.js');

const W = [
  { id: 'r', name: 'Ramesh', aliases: [] },
  { id: 's', name: 'Suresh', aliases: [] },
  { id: 'j', name: 'Raju', aliases: [] },
  { id: 'l', name: 'Lakshmi', aliases: [] },
  { id: 'm', name: 'Murugan', aliases: [] },
];
const get = (res, id) => res.items.find((i) => i.workerId === id);

test('transliteration makes scripts meet', () => {
  assert.strictEqual(P.wordKey('Ramesh'), P.wordKey('రమేష్'));
  assert.strictEqual(P.wordKey('Ramesh'), P.wordKey('रमेश'));
  assert.strictEqual(P.wordKey('Raju'), P.wordKey('राजू'));
  assert.strictEqual(P.wordKey('Suresh'), P.wordKey('ಸುರೇಶ್'));
});

test('English: full, half, advance', () => {
  const r = P.parse('Ramesh full day, Suresh half day, Raju 500 advance', W);
  assert.strictEqual(get(r, 'r').work, 1);
  assert.strictEqual(get(r, 's').work, 0.5);
  assert.strictEqual(get(r, 'j').advance, 500);
  assert.strictEqual(get(r, 'j').work, null);
});

test('Telugu: names, came, half, absent, advance with case suffix', () => {
  const r = P.parse('రమేష్ సురేష్ వచ్చారు, రాజు సగం రోజు, లక్ష్మి రాలేదు. రాజుకి 500 అడ్వాన్స్ ఇచ్చాను', W);
  assert.strictEqual(get(r, 'r').work, 1);
  assert.strictEqual(get(r, 's').work, 1);
  assert.strictEqual(get(r, 'j').work, 0.5);
  assert.strictEqual(get(r, 'j').advance, 500);
  assert.strictEqual(get(r, 'l').work, 0);
});

test('Telugu: everyone came, then exceptions, payment', () => {
  const r = P.parse('అందరూ వచ్చారు, లక్ష్మి రాలేదు, సురేష్‌కి 2000 ఇచ్చాను', W);
  assert.strictEqual(r.items.length, 5);
  assert.strictEqual(get(r, 'l').work, 0);
  assert.strictEqual(get(r, 'm').work, 1);
  assert.strictEqual(get(r, 's').payment, 2000);
});

test('Hindi: sab aaye, aadha din, advance, number words', () => {
  const r = P.parse('सब आए, राजू आधा दिन, रमेश को पाँच सौ रुपये एडवांस दिया', W);
  assert.strictEqual(get(r, 'j').work, 0.5);
  assert.strictEqual(get(r, 'r').work, 1);
  assert.strictEqual(get(r, 'r').advance, 500);
  assert.strictEqual(get(r, 'm').work, 1);
});

test('Multiple days and Telugu number words', () => {
  const r = P.parse('Murugan 3 days, రమేష్ కి రెండు వేలు ఇచ్చాను', W);
  assert.strictEqual(get(r, 'm').work, 3);
  assert.strictEqual(get(r, 'r').payment, 2000);
});

test('Unknown names are reported, not guessed', () => {
  const r = P.parse('Gopal half day', W);
  assert.strictEqual(r.items.length, 0);
  assert.deepStrictEqual(r.unmatched, ['Gopal half day']);
});

test('Bare amount is flagged for the employer to check', () => {
  const r = P.parse('Ramesh 600', W);
  assert.ok(get(r, 'r').flags.includes('amount-type-unclear'));
});

test('Receipts exist in every worker language', () => {
  for (const lang of Object.keys(I18N.LANGS)) {
    const lines = I18N.receiptLines(lang, { name: 'Ramesh', date: '2026-11-28', entries: [{ type: 'work', units: 1, amount: 700 }, { type: 'advance', amount: 500 }], balance: 200 });
    assert.ok(lines.length >= 5, lang);
    assert.ok(lines.join(' ').includes('700'), lang);
  }
});
