'use strict';
/* Demo data so the app shows a real-looking ledger on first start. */

function isoDaysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

function seed(store) {
  store.data.settings = { employerName: 'Srinivas (mestri)', employerLang: 'te' };
  const ramesh = store.addWorker({ name: 'Ramesh', aliases: ['रमेश', 'రమేష్'], lang: 'hi', wage: 700, phone: '' });
  const suresh = store.addWorker({ name: 'Suresh', aliases: ['सुरेश', 'సురేష్'], lang: 'hi', wage: 700, phone: '' });
  const raju = store.addWorker({ name: 'Raju', aliases: ['రాజు', 'राजू'], lang: 'te', wage: 600, phone: '' });
  const lakshmi = store.addWorker({ name: 'Lakshmi', aliases: ['లక్ష్మి', 'लक्ष्मी'], lang: 'te', wage: 500, phone: '' });
  const murugan = store.addWorker({ name: 'Murugan', aliases: ['முருகன்', 'మురుగన్'], lang: 'ta', wage: 650, phone: '' });

  const days = [
    { ago: 3, transcript: 'అందరూ వచ్చారు. రమేష్ కి 500 అడ్వాన్స్ ఇచ్చాను',
      items: [
        { workerId: ramesh.id, work: 1, advance: 500 }, { workerId: suresh.id, work: 1 },
        { workerId: raju.id, work: 1 }, { workerId: lakshmi.id, work: 1 }, { workerId: murugan.id, work: 1 },
      ] },
    { ago: 2, transcript: 'రమేష్ సురేష్ రాజు వచ్చారు, లక్ష్మి సగం రోజు, మురుగన్ రాలేదు',
      items: [
        { workerId: ramesh.id, work: 1 }, { workerId: suresh.id, work: 1 }, { workerId: raju.id, work: 1 },
        { workerId: lakshmi.id, work: 0.5 }, { workerId: murugan.id, work: 0 },
      ] },
    { ago: 1, transcript: 'అందరూ వచ్చారు. సురేష్ కి 2000 ఇచ్చాను',
      items: [
        { workerId: ramesh.id, work: 1 }, { workerId: suresh.id, work: 1, payment: 2000 },
        { workerId: raju.id, work: 1 }, { workerId: lakshmi.id, work: 1 }, { workerId: murugan.id, work: 1 },
      ] },
  ];
  for (const d of days) {
    const { receipts } = store.recordDay({ date: isoDaysAgo(d.ago), transcript: d.transcript, lang: 'te-IN', items: d.items, source: 'demo' });
    // Pretend some workers already answered
    for (const r of receipts) {
      if (d.ago >= 2) store.respond(r.id, 'correct', '');
    }
  }
  // One disputed receipt to show the flow
  const last = store.data.receipts.filter((r) => r.workerId === murugan.id).pop();
  if (last) store.respond(last.id, 'wrong', 'நான் நேற்று முன்தினம் அரை நாள் வந்தேன் (I came half day the day before)');
}

module.exports = { seed };
