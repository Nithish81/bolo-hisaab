/*
 * Bolo Hisaab — spoken-day parser (works with no API keys).
 *
 * Takes what the employer said (in any Indian script or in English/Latin
 * letters) and turns it into per-worker entries:
 *   work: 1 (full day) | 0.5 (half day) | 0 (absent) | N days | null (not said)
 *   advance: rupees, payment: rupees
 *
 * How it works:
 *   1. Transliterate any Indic script to rough Latin. All the main Indic
 *      Unicode blocks share the same layout, so one table covers Telugu,
 *      Hindi, Marathi, Tamil, Kannada, Bengali, Gujarati, Punjabi, Odia, Malayalam.
 *   2. Normalise spelling (aa→a, sh→s, double letters...) so "Ramesh",
 *      "रमेश" and "రమేష్" all become the same key.
 *   3. Classify each word: worker name / keyword (half, advance, paid...) / number.
 *   4. Walk the words in order: names collect into a group, the words that
 *      follow describe that group.
 *
 * Runs in the browser (window.BoloParser) and in Node (require) for tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoloParser = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- 1. Indic → Latin transliteration ----------
  // Offsets inside each 128-codepoint Indic block.
  const VOWELS = {
    0x05: 'a', 0x06: 'aa', 0x07: 'i', 0x08: 'ii', 0x09: 'u', 0x0a: 'uu', 0x0b: 'ru',
    0x0d: 'e', 0x0e: 'e', 0x0f: 'e', 0x10: 'ai', 0x11: 'o', 0x12: 'o', 0x13: 'o', 0x14: 'au',
  };
  const CONSONANTS = {
    0x15: 'k', 0x16: 'kh', 0x17: 'g', 0x18: 'gh', 0x19: 'ng',
    0x1a: 'ch', 0x1b: 'chh', 0x1c: 'j', 0x1d: 'jh', 0x1e: 'ny',
    0x1f: 't', 0x20: 'th', 0x21: 'd', 0x22: 'dh', 0x23: 'n',
    0x24: 't', 0x25: 'th', 0x26: 'd', 0x27: 'dh', 0x28: 'n', 0x29: 'n',
    0x2a: 'p', 0x2b: 'ph', 0x2c: 'b', 0x2d: 'bh', 0x2e: 'm',
    0x2f: 'y', 0x30: 'r', 0x31: 'r', 0x32: 'l', 0x33: 'l', 0x34: 'zh', 0x35: 'v',
    0x36: 'sh', 0x37: 'sh', 0x38: 's', 0x39: 'h',
    0x58: 'q', 0x59: 'kh', 0x5a: 'g', 0x5b: 'z', 0x5c: 'd', 0x5d: 'dh', 0x5e: 'f', 0x5f: 'y',
  };
  const MATRAS = {
    0x3e: 'aa', 0x3f: 'i', 0x40: 'ii', 0x41: 'u', 0x42: 'uu', 0x43: 'ru', 0x44: 'ru',
    0x45: 'e', 0x46: 'e', 0x47: 'e', 0x48: 'ai', 0x49: 'o', 0x4a: 'o', 0x4b: 'o', 0x4c: 'au',
  };
  const VIRAMA = 0x4d;
  // Blocks: Devanagari 0900 .. Malayalam 0D00. North-Indian scripts drop the
  // inherent "a" in speech (schwa deletion), south-Indian ones mark it with virama.
  const BLOCKS = [0x0900, 0x0980, 0x0a00, 0x0a80, 0x0b00, 0x0b80, 0x0c00, 0x0c80, 0x0d00];
  const SCHWA_DELETING = new Set([0x0900, 0x0980, 0x0a00, 0x0a80]);

  function blockOf(cp) {
    for (const b of BLOCKS) if (cp >= b && cp < b + 0x80) return b;
    return -1;
  }

  function transliterateWord(word) {
    const chars = Array.from(word.replace(/[‌‍]/g, ''));
    let block = -1;
    // units: {t:'c'|'v'|'x', s: string, inherent: bool}
    const units = [];
    for (let i = 0; i < chars.length; i++) {
      const cp = chars[i].codePointAt(0);
      const b = blockOf(cp);
      if (b < 0) { units.push({ t: 'x', s: chars[i].toLowerCase() }); continue; }
      block = b;
      const off = cp - b;
      if (CONSONANTS[off]) {
        units.push({ t: 'c', s: CONSONANTS[off], inherent: true });
      } else if (MATRAS[off]) {
        const last = units[units.length - 1];
        if (last && last.t === 'c') { last.inherent = false; last.matra = MATRAS[off]; }
        else units.push({ t: 'v', s: MATRAS[off] });
      } else if (off === VIRAMA) {
        const last = units[units.length - 1];
        if (last && last.t === 'c') last.inherent = false;
      } else if (VOWELS[off]) {
        units.push({ t: 'v', s: VOWELS[off] });
      } else if (off === 0x01 || off === 0x02) { // candrabindu / anusvara
        units.push({ t: 'x', s: 'n', nasal: true });
      } else if (off === 0x03) {
        units.push({ t: 'x', s: 'h' });
      } else if (off >= 0x66 && off <= 0x6f) { // Indic digits
        units.push({ t: 'x', s: String(off - 0x66) });
      }
      // nukta, accents etc. are skipped
    }
    if (block < 0) return word.toLowerCase();

    if (SCHWA_DELETING.has(block)) {
      // Word-final schwa: रमेश → ramesh, not ramesha
      for (let i = units.length - 1; i >= 0; i--) {
        if (units[i].t === 'c') { if (units[i].inherent && i === units.length - 1) units[i].inherent = false; break; }
        if (!units[i].nasal) break;
      }
      // Medial schwa: V C(a) C V → drop the a   (एडवांस → edvaans)
      const hasVowel = (u) => u && (u.t === 'v' || (u.t === 'c' && (u.inherent || u.matra)));
      for (let i = 1; i < units.length - 1; i++) {
        const u = units[i];
        if (u.t !== 'c' || !u.inherent) continue;
        const prev = units[i - 1];
        const next = units[i + 1];
        if (hasVowel(prev) && next && next.t === 'c' && hasVowel(next) && i + 1 !== units.length - 1) {
          u.inherent = false;
        }
      }
    }
    // Anusvara at word end sounds like "m" (సగం → sagam)
    const lastU = units[units.length - 1];
    if (lastU && lastU.nasal && !SCHWA_DELETING.has(block)) lastU.s = 'm';

    return units.map((u) => {
      if (u.t === 'c') return u.s + (u.matra || (u.inherent ? 'a' : ''));
      return u.s;
    }).join('');
  }

  // ---------- 2. Spelling normalisation ----------
  function norm(latin) {
    let s = String(latin).toLowerCase().replace(/[^a-z0-9]/g, '');
    s = s.replace(/ph/g, 'f').replace(/f/g, 'p')
      .replace(/w/g, 'v').replace(/z/g, 'j').replace(/q/g, 'k').replace(/x/g, 'ks')
      .replace(/ck/g, 'k').replace(/ee/g, 'i').replace(/oo/g, 'u')
      .replace(/([kgcjtdpbs])h/g, '$1')
      .replace(/y$/g, 'i');
    s = s.replace(/([a-z])\1+/g, '$1'); // collapse doubled letters: aa→a, cc→c, ll→l (not digits)
    return s;
  }

  function wordKey(word) { return norm(transliterateWord(word)); }

  // ---------- 3. Keyword lists (written naturally, normalised at load) ----------
  const KW = {
    all: { exact: ['all', 'sab', 'sabko', 'sabke', 'sabka', 'sabako', 'sabake', 'sabaka', 'sabhiko', 'sabiko', 'sabon', 'sabhi', 'everyone', 'sare', 'saare', 'sagle', 'sagale', 'sabai', 'sobai'],
      prefix: ['everyone', 'everybody', 'andaru', 'andaroo', 'andari', 'ellar', 'ellaar', 'migata', 'mittavaru'] },
    half: { exact: ['aadha', 'aadhe', 'aadhi', 'adha', 'ara', 'arai', 'ardha', 'ardhe', 'ardho', 'ardhek', 'ardhak'],
      prefix: ['half', 'sagam', 'sagan', 'sagaa'] },
    full: { exact: ['full', 'poora', 'pura', 'poore', 'pure', 'puri', 'purna', 'poorna', 'purti', 'poorti', 'puroo', 'puro', 'muzhu', 'pooru'],
      prefix: ['poorthi', 'purthi', 'mulu'] },
    present: { exact: ['came', 'come', 'aaya', 'aaye', 'aayi', 'aae', 'aaen', 'aai', 'aayaa', 'aala', 'aale', 'present', 'hajar', 'haajar', 'hazir', 'haazir', 'hajir', 'worked', 'kaam', 'pani'],
      prefix: ['vacc', 'vachh', 'vach', 'vacch', 'vandh', 'vanth', 'band', 'esech', 'eseche', 'chesad', 'chesar', 'chesin'] },
    absent: { exact: ['absent', 'leave', 'chutti', 'chhutti', 'off', 'sick', 'missing'],
      prefix: ['raledu', 'raaledu', 'raale', 'rale', 'selav', 'varal', 'varavil', 'barlil', 'barali', 'aseni', 'asheni', 'gairhaj', 'gerhaj'] },
    advance: { exact: ['uchal', 'agau', 'peshgi', 'agrim', 'upfront', 'munduga'],
      prefix: ['advan', 'adwan', 'edvan', 'edwan', 'adavan', 'edavan', 'mungad', 'munpan', 'munbana'] },
    payment: { exact: ['paid', 'pay', 'diya', 'diye', 'di', 'dile', 'dilo', 'dilam', 'ichanu', 'icchanu', 'ichchanu', 'icha', 'iccha', 'ichi', 'kotte', 'koduthen', 'kuduthen', 'koduthe', 'clear', 'settle', 'settled', 'given', 'gave'],
      prefix: ['payment', 'ichhan', 'icchan', 'ichan', 'chellin', 'cellin', 'koduth', 'kodut', 'kuduth', 'diyech', 'jeeth', 'jitam', 'tankh', 'mazdoori', 'majduri'] },
    acre: { exact: ['acre', 'acres', 'ekad', 'ekar', 'ekara', 'ekare', 'ekkar'], prefix: ['ekar', 'ekad', 'acre', 'ekkar', 'eker'] },
    days: { exact: ['rojuki', 'rojuku', 'rojukki', 'dinka', 'dinke', 'perday', 'daily', 'din', 'dina', 'day', 'days', 'roju', 'rojulu', 'rojul', 'naal', 'naalu', 'nal', 'dinam', 'divas', 'diwas', 'dibas', 'dibos'], prefix: [] },
    // Negations: "not came" = absent, "not 500" = cancel that number, "500 kaadu" = cancel
    neg: { exact: ['not', 'didnt', 'didn', 'dont', 'doesnt', 'wasnt', 'werent', 'couldnt', 'cannot', 'cant', 'never', 'nahi', 'nahin', 'nahii', 'naahi', 'nai', 'illa', 'illai', 'no', 'kaadu', 'kadu', 'kaadhu', 'alla', 'nako'], prefix: [] },
    // Self-corrections: what follows replaces what was said before
    fix: { exact: ['actually', 'sorry', 'correction', 'wait', 'instead', 'matlab', 'ante', 'balki'], prefix: ['correct'] },
    // "him / her / to him": refers to the last worker mentioned
    pronoun: { exact: ['him', 'her', 'he', 'she', 'them', 'they', 'usko', 'unko', 'usne', 'unhe', 'unhone', 'isko', 'atanu', 'ataniki', 'ataniki', 'atadu', 'aame', 'aameki', 'aamekii', 'vaadu', 'vaadiki', 'vadiki', 'aayana', 'aayanaki', 'avanukku', 'avalukku', 'avan', 'aval', 'avanige', 'avalige', 'tyala', 'tila'], prefix: [] },
    sep: { exact: ['and', 'aur', 'or', 'mariyu', 'inka', 'inkaa', 'tarvata', 'then', 'phir', 'matte', 'mattu', 'ebong', 'aani', 'also'], prefix: [] },
    except: { exact: ['except', 'excluding', 'expect', 'besides', 'tappa', 'thappa', 'tapa', 'chodkar', 'chhodkar', 'chodke', 'chhodke', 'siway', 'sivay', 'siwa', 'siva', 'alava', 'alawa'], prefix: [] },
    nobody: { exact: ['nobody', 'noone', 'none', 'koi', 'evaru', 'evvaru', 'yevaru', 'evaroo', 'evvaroo'], prefix: [] },
    rupee: { exact: ['rs', 'rupees', 'rupee', 'rupaye', 'rupaya', 'rupay', 'rupayalu', 'rupayi', 'rupai', 'taka', 'rupaai', 'rupa', 'inr'], prefix: [] },
  };
  const KWN = {};
  for (const k of Object.keys(KW)) {
    KWN[k] = { exact: new Set(KW[k].exact.map(norm)), prefix: KW[k].prefix.map(norm) };
  }
  function isKw(kind, key) {
    const d = KWN[kind];
    if (d.exact.has(key)) return true;
    return d.prefix.some((p) => key.length >= p.length && key.startsWith(p));
  }

  // ---------- Number words (English, Hindi, Telugu, a few others) ----------
  const NUM_UNITS = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
    ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, chhah: 6, saat: 7, aath: 8, nau: 9, das: 10,
    bees: 20, tees: 30, chalis: 40, pachas: 50, pachaas: 50,
    dedh: 1.5, dhai: 2.5,
    okati: 1, oka: 1, rendu: 2, moodu: 3, mudu: 3, naalugu: 4, nalugu: 4, aidu: 5, ayidu: 5, aaru: 6, edu: 7, enimidi: 8, tommidi: 9, padi: 10,
    iravai: 20, yabhai: 50, yabai: 50,
  };
  const NUM_MULT = {
    hundred: 100, sau: 100, vanda: 100, vandalu: 100, vandala: 100, vandha: 100, nooru: 100, nuru: 100,
    lakh: 100000, laakh: 100000, lakhs: 100000, thousand: 1000, hazaar: 1000, hajaar: 1000, hazar: 1000, hajar: 1000, veyyi: 1000, veyi: 1000, velu: 1000, vela: 1000, ayiram: 1000, savira: 1000, haajar: 1000,
  };
  // Every number 1–99 as people say it, written in their own script (keys come from wordKey,
  // so Telugu / Devanagari / Latin spellings of the same word meet).
  const NUM_NATIVE = {
    en: 'eleven 11 twelve 12 thirteen 13 fourteen 14 fifteen 15 sixteen 16 seventeen 17 eighteen 18 nineteen 19 forty 40',
    te: 'ఒకటి 1 ఒక 1 రెండు 2 మూడు 3 నాలుగు 4 ఐదు 5 అయిదు 5 ఆరు 6 ఏడు 7 ఎనిమిది 8 తొమ్మిది 9 పది 10 '
      + 'పదకొండు 11 పన్నెండు 12 పదమూడు 13 పద్నాలుగు 14 పదునాలుగు 14 పదిహేను 15 పదేను 15 పదిహేన 15 పదహారు 16 పదిహేడు 17 పదిహేను 15 పద్దెనిమిది 18 పందొమ్మిది 19 '
      + 'ఇరవై 20 ఇరవయ్ 20 ముప్పై 30 ముప్ఫై 30 ముప్పది 30 నలభై 40 నలబై 40 యాభై 50 యాబై 50 అరవై 60 డెబ్బై 70 డెభ్భై 70 ఎనభై 80 ఎనబై 80 తొంభై 90 తొంబై 90',
    hi: 'एक 1 दो 2 तीन 3 चार 4 पाँच 5 पांच 5 छह 6 छः 6 सात 7 आठ 8 नौ 9 दस 10 ग्यारह 11 बारह 12 तेरह 13 चौदह 14 पंद्रह 15 पन्द्रह 15 सोलह 16 सत्रह 17 अठारह 18 उन्नीस 19 '
      + 'बीस 20 इक्कीस 21 बाईस 22 तेईस 23 चौबीस 24 पच्चीस 25 छब्बीस 26 सत्ताईस 27 अट्ठाईस 28 उनतीस 29 तीस 30 इकतीस 31 बत्तीस 32 तैंतीस 33 चौंतीस 34 पैंतीस 35 छत्तीस 36 सैंतीस 37 अड़तीस 38 उनतालीस 39 '
      + 'चालीस 40 इकतालीस 41 बयालीस 42 तैंतालीस 43 चवालीस 44 पैंतालीस 45 छियालीस 46 सैंतालीस 47 अड़तालीस 48 उनचास 49 पचास 50 इक्यावन 51 बावन 52 तिरपन 53 चौवन 54 पचपन 55 छप्पन 56 सत्तावन 57 अट्ठावन 58 उनसठ 59 '
      // 60 (साठ) is left out on purpose: it reduces to the same key as सात (7) and साथ ("with")
      + 'इकसठ 61 बासठ 62 तिरसठ 63 चौंसठ 64 पैंसठ 65 छियासठ 66 सड़सठ 67 अड़सठ 68 उनहत्तर 69 सत्तर 70 इकहत्तर 71 बहत्तर 72 तिहत्तर 73 चौहत्तर 74 पचहत्तर 75 छिहत्तर 76 सतहत्तर 77 अठहत्तर 78 उन्यासी 79 '
      + 'अस्सी 80 इक्यासी 81 बयासी 82 तिरासी 83 चौरासी 84 पचासी 85 छियासी 86 सत्तासी 87 अट्ठासी 88 नवासी 89 नब्बे 90 इक्यानवे 91 बानवे 92 तिरानवे 93 चौरानवे 94 पचानवे 95 छियानवे 96 सत्तानवे 97 अट्ठानवे 98 निन्यानवे 99 '
      + 'डेढ़ 1.5 ढाई 2.5 सवा 1.25',
    // workers answer receipts in their own language: small tables (1–10, halves) for ta / kn / mr / bn
    ta: 'ஒன்று 1 ஒரு 1 இரண்டு 2 மூன்று 3 நான்கு 4 ஐந்து 5 ஆறு 6 ஏழு 7 எட்டு 8 ஒன்பது 9 பத்து 10 அரை 0.5 ஒன்றரை 1.5 இரண்டரை 2.5 மூன்றரை 3.5 நான்கரை 4.5',
    kn: 'ಒಂದು 1 ಎರಡು 2 ಮೂರು 3 ನಾಲ್ಕು 4 ಐದು 5 ಆರು 6 ಏಳು 7 ಎಂಟು 8 ಒಂಬತ್ತು 9 ಹತ್ತು 10 ಅರ್ಧ 0.5 ಒಂದೂವರೆ 1.5 ಎರಡೂವರೆ 2.5 ಮೂರೂವರೆ 3.5',
    mr: 'दोन 2 पाच 5 सहा 6 नऊ 9 दहा 10 दीड 1.5 अडीच 2.5',
    bn: 'এক 1 দুই 2 তিন 3 চার 4 পাঁচ 5 ছয় 6 সাত 7 আট 8 দশ 10 দেড় 1.5 আড়াই 2.5',
  };
  const NUM_MULT_NATIVE = 'వంద 100 వందలు 100 వందల 100 నూరు 100 నూట 100 వెయ్యి 1000 వేయి 1000 వేలు 1000 వేల 1000 లక్ష 100000 లక్షలు 100000 లక్షల 100000 '
    + 'सौ 100 हज़ार 1000 हजार 1000 लाख 100000 நூறு 100 ஆயிரம் 1000 ನೂರು 100 ಸಾವಿರ 1000 शंभर 100 একশো 100 হাজার 1000';
  const NUM_UNITS_N = new Map(Object.entries(NUM_UNITS).map(([k, v]) => [norm(k), v]));
  const NUM_MULT_N = new Map(Object.entries(NUM_MULT).map(([k, v]) => [norm(k), v]));
  const pairs = (str) => { const a = str.trim().split(/\s+/), out = []; for (let i = 0; i + 1 < a.length; i += 2) out.push([a[i], Number(a[i + 1])]); return out; };
  // keys that exist only in native scripts: a Latin word with the same key is English, not a number ("this" ≠ तीस)
  const NATIVE_ONLY = new Set();
  for (const [lang, list] of Object.entries(NUM_NATIVE)) for (const [w, v] of pairs(list)) { const k = wordKey(w); if (k && !NUM_UNITS_N.has(k)) { NUM_UNITS_N.set(k, v); if (lang !== 'en') NATIVE_ONLY.add(k); } }
  // English words that sound like romanised number words
  const EN_FILLER = new Set(['of', 'on', 'in', 'at', 'to', 'a', 'an', 'the', 'is', 'was', 'for', 'so', 'by', 'it', 'he\'s', 'did', 'do', 'does']);
  const EN_NOT_NUM = new Set(['this', 'these', 'paddy', 'do', 'does', 'tin', 'char', 'did', 'oka', 'ara', 'edu', 'padi']);
  for (const [w, v] of pairs(NUM_MULT_NATIVE)) { const k = wordKey(w); if (k && !NUM_MULT_N.has(k)) NUM_MULT_N.set(k, v); }
  const SADHE = new Set(['sadhe', 'saade', 'sade', 'saadhe'].map(norm).concat([wordKey('साढ़े'), wordKey('साढे')]));
  // Spoken endings vary a lot (vandalu, vandala, vandalo, vandhaloo...), so match by stem too
  const MULT_STEMS = [['vand', 100], ['nur', 100], ['hundred', 100], ['veyi', 1000], ['vel', 1000], ['hajar', 1000], ['hajaar', 1000], ['thousand', 1000], ['ayira', 1000], ['savir', 1000]]
    .map(([k, v]) => [norm(k), v]);
  function multValue(key) {
    if (NUM_MULT_N.has(key)) return NUM_MULT_N.get(key);
    for (const [stem, v] of MULT_STEMS) if (key.startsWith(stem) && key.length <= stem.length + 4) return v;
    return 0;
  }
  // "renduvandalu" / "paanchsau" written as one word → [2, 100]
  function splitCompound(key) {
    for (const [u, uv] of NUM_UNITS_N) {
      if (u.length >= 2 && key.startsWith(u) && key.length > u.length) {
        const m = multValue(key.slice(u.length));
        if (m) return { unit: uv, mult: m };
      }
    }
    return null;
  }

  // ---------- Fuzzy matching ----------
  function lev(a, b) {
    if (a === b) return 0;
    const m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    let prev = new Array(n + 1);
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[n];
  }
  function similarity(a, b) {
    const L = Math.max(a.length, b.length);
    return L ? 1 - lev(a, b) / L : 1;
  }

  // Case suffixes added to names: రమేష్‌కి, Ramesh-ko, Rajuku ...
  const NAME_SUFFIXES = ['ku', 'ki', 'ke', 'ko', 'ni', 'nu', 'ne', 'la', 'ge', 'ke', 'ka', 'kku', 'ukku', 'kke', 'ige', 'na', 'ra', 'garu', 'gaaru', 'ji', 'bhai', 'anna', 'akka'];

  function buildNameIndex(workers) {
    const idx = [];
    for (const w of workers) {
      const forms = [w.name].concat(w.aliases || []);
      const keys = new Set();
      for (const f of forms) {
        if (!f) continue;
        const parts = String(f).trim().split(/\s+/);
        keys.add(parts.map(wordKey).join(''));
        keys.add(wordKey(parts[0]));
      }
      idx.push({ id: w.id, name: w.name, keys: Array.from(keys).filter((k) => k.length >= 2) });
    }
    return idx;
  }

  function matchName(key, index) {
    let best = null;
    for (const w of index) {
      for (const k of w.keys) {
        let score = 0;
        if (key === k) score = 1;
        else if (key.startsWith(k) && k.length >= 3) {
          const rest = key.slice(k.length);
          if (rest.length <= 4 && (rest.length <= 2 || NAME_SUFFIXES.some((s) => norm(s) === rest))) score = 0.95;
        }
        if (!score && k.length >= 4 && key.length >= 3) {
          const sim = similarity(key, k);
          if (sim >= 0.75) score = sim * 0.9;
          // also try trimming a short suffix from the spoken word
          for (const s of NAME_SUFFIXES) {
            const ns = norm(s);
            if (key.endsWith(ns) && key.length - ns.length >= 3) {
              const sim2 = similarity(key.slice(0, -ns.length), k);
              if (sim2 >= 0.75) score = Math.max(score, sim2 * 0.88);
            }
          }
        }
        if (score && (!best || score > best.score)) best = { id: w.id, name: w.name, score };
      }
    }
    return best;
  }

  // ---------- 4. Tokenise + classify ----------
  function tokenize(text) {
    const out = [];
    text = String(text).replace(/(\d),(?=\d{2,3}\b)/g, '$1').replace(/(\p{L})-(?=\p{L})/gu, '$1 ')   // "twenty-five" → two words
      .replace(/(\d)\.(?=\d)/g, '$1\u0001');   // keep "2.5" whole (a dot between digits is a decimal point)
    // split on punctuation (kept as separators) and whitespace
    const re = /([,.;!?।॥\n]+)|([^\s,.;!?।॥\n]+)/g;
    let m;
    while ((m = re.exec(text))) {
      if (m[1]) { out.push({ raw: m[1], sep: true }); continue; }
      // split "500advance" / "₹500" / "Rs.500" into number + word
      const parts = m[2].replace(/[₹]/g, ' ').split(/(?<=[\d\u0001])(?=[^\d\u0001])|(?<=[^\d\u0001])(?=\d)/).filter((p) => p.trim());
      for (const p of parts) out.push({ raw: p.replace(/[^\p{L}\p{M}\p{N}\u0001]/gu, '').replace(/\u0001/g, '.') });
    }
    return out.filter((t) => t.sep || t.raw);
  }

  // ---------- crops & work types ----------
  // Verbs shared by many work names: "kottudu" (beating/doing), "dunnudu" (ploughing)…
  const GENERIC = new Set(['kottudu', 'kotudu', 'dunnudu', 'vesudu', 'tiyudu', 'tiyadam', 'erudu', 'chesudu', 'pani', 'kuli', 'chalana', 'karna', 'nikalna', 'wage', 'daily', 'work', 'roju', 'machine', 'mashin', 'buai', 'ghas', 'gadi'].map(norm));

  const GENERIC_VERB = ['tiyudu', 'tiyadam', 'tisudu', 'tisin', 'tisar', 'kotudu', 'kotad', 'kotar', 'dunudu', 'dunad', 'vesudu', 'vesar', 'vesad', 'chesudu', 'cesudu', 'karna', 'kiya', 'chalana'].map(norm);

  function buildWorkIndex(works, categories) {
    const idx = [];
    const add = (kind, id, text) => {
      String(text || '').split(/[\s,()]+/).filter(Boolean).forEach((w) => {
        const k = wordKey(w);
        if (k.length >= 3 && !GENERIC.has(k)) idx.push({ kind, id, key: k });
      });
    };
    for (const c of categories || []) if (c.id !== 'c_general') Object.values(c.names || {}).forEach((n) => add('crop', c.id, n));
    for (const k of works || []) {
      if (k.archived) continue;
      Object.values(k.names || {}).forEach((n) => add('work', k.id, n));
      (k.aliases || []).forEach((a) => add('work', k.id, a));
    }
    return idx;
  }

  function matchWork(key, workIndex) {
    let best = null;
    // English verb forms: sprayed / spraying / harrowed / ploughed → the base word
    const stem = /(ing|ed)$/.test(key) && key.length >= 6 ? key.replace(/(ing|ed)$/, '').replace(/i$/, 'i').replace(/y$/, 'i') : null;
    for (const e of workIndex) {
      let score = 0;
      if (key === e.key || (stem && stem === e.key)) score = 1;
      else if (e.key.length >= 4 && key.length > e.key.length && key.startsWith(e.key) && key.length - e.key.length <= 3) score = 0.9;
      else if (e.key.length >= 4 && key.startsWith(e.key) && GENERIC_VERB.some((g) => key.slice(e.key.length).startsWith(g))) score = 0.9; // కలుపుతీయుడు // పత్తిలో, नाटु-का (not "half" → हल)
      else if (e.key.length >= 5 && similarity(key, e.key) >= 0.8) score = 0.8;
      if (score && (!best || score > best.score || (score === best.score && e.kind === 'work'))) best = { kind: e.kind, id: e.id, score };
    }
    return best;
  }

  /** Default work for a crop: its first per-day work, else its first work. */
  function cropDefaultWork(catId, works) {
    const list = (works || []).filter((k) => k.catId === catId && !k.archived);
    return (list.find((k) => k.unit === 'day') || list[0] || {}).id || null;
  }

  function classify(tokens, nameIndex, workIndex) {
    for (const t of tokens) {
      if (t.sep) { t.kind = 'sep'; continue; }
      const key = wordKey(t.raw);
      t.key = key;
      if (/^\d+(\.\d+)?$/.test(t.raw)) { t.kind = 'num'; t.value = parseFloat(t.raw); continue; }
      if (/^\d+(\.\d+)?$/.test(key)) { t.kind = 'num'; t.value = parseFloat(key); continue; }
      const latin = /^[a-z]+$/i.test(t.raw);
      // A worker's exact name wins over everything else (so "Lakshmi" never reads as "lakh")
      const strong = matchName(key, nameIndex);
      if (strong && strong.score >= 0.95) { t.kind = 'name'; t.worker = strong; continue; }
      // साठ (60), सात (7) and साथ ("with") share one key; the Devanagari letter tells them apart
      if (/^साठ/.test(t.raw)) { t.kind = 'numword'; t.value = 60; continue; }
      if (/^साथ/.test(t.raw)) { t.kind = 'other'; continue; }
      if (SADHE.has(key)) { t.kind = 'numword'; t.value = 0; t.sadhe = true; continue; }
      if (NUM_UNITS_N.has(key) && !(latin && (NATIVE_ONLY.has(key) || EN_NOT_NUM.has(t.raw.toLowerCase())))) { t.kind = 'numword'; t.value = NUM_UNITS_N.get(key); continue; }
      // "వెయ్యిన్నర" = 1500 / "వందన్నర" = 150 (checked before the stem match below eats it as plain 1000)
      if (/nara$/.test(key) && key.length > 5 && multValue(key.slice(0, -4))) { t.kind = 'num'; t.value = multValue(key.slice(0, -4)) * 1.5; continue; }
      const mv = multValue(key);
      if (mv) { t.kind = 'mult'; t.value = mv; continue; }
      const comp = splitCompound(key);
      if (comp) { t.kind = 'num'; t.value = comp.unit * comp.mult; continue; }
      // "rendunnara" = two and a half; "ekarannara" = one and a half acres
      if (/nara$/.test(key) && key.length > 5) {
        const base = key.slice(0, -4);
        if (NUM_UNITS_N.has(base)) { t.kind = 'num'; t.value = NUM_UNITS_N.get(base) + 0.5; continue; }
        if (KWN.acre.prefix.some((p) => base.startsWith(p))) { t.kind = 'acre'; t.plusHalf = true; continue; }
      }
      // "మూడెకరాలు" (three-acres as one word) → 3 acres
      if (KWN.acre.prefix.some((ap) => key.includes(ap))) {
        let hit = null;
        for (const [u, uv] of NUM_UNITS_N) {
          for (const stem of [u, u.slice(0, -1)]) {
            if (stem.length >= 2 && key.startsWith(stem) && KWN.acre.prefix.some((ap) => key.slice(stem.length).startsWith(ap))) { hit = uv; break; }
          }
          if (hit) break;
        }
        if (hit) { t.kind = 'num'; t.value = hit; t.acreJoined = true; continue; }
      }
      const wk = workIndex && workIndex.length ? matchWork(key, workIndex) : null;
      if (wk && wk.score >= 0.9) { t.kind = wk.kind; t.workRef = wk.id; continue; }
      // Keywords before names, so "aaya" never matches a worker called Aaya by accident... unless exact
      const nm = matchName(key, nameIndex);
      if (nm && nm.score >= 0.95) { t.kind = 'name'; t.worker = nm; continue; }
      if (latin && EN_FILLER.has(t.raw.toLowerCase())) { t.kind = 'other'; continue; }
      let kw = null;
      for (const kind of ['sep', 'rupee', 'acre', 'days', 'neg', 'except', 'nobody', 'fix', 'pronoun', 'advance', 'payment', 'half', 'full', 'absent', 'present', 'all']) {
        if (isKw(kind, key)) { kw = kind; break; }
      }
      if (kw) { t.kind = kw; continue; }
      if (nm) { t.kind = 'name'; t.worker = nm; continue; }
      if (wk) { t.kind = wk.kind; t.workRef = wk.id; continue; }
      t.kind = 'other';
    }
    return tokens;
  }

  // Merge number words into numbers: "paanch sau" → 500, "rendu velu" → 2000
  function mergeNumbers(tokens) {
    const out = [];
    let i = 0;
    while (i < tokens.length) {
      const t = tokens[i];
      if (t.acreJoined) { out.push(t); i++; continue; }
      if (t.kind === 'num' || t.kind === 'numword' || t.kind === 'mult') {
        let total = 0, current = 0, j = i, raw = [], sadhe = false;
        while (j < tokens.length && ['num', 'numword', 'mult'].includes(tokens[j].kind)) {
          const u = tokens[j];
          if (u.kind === 'mult') {
            current = (current || 1) * u.value;
            if (u.value >= 1000) { total += current; current = 0; }
          } else if (u.kind === 'num' && ((current && u.value >= 100) || (total && !current && u.value >= 1000))) {
            break; // two separate numbers in a row: "500 700" (but "2 వేల 500" = 2500)
          } else if (u.sadhe) {
            sadhe = true;
          } else {
            current += u.value + (sadhe ? 0.5 : 0); sadhe = false;   // "साढ़े तीन सौ" = 350
          }
          raw.push(u.raw); j++;
        }
        // "three and a half" / "2 and half" → 3.5 / 2.5
        const lw = (k) => tokens[k] && String(tokens[k].raw || '').toLowerCase();
        let plus = 0;
        if (lw(j) === 'and' && lw(j + 1) === 'a' && tokens[j + 2] && tokens[j + 2].kind === 'half') { plus = 0.5; raw.push('and a half'); j += 3; }
        else if (lw(j) === 'and' && tokens[j + 1] && tokens[j + 1].kind === 'half') { plus = 0.5; raw.push('and half'); j += 2; }
        out.push({ kind: 'num', value: total + current + plus, raw: raw.join(' ') });
        i = j;
      } else { out.push(t); i++; }
    }
    return out;
  }

  // ---------- 5. Walk the words ----------
  // Fillers that are never a worker's name (used when guessing a new name)
  const NOT_NAMES = new Set(['tiyadam', 'tisindi', 'tisadu', 'tisaru', 'kotadu', 'kotaru', 'kotindi', 'dunadu', 'dunaru', 'vesaru', 'vesindi', 'chesaru', 'chesadu', 'chesindi', 'kiya', 'kia', 'kuda', 'kooda', 'bhi', 'kotaga', 'kottaga', 'kotta', 'kota', 'okame', 'okaame', 'okaru', 'okkaru', 'okadu', 'okkadu', 'ekuva', 'ekkuva', 'peru', 'pero', 'name', 'naam', 'nam', 'extra', 'new', 'naya', 'nayi', 'naye', 'ek', 'aurat', 'admi', 'manishi', 'mandi', 'log', 'vachindi', 'vacindi', 'count', 'consider', 'mark', 'make', 'put', 'treat', 'as', 'it', 'him', 'her', 'both', 'yes', 'hello', 'hi', 'note', 'record', 'add', 'save', 'write', 'sick', 'lunch', 'acre', 'acres', 'rupees', 'rupee', 'took', 'taken', 'take', 'borrowed', 'liya', 'liye', 'lie', 'lia', 'li', 'gave', 'give', 'pay', 'paid', 'please', 'also', 'worked', 'came', 'come', 'went', 'left', 'early', 'late', 'but', 'with', 'week', 'this', 'that', 'there', 'here', 'yesterday', 'tomorrow', 'today', 'yesterday', 'okay', 'ok', 'its', 'it', 'is', 'was', 'i', 'have', 'has', 'had', 'the', 'a', 'an', 'to', 'for', 'of', 'my', 'me', 'we', 'did', 'do', 'and', 'so', 'also', 'only', 'more', 'extra', 'just', 'then', 'came', 'work', 'day',
    'aaj', 'kal', 'ne', 'ko', 'ki', 'ka', 'ke', 'hai', 'tha', 'thi', 'maine', 'mene', 'main', 'ivala', 'ivvala', 'eeroju', 'ee', 'ninna', 'nenu', 'naa', 'ki', 'ku', 'gaaru', 'garu', 'inru', 'naan', 'indu', 'naanu', 'aamhi', 'mi', 'aami', 'aaj', 'ajke', 'kooli', 'kuli', 'majuri', 'wage', 'wages', 'money', 'paisa', 'paise', 'dabbulu', 'dabbu',
    'kottudu', 'dunnudu', 'vesudu', 'tiyudu', 'erudu', 'pani', 'lo', 'polam', 'chenu', 'khet', 'field', 'farm'].map(norm));

  const NEW_MARKERS = new Set(['kotaga', 'kottaga', 'kotta', 'kota', 'peru', 'new', 'naya', 'nayi', 'naye', 'extra', 'name', 'naam', 'nam'].map(norm));

  // "రవికి" (to Ravi) → "రవి": drop a Telugu case ending from an unknown name
  function baseName(raw) { return String(raw).replace(/(?<=[\u0C00-\u0C7F]{2})(కి|కు|కీ|ని|తో|ది)$/u, ''); }

  function displayName(raw) {
    const lat = transliterateWord(raw).replace(/aa/g, 'a').replace(/ii/g, 'i').replace(/uu/g, 'u').replace(/[^a-z]/gi, '');
    return lat ? lat.charAt(0).toUpperCase() + lat.slice(1).toLowerCase() : raw;
  }

  function parse(text, workers, opts) {
    opts = opts || {};
    const works = opts.works || [];
    const nameIndex = buildNameIndex(workers || []);
    const workIndex = buildWorkIndex(works, opts.categories);
    const tokens = mergeNumbers(classify(tokenize(String(text || '')), nameIndex, workIndex));
    let dayWorkId = null;
    const items = new Map(); // workerId -> item
    const unmatched = [];
    const newNames = [];
    let allPresent = false;
    let allAbsent = false;
    let lastGroup = [];
    let exceptNext = false;   // "everyone came except Lakshmi" → the names that follow were absent
    let wordsSinceName = 0;   // unknown words after the last name: "లక్ష్మి కలప మల్లేష్" = two clauses, not a pair

    const getItem = (w) => {
      if (!items.has(w.id)) items.set(w.id, { workerId: w.id, name: w.name, work: null, workId: null, acres: 0, advance: null, payment: null, flags: [], heard: [] });
      return items.get(w.id);
    };

    let group = [];      // matched workers in current clause
    let groupAll = false;
    let attrs = newAttrs();
    let snippet = [];
    let others = [];     // unrecognised words in this clause (possible new names)

    function newAttrs() { return { half: false, full: false, absent: false, present: false, advance: false, payment: false, days: null, amounts: [], any: false, pronoun: false, fix: false, workId: null, acres: 0 }; }

    function flush() {
      const a = attrs;
      let target = group;
      // "...I gave HIM 200" / "sorry, 300" → the worker just talked about
      if (!group.length && !groupAll && a.any && (a.pronoun || a.fix || !others.length) && lastGroup.length) target = lastGroup;

      if (!target.length && !groupAll && a.workId && !a.amounts.length && !a.acres && !others.some((o) => o.cap)) {
        dayWorkId = a.workId; // "ఈ రోజు పత్తిలో…" — the day's work for everyone
      } else if (!target.length && !groupAll) {
        if (a.any) {
          unmatched.push(snippet.join(' '));
          const ok = others.filter((o) => o.key.length >= 3 && !NOT_NAMES.has(o.key) && !/^\d/.test(o.key));
          // "Rahul and Priya came" → both; in Indian scripts (no capitals) only the first unknown word
          const caps = ok.filter((o) => o.cap);
          for (const cand of (caps.length ? caps : ok.slice(0, 1))) {
            if (!newNames.some((n) => n.key === cand.key)) newNames.push({ heard: baseName(cand.raw), name: displayName(baseName(cand.raw)), key: cand.key, snippet: snippet.join(' '), workId: a.workId || null });
          }
        }
      } else {
        let work = null;
        if (a.absent && !a.half && !a.full && a.days == null) work = 0;
        else if (a.half) work = 0.5;
        else if (a.days != null) work = a.days;
        else if (a.full || a.present) work = 1;
        else if (target === group && !a.amounts.length && !a.advance && !a.payment && !a.fix) work = 1; // just named → came

        if (a.acres && work === null) work = null; // per-acre work is paid by area
        if (groupAll) {
          if (work === 0) allAbsent = true;
          if (work !== 0 && work !== null) allPresent = work;
          else if (work === null && !a.amounts.length && !a.acres) allPresent = 1;
          if (a.workId) dayWorkId = a.workId;
        }
        // The last thing said wins: a later amount REPLACES an earlier one for the same worker.
        const amt = a.amounts.length ? a.amounts[a.amounts.length - 1] : null;
        for (const w of target) {
          const it = getItem(w);
          it.heard.push(snippet.join(' '));
          if (work !== null) it.work = work;
          if (a.workId) it.workId = a.workId;
          if (a.acres) { it.acres = a.acres; if (it.work === null) it.work = 1; }
          if (amt !== null) {
            if (a.advance) {
              it.advance = amt;
              // "Raju 500, no sorry, 600 advance" → the 500 was this advance, not a separate payment
              if (target !== group && it.flags.includes('amount-type-unclear')) { it.payment = null; it.flags = it.flags.filter((f) => f !== 'amount-type-unclear'); }
            }
            else if (a.payment) { it.payment = amt; it.flags = it.flags.filter((f) => f !== 'amount-type-unclear'); }
            else if (it.advance !== null && it.payment === null) it.advance = amt;   // correction of the advance just said
            else { it.payment = amt; if (!it.flags.includes('amount-type-unclear')) it.flags.push('amount-type-unclear'); }
            if (a.fix || target !== group) { if (!it.flags.includes('corrected')) it.flags.push('corrected'); }
          }
        }
        if (target.length) lastGroup = target;
        // "Gopal and Raju came" → offer Gopal as a new worker too (speech engines capitalise names)
        for (const o of others) {
          if (!o.cap || o.key.length < 3 || NOT_NAMES.has(o.key) || /^\d/.test(o.key)) continue;
          if (newNames.some((n) => n.key === o.key)) continue;
          newNames.push({ heard: baseName(o.raw), name: displayName(baseName(o.raw)), key: o.key, snippet: snippet.join(' ') });
        }
      }
      group = []; groupAll = false; attrs = newAttrs(); snippet = []; others = [];
    }

    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (t.kind === 'sep') { if (attrs.any) flush(); if (!/^[a-z]+$/i.test(t.raw)) exceptNext = false; continue; }
      if (t.kind === 'name') {
        if (attrs.any || groupAll || (group.length && wordsSinceName > 0)) flush();
        wordsSinceName = 0;
        if (!group.some((g) => g.id === t.worker.id)) group.push(t.worker);
        if (exceptNext) { attrs.absent = true; attrs.any = true; }
        if (t.worker.score < 0.9 && /^[A-Z][a-z]+$/.test(t.raw) && !newNames.some((n) => n.key === t.key)) newNames.push({ heard: t.raw, name: displayName(t.raw), key: t.key, snippet: t.raw });
        snippet.push(t.raw);
        continue;
      }
      if (t.kind === 'except') {
        snippet.push(t.raw);
        // "సురేష్ తప్ప" / "लक्ष्मी को छोड़कर": the names just said were absent
        if (group.length && !groupAll) { attrs.absent = true; attrs.any = true; attrs.present = false; flush(); }
        else { if (attrs.any || groupAll) flush(); exceptNext = true; }
        continue;
      }
      if (t.kind === 'nobody') {
        if (attrs.any || group.length) flush();
        groupAll = true; attrs.absent = true; attrs.any = true; snippet.push(t.raw); continue;
      }
      if (t.kind === 'all') {
        if (attrs.any || group.length) flush();
        groupAll = true; snippet.push(t.raw); continue;
      }
      snippet.push(t.raw);
      if (t.kind === 'neg') {
        // "not 500" / "nahi 500" → that number is being cancelled
        // Only English "not" negates the NEXT number ("not 500"). kaadu / nahi / alla come
        // after the number in Indian languages ("500 kaadu"), handled at the number itself;
        // before a number they mean "no, it's 200" → a correction.
        const n1 = tokens[i + 1], n2 = tokens[i + 2];
        const nextNum = n1 && n1.kind === 'num' ? n1 : (n1 && n2 && n2.kind === 'num' && ['rupee', 'other'].includes(n1.kind) ? n2 : null);
        if (nextNum) {
          if (t.key === norm('not')) nextNum.cancelled = true;
          attrs.fix = true; continue;
        }
        // "నహీ / kaadu / no" with no worker named yet in this clause = "no, I mean…" (a correction),
        // not "didn't come": "కాదు, రమేష్ కి 200 అడ్వాన్స్"
        if (!group.length && !groupAll && !attrs.pronoun) { attrs.fix = true; continue; }
        attrs.absent = true; attrs.any = true; continue;
      }
      if (t.kind === 'fix') { attrs.fix = true; continue; }
      if (t.kind === 'pronoun') { attrs.pronoun = true; continue; }
      if (t.kind === 'work') { attrs.workId = t.workRef; attrs.any = true; continue; }
      if (t.kind === 'crop') { if (!attrs.workId) attrs.workId = cropDefaultWork(t.workRef, works); attrs.cropOnly = true; attrs.any = true; continue; }
      if (t.kind === 'acre') {
        // "అర ఎకరం" = half an acre, "ఎకరంన్నర" = 1.5, a bare "ఎకరం" = 1
        if (!attrs.acres) attrs.acres = attrs.half ? 0.5 : 1;
        if (attrs.half && attrs.acres === 0.5) attrs.half = false;
        if (t.plusHalf) attrs.acres += 0.5;
        attrs.any = true; continue;
      }
      if (t.kind === 'num') {
        if (t.cancelled) continue;
        const next = tokens[i + 1];
        if (t.acreJoined) { attrs.acres = t.value; attrs.any = true; continue; }
        if (next && next.kind === 'acre') { attrs.acres = t.value + (next.plusHalf ? 0.5 : 0); attrs.any = true; i++; snippet.push(next.raw); continue; }
        // "500 kaadu" / "500 nahi" → cancelled
        const englishNot = next && next.kind === 'neg' && next.key === norm('not') && tokens[i + 2] && tokens[i + 2].kind === 'num';
        if (next && next.kind === 'neg' && !englishNot && !(tokens[i + 2] && ['present', 'days'].includes(tokens[i + 2].kind))) { attrs.fix = true; i++; continue; }
        if (next && next.kind === 'days') { attrs.days = t.value; attrs.any = true; i++; snippet.push(next.raw); continue; }
        if (t.value >= 10) { attrs.amounts.push(t.value); attrs.any = true; }
        continue;
      }
      if (['half', 'full', 'absent', 'present', 'advance', 'payment'].includes(t.kind)) {
        attrs[t.kind] = true; attrs.any = true;
        continue;
      }
      if (t.kind === 'other' && !NOT_NAMES.has(t.key) && group.length) wordsSinceName++;
      if (t.kind === 'other' && !NOT_NAMES.has(t.key)) {
        // In Indian scripts there are no capitals: an unknown word looks like a person when it sits next to
        // after "new / కొత్తగా / పేరు", or right before "came / వచ్చింది"
        let j = i + 1; while (tokens[j] && tokens[j].kind === 'other' && NOT_NAMES.has(tokens[j].key)) j++;
        const prev = tokens[i - 1];
        const likely = (prev && prev.key && NEW_MARKERS.has(prev.key)) || (tokens[j] && (tokens[j].kind === 'present' || (tokens[j].kind === 'work' && (!prev || prev.kind === 'sep'))));
        others.push({ raw: t.raw, key: t.key, cap: /^[A-Z][a-z]+$/.test(t.raw) || (likely && !/^[a-z]+$/i.test(t.raw)) });
      }
    }
    flush();

    if (allAbsent && !allPresent) {
      for (const w of nameIndex) { const it = getItem(w); if (it.work === null) it.work = 0; }
    }
    if (allPresent) {
      for (const w of nameIndex) {
        const it = getItem(w);
        if (it.work === null) it.work = allPresent;
      }
    }

    const out = Array.from(items.values());
    const byId = new Map((workers || []).map((w) => [w.id, w]));
    for (const it of out) {
      it.advance = it.advance || 0; it.payment = it.payment || 0;
      // the work: said for this person > said for the day > their usual work
      if (!it.workId && it.work !== null && it.work !== 0) it.workId = dayWorkId || (byId.get(it.workerId) || {}).workId || null;
      const k = works.find((x) => x.id === it.workId);
      if (k && k.unit === 'acre' && !it.acres && it.work) it.flags.push('acres-missing');
      if (k && k.unit !== 'acre') it.acres = 0;
    }
    return {
      transcript: text,
      items: out,
      unmatched: unmatched.filter((s) => s.trim()),
      newNames: newNames.map(({ heard, name, snippet, workId }) => ({ heard, name, snippet, workId: workId || null })),
      allPresent: !!allPresent,
      dayWorkId,
    };
  }

  /**
   * Payday: "రాజుకి 1000 ఇచ్చాను, లక్ష్మికి మొత్తం" / "Raju 1000, Lakshmi full, Suresh 500 bonus"
   * → { items: [{workerId, name, amount|null, full, bonus}], all, unmatched }
   * amount null + full → pay the whole balance (the screen knows the balance).
   * The last amount said for a worker wins ("Raju 1000, not 1000, 800").
   */
  const FULLPAY = ['full', 'total', 'balance', 'whole', 'everything', 'motham', 'mottam', 'మొత్తం', 'మొత్తము', 'పూర్తిగా', 'పూర్తి', 'అంతా', 'అంత', 'బాకీ', 'బాకి',
    'पूरा', 'पूरे', 'पूरी', 'सारा', 'सारे', 'बाकी', 'बाक़ी', 'बकाया', 'हिसाब', 'pura', 'poora', 'saara', 'sara', 'baki', 'baaki', 'bakaya', 'hisaab', 'antha', 'anta', 'purthiga', 'poorthiga'];
  const BONUS = ['bonus', 'బోనస్', 'బోనసు', 'बोनस', 'inaam', 'inam', 'इनाम', 'मामूल', 'mamool', 'mamul', 'మామూలు', 'పండుగ', 'pandaga', 'त्योहार', 'tyohar', 'gift', 'బహుమతి', 'तोहफा', 'tohfa'];
  const WITHOUT = ['without', 'no', 'లేకుండా', 'లేకుండ', 'లేని', 'बिना', 'bina', 'lekunda'];
  let _fullKeys = null, _bonusKeys = null, _withoutKeys = null;
  const keySet = (list) => new Set(list.map(wordKey).filter((k) => k.length >= 3));
  const hitKey = (set, key) => {
    if (!key || key.length < 3) return false;
    if (set.has(key)) return true;
    for (const k of set) if (k.length >= 4 && key.startsWith(k) && key.length - k.length <= 3) return true; // case endings: మొత్తంగా, बोनस्
    return false;
  };

  function parsePayments(text, workers) {
    _fullKeys = _fullKeys || keySet(FULLPAY);
    _bonusKeys = _bonusKeys || keySet(BONUS);
    _withoutKeys = _withoutKeys || new Set(WITHOUT.map(wordKey).filter(Boolean));
    const nameIndex = buildNameIndex(workers || []);
    const tokens = mergeNumbers(classify(tokenize(String(text || '')), nameIndex, []));
    const items = new Map();
    const unmatched = [];
    let all = null;           // {amount, full, bonus} for "everyone"
    let group = [], groupAll = false, lastGroup = [];
    let a = { amount: null, full: false, bonus: false, noBonus: false, any: false }, snippet = [];

    const flush = () => {
      let target = group;
      if (!target.length && !groupAll && a.any && lastGroup.length) target = lastGroup;   // "…and 200 more to him"
      if (groupAll) all = { amount: a.amount, full: a.full || a.amount == null, bonus: a.bonus };
      else if (!target.length) { if (a.any && snippet.length) unmatched.push(snippet.join(' ')); }
      else {
        for (const w of target) {
          if (!items.has(w.id)) items.set(w.id, { workerId: w.id, name: w.name, amount: null, full: false, bonus: false, noBonus: false });
          const it = items.get(w.id);
          if (a.amount != null) { it.amount = a.amount; it.full = false; }
          else if (a.full || (target === group && !a.any)) it.full = it.amount == null;   // "full", or only the name was said
          if (a.bonus) { it.bonus = true; it.noBonus = false; }
          if (a.noBonus) { it.bonus = false; it.noBonus = true; }
        }
        lastGroup = target;
      }
      group = []; groupAll = false; a = { amount: null, full: false, bonus: false, noBonus: false, any: false }; snippet = [];
    };

    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (t.kind === 'sep') { if (a.any || group.length) flush(); continue; }
      if (t.kind === 'name') {
        if (a.any || groupAll) flush();
        if (!group.some((g) => g.id === t.worker.id)) group.push(t.worker);
        snippet.push(t.raw); continue;
      }
      if (t.kind === 'all') { if (a.any || group.length) flush(); groupAll = true; snippet.push(t.raw); continue; }
      snippet.push(t.raw);
      if (t.kind === 'num') {
        if (t.cancelled) continue;
        const next = tokens[i + 1];
        if (next && next.kind === 'neg') { i++; continue; }                     // "1000 kaadu"
        if (t.value >= 10) { a.amount = t.value; a.any = true; }
        continue;
      }
      if (t.kind === 'neg') {
        const n1 = tokens[i + 1];
        if (n1 && n1.kind === 'num' && t.key === norm('not')) n1.cancelled = true;  // "not 1000"
        continue;
      }
      if (t.kind === 'full') { a.full = true; a.any = true; continue; }
      if (t.kind === 'advance') continue;   // an advance is just a payment before the work
      const key = t.key || wordKey(t.raw || '');
      if (hitKey(_bonusKeys, key)) {
        // "బోనస్ కాదు" / "without bonus" / "बिना बोनस" / "बोनस नहीं" → explicitly not a bonus
        const prev = tokens[i - 1], next = tokens[i + 1];
        const prevNo = prev && (_withoutKeys.has(prev.key || wordKey(prev.raw || '')) || prev.kind === 'neg');
        const nextNo = next && (next.kind === 'neg' || _withoutKeys.has(next.key || wordKey(next.raw || '')));
        if (prevNo || nextNo) { a.noBonus = true; a.bonus = false; if (nextNo) i++; }
        else a.bonus = true;
        a.any = true; continue;
      }
      if (hitKey(_fullKeys, key)) { a.full = true; a.any = true; continue; }
    }
    flush();
    return { transcript: text, items: Array.from(items.values()), all, unmatched: unmatched.filter((s) => s.trim()) };
  }

  /** First number said: "రెండున్నర" → 2.5, "రెండు వందలు" → 200, "2.5 ఎకరాలు" → 2.5 */
  const POINT = /\s*(?:point|పాయింట్|పాయింటు|पॉइंट|पॉइन्ट|प्वाइंट|பாயிண்ட்|ಪಾಯಿಂಟ್|পয়েন্ট|দশমিক|दशमलव)\s*/i;
  function firstNumber(text) {
    const parts = String(text || '').split(POINT);
    if (parts.length > 1) {                       // "రెండు పాయింట్ ఐదు" → 2.5
      const a = firstNumber(parts[0]), b = firstNumber(parts[1]);
      if (a != null && b != null && b < 10 && b % 1 === 0) return a + b / 10;
      if (a == null && b != null && b < 10) return b / 10;
    }
    const m = String(text || '').replace(/(\d),(?=\d{2,3}\b)/g, '$1').match(/\d+(?:\.\d+)?/);
    if (m && m[0].includes('.') && m[0].length < 8) return Number(m[0]);   // "2.5"
    const toks = mergeNumbers(classify(tokenize(String(text || '')), buildNameIndex([]), []));
    const t = toks.find((x) => x.kind === 'num' && x.value > 0);
    if (t) return t.value;
    return m ? Number(m[0]) : null;
  }

  /**
   * "Gopal, Hindi, 600" / "గోపాల్ తెలుగు 500 రూపాయలు" → {name, alias, lang, wage}
   */
  const LANG_WORDS = [['hind', 'hi'], ['telug', 'te'], ['tamil', 'ta'], ['tamij', 'ta'], ['kanad', 'kn'], ['kana', 'kn'], ['marat', 'mr'], ['beng', 'bn'], ['bang', 'bn'], ['engl', 'en'], ['angr', 'en'], ['ingl', 'en']].map(([k, v]) => [norm(k), v]);
  function parseWorkerSpeech(text) {
    const toks = mergeNumbers(classify(tokenize(String(text || '')), []));
    const res = { name: '', alias: '', lang: null, wage: null };
    for (const t of toks) {
      if (t.kind === 'sep' || t.kind === 'rupee' || t.kind === 'days') continue;
      if (t.kind === 'num') { if (t.value >= 50) res.wage = t.value; continue; }
      const key = t.key || wordKey(t.raw);
      const lang = LANG_WORDS.find(([k]) => key.startsWith(k));
      if (lang) { res.lang = lang[1]; continue; }
      if (!res.name && key.length >= 2 && !NOT_NAMES.has(key) && t.kind === 'other') {
        res.alias = t.raw;
        res.name = /^[a-z]/i.test(t.raw) ? t.raw.charAt(0).toUpperCase() + t.raw.slice(1) : displayName(t.raw);
      }
    }
    return res;
  }

  /**
   * "పత్తి ఏరుడు, రోజుకి 500, పత్తి" / "మిరప కోత ఎకరానికి 3000 మిరప"
   * → {name, rate, unit:'day'|'acre', catId | newCat}
   * The words before the first number are the work's name; a crop said after it picks the crop
   * (a crop we don't know yet becomes a new crop).
   */
  const WORK_FILLERS = new Set(['new', 'work', 'kotta', 'kotha', 'kottha', 'pani', 'naya', 'nayi', 'naye', 'kam', 'kaam', 'panta', 'crop', 'fasal', 'rate', 'per', 'prati', 'ki', 'ku', 'ka', 'ke', 'ko', 'lo', 'and', 'in', 'for', 'the', 'a',
    'peru', 'pēru', 'name', 'naam', 'nam', 'add', 'cheyyi', 'cheyandi', 'cherchu', 'jodo', 'jodiye', 'is', 'called'].map(norm));
  const CROP_WORDS = new Set(['panta', 'crop', 'fasal', 'phasal'].map(norm));
  function parseWorkSpeech(text, opts) {
    opts = opts || {};
    const idx = buildWorkIndex([], opts.categories);
    const toks = mergeNumbers(classify(tokenize(String(text || '')), [], idx));
    const res = { name: '', rate: null, unit: null, catId: null, newCat: '', cropOnly: false };
    // "కొత్త పంట (పేరు) శనగలు" / "new crop chickpea" → add a crop, no work
    const firstKeys = toks.filter((t) => t.kind !== 'sep').slice(0, 3).map((t) => t.key || wordKey(t.raw));
    const cropIntent = firstKeys.some((k) => CROP_WORDS.has(k));
    const nameParts = [], after = [];
    let seenNum = false;
    for (const t of toks) {
      if (t.kind === 'sep' || t.kind === 'rupee') continue;
      if (t.kind === 'num') { if (t.value >= 10) { res.rate = t.value; seenNum = true; } continue; }
      if (t.kind === 'acre') { res.unit = 'acre'; seenNum = true; continue; }
      if (t.kind === 'days') { res.unit = 'day'; seenNum = true; continue; }
      const key = t.key || wordKey(t.raw);
      // "new work:" style words are skipped only before the name starts (కొత్త "new" and కోత "harvest" look alike)
      if (WORK_FILLERS.has(key) && (!nameParts.length || seenNum)) continue;
      if (!seenNum) nameParts.push(t);
      else after.push(t);
    }
    res.name = nameParts.map((t) => t.raw).join(' ');
    const cropAfter = after.find((t) => t.kind === 'crop');
    const cropInName = nameParts.find((t) => t.kind === 'crop');
    if (cropAfter) res.catId = cropAfter.workRef;
    else if (after.length) res.newCat = after.map((t) => t.raw).join(' ');
    else if (cropInName) res.catId = cropInName.workRef;
    if (!res.unit && res.rate) res.unit = 'day';
    if (cropIntent && !res.rate && !res.unit) {
      res.cropOnly = true;
      const known = nameParts.find((t) => t.kind === 'crop');
      if (known) { res.catId = known.workRef; res.newCat = ''; }
      else { res.newCat = res.name; res.catId = null; }
      res.name = '';
    }
    return res;
  }

  return { parse, parsePayments, firstNumber, parseWorkerSpeech, parseWorkSpeech, buildWorkIndex, displayName, transliterateWord, norm, wordKey, matchName, buildNameIndex, tokenize };
});
