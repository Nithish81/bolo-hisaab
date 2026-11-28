/*
 * మాట / बात / Talk — site phrasebook in Telugu, Hindi and English.
 * Works with no internet model and no key: say or tap a phrase in your
 * language, the app speaks it in theirs.
 * "On site" holds the real questions a family asked their workers during a house build.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./parser.js'));
  else root.BoloPhrases = factory(root.BoloParser);
})(typeof self !== 'undefined' ? self : this, function (Parser) {
  'use strict';

  const CATS = {
    site: { icon: '🏗️', en: 'On site', te: 'పని దగ్గర', hi: 'काम पर' },
    work: { icon: '🧱', en: 'Work', te: 'పని', hi: 'काम' },
    time: { icon: '⏰', en: 'Time', te: 'సమయం', hi: 'समय' },
    need: { icon: '🧰', en: 'Material', te: 'సామాను', hi: 'सामान' },
    care: { icon: '🍲', en: 'Care', te: 'జాగ్రత్త/భోజనం', hi: 'खाना-पानी' },
    safe: { icon: '⚠️', en: 'Safety', te: 'భద్రత', hi: 'सुरक्षा' },
    money: { icon: '₹', en: 'Money', te: 'డబ్బు', hi: 'पैसे' },
    reply: { icon: '💬', en: 'Replies', te: 'జవాబులు', hi: 'जवाब' },
  };

  // [category, English, Telugu, Hindi]
  const P = [
    ['site', 'When will you complete this portion of work?', 'ఈ పని ఎప్పటికి పూర్తవుతుంది?', 'यह काम कब तक पूरा होगा?'],
    ['site', 'Do you need anything?', 'మీకు ఏమైనా కావాలా?', 'आपको कुछ चाहिए?'],
    ['site', 'Did you eat?', 'మీరు భోజనం చేశారా?', 'आपने खाना खाया?'],
    ['site', 'How long will it take?', 'ఇంకా ఎంత సమయం పడుతుంది?', 'इसमें कितना समय लगेगा?'],
    ['site', 'Where is your other worker?', 'ఇంకో పనివాడు ఎక్కడ ఉన్నాడు?', 'आपका दूसरा साथी कहाँ है?'],
    ['site', 'Where did he go?', 'అతను ఎక్కడికి వెళ్ళాడు?', 'वह कहाँ गया?'],
    ['site', 'When did you start this?', 'ఇది ఎప్పుడు మొదలుపెట్టారు?', 'यह कब शुरू किया?'],
    ['site', 'What is this for?', 'ఇది దేనికి?', 'यह किसलिए है?'],

    ['work', "This shouldn't be here.", 'ఇది ఇక్కడ ఉండకూడదు.', 'यह यहाँ नहीं होना चाहिए।'],
    ['work', 'Put it here.', 'దీన్ని ఇక్కడ పెట్టండి.', 'इसे यहाँ रखिए।'],
    ['work', 'Do it like this.', 'ఇలా చేయండి.', 'ऐसे कीजिए।'],
    ['work', 'Finish this today.', 'ఇది ఈ రోజే పూర్తి చేయండి.', 'यह आज ही पूरा कीजिए।'],
    ['work', 'Show me.', 'నాకు చూపించండి.', 'मुझे दिखाइए।'],
    ['work', 'Is it done?', 'అయిపోయిందా?', 'हो गया?'],
    ['work', 'Clean this place.', 'ఈ చోటు శుభ్రం చేయండి.', 'यह जगह साफ़ कीजिए।'],
    ['work', 'Wait for the mestri.', 'మేస్త్రీ వచ్చే వరకు ఆగండి.', 'मिस्त्री के आने तक रुकिए।'],

    ['time', 'Come at 8 tomorrow morning.', 'రేపు పొద్దున ఎనిమిదింటికి రండి.', 'कल सुबह आठ बजे आइए।'],
    ['time', 'Take a lunch break.', 'భోజనానికి విరామం తీసుకోండి.', 'खाने की छुट्टी ले लीजिए।'],
    ['time', 'Work is over for today.', 'ఈ రోజు పని అయిపోయింది.', 'आज का काम ख़त्म।'],
    ['time', 'No work tomorrow.', 'రేపు పని లేదు.', 'कल काम नहीं है।'],
    ['time', 'Come tomorrow too.', 'రేపు కూడా రండి.', 'कल भी आइए।'],

    ['need', 'Is the cement over?', 'సిమెంట్ అయిపోయిందా?', 'सीमेंट ख़त्म हो गया?'],
    ['need', 'How many more bags are needed?', 'ఇంకా ఎన్ని బస్తాలు కావాలి?', 'और कितनी बोरियाँ चाहिए?'],
    ['need', 'Water is here.', 'నీళ్ళు ఇక్కడ ఉన్నాయి.', 'पानी यहाँ है।'],
    ['need', 'I will bring it.', 'నేను తెస్తాను.', 'मैं लेकर आता हूँ।'],

    ['care', 'Drink water.', 'నీళ్ళు తాగండి.', 'पानी पी लीजिए।'],
    ['care', 'Take some rest.', 'కాసేపు విశ్రాంతి తీసుకోండి.', 'थोड़ा आराम कर लीजिए।'],
    ['care', 'Are you feeling okay?', 'మీకు బాగానే ఉందా?', 'आप ठीक हैं?'],
    ['care', 'Tea is ready.', 'టీ రెడీ అయింది.', 'चाय तैयार है।'],

    ['safe', 'Be careful.', 'జాగ్రత్త.', 'ध्यान से।'],
    ['safe', 'Stop!', 'ఆపండి!', 'रुकिए!'],
    ['safe', 'Wear the helmet.', 'హెల్మెట్ పెట్టుకోండి.', 'हेलमेट पहन लीजिए।'],

    ['money', 'I will pay on Saturday.', 'శనివారం డబ్బులు ఇస్తాను.', 'शनिवार को पैसे दूँगा।'],
    ['money', 'Check your receipt on the phone.', 'మీ రసీదు ఫోన్‌లో చూసుకోండి.', 'अपनी रसीद फ़ोन पर देख लीजिए।'],
    ['money', 'Please give some advance.', 'కొంచెం అడ్వాన్స్ ఇవ్వండి.', 'थोड़ा एडवांस दे दीजिए।'],

    ['reply', 'Yes.', 'అవును.', 'हाँ।'],
    ['reply', 'No.', 'లేదు.', 'नहीं।'],
    ['reply', 'Okay, I understood.', 'సరే, అర్థమైంది.', 'ठीक है, समझ गया।'],
    ['reply', 'Yes, I ate.', 'అవును, తిన్నాను.', 'हाँ, खा लिया।'],
    ['reply', 'Two more days.', 'ఇంకా రెండు రోజులు.', 'दो दिन और।'],
    ['reply', 'We need more cement.', 'ఇంకా సిమెంట్ కావాలి.', 'और सीमेंट चाहिए।'],
    ['reply', 'He went to get material.', 'అతను సామాను తేవడానికి వెళ్ళాడు.', 'वह सामान लेने गया है।'],
    ['reply', 'It will be done by evening.', 'సాయంత్రానికి అయిపోతుంది.', 'शाम तक हो जाएगा।'],
    ['reply', 'I need water.', 'నాకు నీళ్ళు కావాలి.', 'मुझे पानी चाहिए।'],
    ['reply', 'I am going for lunch.', 'భోజనానికి వెళ్తున్నాను.', 'मैं खाना खाने जा रहा हूँ।'],
  ];

  // Other common ways of saying the same thing (matched, never shown)
  const ALT = {
    'Did you eat?': { te: ['అన్నం తిన్నారా', 'తిన్నారా', 'భోజనం అయిందా'], hi: ['खाना खा लिया', 'खाना हुआ'], en: ['did you have food', 'had lunch'] },
    'How long will it take?': { te: ['ఎంత టైం పడుతుంది', 'ఎన్ని రోజులు పడుతుంది'], hi: ['कितना टाइम लगेगा', 'कितने दिन लगेंगे'], en: ['how much time'] },
    'When will you complete this portion of work?': { te: ['ఎప్పుడు అయిపోతుంది', 'పని ఎప్పుడు అవుతుంది'], hi: ['कब खत्म होगा', 'काम कब होगा'], en: ['when will it be finished', 'when will you finish'] },
    'Do you need anything?': { te: ['ఏమైనా కావాలా', 'ఏం కావాలి'], hi: ['कुछ चाहिए', 'क्या चाहिए'], en: ['what do you need'] },
    'Where is your other worker?': { te: ['ఇంకొకతను ఎక్కడ', 'రెండో అతను ఎక్కడ'], hi: ['दूसरा आदमी कहाँ है', 'दूसरा वाला कहाँ'], en: ['where is the other guy'] },
    'Drink water.': { te: ['నీళ్ళు తాగు', 'మంచినీళ్ళు తాగండి'], hi: ['पानी पियो'], en: [] },
    'What is this for?': { te: ['ఇది ఎందుకు', 'ఇది ఎందుకోసం'], hi: ['यह क्यों', 'ये किस लिए'], en: ['why is this'] },
  };
  const IDX = { en: 1, te: 2, hi: 3 };
  const PHRASES = P.map((p, i) => ({ id: i, cat: p[0], en: p[1], te: p[2], hi: p[3], alt: ALT[p[1]] || {} }));

  // ---------- matching what was said to a phrase ----------
  const STOP = new Set(['the', 'a', 'an', 'is', 'are', 'to', 'you', 'your', 'it', 'this', 'of', 'please', 'ji', 'garu', 'gaaru', 'bhai', 'anna', 'kya', 'hai', 'ka', 'ki', 'ko', 'aap', 'tum', 'meeru', 'miru', 'nuvvu']);
  function keys(text) {
    return String(text || '').split(/[\s,.;!?।॥"“”'’-]+/).filter(Boolean)
      .map((w) => Parser.wordKey(w)).filter((k) => k && !STOP.has(k));
  }
  function grams(s) { const g = new Set(); for (let i = 0; i < s.length - 1; i++) g.add(s.slice(i, i + 2)); return g; }
  function dice(a, b) {
    if (!a.size || !b.size) return 0;
    let n = 0; for (const x of a) if (b.has(x)) n++;
    return (2 * n) / (a.size + b.size);
  }
  function wordScore(ka, kb) {
    // each word in the phrase finds its best fuzzy partner in what was said
    if (!ka.length || !kb.length) return 0;
    let total = 0;
    for (const w of kb) {
      let best = 0;
      const gw = grams(w);
      for (const v of ka) {
        if (v === w) { best = 1; break; }
        if (v.length > 3 && w.length > 3 && (v.startsWith(w.slice(0, 4)) || w.startsWith(v.slice(0, 4)))) best = Math.max(best, 0.8);
        best = Math.max(best, dice(gw, grams(v)) * 0.9);
      }
      total += best;
    }
    const recall = total / kb.length;
    const precision = Math.min(1, total / ka.length);
    return (2 * recall * precision) / ((recall + precision) || 1);
  }

  /** Best phrases for what was said in `lang`. Returns [{phrase, score}] sorted. */
  function match(text, lang) {
    const ka = keys(text);
    const flat = grams(ka.join(''));
    const out = PHRASES.map((p) => {
      let s = 0;
      for (const form of [p[lang] || p.en].concat(p.alt[lang] || [])) {
        const kb = keys(form);
        s = Math.max(s, 0.7 * wordScore(ka, kb) + 0.3 * dice(flat, grams(kb.join(''))));
      }
      return { phrase: p, score: s };
    });
    return out.sort((a, b) => b.score - a.score);
  }

  return { CATS, PHRASES, match, IDX };
});
