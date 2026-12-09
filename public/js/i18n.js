/*
 * Voice-receipt sentences for workers, in their own language.
 * Pre-written templates — no translation API needed. Amounts are spoken
 * as digits, which every browser voice reads correctly.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoloI18n = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LANGS = {
    te: { label: 'తెలుగు (Telugu)', speech: 'te-IN' },
    hi: { label: 'हिन्दी (Hindi)', speech: 'hi-IN' },
    ta: { label: 'தமிழ் (Tamil)', speech: 'ta-IN' },
    kn: { label: 'ಕನ್ನಡ (Kannada)', speech: 'kn-IN' },
    mr: { label: 'मराठी (Marathi)', speech: 'mr-IN' },
    bn: { label: 'বাংলা (Bengali)', speech: 'bn-IN' },
    en: { label: 'English', speech: 'en-IN' },
  };

  // Extra languages the employer can SPEAK in (recognition only).
  const SPEECH_ONLY = {
    gu: { label: 'ગુજરાતી (Gujarati)', speech: 'gu-IN' },
    pa: { label: 'ਪੰਜਾਬੀ (Punjabi)', speech: 'pa-Guru-IN' },
    ml: { label: 'മലയാളം (Malayalam)', speech: 'ml-IN' },
    or: { label: 'ଓଡ଼ିଆ (Odia)', speech: 'or-IN' },
    ur: { label: 'اردو (Urdu)', speech: 'ur-IN' },
  };

  const T = {
    hi: {
      hello: (n) => `नमस्ते ${n},`,
      dateLine: (d) => `${d} का हिसाब।`,
      workLine: (w) => `काम: ${w}।`,
      acres: (n, w, a) => `आपने ${n} एकड़ में ${w} किया, कुल ${a} रुपये।`,
      full: (a) => `आज आपने पूरा दिन काम किया, मज़दूरी ${a} रुपये।`,
      half: (a) => `आज आपने आधा दिन काम किया, मज़दूरी ${a} रुपये।`,
      days: (n, a) => `आपने ${n} दिन काम किया, मज़दूरी ${a} रुपये।`,
      absent: () => `आज आप काम पर नहीं आए।`,
      advance: (a) => `आपको ${a} रुपये एडवांस दिया गया।`,
      payment: (a) => `आपको ${a} रुपये भुगतान किया गया।`,
      bonus: (a) => `आपको ${a} रुपये बोनस (इनाम) दिया गया। यह मज़दूरी से नहीं कटेगा।`,
      due: (a) => `अब तक आपका बकाया ${a} रुपये है।`,
      owes: (a) => `अभी आप पर ${a} रुपये एडवांस बाकी है।`,
      settled: () => `आपका पूरा हिसाब बराबर है।`,
      ask: () => `अगर सही है तो "सही" दबाइए, गलत है तो "गलत" दबाइए।`,
      correct: 'सही', wrong: 'गलत', listen: 'सुनें', send: 'भेजें',
      wrongPrompt: 'क्या गलत है? बोलकर बताइए।',
      thanks: 'धन्यवाद! आपका जवाब मालिक तक पहुँच गया।',
      balanceLabel: 'बकाया',
    },
    te: {
      hello: (n) => `నమస్కారం ${n},`,
      dateLine: (d) => `${d} లెక్క.`,
      workLine: (w) => `పని: ${w}.`,
      acres: (n, w, a) => `మీరు ${n} ఎకరాల్లో ${w} చేశారు, మొత్తం ${a} రూపాయలు.`,
      full: (a) => `ఈ రోజు మీరు పూర్తి రోజు పని చేశారు, కూలి ${a} రూపాయలు.`,
      half: (a) => `ఈ రోజు మీరు సగం రోజు పని చేశారు, కూలి ${a} రూపాయలు.`,
      days: (n, a) => `మీరు ${n} రోజులు పని చేశారు, కూలి ${a} రూపాయలు.`,
      absent: () => `ఈ రోజు మీరు పనికి రాలేదు.`,
      advance: (a) => `మీకు ${a} రూపాయలు అడ్వాన్స్ ఇచ్చారు.`,
      payment: (a) => `మీకు ${a} రూపాయలు చెల్లించారు.`,
      bonus: (a) => `మీకు ${a} రూపాయలు బోనస్ ఇచ్చారు. ఇది కూలీ డబ్బుల్లో కట్ అవ్వదు.`,
      due: (a) => `ఇప్పటివరకు మీకు రావాల్సింది ${a} రూపాయలు.`,
      owes: (a) => `ఇంకా మీ దగ్గర ${a} రూపాయలు అడ్వాన్స్ మిగిలి ఉంది.`,
      settled: () => `మీ లెక్క మొత్తం సరిపోయింది.`,
      ask: () => `సరైతే "సరి" నొక్కండి, తప్పైతే "తప్పు" నొక్కండి.`,
      correct: 'సరి', wrong: 'తప్పు', listen: 'వినండి', send: 'పంపండి',
      wrongPrompt: 'ఏం తప్పు? మాట్లాడి చెప్పండి.',
      thanks: 'ధన్యవాదాలు! మీ సమాధానం యజమానికి చేరింది.',
      balanceLabel: 'బాకీ',
    },
    ta: {
      hello: (n) => `வணக்கம் ${n},`,
      dateLine: (d) => `${d} கணக்கு.`,
      workLine: (w) => `வேலை: ${w}.`,
      acres: (n, w, a) => `நீங்கள் ${n} ஏக்கரில் ${w} செய்தீர்கள், மொத்தம் ${a} ரூபாய்.`,
      full: (a) => `இன்று நீங்கள் முழு நாள் வேலை செய்தீர்கள், கூலி ${a} ரூபாய்.`,
      half: (a) => `இன்று நீங்கள் அரை நாள் வேலை செய்தீர்கள், கூலி ${a} ரூபாய்.`,
      days: (n, a) => `நீங்கள் ${n} நாள் வேலை செய்தீர்கள், கூலி ${a} ரூபாய்.`,
      absent: () => `இன்று நீங்கள் வேலைக்கு வரவில்லை.`,
      advance: (a) => `உங்களுக்கு ${a} ரூபாய் முன்பணம் கொடுக்கப்பட்டது.`,
      payment: (a) => `உங்களுக்கு ${a} ரூபாய் கொடுக்கப்பட்டது.`,
      bonus: (a) => `உங்களுக்கு ${a} ரூபாய் போனஸ் கொடுக்கப்பட்டது.`,
      due: (a) => `இதுவரை உங்களுக்கு வர வேண்டியது ${a} ரூபாய்.`,
      owes: (a) => `இன்னும் ${a} ரூபாய் முன்பணம் பாக்கி உள்ளது.`,
      settled: () => `உங்கள் கணக்கு முழுவதும் சரியாக உள்ளது.`,
      ask: () => `சரி என்றால் "சரி" அழுத்துங்கள், தவறு என்றால் "தவறு" அழுத்துங்கள்.`,
      correct: 'சரி', wrong: 'தவறு', listen: 'கேளுங்கள்', send: 'அனுப்பு',
      wrongPrompt: 'என்ன தவறு? பேசிச் சொல்லுங்கள்.',
      thanks: 'நன்றி! உங்கள் பதில் முதலாளிக்கு சென்றது.',
      balanceLabel: 'பாக்கி',
    },
    kn: {
      hello: (n) => `ನಮಸ್ಕಾರ ${n},`,
      dateLine: (d) => `${d} ಲೆಕ್ಕ.`,
      workLine: (w) => `ಕೆಲಸ: ${w}.`,
      acres: (n, w, a) => `ನೀವು ${n} ಎಕರೆಯಲ್ಲಿ ${w} ಮಾಡಿದ್ದೀರಿ, ಒಟ್ಟು ${a} ರೂಪಾಯಿ.`,
      full: (a) => `ಇಂದು ನೀವು ಪೂರ್ಣ ದಿನ ಕೆಲಸ ಮಾಡಿದ್ದೀರಿ, ಕೂಲಿ ${a} ರೂಪಾಯಿ.`,
      half: (a) => `ಇಂದು ನೀವು ಅರ್ಧ ದಿನ ಕೆಲಸ ಮಾಡಿದ್ದೀರಿ, ಕೂಲಿ ${a} ರೂಪಾಯಿ.`,
      days: (n, a) => `ನೀವು ${n} ದಿನ ಕೆಲಸ ಮಾಡಿದ್ದೀರಿ, ಕೂಲಿ ${a} ರೂಪಾಯಿ.`,
      absent: () => `ಇಂದು ನೀವು ಕೆಲಸಕ್ಕೆ ಬಂದಿಲ್ಲ.`,
      advance: (a) => `ನಿಮಗೆ ${a} ರೂಪಾಯಿ ಮುಂಗಡ ನೀಡಲಾಗಿದೆ.`,
      payment: (a) => `ನಿಮಗೆ ${a} ರೂಪಾಯಿ ಪಾವತಿಸಲಾಗಿದೆ.`,
      bonus: (a) => `ನಿಮಗೆ ${a} ರೂಪಾಯಿ ಬೋನಸ್ ನೀಡಲಾಗಿದೆ.`,
      due: (a) => `ಇಲ್ಲಿಯವರೆಗೆ ನಿಮಗೆ ಬರಬೇಕಾದದ್ದು ${a} ರೂಪಾಯಿ.`,
      owes: (a) => `ಇನ್ನೂ ${a} ರೂಪಾಯಿ ಮುಂಗಡ ಬಾಕಿ ಇದೆ.`,
      settled: () => `ನಿಮ್ಮ ಲೆಕ್ಕ ಪೂರ್ತಿ ಸರಿಯಾಗಿದೆ.`,
      ask: () => `ಸರಿ ಇದ್ದರೆ "ಸರಿ" ಒತ್ತಿ, ತಪ್ಪಿದ್ದರೆ "ತಪ್ಪು" ಒತ್ತಿ.`,
      correct: 'ಸರಿ', wrong: 'ತಪ್ಪು', listen: 'ಕೇಳಿ', send: 'ಕಳುಹಿಸಿ',
      wrongPrompt: 'ಏನು ತಪ್ಪು? ಮಾತನಾಡಿ ತಿಳಿಸಿ.',
      thanks: 'ಧನ್ಯವಾದಗಳು! ನಿಮ್ಮ ಉತ್ತರ ಮಾಲೀಕರಿಗೆ ತಲುಪಿದೆ.',
      balanceLabel: 'ಬಾಕಿ',
    },
    mr: {
      hello: (n) => `नमस्कार ${n},`,
      dateLine: (d) => `${d} चा हिशोब.`,
      workLine: (w) => `काम: ${w}.`,
      acres: (n, w, a) => `तुम्ही ${n} एकरात ${w} केले, एकूण ${a} रुपये.`,
      full: (a) => `आज तुम्ही पूर्ण दिवस काम केले, मजुरी ${a} रुपये.`,
      half: (a) => `आज तुम्ही अर्धा दिवस काम केले, मजुरी ${a} रुपये.`,
      days: (n, a) => `तुम्ही ${n} दिवस काम केले, मजुरी ${a} रुपये.`,
      absent: () => `आज तुम्ही कामावर आला नाहीत.`,
      advance: (a) => `तुम्हाला ${a} रुपये ॲडव्हान्स दिले.`,
      payment: (a) => `तुम्हाला ${a} रुपये दिले.`,
      bonus: (a) => `तुम्हाला ${a} रुपये बोनस दिला.`,
      due: (a) => `आतापर्यंत तुम्हाला ${a} रुपये येणे बाकी आहे.`,
      owes: (a) => `अजून ${a} रुपये ॲडव्हान्स बाकी आहे.`,
      settled: () => `तुमचा पूर्ण हिशोब बरोबर झाला आहे.`,
      ask: () => `बरोबर असेल तर "बरोबर" दाबा, चूक असेल तर "चूक" दाबा.`,
      correct: 'बरोबर', wrong: 'चूक', listen: 'ऐका', send: 'पाठवा',
      wrongPrompt: 'काय चूक आहे? बोलून सांगा.',
      thanks: 'धन्यवाद! तुमचे उत्तर मालकांपर्यंत पोहोचले.',
      balanceLabel: 'बाकी',
    },
    bn: {
      hello: (n) => `নমস্কার ${n},`,
      dateLine: (d) => `${d} এর হিসাব।`,
      workLine: (w) => `কাজ: ${w}।`,
      acres: (n, w, a) => `আপনি ${n} একর জমিতে ${w} করেছেন, মোট ${a} টাকা।`,
      full: (a) => `আজ আপনি পুরো দিন কাজ করেছেন, মজুরি ${a} টাকা।`,
      half: (a) => `আজ আপনি অর্ধেক দিন কাজ করেছেন, মজুরি ${a} টাকা।`,
      days: (n, a) => `আপনি ${n} দিন কাজ করেছেন, মজুরি ${a} টাকা।`,
      absent: () => `আজ আপনি কাজে আসেননি।`,
      advance: (a) => `আপনাকে ${a} টাকা অগ্রিম দেওয়া হয়েছে।`,
      payment: (a) => `আপনাকে ${a} টাকা দেওয়া হয়েছে।`,
      bonus: (a) => `আপনাকে ${a} টাকা বোনাস দেওয়া হয়েছে।`,
      due: (a) => `এখন পর্যন্ত আপনার পাওনা ${a} টাকা।`,
      owes: (a) => `এখনও ${a} টাকা অগ্রিম বাকি আছে।`,
      settled: () => `আপনার পুরো হিসাব মিটে গেছে।`,
      ask: () => `ঠিক হলে "ঠিক" চাপুন, ভুল হলে "ভুল" চাপুন।`,
      correct: 'ঠিক', wrong: 'ভুল', listen: 'শুনুন', send: 'পাঠান',
      wrongPrompt: 'কী ভুল? বলে জানান।',
      thanks: 'ধন্যবাদ! আপনার উত্তর মালিকের কাছে পৌঁছেছে।',
      balanceLabel: 'পাওনা',
    },
    en: {
      hello: (n) => `Hello ${n},`,
      dateLine: (d) => `Account for ${d}.`,
      workLine: (w) => `Work: ${w}.`,
      acres: (n, w, a) => `You did ${w} on ${n} acres, total ${a} rupees.`,
      full: (a) => `Today you worked a full day, wage ${a} rupees.`,
      half: (a) => `Today you worked half a day, wage ${a} rupees.`,
      days: (n, a) => `You worked ${n} days, wage ${a} rupees.`,
      absent: () => `Today you did not come to work.`,
      advance: (a) => `You were given an advance of ${a} rupees.`,
      payment: (a) => `You were paid ${a} rupees.`,
      bonus: (a) => `You got a bonus of ${a} rupees. It is not cut from your wages.`,
      due: (a) => `Total due to you so far: ${a} rupees.`,
      owes: (a) => `You still have ${a} rupees of advance to adjust.`,
      settled: () => `Your account is fully settled.`,
      ask: () => `If this is right press "Correct", if not press "Wrong".`,
      correct: 'Correct', wrong: 'Wrong', listen: 'Listen', send: 'Send',
      wrongPrompt: 'What is wrong? Tell us by speaking.',
      thanks: 'Thank you! Your answer has reached the employer.',
      balanceLabel: 'Due',
    },
  };

  function fmtAmt(n) { return Math.round(Number(n) || 0).toLocaleString('en-IN'); }

  function fmtDate(iso, lang) {
    try {
      const d = new Date(iso + 'T00:00:00');
      return d.toLocaleDateString((LANGS[lang] ? LANGS[lang].speech : 'en-IN'), { day: 'numeric', month: 'long' });
    } catch (e) { return iso; }
  }

  /**
   * Build the receipt sentences for one worker for one day.
   * entries: [{type:'work'|'advance'|'payment', units, amount}]
   * balance: running balance after these entries (positive = owed to worker)
   */
  function receiptLines(lang, { name, date, entries, balance }) {
    const t = T[lang] || T.en;
    const lines = [t.hello(name)];
    if (date) lines.push(t.dateLine(fmtDate(date, lang)));
    for (const e of entries) {
      const wName = workName(e.workNames, lang);
      if (e.type === 'work' && e.acres) { lines.push(t.acres(e.acres, wName, fmtAmt(e.amount))); continue; }
      if (e.type === 'work' && wName && e.units !== 0) lines.push(t.workLine(wName));
      if (e.type === 'work') {
        if (e.units === 0) lines.push(t.absent());
        else if (e.units === 0.5) lines.push(t.half(fmtAmt(e.amount)));
        else if (e.units === 1) lines.push(t.full(fmtAmt(e.amount)));
        else lines.push(t.days(e.units, fmtAmt(e.amount)));
      } else if (e.type === 'advance') lines.push(t.advance(fmtAmt(e.amount)));
      else if (e.type === 'payment') lines.push(t.payment(fmtAmt(e.amount)));
      else if (e.type === 'bonus') lines.push(t.bonus(fmtAmt(e.amount)));
    }
    if (balance > 0) lines.push(t.due(fmtAmt(balance)));
    else if (balance < 0) lines.push(t.owes(fmtAmt(-balance)));
    else lines.push(t.settled());
    lines.push(t.ask());
    return lines;
  }

  function ui(lang) { return T[lang] || T.en; }

  // Work name in the reader's language; work types typed by the employer fall back to what was typed
  function workName(names, lang) {
    if (!names) return '';
    return names[lang] || names.en || names.te || Object.values(names)[0] || '';
  }

  return { LANGS, SPEECH_ONLY, receiptLines, ui, fmtAmt, fmtDate, workName };
});
