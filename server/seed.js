'use strict';
/*
 * Demo data: a family farm in Nagaram village (Hanumakonda, Telangana) growing
 * cotton, paddy and maize, with Telugu farm workers and Hindi-speaking migrant
 * workers (as on many Telangana farms and building sites).
 */

function isoDaysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

function seed(store) {
  store.data.settings = { employerName: 'Srinivas Reddy', employerLang: 'te' };
  const add = (o) => store.addWorker(o);
  const raju = add({ name: 'Raju', aliases: ['రాజు', 'राजू'], lang: 'te', wage: 500, workId: 'k_cotton_day' });
  const lakshmi = add({ name: 'Lakshmi', aliases: ['లక్ష్మి', 'लक्ष्मी'], lang: 'te', wage: 300, workId: 'k_kalupu' });
  const mallesh = add({ name: 'Mallesh', aliases: ['మల్లేష్', 'मल्लेश'], lang: 'te', wage: 1000, workId: 'k_guntuka' });
  const ramesh = add({ name: 'Ramesh', aliases: ['रमेश', 'రమేష్'], lang: 'hi', wage: 500, workId: 'k_naatu' });
  const suresh = add({ name: 'Suresh', aliases: ['सुरेश', 'సురేష్'], lang: 'hi', wage: 500, workId: 'k_naatu' });
  const murugan = add({ name: 'Murugan', aliases: ['முருகன்', 'మురుగన్', 'मुरुगन'], lang: 'ta', wage: 600, workId: 'k_mandhu' });

  const days = [
    { ago: 3, transcript: 'ఈ రోజు పత్తిలో అందరూ వచ్చారు. మల్లేష్ 2 ఎకరాలు గుంటుక కొట్టుడు. రమేష్ కి 500 అడ్వాన్స్ ఇచ్చాను',
      items: [
        { workerId: raju.id, work: 1, workId: 'k_cotton_day' }, { workerId: lakshmi.id, work: 1, workId: 'k_cotton_day' },
        { workerId: ramesh.id, work: 1, workId: 'k_cotton_day', advance: 500 }, { workerId: suresh.id, work: 1, workId: 'k_cotton_day' },
        { workerId: mallesh.id, workId: 'k_guntuka', acres: 2 },
      ] },
    { ago: 2, transcript: 'రాజు, లక్ష్మి కలుపు తీయుడు. రమేష్ సురేష్ నాటు వేసుడు. మురుగన్ 3 ఎకరాలు మందు కొట్టుడు',
      items: [
        { workerId: raju.id, work: 1, workId: 'k_kalupu' }, { workerId: lakshmi.id, work: 1, workId: 'k_kalupu' },
        { workerId: ramesh.id, work: 1, workId: 'k_naatu' }, { workerId: suresh.id, work: 1, workId: 'k_naatu' },
        { workerId: murugan.id, workId: 'k_mandhu', acres: 3 },
      ] },
    { ago: 1, transcript: 'అందరూ నాటు వేసుడు, లక్ష్మి సగం రోజు. సురేష్ కి 1000 ఇచ్చాను',
      items: [
        { workerId: raju.id, work: 1, workId: 'k_naatu' }, { workerId: lakshmi.id, work: 0.5, workId: 'k_naatu' },
        { workerId: ramesh.id, work: 1, workId: 'k_naatu' }, { workerId: suresh.id, work: 1, workId: 'k_naatu', payment: 1000 },
      ] },
  ];
  for (const d of days) {
    const { receipts } = store.recordDay({ date: isoDaysAgo(d.ago), transcript: d.transcript, lang: 'te-IN', items: d.items, source: 'demo' });
    for (const r of receipts) if (d.ago >= 2) store.respond(r.id, 'correct', '');
  }
  // One disputed receipt to show the flow
  const last = store.data.receipts.filter((r) => r.workerId === murugan.id).pop();
  if (last) store.respond(last.id, 'wrong', 'மூன்று இல்லை, இரண்டரை ஏக்கர் தான்', { reason: 'acres', correct: 2.5 });
}

module.exports = { seed };
