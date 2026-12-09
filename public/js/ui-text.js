/*
 * Employer-screen text in Telugu, Hindi and English.
 * The employer's language setting drives BOTH voice input and these screens,
 * so switching Telugu → Hindi changes every label at once.
 * (Worker receipts in 7 languages live in i18n.js.)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoloUI = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const UI_LANGS = ['te', 'hi', 'en'];

  const S = {
    nav_today: ['Today', 'ఈ రోజు', 'आज'],
    nav_workers: ['Workers', 'కూలీలు', 'मज़दूर'],
    nav_days: ['Days', 'రోజులు', 'दिन'],
    nav_settings: ['Settings', 'సెట్టింగ్స్', 'सेटिंग्स'],

    // ----- Payday -----
    nav_pay: ['Payday', 'చెల్లింపు', 'भुगतान'],
    pay_title: ['Payday', 'కూలీ చెల్లింపు', 'मज़दूरी भुगतान'],
    pay_sub: ['No fixed payday: pay anyone, any amount, any day. Each payment goes to the worker as a receipt to check.', 'ఏ రోజైనా, ఎవరికైనా, ఎంతైనా ఇవ్వండి. ప్రతి చెల్లింపు కూలీకి రసీదుగా వెళ్తుంది.', 'किसी भी दिन, किसी को भी, कितना भी दीजिए। हर भुगतान मज़दूर को रसीद बनकर जाता है।'],
    owed_total: ['To pay', 'ఇవ్వాల్సింది', 'देना है'],
    owed_people: ['to {0} people', '{0} మందికి', '{0} लोगों को'],
    adv_out: ['Advance to be covered: {0}', 'కవర్ అవ్వాల్సిన అడ్వాన్స్: {0}', 'कटना बाकी एडवांस: {0}'],
    pay_say: ['Say who you paid', 'ఎవరికి ఎంత ఇచ్చారో చెప్పండి', 'किसको कितना दिया, बोलिए'],
    pay_eg: ['e.g. “Raju 1000, Lakshmi full”', 'ఉదా: “రాజుకి 1000 ఇచ్చాను, లక్ష్మికి మొత్తం”', 'जैसे: “राजू को 1000, लक्ष्मी को पूरा”'],
    pay_type: ['or type it', 'లేదా టైప్ చేయండి', 'या टाइप करें'],
    to_pay: ['To pay', 'ఇవ్వాల్సినవి', 'देना बाकी'],
    most_first: ['most owed first', 'ఎక్కువ బాకీ ముందు', 'सबसे ज़्यादा बकाया पहले'],
    pay_full: ['Pay {0}', '{0} ఇవ్వు', '{0} दें'],
    other_amt: ['Other amount', 'వేరే మొత్తం', 'दूसरी रकम'],
    last_paid: ['last paid {0}', 'చివరి చెల్లింపు {0}', 'आख़िरी भुगतान {0}'],
    never_paid: ['nothing paid yet', 'ఇంకా ఏమీ ఇవ్వలేదు', 'अभी तक कुछ नहीं दिया'],
    adv_section: ['Advance given: to be covered by work', 'ఇచ్చిన అడ్వాన్స్: పనితో కవర్ అవ్వాలి', 'दिया गया एडवांस: काम से कटेगा'],
    adv_cover: ['{0} advance to be covered', '{0} అడ్వాన్స్ కవర్ అవ్వాలి', '{0} एडवांस कटना बाकी'],
    give_adv: ['Give advance', 'అడ్వాన్స్ ఇవ్వు', 'एडवांस दें'],
    give_more: ['Give more', 'ఇంకా ఇవ్వు', 'और दें'],
    settled_section: ['Settled ({0})', 'లెక్క సరి ({0})', 'हिसाब बराबर ({0})'],
    is_bonus: ['🎁 Bonus: a gift, not cut from wages', '🎁 బోనస్: కూలీ డబ్బుల్లో కట్ అవ్వదు', '🎁 बोनस: मज़दूरी से नहीं कटेगा'],
    bonus_l: ['Bonus', 'బోనస్', 'बोनस'],
    pay_go: ['💸 Pay {0} · send receipts', '💸 {0} ఇచ్చి రసీదులు పంపు', '💸 {0} दें · रसीदें भेजें'],
    full_tag: ['full balance', 'మొత్తం బాకీ', 'पूरा बकाया'],
    more_than_due: ['{0} more than due: becomes advance', 'బాకీ కంటే {0} ఎక్కువ: అడ్వాన్స్ అవుతుంది', 'बकाये से {0} ज़्यादा: एडवांस बनेगा'],
    paid_done: ['Paid. Send each receipt so the worker can check it.', 'ఇచ్చారు. ప్రతి రసీదు కూలీకి పంపండి, వాళ్ళు సరిచూసుకుంటారు.', 'दे दिया। हर रसीद मज़दूर को भेजिए, वे जाँच लेंगे।'],
    paid_toast: ['Paid {0}', '{0} ఇచ్చారు', '{0} दिए'],
    undo: ['Undo', 'వెనక్కి', 'वापस लें'],
    undone: ['Payment undone', 'చెల్లింపు రద్దైంది', 'भुगतान वापस लिया'],
    pay_none: ['Nobody is owed money right now.', 'ఇప్పుడు ఎవరికీ బాకీ లేదు.', 'अभी किसी का बकाया नहीं है।'],
    pay_heard_none: ["Didn't catch a worker's name. Try “Raju 1000”.", 'కూలీ పేరు వినపడలేదు. “రాజుకి 1000” అని చెప్పండి.', 'मज़दूर का नाम समझ नहीं आया। “राजू को 1000” बोलिए।'],
    not_known: ['Not in your workers: “{0}”', 'మీ కూలీల జాబితాలో లేరు: “{0}”', 'आपके मज़दूरों में नहीं: “{0}”'],
    read_aloud: ['🔊 Read aloud', '🔊 చదివి వినిపించు', '🔊 पढ़कर सुनाएँ'],
    sum_say: ['{0} rupees to pay to {1} people.', 'మొత్తం {1} మందికి {0} రూపాయలు ఇవ్వాలి.', 'कुल {1} लोगों को {0} रुपये देने हैं।'],
    sum_top: ['Most owed: {0}, {1} rupees.', 'ఎక్కువ బాకీ: {0}, {1} రూపాయలు.', 'सबसे ज़्यादा बकाया: {0}, {1} रुपये।'],
    sum_adv: ['{0} rupees of advance still to be covered.', 'ఇంకా {0} రూపాయల అడ్వాన్స్ కవర్ అవ్వాలి.', 'अभी {0} रुपये का एडवांस कटना बाकी है।'],
    sum_none: ['Everyone is settled.', 'అందరి లెక్క సరిపోయింది.', 'सबका हिसाब बराबर है।'],
    rb_pay_start: ['You are paying:', 'మీరు ఇస్తున్నది:', 'आप दे रहे हैं:'],
    rb_pay_line: ['{0}, {1} rupees', '{0}, {1} రూపాయలు', '{0}, {1} रुपये'],
    rb_pay_end: ['If right, tap Pay.', 'సరైతే “ఇవ్వు” నొక్కండి.', 'सही है तो “दें” दबाइए।'],
    pay_tx: ['Payday: {0}', 'చెల్లింపు: {0}', 'भुगतान: {0}'],
    remove: ['Remove', 'తీసేయి', 'हटाएँ'],
    stop: ['Stop', 'ఆపు', 'रोकें'],
    // ----- a worker said a receipt is wrong -----
    rs_days: ['days are wrong', 'రోజులు తప్పు అంటున్నారు', 'दिन गलत बता रहे हैं'],
    rs_acres: ['acres are wrong', 'ఎకరాలు తప్పు అంటున్నారు', 'एकड़ गलत बता रहे हैं'],
    rs_amount: ['the amount is wrong', 'డబ్బు మొత్తం తప్పు అంటున్నారు', 'रकम गलत बता रहे हैं'],
    rs_work: ['the work type is wrong', 'పని రకం తప్పు అంటున్నారు', 'काम का प्रकार गलत बता रहे हैं'],
    rs_money: ['says the money was not received', 'డబ్బు అందలేదు అంటున్నారు', 'कह रहे हैं पैसे नहीं मिले'],
    rs_other: ['says something is wrong', 'ఏదో తప్పు అంటున్నారు', 'कुछ गलत बता रहे हैं'],
    rs_not: ['Not {0}, they say {1}.', '{0} కాదు, {1} అంటున్నారు.', '{0} नहीं, {1} बता रहे हैं।'],
    rs_they_say: ['They say {0}.', '{0} అంటున్నారు.', 'वे {0} बता रहे हैं।'],
    rs_line: ['{0}, {1}: {2}.', '{0}, {1}: {2}.', '{0}, {1}: {2}।'],
    rs_said: ['In their words', 'వారి మాటల్లో', 'उनके शब्दों में'],
    rs_said_tr: ['They said', 'వారు అన్నది', 'उन्होंने कहा'],
    rs_no_tr: ['In {0}; translation is not available on this phone', '{0}లో ఉంది; ఈ ఫోన్‌లో అనువాదం లేదు', '{0} में है; इस फ़ोन पर अनुवाद नहीं'],
    fix_btn: ['✏️ Fix', '✏️ సరిచేయి', '✏️ ठीक करें'],
    fixed_pill: ['Fixed', 'సరిచేశారు', 'ठीक किया'],
    fix_title: ['Fix {0}\'s line', '{0} లెక్క సరిచేయండి', '{0} का हिसाब ठीक करें'],
    fix_was: ['You wrote', 'మీరు రాసింది', 'आपने लिखा'],
    fix_save: ['Save and send new receipt', 'సేవ్ చేసి కొత్త రసీదు పంపు', 'सेव करें और नई रसीद भेजें'],
    fix_done: ['Fixed. Send the new receipt to the worker.', 'సరిచేశాం. కొత్త రసీదు కూలీకి పంపండి.', 'ठीक हो गया। नई रसीद मज़दूर को भेजिए।'],
    fix_prefill: ['Filled in with what the worker said, check and save', 'కూలీ చెప్పినది నింపాం, సరిచూసి సేవ్ చేయండి', 'मज़दूर की बात भर दी है, जाँचकर सेव करें'],
    issues_title: ['{0} workers said a receipt is wrong', '{0} కూలీలు రసీదు తప్పు అన్నారు', '{0} मज़दूरों ने रसीद गलत बताई'],
    issue_one: ['A worker said a receipt is wrong', 'ఒక కూలీ రసీదు తప్పు అన్నారు', 'एक मज़दूर ने रसीद गलत बताई'],
    f_units: ['Days worked', 'పని రోజులు', 'काम के दिन'],
    f_acres: ['Acres', 'ఎకరాలు', 'एकड़'],
    f_rate: ['Rate ₹', 'రేటు ₹', 'रेट ₹'],
    over_say: ['{0} is owed {1}, but you are paying {2}. {3} will go as advance. You are paying more.', '{0}కి మీరు ఇవ్వాల్సింది {1}, కానీ {2} ఇస్తున్నారు. {3} అడ్వాన్స్‌కి వెళ్తుంది. మీరు ఎక్కువ ఇస్తున్నారు.', '{0} का बकाया {1} है, लेकिन आप {2} दे रहे हैं। {3} एडवांस में जाएगा। आप ज़्यादा दे रहे हैं।'],
    adv_say: ['{0} is owed nothing right now. The {1} you pay will be an advance.', '{0}కి ఇప్పుడు బాకీ ఏమీ లేదు. మీరు ఇచ్చే {1} అడ్వాన్స్ అవుతుంది.', '{0} का अभी कोई बकाया नहीं है। आप जो {1} दे रहे हैं, वह एडवांस होगा।'],
    row_mic: ['Say again for this person', 'ఈ ఒక్కరి కోసం మళ్ళీ చెప్పండి', 'सिर्फ़ इनके लिए फिर बोलिए'],
    row_hint: ['Say just the amount, e.g. “twelve hundred”, or the right name', 'మొత్తం మాత్రమే చెప్పండి, ఉదా: “పన్నెండు వందలు”, లేదా సరైన పేరు', 'सिर्फ़ रकम बोलिए, जैसे “बारह सौ”, या सही नाम'],
    row_fixed: ['Changed: {0}', 'మార్చాం: {0}', 'बदला: {0}'],
    enter_amt: ['Nothing due: enter an amount', 'బాకీ లేదు: ఎంత ఇచ్చారో రాయండి', 'बकाया नहीं: रकम लिखिए'],
    pay_check: ['Check and pay', 'సరిచూసి ఇవ్వండి', 'जाँचकर दीजिए'],

    nav_talk: ['Talk', 'మాట', 'बात'],
    talk_title: ['Talk across languages', 'భాష తెలియకపోయినా మాట్లాడండి', 'भाषा अलग हो, फिर भी बात करें'],
    talk_sub: ['Each person taps their own mic and speaks. The phone says it in the other language.', 'ఎవరి మైక్ వాళ్ళు నొక్కి మాట్లాడండి. ఫోన్ అవతలి వాళ్ళ భాషలో చెబుతుంది.', 'हर कोई अपना माइक दबाकर बोले। फ़ोन दूसरी भाषा में बोल देगा।'],
    me: ['You', 'మీరు', 'आप'],
    them: ['Worker', 'కూలీ', 'मज़दूर'],
    swap: ['Swap', 'మార్చు', 'बदलें'],
    phrasebook: ['Quick phrases', 'తరచూ వాడే మాటలు', 'आम बातें'],
    phrase_tip: ['Tap a phrase to say it in their language.', 'మాటను నొక్కితే అవతలి భాషలో వినిపిస్తుంది.', 'बात पर दबाइए, वह दूसरी भाषा में सुनाई देगी।'],
    via_phrase: ['phrasebook', 'మాటల పుస్తకం', 'वाक्य सूची'],
    via_device: ['on-device translation', 'ఫోన్‌లోనే అనువాదం', 'डिवाइस पर अनुवाद'],
    via_ai: ['AI translation', 'AI అనువాదం', 'AI अनुवाद'],
    did_you_mean: ['Did you mean:', 'మీరు అన్నది ఇదా:', 'क्या आपका मतलब था:'],
    no_engine: ['Full sentences need Chrome or Edge on a laptop. On phones, say one of the quick phrases.', 'పూర్తి వాక్యాల అనువాదానికి ల్యాప్‌టాప్‌లో Chrome లేదా Edge కావాలి. ఫోన్‌లో కింద ఉన్న మాటలు చెప్పండి.', 'पूरे वाक्यों के लिए लैपटॉप पर Chrome या Edge चाहिए। फ़ोन पर नीचे दी गई बातें बोलिए।'],
    no_translate: ["Couldn't translate this. Try one of the quick phrases.", 'దీన్ని అనువదించలేకపోయాను. కింద ఉన్న మాటల్లో ఒకటి చెప్పండి.', 'इसका अनुवाद नहीं हो सका। नीचे दी गई कोई बात बोलिए।'],
    type_msg: ['Type a message…', 'సందేశం టైప్ చేయండి…', 'संदेश टाइप करें…'],
    clear_chat: ['Clear', 'తుడిచివేయి', 'मिटाएँ'],
    translating: ['Translating…', 'అనువదిస్తోంది…', 'अनुवाद हो रहा है…'],
    talk_empty: ['Tap a mic to start talking.', 'మాట్లాడటానికి మైక్ నొక్కండి.', 'बात शुरू करने के लिए माइक दबाइए।'],
    preparing: ['Preparing free on-device translation (first time only)…', 'ఉచిత అనువాదం సిద్ధం అవుతోంది (మొదటిసారి మాత్రమే)…', 'मुफ़्त अनुवाद तैयार हो रहा है (सिर्फ़ पहली बार)…'],
    work: ['Work', 'పని', 'काम'],
    work_today: ['Work for everyone today', 'ఈ రోజు అందరికీ పని', 'आज सबका काम'],
    keep_each: ['— keep each —', '— ఎవరిది వారికే —', '— जैसा है वैसा —'],
    acres_unit: ['acres', 'ఎకరాలు', 'एकड़'],
    per_acre: ['/acre', '/ఎకరం', '/एकड़'],
    unit_day: ['per day', 'రోజుకు', 'प्रति दिन'],
    unit_acre: ['per acre', 'ఎకరానికి', 'प्रति एकड़'],
    usual_work: ['Usual work', 'సాధారణంగా చేసే పని', 'आम तौर पर काम'],
    no_work: ['— not set —', '— ఏదీ లేదు —', '— कुछ नहीं —'],
    tab_workers: ['👷 Workers', '👷 కూలీలు', '👷 मज़दूर'],
    tab_rates: ['🌾 Work & rates', '🌾 పనులు & రేట్లు', '🌾 काम और रेट'],
    rates_title: ['Work & rates', 'పనులు & రేట్లు', 'काम और रेट'],
    rates_sub: ['Each crop has its own work and rate — per day or per acre. Wages are worked out from these.', 'ప్రతి పంటకు దాని పనులు, రేట్లు — రోజుకు లేదా ఎకరానికి. కూలి వీటితోనే లెక్కిస్తుంది.', 'हर फ़सल के अपने काम और रेट — प्रति दिन या प्रति एकड़। मज़दूरी इन्हीं से गिनी जाती है।'],
    add_work: ['＋ Add work', '＋ పని చేర్చు', '＋ काम जोड़ें'],
    crop: ['Crop', 'పంట', 'फ़सल'],
    new_crop: ['＋ New crop…', '＋ కొత్త పంట…', '＋ नई फ़सल…'],
    new_crop_name: ['New crop name', 'కొత్త పంట పేరు', 'नई फ़सल का नाम'],
    work_name: ['Work name', 'పని పేరు', 'काम का नाम'],
    rate: ['Rate ₹', 'రేటు ₹', 'रेट ₹'],
    unit: ['Paid', 'చెల్లింపు', 'भुगतान'],
    say_work: ['name of the work, rate, per day or per acre, crop', 'పని పేరు, రేటు, రోజుకా ఎకరానికా, పంట', 'काम का नाम, रेट, प्रति दिन या प्रति एकड़, फ़सल'],
    work_added: ['{0} added ✓', '{0} చేర్చబడింది ✓', '{0} जुड़ गया ✓'],
    rate_saved: ['Rate saved', 'రేటు సేవ్ అయింది', 'रेट सेव हो गया'],
    acres_missing: ['How many acres?', 'ఎన్ని ఎకరాలు?', 'कितने एकड़?'],
    n_people: ['{0} people', '{0} మంది', '{0} लोग'],
    listen_field: ['Listen', 'వినండి', 'सुनें'],
    add_crop: ['＋ Add crop', '＋ పంట చేర్చు', '＋ फ़सल जोड़ें'],
    you_said: ['You said', 'మీరు చెప్పింది', 'आपने कहा'],
    step_crop: ['1 · Crop', '1 · పంట', '1 · फ़सल'],
    step_work: ['2 · Work and rate', '2 · పని, రేటు', '2 · काम और रेट'],
    crop_only_hint: ['Leave the work empty to add only the crop.', 'పంట మాత్రమే చేర్చాలంటే పని ఖాళీగా వదలండి.', 'सिर्फ़ फ़सल जोड़नी हो तो काम खाली छोड़ दें।'],
    hello: ['Hello', 'నమస్కారం', 'नमस्ते'],
    title_today: ["Speak today's hisaab", 'ఈ రోజు హిసాబ్ చెప్పండి', 'आज का हिसाब बोलिए'],
    step_speak: ['Speak', 'చెప్పండి', 'बोलिए'],
    step_check: ['Check', 'సరిచూడండి', 'जाँचिए'],
    step_receipts: ['Receipts', 'రసీదులు', 'रसीदें'],
    mic_hint: ['Tap and say who came, half day, absent, advance, paid', 'నొక్కి చెప్పండి — ఎవరు వచ్చారు, సగం రోజు, రాలేదు, అడ్వాన్స్, ఇచ్చిన డబ్బు', 'दबाकर बोलिए — कौन आया, आधा दिन, नहीं आया, एडवांस, भुगतान'],
    mic_hint_nomic: ['Voice needs Chrome or Edge — tap ⌨️ to type', 'వాయిస్ కోసం Chrome లేదా Edge వాడండి — టైప్ చేయడానికి ⌨️ నొక్కండి', 'आवाज़ के लिए Chrome या Edge चाहिए — टाइप करने के लिए ⌨️ दबाइए'],
    listening: ['Listening… tap to stop', 'వింటున్నాను… ఆపడానికి నొక్కండి', 'सुन रहा हूँ… रोकने के लिए दबाइए'],
    mic_again: ['Tap again to add more, or ✕ Clear to start over', 'ఇంకా చెప్పడానికి మళ్ళీ నొక్కండి, లేదా ✕ తో తుడిచివేయండి', 'और जोड़ने के लिए फिर दबाइए, या ✕ से मिटाइए'],
    bubble_empty: ['Your words will appear here', 'మీ మాటలు ఇక్కడ కనిపిస్తాయి', 'आपके शब्द यहाँ दिखेंगे'],
    type_here: ['Type here… e.g. ', 'ఇక్కడ టైప్ చేయండి… ఉదా: ', 'यहाँ टाइप करें… जैसे: '],
    type_edit: ['⌨️ Type / edit', '⌨️ టైప్ / సవరించు', '⌨️ टाइप / बदलें'],
    done: ['✓ Done', '✓ అయిపోయింది', '✓ हो गया'],
    clear: ['✕ Clear', '✕ తుడిచివేయి', '✕ मिटाएँ'],
    example: ['💡 Example', '💡 ఉదాహరణ', '💡 उदाहरण'],
    understand: ['✨ Understand', '✨ అర్థం చేసుకో', '✨ समझो'],
    tip_fix: ['Made a mistake? Just say it again — “not 500, I gave him 200”. The last thing you say wins.', 'తప్పు చెప్పారా? మళ్ళీ చెప్పండి — “500 కాదు, 200 ఇచ్చాను”. చివరగా చెప్పిందే లెక్క.', 'गलती हो गई? फिर से बोलिए — “500 नहीं, 200 दिया”। जो आख़िर में बोलेंगे, वही माना जाएगा।'],
    your_workers: ['Your workers', 'మీ కూలీలు', 'आपके मज़दूर'],
    add: ['＋ Add', '＋ చేర్చు', '＋ जोड़ें'],
    no_workers: ['No workers yet.', 'ఇంకా కూలీలు లేరు.', 'अभी कोई मज़दूर नहीं।'],

    check_title: ['Check', 'సరిచూడండి', 'जाँचिए'],
    tap_change: ['Tap anything to change it', 'ఏదైనా మార్చాలంటే నొక్కండి', 'कुछ भी बदलने के लिए दबाइए'],
    new_name: ['New name heard:', 'కొత్త పేరు వినిపించింది:', 'नया नाम सुना:'],
    add_name: ['＋ Add {0}', '＋ {0} ని చేర్చు', '＋ {0} को जोड़ें'],
    no_match: ['Could not match a worker in:', 'ఈ మాటల్లో కూలీ దొరకలేదు:', 'इसमें कोई मज़दूर नहीं मिला:'],
    nobody: ['Nobody recognised yet. Add a worker below, or speak the names clearly.', 'ఇంకా ఎవరూ గుర్తించబడలేదు. కింద కూలీని చేర్చండి, లేదా పేర్లు స్పష్టంగా చెప్పండి.', 'अभी कोई पहचाना नहीं गया। नीचे मज़दूर जोड़िए, या नाम साफ़ बोलिए।'],
    per_day: ['/day', '/రోజు', '/दिन'],
    full: ['Full', 'పూర్తి', 'पूरा'],
    half: ['Half', 'సగం', 'आधा'],
    absent: ['Absent', 'రాలేదు', 'नहीं आया'],
    days_unit: ['days', 'రోజులు', 'दिन'],
    advance: ['Advance', 'అడ్వాన్స్', 'एडवांस'],
    paid: ['Paid', 'ఇచ్చింది', 'भुगतान'],
    wages: ['Wages', 'కూలి', 'मज़दूरी'],
    ask_type: ['{0}: advance or wage payment?', '{0}: అడ్వాన్సా లేక కూలి చెల్లింపా?', '{0}: एडवांस या मज़दूरी का भुगतान?'],
    pay_btn: ['Wage payment', 'కూలి చెల్లింపు', 'मज़दूरी भुगतान'],
    warn_adv: ["Advance {0} is more than 5 days' wage — check it", 'అడ్వాన్స్ {0} — 5 రోజుల కూలి కంటే ఎక్కువ, ఒకసారి చూడండి', 'एडवांस {0} — 5 दिन की मज़दूरी से ज़्यादा है, एक बार देख लीजिए'],
    warn_pay: ['Payment {0} looks very high — check it', 'చెల్లింపు {0} చాలా ఎక్కువగా ఉంది — ఒకసారి చూడండి', 'भुगतान {0} बहुत ज़्यादा लग रहा है — देख लीजिए'],
    corrected: ['✓ Used your correction', '✓ మీ సవరణ తీసుకున్నాం', '✓ आपका सुधार ले लिया'],
    add_other: ['＋ Add someone else to this day…', '＋ ఈ రోజుకి ఇంకొకరిని చేర్చండి…', '＋ इस दिन में किसी और को जोड़ें…'],
    discard: ['Discard', 'రద్దు', 'रद्द करें'],
    confirm: ['✅ Confirm & make receipts', '✅ నిర్ధారించి రసీదులు తయారుచేయి', '✅ पक्का करें और रसीदें बनाएँ'],
    saving: ['Saving…', 'సేవ్ అవుతోంది…', 'सेव हो रहा है…'],
    hear_back: ['🔊 Hear it back', '🔊 మళ్ళీ వినండి', '🔊 फिर से सुनें'],
    heard_title: ['What I understood', 'నేను అర్థం చేసుకున్నది', 'मैंने जो समझा'],

    saved: ['Saved — {0} receipts ready', 'సేవ్ అయింది — {0} రసీదులు సిద్ధం', 'सेव हो गया — {0} रसीदें तैयार'],
    speak_another: ['🎙️ Speak another', '🎙️ ఇంకొకటి చెప్పండి', '🎙️ और बोलिए'],
    saved_hint: ['Play each receipt to the worker in their language, or send it on WhatsApp. They answer ✅ or ❌.', 'ప్రతి రసీదు కూలీకి వారి భాషలో వినిపించండి, లేదా WhatsApp లో పంపండి. వారు ✅ లేదా ❌ తో జవాబిస్తారు.', 'हर रसीद मज़दूर को उनकी भाषा में सुनाइए, या WhatsApp पर भेजिए। वे ✅ या ❌ से जवाब देंगे।'],
    play: ['🔊 Play', '🔊 వినిపించు', '🔊 सुनाएँ'],
    worker_view: ['📱 Worker view', '📱 కూలీ స్క్రీన్', '📱 मज़दूर स्क्रीन'],
    copy_link: ['Copy link', 'లింక్ కాపీ', 'लिंक कॉपी'],
    balance: ['balance', 'బాకీ', 'बकाया'],
    st_correct: ['✔ correct', '✔ సరి అన్నారు', '✔ सही बताया'],
    st_wrong: ['✖ says wrong', '✖ తప్పు అన్నారు', '✖ गलत बताया'],
    st_void: ['cancelled', 'రద్దు', 'रद्द'],
    st_wait: ['waiting', 'ఎదురుచూస్తోంది', 'इंतज़ार'],
    link_copied: ['Link copied', 'లింక్ కాపీ అయింది', 'लिंक कॉपी हो गया'],

    add_worker_title: ['Add a worker', 'కూలీని చేర్చండి', 'मज़दूर जोड़ें'],
    just_say: ['Just say it:', 'చెప్పండి చాలు:', 'बस बोलिए:'],
    just_say_rest: ['name, their language, daily wage', 'పేరు, వారి భాష, రోజు కూలి', 'नाम, उनकी भाषा, रोज़ की मज़दूरी'],
    eg: ['e.g.', 'ఉదా:', 'जैसे:'],
    f_name: ['Name', 'పేరు', 'नाम'],
    f_lang: ['Their language', 'వారి భాష', 'उनकी भाषा'],
    f_wage: ['Wage per day ₹', 'రోజు కూలి ₹', 'रोज़ की मज़दूरी ₹'],
    f_phone: ['Phone (WhatsApp) number', 'ఫోన్ (WhatsApp) నంబర్', 'फ़ोन (WhatsApp) नंबर'],
    add_worker_btn: ['＋ Add worker', '＋ కూలీని చేర్చు', '＋ मज़दूर जोड़ें'],
    workers: ['Workers', 'కూలీలు', 'मज़दूर'],
    total_due: ['Total due:', 'మొత్తం బాకీ:', 'कुल बकाया:'],
    adv_recover: ['advance to recover', 'రావాల్సిన అడ్వాన్స్', 'वसूलना बाकी एडवांस'],
    due_worker: ['due to worker', 'కూలీకి ఇవ్వాల్సింది', 'मज़दूर को देना है'],
    settled: ['settled', 'లెక్క సరి', 'हिसाब बराबर'],
    n_days: ['{0} days', '{0} రోజులు', '{0} दिन'],
    n_waiting: ['{0} waiting', '{0} ఎదురుచూపు', '{0} इंतज़ार में'],
    n_disputed: ['{0} disputed', '{0} అభ్యంతరం', '{0} आपत्ति'],
    added: ['{0} added ✓', '{0} చేర్చబడ్డారు ✓', '{0} जुड़ गए ✓'],
    check_add: ['Check the details and tap Add', 'వివరాలు చూసి “చేర్చు” నొక్కండి', 'जानकारी देखकर “जोड़ें” दबाइए'],

    all_workers: ['← All workers', '← అందరు కూలీలు', '← सभी मज़दूर'],
    days_worked: ['days worked', 'పని రోజులు', 'काम के दिन'],
    earned: ['earned', 'సంపాదన', 'कमाई'],
    advances: ['advances', 'అడ్వాన్సులు', 'एडवांस'],
    paid_l: ['paid', 'ఇచ్చింది', 'दिया'],
    pay_now: ['Pay now ₹', 'ఇప్పుడు ఇవ్వండి ₹', 'अभी दें ₹'],
    record_pay: ['💸 Record payment & send receipt', '💸 చెల్లింపు నమోదు చేసి రసీదు పంపు', '💸 भुगतान दर्ज करें और रसीद भेजें'],
    receipts: ['Receipts', 'రసీదులు', 'रसीदें'],
    no_receipts: ['No receipts yet.', 'ఇంకా రసీదులు లేవు.', 'अभी कोई रसीद नहीं।'],
    ledger: ['Ledger', 'ఖాతా', 'खाता'],
    date: ['Date', 'తేదీ', 'तारीख'],
    what: ['What', 'వివరం', 'क्या'],
    amount: ['Amount', 'మొత్తం', 'रकम'],
    nothing: ['Nothing yet', 'ఇంకా ఏమీ లేదు', 'अभी कुछ नहीं'],
    edit: ['Edit', 'సవరించు', 'बदलें'],
    alias_f: ['Name as you say it', 'మీరు పిలిచే పేరు', 'जैसे आप नाम बोलते हैं'],
    status: ['Status', 'స్థితి', 'स्थिति'],
    working: ['Working', 'పనిలో ఉన్నారు', 'काम पर'],
    left: ['Left', 'వెళ్ళిపోయారు', 'छोड़ दिया'],
    save: ['Save', 'సేవ్', 'सेव करें'],
    saved_t: ['Saved', 'సేవ్ అయింది', 'सेव हो गया'],
    pay_saved: ['Payment saved — receipt ready', 'చెల్లింపు నమోదైంది — రసీదు సిద్ధం', 'भुगतान दर्ज — रसीद तैयार'],
    full_day: ['Full day', 'పూర్తి రోజు', 'पूरा दिन'],
    half_day: ['Half day', 'సగం రోజు', 'आधा दिन'],
    payment: ['Payment', 'చెల్లింపు', 'भुगतान'],

    days_title: ['Days', 'రోజులు', 'दिन'],
    days_sub: ['Every day you spoke, exactly as you said it, and how each worker answered.', 'మీరు చెప్పిన ప్రతి రోజు — మీ మాటల్లోనే — ప్రతి కూలీ ఇచ్చిన జవాబుతో.', 'हर दिन जो आपने बोला — आपके ही शब्दों में — और हर मज़दूर का जवाब।'],
    n_correct: ['{0} correct', '{0} సరి', '{0} सही'],
    n_wrong: ['{0} wrong', '{0} తప్పు', '{0} गलत'],
    cancel_day: ['Cancel this day', 'ఈ రోజు రద్దు చేయి', 'यह दिन रद्द करें'],
    cancelled: ['Cancelled', 'రద్దు అయింది', 'रद्द'],
    confirm_cancel: ['Cancel this whole day? Its entries will not count.', 'ఈ రోజంతా రద్దు చేయాలా? ఇందులోని లెక్కలు లెక్కలోకి రావు.', 'पूरा दिन रद्द करें? इसकी एंट्री नहीं गिनी जाएँगी।'],
    no_days: ['No days yet.', 'ఇంకా రోజులు లేవు.', 'अभी कोई दिन नहीं।'],

    settings: ['Settings', 'సెట్టింగ్స్', 'सेटिंग्स'],
    your_name: ['Your name', 'మీ పేరు', 'आपका नाम'],
    your_lang: ['Your language', 'మీ భాష', 'आपकी भाषा'],
    lang_note: ['The screens and voice input both follow this language.', 'స్క్రీన్లు, వాయిస్ రెండూ ఈ భాషలోనే.', 'स्क्रीन और आवाज़ दोनों इसी भाषा में।'],
    services: ['Voice & AI services', 'వాయిస్ & AI సేవలు', 'आवाज़ और AI सेवाएँ'],
    services_sub: ['Bolo Hisaab works fully without any keys. Keys only add optional upgrades.', 'బోలో హిసాబ్ ఏ key లేకుండానే పూర్తిగా పనిచేస్తుంది. Keys అదనపు సదుపాయాలకు మాత్రమే.', 'बोलो हिसाब बिना किसी key के पूरा चलता है। Keys सिर्फ़ अतिरिक्त सुविधाओं के लिए हैं।'],
    ready: ['Ready', 'సిద్ధం', 'तैयार'],
    not_avail: ['Not available', 'అందుబాటులో లేదు', 'उपलब्ध नहीं'],
    on: ['On', 'ఆన్', 'चालू'],
    voice_input: ['Voice input (browser speech recognition)', 'వాయిస్ ఇన్‌పుట్ (బ్రౌజర్)', 'आवाज़ इनपुट (ब्राउज़र)'],
    builtin_parser: ['Built-in multilingual parser', 'అంతర్నిర్మిత బహుభాషా పార్సర్', 'बिल्ट-इन बहुभाषी पार्सर'],
    voices: ['Voices on this device', 'ఈ పరికరంలో ఉన్న గొంతులు', 'इस डिवाइस पर आवाज़ें'],
    voices_note: ['If a language shows —, this browser cannot read it aloud. Use Microsoft Edge or an Android phone; the text still shows.', '— ఉన్న భాషను ఈ బ్రౌజర్ చదవలేదు. Microsoft Edge లేదా Android ఫోన్ వాడండి; టెక్స్ట్ మాత్రం కనిపిస్తుంది.', 'जिस भाषा के आगे — है, उसे यह ब्राउज़र पढ़ नहीं सकता। Microsoft Edge या Android फ़ोन इस्तेमाल करें; टेक्स्ट फिर भी दिखेगा।'],
    demo: ['Demo data', 'డెమో డేటా', 'डेमो डेटा'],
    reset_demo: ['Reset to demo workers', 'డెమో కూలీలతో మళ్ళీ మొదలుపెట్టు', 'डेमो मज़दूरों से फिर शुरू करें'],
    start_empty: ['Start empty', 'ఖాళీగా మొదలుపెట్టు', 'खाली शुरू करें'],
    confirm_reset: ['Replace all data with the demo workers?', 'మొత్తం డేటాను డెమో కూలీలతో మార్చాలా?', 'सारा डेटा डेमो मज़दूरों से बदलें?'],
    confirm_clear: ['Delete everything and start empty?', 'అంతా తొలగించి ఖాళీగా మొదలుపెట్టాలా?', 'सब मिटाकर खाली शुरू करें?'],
    demo_loaded: ['Demo data loaded', 'డెమో డేటా లోడ్ అయింది', 'डेमो डेटा लोड हो गया'],
    cleared: ['All data cleared', 'డేటా అంతా తొలగించబడింది', 'सारा डेटा मिट गया'],

    say_first: ['Say or type something first.', 'ముందు ఏదైనా చెప్పండి లేదా టైప్ చేయండి.', 'पहले कुछ बोलिए या टाइप कीजिए।'],
    mic_blocked: ['Microphone is blocked. Allow it from the address bar, or tap ⌨️ to type.', 'మైక్ బ్లాక్ అయింది. అడ్రస్ బార్‌లో అనుమతించండి, లేదా ⌨️ నొక్కి టైప్ చేయండి.', 'माइक ब्लॉक है। एड्रेस बार से अनुमति दें, या ⌨️ दबाकर टाइप करें।'],
    no_speech: ['Did not hear anything. Try again, a little closer to the mic.', 'ఏమీ వినిపించలేదు. మైక్ దగ్గరగా మళ్ళీ చెప్పండి.', 'कुछ सुनाई नहीं दिया। माइक के पास फिर बोलिए।'],
    net: ['Voice input needs internet.', 'వాయిస్‌కు ఇంటర్నెట్ కావాలి.', 'आवाज़ के लिए इंटरनेट चाहिए।'],
    lang_unsupported: ['This browser cannot listen in that language. Try Chrome or Edge, or type.', 'ఈ బ్రౌజర్ ఆ భాష వినలేదు. Chrome లేదా Edge వాడండి, లేదా టైప్ చేయండి.', 'यह ब्राउज़र उस भाषा में नहीं सुन सकता। Chrome या Edge आज़माइए, या टाइप करें।'],
    voice_err: ['Voice input error: ', 'వాయిస్ లోపం: ', 'आवाज़ में गड़बड़: '],
    no_voice: ['This browser has no {0} voice. Open in Microsoft Edge or on an Android phone to hear it — the text is on screen.', 'ఈ బ్రౌజర్‌లో {0} గొంతు లేదు. వినడానికి Microsoft Edge లేదా Android ఫోన్ వాడండి — టెక్స్ట్ స్క్రీన్‌పై ఉంది.', 'इस ब्राउज़र में {0} आवाज़ नहीं है। सुनने के लिए Microsoft Edge या Android फ़ोन इस्तेमाल करें — टेक्स्ट स्क्रीन पर है।'],
    error: ['Something went wrong', 'ఏదో తప్పు జరిగింది', 'कुछ गड़बड़ हो गई'],
    reload: ['Reload', 'మళ్ళీ లోడ్ చేయి', 'फिर से लोड करें'],
  };

  // ---------- spoken read-back of what was understood ----------
  const RB = {
    en: {
      start: "Here's what I understood.",
      full: 'full day', half: 'half day', absent: 'absent', days: (n) => `${n} days`,
      adv: (a) => `advance ${a} rupees`, pay: (a) => `paid ${a} rupees`, acres: (n) => `${n} acres`,
      end: 'If this is right, press confirm.', none: 'I did not recognise any worker. Please try again.',
    },
    te: {
      start: 'నేను అర్థం చేసుకున్నది.',
      full: 'పూర్తి రోజు', half: 'సగం రోజు', absent: 'రాలేదు', days: (n) => `${n} రోజులు`,
      adv: (a) => `అడ్వాన్స్ ${a} రూపాయలు`, pay: (a) => `చెల్లింపు ${a} రూపాయలు`, acres: (n) => `${n} ఎకరాలు`,
      end: 'సరైతే నిర్ధారించండి.', none: 'ఏ కూలీ పేరూ గుర్తించలేదు. దయచేసి మళ్ళీ చెప్పండి.',
    },
    hi: {
      start: 'मैंने यह समझा।',
      full: 'पूरा दिन', half: 'आधा दिन', absent: 'नहीं आया', days: (n) => `${n} दिन`,
      adv: (a) => `एडवांस ${a} रुपये`, pay: (a) => `भुगतान ${a} रुपये`, acres: (n) => `${n} एकड़`,
      end: 'सही है तो पक्का कीजिए।', none: 'कोई मज़दूर पहचाना नहीं गया। फिर से बोलिए।',
    },
  };

  function uiLang(lang) { return UI_LANGS.includes(lang) ? lang : 'en'; }

  function t(lang, key, ...args) {
    const row = S[key];
    if (!row) return key;
    const i = { en: 0, te: 1, hi: 2 }[uiLang(lang)];
    let s = row[i] || row[0];
    args.forEach((a, k) => { s = s.split('{' + k + '}').join(a); });
    return s;
  }

  /** items: [{name, work, advance, payment}] → array of sentences */
  function readBack(lang, items) {
    const r = RB[uiLang(lang)];
    if (!items.length) return [r.none];
    // Workers with exactly the same day are read together in one line:
    // "Raju, Suresh, Murugan: daily wage, full day." — short, even when "everyone came".
    const groups = new Map();
    for (const it of items) {
      const parts = [];
      if (it.workName && it.work !== 0) parts.push(it.workName);
      if (it.acres) { parts.push(r.acres(it.acres)); }
      else if (it.work === 0) parts.push(r.absent);
      else if (it.work === 0.5) parts.push(r.half);
      else if (it.work === 1) parts.push(r.full);
      else if (it.work > 1) parts.push(r.days(it.work));
      if (it.advance) parts.push(r.adv(it.advance));
      if (it.payment) parts.push(r.pay(it.payment));
      if (!parts.length) continue;
      const key = parts.join(', ');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(it.name);
    }
    const lines = [r.start];
    for (const [key, names] of groups) lines.push(`${names.join(', ')}: ${key}.`);
    lines.push(r.end);
    return lines;
  }

  return { t, readBack, uiLang, UI_LANGS, keys: Object.keys(S) };
});
