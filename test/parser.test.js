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

test('Corrections replace, they do not add up', () => {
  const r = P.parse("Today Ramesh came, and I have given him 500. Okay, it's not 500, I have given him 200", W);
  assert.strictEqual(get(r, 'r').work, 1);
  assert.strictEqual(get(r, 'r').payment, 200);
  const t = P.parse('రమేష్ వచ్చాడు, అతనికి 500 ఇచ్చాను, కాదు 200 ఇచ్చాను', W);
  assert.strictEqual(get(t, 'r').payment, 200);
  const h = P.parse('रमेश को 500 नहीं 200 दिया', W);
  assert.strictEqual(get(h, 'r').payment, 200);
  const a = P.parse('Ramesh 500 advance, actually 400', W);
  assert.strictEqual(get(a, 'r').advance, 400);
});

test('Spoken hundreds in any ending: rendu vandalu / vandalo / one word', () => {
  for (const s of ['Ramesh ki rendu vandhalo ichanu', 'రమేష్ కి రెండు వందలో ఇచ్చాను', 'రమేష్ కి రెండువందలు ఇచ్చాను', 'రమేష్ కి 2 వందలు ఇచ్చాను']) {
    assert.strictEqual(get(P.parse(s, W), 'r').payment, 200, s);
  }
  assert.strictEqual(get(P.parse('Ramesh paid 2,500', W), 'r').payment, 2500);
});

test('Names never read as numbers (Lakshmi is not lakh)', () => {
  const r = P.parse('లక్ష్మి రాలేదు', W);
  assert.strictEqual(get(r, 'l').work, 0);
});

test('Unknown spoken name is offered as a new worker', () => {
  const r = P.parse('గోపాల్ వచ్చాడు', W);
  assert.strictEqual(r.newNames[0].name, 'Gopal');
  assert.strictEqual(r.newNames[0].heard, 'గోపాల్');
});

test('Add a worker by voice', () => {
  assert.deepStrictEqual(P.parseWorkerSpeech('Gopal, Hindi, 600'), { name: 'Gopal', alias: 'Gopal', lang: 'hi', wage: 600 });
  const t = P.parseWorkerSpeech('గోపాల్ తెలుగు 500 రూపాయలు');
  assert.strictEqual(t.name, 'Gopal'); assert.strictEqual(t.lang, 'te'); assert.strictEqual(t.wage, 500);
});

test('Every screen label exists in Telugu, Hindi and English', () => {
  const UI = require('../public/js/ui-text.js');
  for (const k of UI.keys) {
    for (const l of ['en', 'te', 'hi']) assert.ok(UI.t(l, k).length > 0, k + ' ' + l);
    assert.notStrictEqual(UI.t('te', k), UI.t('hi', k), 'te and hi should differ: ' + k);
  }
  assert.ok(UI.t('te', 'confirm').includes('నిర్ధారించి'));
  assert.strictEqual(UI.t('ta', 'confirm'), UI.t('en', 'confirm')); // non-UI languages fall back to English
  const rb = UI.readBack('hi', [{ name: 'रमेश', work: 1, advance: 500, payment: 0 }]);
  assert.ok(rb.join(' ').includes('एडवांस 500 रुपये'));
});

test('Talk: spoken Telugu/Hindi finds the right site phrase', () => {
  const PB = require('../public/js/phrases.js');
  const best = (s, l) => PB.match(s, l)[0];
  assert.strictEqual(best('ఈ పని ఎప్పుడు పూర్తవుతుంది', 'te').phrase.en, 'When will you complete this portion of work?');
  assert.strictEqual(best('మీరు అన్నం తిన్నారా', 'te').phrase.hi, 'आपने खाना खाया?');
  assert.strictEqual(best('ఇంకో పనివాడు ఎక్కడ', 'te').phrase.en, 'Where is your other worker?');
  assert.strictEqual(best('कितने दिन लगेंगे', 'hi').phrase.te, 'ఇంకా ఎంత సమయం పడుతుంది?');
  assert.strictEqual(best('वो सामान लेने गया', 'hi').phrase.en, 'He went to get material.');
  assert.ok(best('bring me the red bucket from the truck', 'en').score < 0.62, 'unknown sentence is not forced into a phrase');
  for (const p of PB.PHRASES) assert.ok(p.en && p.te && p.hi, 'phrase complete: ' + p.en);
});

test('Farm: crop for the day, work per person, acres', () => {
  const { defaultWorks } = require('../server/store.js');
  const { works, categories } = defaultWorks();
  const FW = [
    { id: 'r', name: 'Raju', aliases: ['రాజు'], workId: 'k_cotton_day' },
    { id: 'l', name: 'Lakshmi', aliases: ['లక్ష్మి'], workId: 'k_kalupu' },
    { id: 'm', name: 'Mallesh', aliases: ['మల్లేష్'], workId: 'k_guntuka' },
  ];
  const opts = { works, categories };
  const g = (res, id) => res.items.find((i) => i.workerId === id);
  const a = P.parse('ఈ రోజు పత్తిలో అందరూ వచ్చారు, లక్ష్మి కలుపు తీయుడు, మల్లేష్ 3 ఎకరాలు గుంటుక కొట్టుడు', FW, opts);
  assert.strictEqual(g(a, 'r').workId, 'k_cotton_day');
  assert.strictEqual(g(a, 'l').workId, 'k_kalupu');
  assert.strictEqual(g(a, 'm').workId, 'k_guntuka');
  assert.strictEqual(g(a, 'm').acres, 3);
  assert.strictEqual(g(P.parse('మల్లేష్ రెండున్నర ఎకరాలు గొర్రు కొట్టుడు', FW, opts), 'm').acres, 2.5);
  assert.strictEqual(g(P.parse('మల్లేష్ అర ఎకరం మందు కొట్టుడు', FW, opts), 'm').acres, 0.5);
  assert.strictEqual(g(P.parse('మల్లేష్ ఎకరంన్నర నాగలి దున్నుడు', FW, opts), 'm').acres, 1.5);
  assert.strictEqual(g(P.parse('రాజు గడ్డి కలుపు', FW, opts), 'r').workId, 'k_kalupu');
  assert.strictEqual(g(P.parse('मल्लेश 3 एकड़ गुंटुका', FW, opts), 'm').acres, 3);
  assert.ok(g(P.parse('మల్లేష్ వచ్చాడు', FW, opts), 'm').flags.includes('acres-missing'));
});

test('Farm: add a work type by voice', () => {
  const { defaultWorks } = require('../server/store.js');
  const { categories } = defaultWorks();
  assert.deepStrictEqual(P.parseWorkSpeech('పత్తి ఏరుడు, రోజుకి 500, పత్తి', { categories }), { name: 'పత్తి ఏరుడు', rate: 500, unit: 'day', catId: 'c_cotton', newCat: '', cropOnly: false });
  const c = P.parseWorkSpeech('కొత్త పంట పేరు శనగలు', { categories });
  assert.strictEqual(c.cropOnly, true); assert.strictEqual(c.newCat, 'శనగలు'); assert.strictEqual(c.name, '');
  const m = P.parseWorkSpeech('కొత్త పని: మిరప కోత, ఎకరానికి 3000, మిరప', { categories });
  assert.strictEqual(m.name, 'మిరప కోత'); assert.strictEqual(m.unit, 'acre'); assert.strictEqual(m.rate, 3000); assert.strictEqual(m.newCat, 'మిరప');
});

test('"No, …" at the start of a correction is not "absent"', () => {
  const r = P.parse('రమేష్ కి 500 అడ్వాన్స్ ఇచ్చాను, కాదు, రమేష్ కి 200 అడ్వాన్స్', W);
  assert.strictEqual(get(r, 'r').advance, 200);
  assert.notStrictEqual(get(r, 'r').work, 0);
  const h = P.parse('Raju nahi aaya', W);
  assert.strictEqual(get(h, 'j').work, 0);
  const e = P.parse('Ramesh came, no, Ramesh half day', W);
  assert.strictEqual(get(e, 'r').work, 0.5);
});

test('Read-back groups workers with the same day into one line', () => {
  const UI = require('../public/js/ui-text.js');
  const lines = UI.readBack('en', [
    { name: 'Raju', work: 1, workName: 'Daily wage' },
    { name: 'Suresh', work: 1, workName: 'Daily wage' },
    { name: 'Mallesh', work: 1, acres: 3, workName: 'Harrowing' },
  ]);
  assert.deepStrictEqual(lines.slice(1, -1), ['Raju, Suresh: Daily wage, full day.', 'Mallesh: Harrowing, 3 acres.']);
});

test('"మూడెకరాలు" (three acres as one word) is 3 acres', () => {
  const { defaultWorks } = require('../server/store.js');
  const { works, categories } = defaultWorks();
  const FW = [{ id: 'm', name: 'Mallesh', aliases: ['మల్లేష్'], workId: 'k_guntuka' }];
  assert.strictEqual(P.parse('మల్లేష్ మూడెకరాలు గుంటుక కొట్టుడు', FW, { works, categories }).items[0].acres, 3);
});

test('payday speech: who was paid how much, full balance, bonus, everyone', () => {
  const P = require('../public/js/parser.js');
  const ws = [{ id: 'r', name: 'Raju', aliases: ['రాజు', 'राजू'] }, { id: 'l', name: 'Lakshmi', aliases: ['లక్ష్మి', 'लक्ष्मी'] }, { id: 's', name: 'Suresh', aliases: ['सुरेश', 'సురేష్'] }];
  let r = P.parsePayments('రాజుకి 1000 ఇచ్చాను, లక్ష్మికి మొత్తం ఇచ్చాను', ws);
  assert.deepStrictEqual(r.items.map((i) => [i.workerId, i.amount, i.full]), [['r', 1000, false], ['l', null, true]]);
  r = P.parsePayments('राजू को हज़ार रुपये दिए और सुरेश को पूरा हिसाब', ws);
  assert.deepStrictEqual(r.items.map((i) => [i.workerId, i.amount, i.full]), [['r', 1000, false], ['s', null, true]]);
  r = P.parsePayments('Raju 1000 not 1000 800, Suresh 500 bonus', ws);
  assert.deepStrictEqual(r.items.map((i) => [i.workerId, i.amount, i.bonus]), [['r', 800, false], ['s', 500, true]]);
  r = P.parsePayments('అందరికీ మొత్తం ఇచ్చాను', ws);
  assert.ok(r.all && r.all.full);
  r = P.parsePayments('Gopal 500', ws);
  assert.strictEqual(r.items.length, 0);
  assert.deepStrictEqual(r.unmatched, ['Gopal 500']);
});

test('amounts said as words, in Telugu, Hindi and English, every way people say them', () => {
  const P = require('../public/js/parser.js');
  const ws = [{ id: 'r', name: 'Raju', aliases: ['రాజు', 'राजू'] }];
  const cases = [['రాజుకి పదిహేను వందలు ఇచ్చాను', 1500], ['రాజుకి పన్నెండు వందలు', 1200], ['రాజుకి పదమూడు వందలు', 1300], ['రాజుకి రెండు వేల ఐదు వందలు', 2500],
    ['రాజుకి 2 వేల 500', 2500], ['రాజుకి వెయ్యిన్నర', 1500], ['రాజుకి నూట యాభై', 150], ['రాజుకి రెండున్నర వేలు', 2500], ['రాజుకి పదిహేను వందల యాభై', 1550],
    ['रాజు को पंद्रह सौ', 1500], ['राजू को पच्चीस सौ', 2500], ['राजू को साढ़े तीन सौ', 350], ['राजू को डेढ़ हज़ार', 1500], ['राजू को एक सौ साठ', 160], ['राजू को सात सौ', 700],
    ['Raju fifteen hundred', 1500], ['Raju twenty-five thousand', 25000], ['Raju two thousand five hundred', 2500]];
  for (const [s, v] of cases) assert.strictEqual(P.parsePayments(s, ws).items[0].amount, v, s);
  // "with" is not a number
  const r = P.parse('राजू के साथ आया', [{ id: 'r', name: 'Raju', aliases: ['राजू'] }]);
  assert.strictEqual(r.items[0].payment, 0);
});

test('amounts spoken back the way people say them, and they parse back to the same number', () => {
  const I = require('../public/js/i18n.js');
  const P = require('../public/js/parser.js');
  assert.strictEqual(I.amountWords(1500, 'te'), 'పదిహేను వందలు');
  assert.strictEqual(I.amountWords(1300, 'te'), 'పదమూడు వందలు');
  assert.strictEqual(I.amountWords(1500, 'te', { oblique: true }), 'పదిహేను వందల');
  assert.strictEqual(I.amountWords(2500, 'te'), 'రెండు వేల ఐదు వందలు');
  assert.strictEqual(I.amountWords(1500, 'hi'), 'पंद्रह सौ');
  assert.strictEqual(I.amountWords(1500, 'en'), 'fifteen hundred');
  assert.strictEqual(I.amountWords(1500, 'ta'), '1,500');
  for (let n = 10; n <= 300000; n += (n < 3000 ? 10 : n < 20000 ? 250 : 5000)) {
    for (const l of ['te', 'hi', 'en']) assert.strictEqual(P.parsePayments('Raju ' + I.amountWords(n, l), [{ id: 'r', name: 'Raju' }]).items[0].amount, n, l + ' ' + n);
  }
  const spoken = I.receiptLines('te', { name: 'రాజు', entries: [{ type: 'payment', amount: 1500 }], balance: 200 }, { spoken: true }).join(' ');
  assert.ok(spoken.includes('పదిహేను వందల రూపాయలు'), spoken);
});

test('payday bonus words: said → bonus, "no bonus" → not, a name alone → full balance', () => {
  const P = require('../public/js/parser.js');
  const ws = [{ id: 'r', name: 'Raju', aliases: ['రాజు'] }];
  const one = (s) => P.parsePayments(s, ws).items[0];
  assert.deepStrictEqual([one('Raju రెండు వందలు బోనస్').amount, one('Raju రెండు వందలు బోనస్').bonus], [200, true]);
  assert.strictEqual(one('Raju ఐదు వందల రూపాయలు బోనస్ లేకుండా').noBonus, true);
  assert.strictEqual(one('Raju 500 without bonus').bonus, false);
  assert.strictEqual(one('Raju बोनस नहीं 500').amount, 500);
  assert.strictEqual(one('Raju బోనస్ కాదు').full, false);    // only un-ticks, doesn't pay in full
  assert.strictEqual(one('రాజు').full, true);                  // name alone = full balance
});

test('a worker saying the right number in their own language', () => {
  const P = require('../public/js/parser.js');
  for (const [t, v] of [['రెండున్నర', 2.5], ['இரண்டரை ஏக்கர்', 2.5], ['நான்கு நாள்', 4], ['ಎರಡೂವರೆ', 2.5], ['अडीच एकर', 2.5], ['আড়াই', 2.5], ['ढाई', 2.5], ['2.5 ఎకరాలు', 2.5], ['1,500', 1500], ['పదిహేను వందలు', 1500]]) assert.strictEqual(P.firstNumber(t), v, t);
});

test('"two point five" said in words', () => {
  const P = require('../public/js/parser.js');
  for (const [t, v] of [['రెండు పాయింట్ ఐదు', 2.5], ['two point five', 2.5], ['ఒకటి పాయింట్ ఐదు', 1.5], ['दो पॉइंट पाँच', 2.5]]) assert.strictEqual(P.firstNumber(t), v, t);
});

// ---- Off-script English / Hindi / Telugu (robot test, 12 Dec) ----
{
  const { defaultWorks } = require('../server/store.js');
  const { works, categories } = defaultWorks();
  const WW = W.concat([{ id: 'x', name: 'Mallesh', aliases: [] }]);
  const p = (t) => P.parse(t, WW, { works, categories });
  const g = (r, id) => r.items.find((i) => i.workerId === id) || {};

  test('"half" is half a day, never ploughing (हल)', () => {
    const r = p('Raju half day, gave Ramesh 300 advance');
    assert.strictEqual(g(r, 'j').work, 0.5);
    assert.strictEqual(g(r, 'j').workId === 'k_nagali', false);
    assert.strictEqual(g(r, 'r').advance, 300);
  });
  test('decimals and "and a half"', () => {
    assert.strictEqual(g(p('Mallesh ploughed 2.5 acres'), 'x').acres, 2.5);
    assert.strictEqual(g(p('Murugan sprayed three and a half acres'), 'm').acres, 3.5);
    assert.strictEqual(g(p('Murugan sprayed three and a half acres'), 'm').workId, 'k_mandhu');
    assert.strictEqual(g(p('Ramesh worked 2 and a half days'), 'r').work, 2.5);
  });
  test('English negation, except, nobody', () => {
    assert.strictEqual(g(p("Suresh didn't come today"), 's').work, 0);
    assert.strictEqual(g(p("Lakshmi was sick, she didn't come"), 'l').work, 0);
    const e = p('All workers came except Lakshmi');
    assert.strictEqual(g(e, 'l').work, 0); assert.strictEqual(g(e, 'j').work, 1);
    const e2 = p('Everyone except Ramesh and Suresh came');
    assert.strictEqual(g(e2, 'r').work, 0); assert.strictEqual(g(e2, 's').work, 0); assert.strictEqual(g(e2, 'l').work, 1);
    assert.strictEqual(g(p('అందరూ వచ్చారు సురేష్ తప్ప'), 's').work, 0);
    assert.strictEqual(g(p('राजू, रमेश के अलावा सब आए'), 'j').work, 0);
    for (const t of ['nobody came today', 'आज कोई नहीं आया', 'ఈరోజు ఎవరూ రాలేదు']) {
      const r = p(t); assert.strictEqual(r.newNames.length, 0, t); assert.ok(r.items.length && r.items.every((i) => i.work === 0), t);
    }
  });
  test('English words that sound like number words stay words', () => {
    const r = p('Today Raju Lakshmi Suresh transplanting in paddy');
    assert.strictEqual(g(r, 'j').payment, 0); assert.strictEqual(g(r, 'j').workId, 'k_naatu');
    assert.strictEqual(g(p('Raju worked for 3 days this week'), 'j').payment, 0);
    const m = p('Everyone came today, Mallesh did 2 acres of harrowing');
    assert.strictEqual(g(m, 'x').work, 1); assert.strictEqual(g(m, 'x').acres, 2);
  });
  test('corrections in English', () => {
    assert.strictEqual(g(p('Ramesh advance 2000 not 200'), 'r').advance, 2000);
    const c = g(p('Raju 500, no sorry, 600 advance'), 'j');
    assert.strictEqual(c.advance, 600); assert.strictEqual(c.payment, 0);
    assert.strictEqual(g(p('Ramesh worked half a day and took two hundred rupees advance'), 'r').advance, 200);
    assert.strictEqual(g(p('Lakshmi came late, count it as half day'), 'l').work, 0.5);
  });
  test('unknown names are offered, also next to known ones', () => {
    assert.deepStrictEqual(p('Gopal and Raju came today').newNames.map((n) => n.name), ['Gopal']);
    assert.deepStrictEqual(p('Rahul and Priya came today').newNames.map((n) => n.name), ['Rahul', 'Priya']);
    assert.ok(p('Rajesh came today').newNames.some((n) => n.name === 'Rajesh'));
    assert.strictEqual(p('Ramesh took 1500 advance yesterday').newNames.length, 0);
  });
  test('Hindi "सबको पूरा हिसाब" pays everyone in full', () => {
    const r = P.parsePayments('सबको पूरा हिसाब', W);
    assert.ok(r.all && r.all.full);
  });
}

test('phone speech without commas: a name after an unknown word starts a new clause', () => {
  const { defaultWorks } = require('../server/store.js');
  const { works, categories } = defaultWorks();
  const WW = W.concat([{ id: 'x', name: 'Mallesh', aliases: [] }]);
  for (const t of ['ఈ రోజు పత్తిలో అందరూ వచ్చారు లక్ష్మి కలుపుతీయుడు మల్లేష్ 3 ఎకరాలు గుంటుక కొట్టుడు రమేష్ కి 500 అడ్వాన్స్ ఇచ్చాను',
    'ఈరోజు పత్తిలో అందరూ వచ్చారు లక్ష్మీ కలప తీయుడు మల్లేష్ 3 ఎకరాలు గుంటుక కొట్టుడు రమేష్కి 500 అడ్వాన్స్ ఇచ్చాను']) {
    const r = P.parse(t, WW, { works, categories });
    const l = r.items.find((i) => i.workerId === 'l'), m = r.items.find((i) => i.workerId === 'x');
    assert.strictEqual(l.acres, 0, t); assert.strictEqual(m.acres, 3, t);
  }
  assert.deepStrictEqual(P.parse('ఈరోజు గడ్డి కలుపుకి అందరూ వచ్చారు, కొత్తగా సరోజ వచ్చింది', WW, { works, categories }).newNames.map((n) => n.name), ['Saroja']);
});

test('a new Telugu name is offered without commas too', () => {
  const { defaultWorks } = require('../server/store.js');
  const { works, categories } = defaultWorks();
  for (const t of ['ఈరోజు గడ్డి కలుపుకి అందరూ వచ్చారు కొత్తగా సరోజ వచ్చింది', 'ఈ రోజు గడ్డి కలుపుకు అందరు వచ్చారు కొత్తగా సరోజ కూడా వచ్చింది', 'రాజు లక్ష్మి సరోజ వచ్చారు']) {
    assert.ok(P.parse(t, W, { works, categories }).newNames.some((n) => n.name.startsWith('Saroj')), t);
  }
  assert.strictEqual(P.parse('లక్ష్మీ కలప తీయుడు', W, { works, categories }).newNames.length, 0);
});

test('construction ledger: unknown workers next to a work word are offered with that work', () => {
  const { constructionWorks } = require('../server/store.js');
  const { works, categories } = constructionWorks();
  for (const t of ['Gopal mason and Ravi helper came today', 'గోపాల్ మేస్త్రీ, రవి హెల్పర్ ఈరోజు వచ్చారు', 'गोपाल मिस्त्री और रवि हेल्पर आज आए']) {
    const r = P.parse(t, [], { works, categories });
    assert.deepStrictEqual(r.newNames.map((n) => n.workId), ['k_mason', 'k_helper'], t);
    const W2 = [{ id: 'g', name: 'Gopal', aliases: ['గోపాల్', 'गोपाल'] }, { id: 'r', name: 'Ravi', aliases: ['రవి', 'रवि'] }];
    const r2 = P.parse(t, W2, { works, categories });
    assert.strictEqual(r2.items.find((i) => i.workerId === 'g').workId, 'k_mason', t);
    assert.strictEqual(r2.items.find((i) => i.workerId === 'r').workId, 'k_helper', t);
  }
  assert.strictEqual(P.parse('రవికి 500 అడ్వాన్స్ ఇచ్చాను', [], { works, categories }).newNames[0].heard, 'రవి');
});
