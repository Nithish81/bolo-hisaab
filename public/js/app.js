/*
 * Bolo Hisaab — web app (employer screens + worker receipt page).
 * Plain JavaScript, no build step. Hash routes:
 *   #/today  #/talk  #/pay  #/workers  #/worker/:id  #/days  #/settings  #/r/:token (worker receipt)
 *
 * The employer's language (Settings or the 🗣️ chip) drives voice input, every
 * label on screen (Telugu / Hindi / English) and the spoken read-back.
 */
(function () {
  'use strict';
  const { parse } = window.BoloParser;
  const I18N = window.BoloI18n;
  const UI = window.BoloUI;
  const { Listener, speak, stopSpeaking, hasVoice, toggleSpeak } = window.BoloVoice;
  const Shell = window.BoloShell;

  const $app = document.getElementById('app');
  const listener = new Listener();
  let state = null;          // last /api/state
  let draft = null;          // today's parsed, editable result
  let lastSaved = null;      // last saved day result (receipts)
  let currentRoute = 'today';

  // ---------- helpers ----------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rupees = (n) => '₹' + I18N.fmtAmt(n);
  const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const workerById = (id) => (state && state.workers.find((w) => w.id === id)) || null;
  const receiptUrl = (token) => location.origin + '/#/r/' + token;
  const langLabel = (code) => (I18N.LANGS[code] || I18N.SPEECH_ONLY[code] || { label: code }).label;
  const lang = () => (state && state.settings.employerLang) || 'te';
  // A construction ledger is its own setup: no farm words or icons (keys ending _site replace them)
  const isSite = () => !!(state && state.works && state.works.some((k) => k.catId === 'c_site'));
  const SITE_KEYS = new Set(UI.keys.filter((k) => k.endsWith('_site')));
  const T = (key, ...args) => UI.t(lang(), isSite() && SITE_KEYS.has(key + '_site') ? key + '_site' : key, ...args);
  const KIND_ICON = () => (isSite() ? '🏗️' : '🌾');
  const uiDate = (iso) => I18N.fmtDate(iso, UI.uiLang(lang()));
  // amounts the way people say them: "పదిహేను వందలు" (sayAmt) / "పదిహేను వందల రూపాయలు" (sayRs, before the word rupees)
  const sayAmt = (n) => I18N.amountWords(n, UI.uiLang(lang()));
  const sayRs = (n) => I18N.amountWords(n, UI.uiLang(lang()), { oblique: true });

  // One button = Play while quiet, Stop while talking
  function speakToggle(btn, text, l) {
    return toggleSpeak(btn, () => ({ text, lang: l, useServer: !!(state && state.ai.tts.enabled) }), T('stop')).then((r) => { voiceFail(r); return r; });
  }

  // ---------- choosing among the engine's guesses ----------
  // The engine gives up to 5 guesses per phrase. Pick the one that makes sense here:
  // names we know, amounts close to what is owed, round amounts. Ties go to the engine's own order.
  function pickBest(alts, scorer, prefix) {
    let best = 0, bestScore = -Infinity;
    alts.forEach((a, i) => {
      let sc = -Infinity;
      try { sc = scorer(((prefix || '') + ' ' + a).trim()) - i * 0.6; } catch (e) { /* ignore */ }
      if (sc > bestScore) { bestScore = sc; best = i; }
    });
    return best;
  }
  function amountSense(amount, w, kind) {
    if (!amount) return 0;
    let s = amount % 50 === 0 ? 1 : -1;
    const due = w ? Math.max(0, w.balance) : 0;
    const wage = (w && w.wage) || 500;
    if (kind === 'pay') {
      if (due && amount <= due) s += 3;
      else if (due && amount > due * 2) s -= 4;
      else if (!due && amount > wage * 10) s -= 3;
    } else if (amount > wage * 10) s -= 3;
    return s;
  }
  function scorePay(text) {
    const r = window.BoloParser.parsePayments(text, state.workers);
    let s = r.items.length * 10 - r.unmatched.length * 6 + (r.all ? 8 : 0);
    for (const it of r.items) s += it.amount == null ? 2 : amountSense(it.amount, workerById(it.workerId), 'pay');
    return s;
  }
  function scoreDay(text) {
    const active = state.workers.filter((w) => w.active !== false);
    const r = parse(text, active, { works: state.works, categories: state.categories });
    let s = r.items.length * 8 + (r.allPresent ? 8 : 0) - r.unmatched.length * 5 - r.newNames.length * 3;
    for (const it of r.items) { const w = workerById(it.workerId); s += amountSense(it.advance, w, 'adv') + amountSense(it.payment, w, 'pay'); }
    return s;
  }

  // A phone opened with ?try (the QR code) gets its own demo ledger, kept in this browser
  const LEDGER = (() => {
    try {
      const u = new URL(location.href);
      if (u.searchParams.has('try')) {
        if (!localStorage.getItem('bh_ledger')) {
          const id = 'd' + Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => b.toString(16).padStart(2, '0')).join('');
          localStorage.setItem('bh_ledger', id);
        }
        history.replaceState(null, '', location.pathname + location.hash);
      }
      return localStorage.getItem('bh_ledger') || '';
    } catch (e) { return ''; }
  })();

  async function api(method, url, body) {
    let res;
    try {
      const headers = body ? { 'content-type': 'application/json' } : {};
      if (LEDGER) headers['x-ledger'] = LEDGER;
      res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
    } catch (e) {
      Shell.setOffline(true);
      throw Object.assign(new Error(T('offline_msg')), { code: 'offline' });
    }
    if (method === 'GET') Shell.setOffline(res.headers.get('x-offline') === '1');
    else if (res.ok) Shell.setOffline(false);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || ('HTTP ' + res.status)), { status: res.status, code: data.code });
    return data;
  }

  async function refresh() { state = await api('GET', '/api/state'); return state; }

  let toastTimer = null;
  // toast(msg, kind, {label, run}) — with an action it stays longer (e.g. Undo)
  function toast(msg, kind, action) {
    const el = document.getElementById('toast');
    el.innerHTML = '';
    const span = document.createElement('span'); span.textContent = msg; el.appendChild(span);
    if (action) {
      const b = document.createElement('button');
      b.className = 'toast-act'; b.textContent = action.label;
      b.onclick = () => { el.hidden = true; clearTimeout(toastTimer); action.run(); };
      el.appendChild(b);
    }
    el.className = 'toast ' + (kind || '');
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, action ? 8000 : 4200);
  }

  // a short buzz on phones that support it (mic, save, paid)
  const buzz = (p) => Shell.buzz(p);

  function voiceFail(res) {
    if (!res || res.ok) return;
    toast(res.code === 'no-voice' ? T('no_voice', langLabel(res.lang)) : res.reason, 'warn');
  }

  function workLabel(units) {
    if (units === null || units === undefined || units === '') return '—';
    if (units === 0) return T('absent');
    if (units === 0.5) return T('half_day');
    if (units === 1) return T('full_day');
    return T('n_days', units);
  }

  function langOptions(selected, includeSpeechOnly, short) {
    const all = Object.assign({}, I18N.LANGS, includeSpeechOnly ? I18N.SPEECH_ONLY : {});
    return Object.entries(all).map(([code, l]) => `<option value="${code}" ${code === selected ? 'selected' : ''}>${esc(short ? l.label.replace(/\s*\(.*\)\s*$/, '') : l.label)}</option>`).join('');
  }

  function speechCode(lang2) { return (I18N.LANGS[lang2] || I18N.SPEECH_ONLY[lang2] || { speech: 'en-IN' }).speech; }

  function receiptText(view, spoken) {
    return I18N.receiptLines(view.worker.lang, { name: view.worker.name, date: view.date, entries: view.entries, balance: view.balanceAfter }, { spoken });
  }

  function whatsappLink(phone, text) {
    const digits = String(phone || '').replace(/\D/g, '');
    const num = digits.length === 10 ? '91' + digits : digits;
    return 'https://wa.me/' + num + '?text=' + encodeURIComponent(text);
  }

  // Worker's name written in a given language's script, if we know it (Ramesh → రమేష్)
  const SCRIPT = { te: /[ఀ-౿]/, hi: /[ऀ-ॿ]/, mr: /[ऀ-ॿ]/, ta: /[஀-௿]/, kn: /[ಀ-೿]/, bn: /[ঀ-৿]/ };
  function nameIn(worker, l) {
    if (!worker) return '';
    const re = SCRIPT[l];
    if (!re) return worker.name;
    return (worker.aliases || []).find((a) => re.test(a)) || worker.name;
  }
  // the name as the owner says it, in the owner's script ("రాజు" in Telugu mode); falls back to the typed name
  const dn = (w) => (w ? nameIn(w, UI.uiLang(lang())) : '');
  // called-names in the owner's own script are shown; the others (e.g. Hindi "राजू") stay saved, hidden — they help recognition
  const inMyScript = (a) => { const re = SCRIPT[UI.uiLang(lang())]; return re ? re.test(a) : !/[\u0900-\u0DFF]/.test(a); };

  // ---------- crops & work types ----------
  const workById = (id) => (state && state.works.find((k) => k.id === id)) || null;
  const workNameUI = (k) => (k ? I18N.workName(k.names, UI.uiLang(lang())) : '');
  const catNameUI = (c) => (c ? I18N.workName(c.names, UI.uiLang(lang())) : '');
  const itemEarned = (it) => {
    const k = workById(it.workId);
    if (k && k.unit === 'acre') return (Number(it.acres) || 0) * it.wage;
    return (Number(it.work) || 0) * it.wage;
  };
  function workOptions(selected, withNone) {
    const groups = state.categories.map((c) => {
      const ks = state.works.filter((k) => k.catId === c.id);
      if (!ks.length) return '';
      return `<optgroup label="${esc(catNameUI(c))}">${ks.map((k) => `<option value="${k.id}" ${k.id === selected ? 'selected' : ''}>${esc(workNameUI(k))} · ₹${k.rate}${k.unit === 'acre' ? T('per_acre') : T('per_day')}</option>`).join('')}</optgroup>`;
    }).join('');
    return (withNone ? `<option value="">${esc(withNone)}</option>` : '') + groups;
  }

  const initials = (n) => String(n || '?').trim().split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
  const avatar = (name) => {
    let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) % 360;
    return `<span class="avatar" style="--h:${h}">${esc(initials(name))}</span>`;
  };

  // ---------- language switch: changes everything at once ----------
  function applyChrome() {
    document.documentElement.lang = UI.uiLang(lang());
    document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = T(el.dataset.t); });
    const gear = document.getElementById('gear');
    if (gear) { gear.title = T('nav_settings'); gear.setAttribute('aria-label', T('nav_settings')); }
  }

  async function setLanguage(code) {
    state.settings.employerLang = code;
    applyChrome();
    document.body.classList.add('lang-switch');
    setTimeout(() => document.body.classList.remove('lang-switch'), 420);
    rerender();
    api('PUT', '/api/settings', { employerLang: code }).catch(() => {});
  }

  function rerender() {
    if (currentRoute === 'today') renderToday();
    else if (currentRoute === 'workers') renderWorkers();
    else if (currentRoute === 'days') renderDays();
    else if (currentRoute === 'settings') renderSettings();
    else if (currentRoute === 'talk') renderTalk();
    else if (currentRoute === 'pay') renderPayday();
    else router();
  }

  // ---------- small touches: ripple on buttons ----------
  document.addEventListener('pointerdown', (ev) => {
    const b = ev.target.closest('.btn, .icon-pill, .seg > button, .answer');
    if (!b || b.disabled) return;
    const r = b.getBoundingClientRect();
    const s = document.createElement('span');
    s.className = 'ripple';
    const size = Math.max(r.width, r.height);
    s.style.cssText = `width:${size}px;height:${size}px;left:${ev.clientX - r.left - size / 2}px;top:${ev.clientY - r.top - size / 2}px`;
    b.appendChild(s);
    setTimeout(() => s.remove(), 550);
  });

  // ---------- 🔊 on every input: reads the label and the value aloud ----------
  const SCRIPT_LANG = [[/[\u0C00-\u0C7F]/, 'te'], [/[\u0900-\u097F]/, 'hi'], [/[\u0B80-\u0BFF]/, 'ta'], [/[\u0C80-\u0CFF]/, 'kn'], [/[\u0980-\u09FF]/, 'bn']];
  const detectLang = (t, fallback) => { for (const [re, l] of SCRIPT_LANG) if (re.test(t)) return l; return fallback; };

  function fieldLabel(el) {
    const lab = el.closest('label');
    if (lab) {
      // only the label's words: no inputs, buttons (🎙️, 🔊), emoji or symbols (₹) — phone voices read those aloud
      const c = lab.cloneNode(true);
      c.querySelectorAll('input,select,textarea,button,.spk,.spk-wrap > button').forEach((n) => n.remove());
      const txt = c.textContent.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}₹:]/gu, ' ').replace(/\s+/g, ' ').trim();
      if (txt) return txt;
    }
    return el.getAttribute('aria-label') || el.getAttribute('title') || '';
  }

  // ---------- text the voice can say the same way on every phone ----------
  const DIGITS = {
    te: 'సున్నా ఒకటి రెండు మూడు నాలుగు ఐదు ఆరు ఏడు ఎనిమిది తొమ్మిది'.split(' '),
    hi: 'शून्य एक दो तीन चार पाँच छह सात आठ नौ'.split(' '),
    en: 'zero one two three four five six seven eight nine'.split(' '),
  };
  const RUPEES_WORD = { te: 'రూపాయలు', hi: 'रुपये', en: 'rupees' };
  // phone numbers one digit at a time, with a short pause in the middle: "ఎనిమిది ఒకటి … , ఐదు నాలుగు …"
  function sayDigits(str, l) {
    const d = String(str).replace(/\D/g, '').split('').map((c) => (DIGITS[l] || DIGITS.en)[Number(c)]);
    const half = Math.ceil(d.length / 2);
    return d.length > 6 ? d.slice(0, half).join(' ') + ', ' + d.slice(half).join(' ') : d.join(' ');
  }
  function speakable(text, l) {
    return String(text || '')
      .replace(/\+?\d[\d\s-]{8,}\d/g, (m) => ' ' + sayDigits(m, l) + ' ')                         // phone numbers
      .replace(/₹\s?([\d,]+)/g, (m, n) => I18N.amountWords(Number(n.replace(/,/g, '')), l, { oblique: true }) + ' ' + (RUPEES_WORD[l] || 'rupees'))
      .replace(/\s*[\/·|]\s*/g, ', ')
      .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, ' ')
      .replace(/\s+/g, ' ').trim();
  }

  async function speakField(el, btn) {
    const ul = UI.uiLang(lang());
    const label = fieldLabel(el);
    let value = el.tagName === 'SELECT' ? (el.selectedOptions[0] ? el.selectedOptions[0].text : '') : el.value;
    value = String(value || '').replace(/^[—–-]+\s*|\s*[—–-]+$/g, '').trim();
    // phone: digit by digit; amounts: words people use ("పదిహేను వందలు"); names: only the owner-language ones
    if (el.name === 'phone' || el.type === 'tel') value = value ? sayDigits(value, ul) : '';
    else if ((el.name === 'acres' || el.dataset.f === 'acres') && Number(value) > 0) value = sayQty(Number(value), ul) + ' ' + ({ te: 'ఎకరాలు', hi: 'एकड़', en: 'acres' }[ul] || '');
    else if (el.type === 'number' && /^\d+\.\d+$/.test(value)) value = sayQty(Number(value), ul);
    else if (el.type === 'number' && /^\d+$/.test(value) && Number(value) > 0) {
      const lab = el.closest('label');
      const money = el.closest('.rupee-in') || (lab && lab.textContent.includes('₹')) || ['wage', 'amount', 'advance', 'payment', 'rate'].includes(el.name || el.dataset.f);
      value = money ? I18N.amountWords(Number(value), ul, { oblique: true }) + ' ' + (RUPEES_WORD[ul] || 'rupees') : I18N.amountWords(Number(value), ul);
    }
    else if (el.name === 'aliases') value = value.split(/[,،、]/).map((a) => a.trim()).filter((a) => a && inMyScript(a)).join(', ');
    else value = speakable(value, ul);
    if (btn) btn.classList.add('speaking');
    const vLang = detectLang(value, ul);
    if (label && (!value || detectLang(label, ul) === vLang)) {
      const r = await speak(value ? `${label}: ${value}` : label, vLang, { useServer: state && state.ai.tts.enabled });
      return voiceFail(r);
    }
    if (label) await speak(label, detectLang(label, ul), { useServer: state && state.ai.tts.enabled });
    if (btn && !btn.classList.contains('speaking')) return;   // Stop was tapped between label and value
    if (value) voiceFail(await speak(value, vLang, { useServer: state && state.ai.tts.enabled }));
  }

  function addSpeakers(root) {
    root.querySelectorAll('input, select, textarea').forEach((el) => {
      if (el.dataset.spk || el.type === 'hidden' || el.type === 'date' || el.type === 'checkbox' || el.type === 'radio' || el.classList.contains('no-speak')) return;
      el.dataset.spk = '1';
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'spk';
      b.title = T('listen_field');
      b.setAttribute('aria-label', T('listen_field'));
      b.textContent = '🔊';
      b.onclick = (ev) => {
        ev.preventDefault(); ev.stopPropagation();
        if (b.classList.contains('speaking')) { stopSpeaking(); b.classList.remove('speaking'); return; }
        stopSpeaking();
        b.classList.add('speaking');
        speakField(el, b).finally(() => b.classList.remove('speaking'));
      };
      if (el.tagName === 'TEXTAREA') { el.parentElement.classList.add('has-spk'); b.classList.add('spk-corner'); el.after(b); return; }
      const wrap = document.createElement('span');
      wrap.className = 'spk-wrap' + (el.classList.contains('inline-num') ? ' inline' : '');
      el.parentNode.insertBefore(wrap, el);
      wrap.appendChild(el);
      wrap.appendChild(b);
    });
  }
  new MutationObserver(() => addSpeakers($app)).observe($app, { childList: true, subtree: true });

  // ---------- router ----------
  function setTab(name) {
    const tabs = document.getElementById('tabs');
    let ind = tabs.querySelector('.tab-ind');
    if (!ind) { ind = document.createElement('span'); ind.className = 'tab-ind'; tabs.appendChild(ind); }
    let activeEl = null;
    tabs.querySelectorAll('a').forEach((a) => { const on = a.dataset.tab === name; a.classList.toggle('active', on); if (on) activeEl = a; });
    ind.style.opacity = activeEl ? 1 : 0;
    moveIndicator(activeEl);
  }
  function moveIndicator(a) {
    const ind = document.querySelector('#tabs .tab-ind');
    if (!a || !ind) return;
    const w = Math.min(48, a.offsetWidth * 0.6);
    ind.style.width = w + 'px';
    ind.style.transform = `translateX(${a.offsetLeft + (a.offsetWidth - w) / 2}px)`;
  }
  window.addEventListener('resize', () => moveIndicator(document.querySelector('#tabs a.active')));

  // ---------- soft start/stop sounds for the mic (Android already beeps by itself) ----------
  const IS_ANDROID = /Android/i.test(navigator.userAgent);
  let audioCtx = null;
  function chime(up) {
    if (IS_ANDROID) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const now = audioCtx.currentTime;
      const notes = up ? [660, 990] : [880, 587];
      notes.forEach((f, i) => {
        const o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        const t = now + i * 0.09;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.18, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
        o.connect(g).connect(audioCtx.destination);
        o.start(t); o.stop(t + 0.18);
      });
    } catch (e) { /* sound is optional */ }
  }

  let shellShown = false;
  const TAB_ORDER = ['today', 'talk', 'pay', 'workers', 'days'];
  let prevTab = -1;

  // ---------- swipe left/right between the bottom tabs (like WhatsApp) ----------
  (function swipeTabs() {
    let sx = 0, sy = 0, st = 0, mode = '', from = -1;
    const blocked = (el) => {
      for (let n = el; n && n !== document.body; n = n.parentElement) {
        if (n.matches && n.matches('input, textarea, select, [contenteditable], .no-swipe, .dlg-back, .guide-back')) return true;
        if (n.scrollWidth > n.clientWidth + 4) { const ox = getComputedStyle(n).overflowX; if (ox === 'auto' || ox === 'scroll') return true; }
      }
      return false;
    };
    const curTab = () => { const h = (location.hash.replace(/^#\/?/, '') || 'today').split('/'); return h.length === 1 ? TAB_ORDER.indexOf(h[0]) : -1; };
    document.addEventListener('touchstart', (e) => {
      mode = '';
      if (localStorage.getItem('bh_swipe') === 'off' || e.touches.length !== 1) return;
      const t = e.touches[0];
      from = curTab();
      if (from < 0 || t.clientX < 24 || t.clientX > innerWidth - 24 || blocked(e.target)) return;
      sx = t.clientX; sy = t.clientY; st = Date.now(); mode = 'wait';
    }, { passive: true });
    document.addEventListener('touchmove', (e) => {
      if (!mode) return;
      const t = e.touches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      if (mode === 'wait') {
        if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { mode = ''; return; }
        if (Math.abs(dx) > 16 && Math.abs(dx) > Math.abs(dy) * 1.6) mode = 'drag'; else return;
      }
      const edge = (dx > 0 && from === 0) || (dx < 0 && from === TAB_ORDER.length - 1);
      $app.style.transition = 'none';
      $app.style.transform = `translateX(${dx * (edge ? 0.12 : 0.35)}px)`;
      $app.style.opacity = String(1 - Math.min(0.35, Math.abs(dx) / innerWidth * 0.6));
    }, { passive: true });
    document.addEventListener('touchend', (e) => {
      if (mode !== 'drag') { mode = ''; return; }
      mode = '';
      const dx = (e.changedTouches[0] || {}).clientX - sx;
      const fast = Math.abs(dx) > 70 && Math.abs(dx) / Math.max(1, Date.now() - st) > 0.6;
      const to = from + (dx < 0 ? 1 : -1);
      $app.style.transition = 'transform .22s var(--ease), opacity .22s';
      $app.style.opacity = '';
      if ((Math.abs(dx) > innerWidth * 0.3 || fast) && to >= 0 && to < TAB_ORDER.length) {
        buzz(12);
        location.hash = '#/' + TAB_ORDER[to];
      } else $app.style.transform = '';
    }, { passive: true });
  })();

  // ---------- frozen headers: big title at the top, one short line once you scroll ----------
  (function stickyHeads() {
    const top = document.getElementById('topbar');
    const setH = () => document.documentElement.style.setProperty('--topH', (top ? top.offsetHeight : 0) + 'px');
    setH(); window.addEventListener('resize', setH);
    if (window.ResizeObserver && top) new ResizeObserver(setH).observe(top);
    let on = false;
    window.addEventListener('scroll', () => {
      const y = window.scrollY;
      if (!on && y > 70) { on = true; document.documentElement.classList.add('scrolled'); }
      else if (on && y < 12) { on = false; document.documentElement.classList.remove('scrolled'); }
    }, { passive: true });
  })();
  async function router(quiet) {
    stopSpeaking();
    if (listener.active) listener.stop();
    const hash = location.hash.replace(/^#\/?/, '') || 'today';
    const [page, arg] = hash.split('/');
    document.body.classList.toggle('worker-mode', page === 'r');
    const tabNow = TAB_ORDER.indexOf(page === 'worker' ? 'workers' : page || 'today');
    const dir = tabNow >= 0 && prevTab >= 0 && tabNow !== prevTab ? (tabNow > prevTab ? 'slide-l' : 'slide-r') : 'page-in';
    if (tabNow >= 0) prevTab = tabNow;
    $app.style.transform = ''; $app.style.transition = '';
    if (quiet !== true) {
      // Jump to the top first, then run one light animation on the whole screen
      if (dir !== 'page-in') window.scrollTo({ top: 0, behavior: 'instant' });
      $app.classList.remove('page-in', 'slide-l', 'slide-r'); void $app.offsetWidth; $app.classList.add(dir);
    }
    try {
      if (page === 'r') return renderReceipt(arg);
      // Draw the tab at once from the data we already have; fetch fresh data in the background
      // and redraw quietly only if something changed (no waiting on the network between tabs).
      if (state && quiet !== true) {
        const snap = JSON.stringify(state), myHash = location.hash;
        refresh().then(() => {
          const busy = (document.activeElement && document.activeElement.matches('input,textarea,select')) || listener.active;
          if (location.hash === myHash && !busy && JSON.stringify(state) !== snap) router(true);
        }).catch(() => {});
      } else if (quiet !== true) await refresh();
      applyChrome();
      updateIssueBadge();
      if (!shellShown) { shellShown = true; setTimeout(() => { Shell.guide(); Shell.maybeOfferInstall(); }, 700); }
      currentRoute = page === 'worker' ? 'worker:' + arg : (['workers', 'days', 'settings', 'talk', 'pay'].includes(page) ? page : 'today');
      if (page === 'fix') { currentRoute = 'fix:' + arg; setTab('days'); return renderFix(arg); }
      document.body.classList.toggle('on-settings', page === 'settings');
      if (page === 'talk') { setTab('talk'); return renderTalk(); }
      if (page === 'pay') { setTab('pay'); return renderPayday(); }
      if (page === 'workers') { setTab('workers'); return renderWorkers(); }
      if (page === 'worker') { setTab('workers'); return renderWorker(arg); }
      if (page === 'days') { setTab('days'); return renderDays(); }
      if (page === 'settings') { setTab('settings'); return renderSettings(); }
      setTab('today');
      return renderToday();
    } catch (e) {
      $app.innerHTML = `<div class="card error"><h2>${esc(T('error'))}</h2><p>${esc(e.message)}</p><button class="btn" onclick="location.reload()">${esc(T('reload'))}</button></div>`;
    }
  }
  window.addEventListener('hashchange', router);
  Shell.init({ T, lang, uiLang: () => UI.uiLang(lang()), setLanguage: (c) => { if (state) setLanguage(c); }, speakToggle, toast });


  // ======================================================================
  // TODAY — 1 speak · 2 check · 3 receipts
  // ======================================================================
  const EXAMPLES_SITE = {
    te: 'గోపాల్ మేస్త్రీ, రవి హెల్పర్ వచ్చారు, రవి సగం రోజు. గోపాల్ కి 500 అడ్వాన్స్ ఇచ్చాను',
    hi: 'गोपाल मिस्त्री और रवि हेल्पर आए, रवि आधा दिन, गोपाल को 500 एडवांस दिया',
    en: 'Gopal mason and Ravi helper came, Ravi half day, Gopal 500 advance',
  };
  const EXAMPLES = {
    te: 'అందరూ వచ్చారు, లక్ష్మి సగం రోజు, మురుగన్ రాలేదు. రమేష్ కి 500 అడ్వాన్స్ ఇచ్చాను',
    hi: 'सब आए, राजू आधा दिन, मुरुगन नहीं आया, रमेश को 500 एडवांस दिया',
    en: 'Everyone came, Lakshmi half day, Murugan absent, Ramesh 500 advance, Suresh paid 2000',
    ta: 'எல்லாரும் வந்தாங்க, லக்ஷ்மி அரை நாள், ரமேஷ் 500 அட்வான்ஸ்',
    kn: 'ಎಲ್ಲರೂ ಬಂದರು, ಲಕ್ಷ್ಮಿ ಅರ್ಧ ದಿನ, ರಮೇಶ್ 500 ಅಡ್ವಾನ್ಸ್',
  };

  // Short sentences a first-time user (or a mentor) can say — or tap to see what happens
  const TRY = {
    en: ['Raju and Lakshmi came today', 'Everyone came except Suresh', 'Ramesh half day, 300 advance'],
    te: ['రాజు, లక్ష్మి ఈరోజు వచ్చారు', 'సురేష్ తప్ప అందరూ వచ్చారు', 'రమేష్ సగం రోజు, 300 అడ్వాన్స్'],
    hi: ['राजू और लक्ष्मी आज आए', 'सुरेश को छोड़कर सब आए', 'रमेश आधा दिन, 300 एडवांस'],
  };

  const TRY_SITE = {
    en: ['Gopal mason and Ravi helper came today', 'Gave Ravi 500 advance', 'Gopal half day'],
    te: ['గోపాల్ మేస్త్రీ, రవి హెల్పర్ ఈరోజు వచ్చారు', 'రవికి 500 అడ్వాన్స్ ఇచ్చాను', 'గోపాల్ సగం రోజు'],
    hi: ['गोपाल मिस्त्री और रवि हेल्पर आज आए', 'रवि को 500 एडवांस दिया', 'गोपाल आधा दिन'],
  };
  const trySet = () => (state && state.works && state.works.some((k) => k.id === 'k_mason') ? TRY_SITE : TRY);

  let transcript = '';     // what was heard / typed, kept across re-renders
  let typing = false;      // keyboard mode
  let animateEntries = false;

  function stepper(active) {
    const steps = [T('step_speak'), T('step_check'), T('step_receipts')];
    return `<ol class="stepper">${steps.map((s, i) => `<li class="${i + 1 < active ? 'done' : i + 1 === active ? 'active' : ''}"><span>${i + 1 < active ? '✓' : i + 1}</span>${esc(s)}</li>`).join('')}</ol>`;
  }

  function renderToday() {
    const s = state.settings;
    const l = lang();
    const active = state.workers.filter((w) => w.active !== false);
    const micOk = Listener.supported();
    const step = lastSaved ? 3 : draft ? 2 : 1;
    const firstName = (s.employerName || '').split(/[\s(]/)[0];
    $app.innerHTML = `
      <section class="today-head sticky-head">
        <div>
          <div class="hello">${esc(T('hello'))}${firstName ? ', ' + esc(firstName) : ''} <span class="wave">👋</span></div>
          <h1>${esc(T('title_today'))}</h1>
        </div>
      </section>
      <div class="day-bar">
        <label class="day-bar-cell">📅 <input type="date" id="date" value="${esc((draft && draft.date) || today())}"></label>
        <label class="day-bar-cell lang-chip">🗣️ <select id="lang" class="no-speak">${langOptions(l, true, true)}</select></label>
      </div>
      ${issuesBanner()}
      ${stepper(step)}

      <section class="card speak-card">
        <div class="mic-zone">
          <div class="mic-ring">
            <span class="wave-ring"></span><span class="wave-ring"></span><span class="wave-ring"></span>
            <button id="mic" class="mic ${micOk ? '' : 'disabled'}" aria-label="${esc(T('mic_hint'))}">
              <svg class="mic-svg" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7"/></svg>
            </button>
          </div>
          <div class="eq" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
          <div id="micHint" class="mic-hint">${esc(micOk ? T('mic_hint') : T('mic_hint_nomic'))}</div>
        </div>
        ${!transcript && !draft && !lastSaved && !typing ? `<div class="try-say"><span class="try-label">${esc(T('try_saying'))}</span>${(trySet()[l] || trySet().en).map((t, k) => `<button class="try-chip no-speak" data-try="${k}">“${esc(t)}”</button>`).join('')}</div>` : ''}

        <div id="bubble" class="bubble ${transcript || typing ? '' : 'empty'} ${typing ? 'editing' : ''}">
          <textarea id="transcript" rows="2" ${typing ? '' : 'readonly'} placeholder="${esc(typing ? T('type_here') + ((isSite() ? EXAMPLES_SITE : EXAMPLES)[l] || (isSite() ? EXAMPLES_SITE : EXAMPLES).en) : T('bubble_empty'))}">${esc(transcript)}</textarea>
          <div id="interim" class="interim"></div>
          <div class="bubble-actions">
            <button class="icon-pill" id="typeBtn">${esc(typing ? T('done') : T('type_edit'))}</button>
            <button class="icon-pill" id="clearBtn" ${transcript ? '' : 'hidden'}>${esc(T('clear'))}</button>
            <span class="grow"></span>
            <button class="icon-pill" id="example">${esc(T('example'))}</button>
          </div>
        </div>
        <div class="row gap wrap center-row" id="understandRow" ${transcript && (typing || !draft) ? '' : 'hidden'}>
          <button id="understand" class="btn primary">${esc(T('understand'))}</button>
        </div>
        <p class="tiny muted center">${esc(T('tip_fix'))}</p>
      </section>

      <section id="review"></section>

      <section class="card soft">
        <div class="row between"><h2>${esc(T('your_workers'))} <span class="muted">(${active.length})</span></h2><a href="#/workers" class="btn small ghost">${esc(T('add'))}</a></div>
        <div class="people">${active.map((w) => `<a class="person" href="#/worker/${w.id}">${avatar(dn(w))}<span>${esc(dn(w))}<small>${rupees(w.wage)} · ${esc(w.lang)}</small></span></a>`).join('') || `<span class="muted">${esc(T('no_workers'))}</span>`}</div>
      </section>`;

    // The mic comes first: a worker's complaint shows right under the speak card, not above it
    const $issues = $app.querySelector('.issues-card'), $speak = $app.querySelector('.speak-card');
    if ($issues && $speak) $speak.after($issues);
    const $t = document.getElementById('transcript');
    const $lang = document.getElementById('lang');
    wireIssues($app);
    const $mic = document.getElementById('mic');
    const $interim = document.getElementById('interim');
    const $hint = document.getElementById('micHint');
    const $bubble = document.getElementById('bubble');
    const $zone = document.querySelector('.mic-zone');
    const syncButtons = () => {
      transcript = $t.value;
      $bubble.classList.toggle('empty', !transcript && !typing);
      document.getElementById('clearBtn').hidden = !transcript;
      document.getElementById('understandRow').hidden = !transcript;
    };
    const grow = () => { $t.style.height = 'auto'; $t.style.height = Math.max(48, $t.scrollHeight) + 'px'; };
    $t.oninput = () => { syncButtons(); grow(); };
    grow();

    $lang.onchange = () => setLanguage($lang.value);

    document.getElementById('typeBtn').onclick = () => {
      if (typing && $t.value.trim()) { typing = false; transcript = $t.value; understand(); return; }
      typing = !typing; transcript = $t.value; renderToday();
      if (typing) { const el = document.getElementById('transcript'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    };
    document.getElementById('clearBtn').onclick = () => { clearToday(); };

    const setListening = (on) => { if ($mic.classList.contains('listening') !== on) chime(on); $mic.classList.toggle('listening', on); $zone.classList.toggle('listening', on); };

    $mic.onclick = () => {
      if (!micOk) { toast(T('mic_hint_nomic'), 'warn'); return; }
      if (listener.active) { listener.stop(); return; }
      stopSpeaking();
      $bubble.classList.remove('empty');
      const ok = listener.start(speechCode($lang.value), {
        initial: $t.value,
        pick: (alts, prefix) => pickBest(alts, scoreDay, prefix),
        onText: (full, interim) => { $t.value = full.replace(/,\s*$/, ''); $interim.textContent = interim; transcript = $t.value; grow(); },
        onEnd: (full) => {
          setListening(false); $interim.textContent = '';
          $hint.textContent = T('mic_again');
          if (full) { $t.value = full; transcript = full; understand(); } else syncButtons();
        },
        onError: (err) => {
          setListening(false);
          const msg = err === 'not-allowed' ? T('mic_blocked')
            : err === 'no-speech' ? T('no_speech')
              : err === 'network' ? T('net')
                : err === 'language-not-supported' ? T('lang_unsupported')
                  : err === 'aborted' ? '' : T('voice_err') + err;
          if (msg) toast(msg, 'warn');
        },
      });
      if (ok) { setListening(true); $hint.textContent = T('listening'); }
    };

    document.querySelectorAll('[data-try]').forEach((b) => {
      b.onclick = () => { typing = false; transcript = (trySet()[$lang.value] || trySet().en)[Number(b.dataset.try)]; understand(); };
    });
    document.getElementById('example').onclick = () => {
      typing = false; transcript = (isSite() ? EXAMPLES_SITE : EXAMPLES)[$lang.value] || (isSite() ? EXAMPLES_SITE : EXAMPLES).te; $t.value = transcript; understand();
    };
    document.getElementById('understand').onclick = () => { typing = false; transcript = $t.value; understand(); };

    if (draft) renderReview();
    else if (lastSaved) renderSaved(lastSaved);
  }

  function clearToday() {
    if (listener.active) listener.stop();
    stopSpeaking();
    transcript = ''; typing = false; draft = null; lastSaved = null;
    renderToday();
  }

  async function understand() {
    const text = (transcript || '').trim();
    if (!text) { toast(T('say_first'), 'warn'); return; }
    const date = (document.getElementById('date') || {}).value || today();
    const active = state.workers.filter((w) => w.active !== false);
    let result = null;
    if (state.ai.llm.enabled) {
      try { result = await api('POST', '/api/ai/parse', { transcript: text }); }
      catch (e) { toast('AI parser failed (' + e.message + '). Using built-in parser.', 'warn'); }
    }
    const local = parse(text, active, { works: state.works, categories: state.categories });
    if (!result) result = local;
    lastSaved = null;
    draft = {
      date, transcript: text, lang: speechCode(lang()), unmatched: result.unmatched || [],
      newNames: local.newNames || [],
      items: result.items.map((it) => {
        const w = workerById(it.workerId);
        const k = workById(it.workId);
        return { workerId: it.workerId, name: w ? w.name : it.name, lang: w ? w.lang : '', wage: k ? k.rate : (w ? w.wage : 0), workId: k ? k.id : null, acres: it.acres || 0, work: it.work, advance: it.advance || 0, payment: it.payment || 0, flags: it.flags || [] };
      }),
    };
    animateEntries = true;
    renderToday();
    const rv = document.getElementById('review');
    if (rv) rv.scrollIntoView({ behavior: 'smooth', block: 'start' });
    readBack(true);
  }

  // ---------- 🎙️ on one row: say just the new amount (or the right name) for that person ----------
  function rowListen(btn, apply) {
    if (!Listener.supported()) { toast(T('mic_hint_nomic'), 'warn'); return; }
    if (listener.active) { listener.stop(); return; }
    stopSpeaking();
    toast(T('row_hint'));
    const ok = listener.start(speechCode(lang()), {
      autoStopMs: 1400,
      pick: btn.dataset.pick === 'pay' ? (alts) => pickBest(alts, scorePay) : undefined,
      onText: (full, interim) => { const t = (full + ' ' + interim).replace(/,\s*$/, '').trim(); btn.title = t; if (t) toast('🎙️ “' + t + '”'); },
      onEnd: (full) => { btn.classList.remove('listening'); buzz(); if (full) apply(full); },
      onError: (e) => { btn.classList.remove('listening'); if (e === 'not-allowed') toast(T('mic_blocked'), 'warn'); else if (e === 'no-speech') toast(T('no_speech'), 'warn'); },
    });
    if (ok) { btn.classList.add('listening'); buzz(); chime(true); }
  }

  function fixDayRow(i, text) {
    const it = draft.items[i];
    if (!it) return;
    const active = state.workers.filter((w) => w.active !== false);
    const opts = { works: state.works, categories: state.categories };
    // only another worker's name said → it was the wrong person
    const whole = parse(text, active, opts);
    const other = whole.items.length === 1 && whole.items[0].workerId !== it.workerId ? whole.items[0] : null;
    if (other && !draft.items.some((x) => x.workerId === other.workerId)) {
      const w = workerById(other.workerId);
      it.workerId = w.id; it.name = w.name; it.lang = w.lang;
      if (!workById(it.workId)) it.wage = w.wage;
    }
    const w = workerById(it.workerId);
    const x = parse((w ? w.name : it.name) + ' ' + text, w ? [w] : [], opts).items[0];
    if (x) {
      if (x.work !== null && !(other && x.work === 1 && !/\d/.test(text))) it.work = x.work;
      if (x.workId && x.workId !== it.workId) { it.workId = x.workId; const k = workById(x.workId); if (k) it.wage = k.rate; }
      if (x.acres) it.acres = x.acres;
      if (x.advance) it.advance = x.advance;
      if (x.payment) it.payment = x.payment;
      it.flags = (x.flags || []).filter((f) => f !== 'corrected');
    }
    renderReview();
    const line = readBackLines(true, [it]).slice(1, -1).join(' ');
    toast(T('row_fixed', readBackLines(false, [it]).slice(1, -1).join(' ')));
    if (line) speak(line, UI.uiLang(lang()), { useServer: state.ai.tts.enabled });
  }

  // ---------- spoken read-back in the employer's language ----------
  function readBackLines(spoken, items) {
    const l = UI.uiLang(lang());
    const amt = (n) => (n ? (spoken ? sayRs(n) : I18N.fmtAmt(n)) : 0);
    const lines = UI.readBack(l, (items || draft.items).map((it) => {
      const k = workById(it.workId);
      return { name: nameIn(workerById(it.workerId), l) || it.name, work: it.work, advance: amt(it.advance), payment: amt(it.payment), workName: k ? I18N.workName(k.names, l) : '', acres: k && k.unit === 'acre' ? it.acres : 0 };
    }));
    // "కొత్తగా సరోజ వచ్చింది": say the new person too, so the owner never thinks the day is complete without them
    if (!items && draft && draft.newNames && draft.newNames.length) {
      const say = draft.newNames.map((n) => T('rb_new', (l === 'en' ? n.name : n.heard) || n.name));
      lines.splice(Math.max(1, lines.length - 1), 0, ...say);
    }
    return lines;
  }

  async function readBack(auto) {
    if (!draft) return;
    const l = UI.uiLang(lang());
    if (auto && !hasVoice(l) && !state.ai.tts.enabled) return; // stay quiet when no voice; the button still explains
    const btn = document.getElementById('hearBack');
    if (!auto && btn) return speakToggle(btn, readBackLines(true).join(' '), l);   // tap again = Stop
    if (btn) btn.classList.add('speaking');
    await speak(readBackLines(true).join(' '), l, { useServer: state.ai.tts.enabled });
    const b2 = document.getElementById('hearBack');
    if (b2) b2.classList.remove('speaking');
  }

  // ---------- step 2: check ----------
  function amountWarning(it) {
    const big = it.wage ? it.wage * 5 : 5000;
    const w = [];
    if (it.advance > big) w.push(T('warn_adv', rupees(it.advance)));
    if (it.payment > big * 4) w.push(T('warn_pay', rupees(it.payment)));
    return w;
  }

  function workSeg(it, i) {
    const k = workById(it.workId);
    if (k && k.unit === 'acre') {
      return `<div class="seg acre-seg" role="group">
        <span class="seg-days on">
          <button type="button" data-i="${i}" data-acres="-0.5" aria-label="-">−</button>
          <b>${it.acres || 0}</b> ${esc(T('acres_unit'))}
          <button type="button" data-i="${i}" data-acres="0.5" aria-label="+">＋</button>
        </span>
        <input class="inline-num acre-in no-speak" type="number" min="0" step="0.5" data-i="${i}" data-f="acres" value="${it.acres || ''}" aria-label="${esc(T('acres_unit'))}">
        <button type="button" class="${it.work === 0 ? 'on' : ''}" data-i="${i}" data-work="0">${esc(T('absent'))}</button>
      </div>`;
    }
    const opts = [[1, T('full')], [0.5, T('half')], [0, T('absent')]];
    const isDays = it.work !== null && it.work > 1;
    return `<div class="seg" role="group">
      ${opts.map(([v, lbl]) => `<button type="button" class="${it.work === v ? 'on' : ''}" data-i="${i}" data-work="${v}">${esc(lbl)}</button>`).join('')}
      <span class="seg-days ${isDays ? 'on' : ''}">
        <button type="button" data-i="${i}" data-days="-1" aria-label="-1">−</button>
        ${isDays ? `<b>${it.work}</b> ` : ''}${esc(T('days_unit'))}
        <button type="button" data-i="${i}" data-days="1" aria-label="+1">＋</button>
      </span>
    </div>`;
  }

  function renderReview() {
    const $r = document.getElementById('review');
    if (!$r || !draft) return;
    const notListed = state.workers.filter((w) => w.active !== false && !draft.items.some((i) => i.workerId === w.id));
    const total = draft.items.reduce((s, it) => s + itemEarned(it), 0);
    const adv = draft.items.reduce((s, it) => s + (Number(it.advance) || 0), 0);
    const paid = draft.items.reduce((s, it) => s + (Number(it.payment) || 0), 0);
    const anim = animateEntries; animateEntries = false;
    $r.innerHTML = `
      <div class="card review ${anim ? 'card-in' : ''}">
        <div class="row between wrap">
          <h2>${esc(T('check_title'))} · ${esc(uiDate(draft.date))}</h2>
          <button class="icon-pill hear" id="hearBack">${esc(T('hear_back'))}<span class="bars"><i></i><i></i><i></i></span></button>
        </div>
        <div class="heard-line">“${esc(readBackLines().slice(1, -1).join(' ') || readBackLines()[0])}”</div>
        ${state.works.length && draft.items.length ? `<label class="chip-input day-work">${KIND_ICON()} ${esc(T('work_today'))} <select id="dayWork">${workOptions('', T('keep_each'))}</select></label>` : ''}

        ${draft.newNames.map((n, k) => `
          <div class="newname" data-k="${k}">
            <div>👤 ${esc(T('new_name'))} <strong>${esc(n.name)}</strong>${n.heard !== n.name ? ` <span class="muted">(${esc(n.heard)})</span>` : ''}</div>
            <form class="row gap wrap" data-newname="${k}">
              <select name="lang" title="${esc(T('f_lang'))}">${langOptions(newWorkerLang(), false)}</select>
              <input name="wage" type="number" min="0" step="10" value="${newWorkerWage(n.workId)}" title="${esc(T('f_wage'))}" style="width:90px">
              <input name="name" value="${esc(n.name)}" title="${esc(T('f_name'))}" style="width:120px">
              <button class="btn small primary">${esc(T('add_name', UI.uiLang(lang()) === 'en' ? n.name : (n.heard || n.name)))}</button>
            </form>
          </div>`).join('')}
        ${draft.unmatched.length && !draft.newNames.length ? `<div class="notice warn">${esc(T('no_match'))} ${draft.unmatched.map((u) => `<em>“${esc(u)}”</em>`).join(', ')}</div>` : ''}
        ${draft.items.length ? '' : `<div class="notice">${esc(T('nobody'))}</div>`}

        <div class="entry-list">
          ${draft.items.map((it, i) => {
            const warns = amountWarning(it);
            const unclear = it.flags.includes('amount-type-unclear');
            return `<div class="entry ${unclear || warns.length ? 'flag' : ''} ${anim ? 'stagger' : ''}" style="--i:${i}">
              <div class="entry-head">
                ${avatar(dn(workerById(it.workerId)) || it.name)}
                <div class="grow"><strong>${esc(dn(workerById(it.workerId)) || it.name)}</strong><div class="tiny muted">₹<input class="inline-num no-speak" type="number" min="0" step="10" data-i="${i}" data-f="wage" value="${it.wage}">${esc(workById(it.workId) && workById(it.workId).unit === 'acre' ? T('per_acre') : T('per_day'))}</div></div>
                <div class="earned">${rupees(itemEarned(it))}</div>
                <button class="row-mic" data-rowmic="${i}" title="${esc(T('row_mic'))}" aria-label="${esc(T('row_mic'))}">🎙️</button>
                <button class="icon-btn" data-remove="${i}" title="✕">✕</button>
              </div>
              ${state.works.length ? `<select class="work-sel" data-i="${i}" data-wsel="1" aria-label="${esc(T('work'))}">${workOptions(it.workId, T('no_work'))}</select>` : ''}
              ${workSeg(it, i)}
              ${it.flags.includes('acres-missing') && !it.acres ? `<div class="ask">📐 ${esc(T('acres_missing'))}</div>` : ''}
              <div class="money">
                <label>${esc(T('advance'))} ₹<input type="number" min="0" step="50" data-i="${i}" data-f="advance" value="${it.advance || ''}" placeholder="0"></label>
                <label>${esc(T('paid'))} ₹<input type="number" min="0" step="50" data-i="${i}" data-f="payment" value="${it.payment || ''}" placeholder="0"></label>
              </div>
              ${unclear ? `<div class="ask">${esc(T('ask_type', rupees(it.payment)))} <button data-i="${i}" data-as="advance">${esc(T('advance'))}</button> <button data-i="${i}" data-as="payment">${esc(T('pay_btn'))}</button></div>` : ''}
              ${warns.map((w) => `<div class="ask">⚠️ ${esc(w)}</div>`).join('')}
              ${it.flags.includes('corrected') ? `<div class="tiny ok-text">${esc(T('corrected'))}</div>` : ''}
            </div>`;
          }).join('')}
        </div>

        ${notListed.length ? `<select id="addRow" class="add-row"><option value="">${esc(T('add_other'))}</option>${notListed.map((w) => `<option value="${w.id}">${esc(dn(w))}</option>`).join('')}</select>` : ''}

        <div class="totals">
          <div><span>${esc(T('wages'))}</span><strong>${rupees(total)}</strong></div>
          <div><span>${esc(T('advance'))}</span><strong>${rupees(adv)}</strong></div>
          <div><span>${esc(T('paid'))}</span><strong>${rupees(paid)}</strong></div>
        </div>
        <div class="row gap end">
          <button class="btn ghost" id="discard">${esc(T('discard'))}</button>
          <button class="btn primary big" id="confirm" ${draft.items.length ? '' : 'disabled'}>${esc(T('confirm'))}</button>
        </div>
      </div>`;

    $r.querySelectorAll('[data-rowmic]').forEach((b) => {
      b.onclick = () => rowListen(b, (text) => fixDayRow(Number(b.dataset.rowmic), text));
    });
    $r.querySelectorAll('[data-f]').forEach((el) => {
      el.onchange = () => {
        const it = draft.items[Number(el.dataset.i)];
        it[el.dataset.f] = Number(el.value) || 0;
        if (el.dataset.f === 'advance' || el.dataset.f === 'payment') it.flags = it.flags.filter((x) => x !== 'amount-type-unclear');
        renderReview();
      };
    });
    $r.querySelectorAll('[data-wsel]').forEach((el) => {
      el.onchange = () => {
        const it = draft.items[Number(el.dataset.i)];
        const k = workById(el.value);
        it.workId = k ? k.id : null;
        if (k) it.wage = k.rate;
        if (k && k.unit === 'acre' && !it.acres) it.flags.push('acres-missing');
        if (k && k.unit !== 'acre') { it.acres = 0; if (it.work === null) it.work = 1; }
        renderReview();
      };
    });
    $r.querySelectorAll('[data-acres]').forEach((el) => {
      el.onclick = () => { const it = draft.items[Number(el.dataset.i)]; it.acres = Math.max(0, (Number(it.acres) || 0) + Number(el.dataset.acres)); if (it.work === 0 || it.work === null) it.work = 1; renderReview(); };
    });
    const $dw = document.getElementById('dayWork');
    if ($dw) $dw.onchange = () => {
      const k = workById($dw.value);
      if (!k) return;
      for (const it of draft.items) {
        if (it.work === 0) continue;
        it.workId = k.id; it.wage = k.rate;
        if (k.unit !== 'acre') it.acres = 0; else if (!it.acres) it.flags.push('acres-missing');
      }
      renderReview();
    };
    $r.querySelectorAll('[data-work]').forEach((el) => {
      el.onclick = () => { const it = draft.items[Number(el.dataset.i)]; const v = Number(el.dataset.work); it.work = it.work === v ? null : v; renderReview(); };
    });
    $r.querySelectorAll('[data-days]').forEach((el) => {
      el.onclick = () => {
        const it = draft.items[Number(el.dataset.i)];
        const cur = it.work !== null && it.work > 1 ? it.work : 1;
        it.work = Math.max(1, Math.min(31, cur + Number(el.dataset.days)));
        renderReview();
      };
    });
    $r.querySelectorAll('[data-as]').forEach((el) => {
      el.onclick = () => {
        const it = draft.items[Number(el.dataset.i)];
        const amt = it.payment || it.advance;
        if (el.dataset.as === 'advance') { it.advance = amt; it.payment = 0; } else { it.payment = amt; it.advance = 0; }
        it.flags = it.flags.filter((x) => x !== 'amount-type-unclear');
        renderReview();
      };
    });
    $r.querySelectorAll('[data-remove]').forEach((el) => {
      el.onclick = () => { draft.items.splice(Number(el.dataset.remove), 1); renderReview(); };
    });
    $r.querySelectorAll('[data-newname]').forEach((form) => {
      form.onsubmit = async (ev) => {
        ev.preventDefault();
        const n = draft.newNames[Number(form.dataset.newname)];
        try {
          const aliases = [n.heard].filter((a) => a && a !== form.name.value);
          await api('POST', '/api/workers', { name: form.name.value, aliases, lang: form.lang.value, wage: form.wage.value, workId: n.workId || null });
          toast(T('added', form.name.value));
          await refresh();
          const keepDate = draft.date;
          transcript = draft.transcript;
          await understand();
          if (draft) draft.date = keepDate;
        } catch (e) { toast(e.message, 'warn'); }
      };
    });
    const add = document.getElementById('addRow');
    if (add) add.onchange = () => {
      const w = workerById(add.value);
      if (w) { const k = workById(w.workId); draft.items.push({ workerId: w.id, name: w.name, lang: w.lang, wage: k ? k.rate : w.wage, workId: k ? k.id : null, acres: 0, work: 1, advance: 0, payment: 0, flags: [] }); renderReview(); }
    };
    document.getElementById('hearBack').onclick = () => readBack(false);
    document.getElementById('discard').onclick = clearToday;
    document.getElementById('confirm').onclick = confirmDay;
  }

  // A new person is added in the owner's own language (changeable in the form)
  const WORKER_LANGS = ['te', 'hi', 'ta', 'kn', 'mr', 'bn', 'en'];
  function newWorkerLang() { const l = String(lang()).slice(0, 2); return WORKER_LANGS.includes(l) ? l : 'te'; }
  function newWorkerWage(workId) {
    const own = workId && workById(workId);
    if (own && own.unit !== 'acre') return own.rate;   // "Gopal mason" → the mason's day rate
    // the per-day rate most of today's workers are on, else 500
    const counts = {};
    for (const it of (draft && draft.items) || []) { const k = workById(it.workId); if (k && k.unit !== 'acre' && it.work) counts[k.rate] = (counts[k.rate] || 0) + 1; }
    const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    return best ? Number(best[0]) : 500;
  }

  async function confirmDay() {
    // "కొత్తగా సరోజ వచ్చింది" but Saroja not added yet → ask before saving the day without her
    if (draft && draft.newNames && draft.newNames.length) {
      const en = UI.uiLang(lang()) === 'en';
      const names = draft.newNames.map((n) => (en ? n.name : (n.heard || n.name))).join(', ');
      const saveAnyway = await Shell.dialog({ text: T('new_not_added', names), yes: T('save_without'), no: T('add_name', names), preferNo: true });
      if (!saveAnyway) {
        const f = document.querySelector('[data-newname]');
        if (f) { f.scrollIntoView({ behavior: 'smooth', block: 'center' }); const b = f.querySelector('button.primary'); if (b) setTimeout(() => b.focus(), 300); }
        return;
      }
    }
    const btn = document.getElementById('confirm');
    btn.disabled = true; btn.textContent = T('saving');
    stopSpeaking();
    try {
      const out = await api('POST', '/api/days', {
        date: draft.date, transcript: draft.transcript, lang: draft.lang, source: 'voice',
        items: draft.items.map((it) => ({ workerId: it.workerId, work: it.work, workId: it.workId, acres: it.acres, wage: it.wage, advance: it.advance, payment: it.payment })),
      });
      await refresh();
      draft = null; transcript = ''; typing = false; lastSaved = out; lastSaved.fresh = true;
      setTimeout(() => Shell.maybeOfferInstall(true), 2500);
      renderToday();
      const rv = document.getElementById('review');
      if (rv) rv.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      toast(e.message, 'warn');
      btn.disabled = false; btn.textContent = T('confirm');
    }
  }

  // ---------- step 3: receipts ----------
  const CHECK_SVG = '<svg class="check-anim" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="M14 27l8 8 16-17"/></svg>';

  function renderSaved(out) {
    const $r = document.getElementById('review');
    if (!$r) return;
    const fresh = out.fresh; out.fresh = false;
    $r.innerHTML = `
      <div class="card saved ${fresh ? 'card-in' : ''}">
        <div class="row between wrap">
          <h2 class="row gap">${fresh ? CHECK_SVG : '✅'} ${esc(T('saved', out.receipts.length))}</h2>
          <button class="btn small ghost" id="newDay">${esc(T('speak_another'))}</button>
        </div>
        <p class="muted">${esc(T('saved_hint'))}</p>
        <div class="receipt-list">${out.receipts.map((r, i) => receiptRow(r, fresh ? i : -1)).join('')}</div>
      </div>`;
    wireReceiptRows($r);
    document.getElementById('newDay').onclick = clearToday;
  }

  function receiptRow(r, i) {
    const w = workerById(r.workerId) || { name: '?', lang: 'en', phone: '' };
    return `<div class="receipt-row ${i >= 0 ? 'stagger' : ''}" style="--i:${Math.max(0, i || 0)}" data-token="${r.id}">
      <div class="row gap">${avatar(dn(w))}<div><strong>${esc(dn(w))}</strong> <span class="pill">${esc(langLabel(w.lang))}</span>
        <div class="tiny muted">${esc(uiDate(r.date))} · ${esc(T('balance'))} ${rupees(r.balanceAfter)} · ${r.fixedBy ? `<span class="pill ok">✔ ${esc(T('fixed_pill'))}</span>` : statusBadge(r.status)}</div></div></div>
      <div class="row gap wrap">
        <button class="btn small" data-play="${r.id}">${esc(T('play'))}</button>
        <a class="btn small ghost" href="#/r/${r.id}" target="_blank" rel="noopener">${esc(T('worker_view'))}</a>
        <button class="btn small ghost wa" data-wa="${r.id}">WhatsApp</button>
        <button class="btn small ghost" data-copy="${r.id}" title="${esc(T('copy_link'))}">🔗</button>
      </div>
    </div>`;
  }

  function statusBadge(s) {
    if (s === 'correct') return `<span class="pill ok">${esc(T('st_correct'))}</span>`;
    if (s === 'wrong') return `<span class="pill bad">${esc(T('st_wrong'))}</span>`;
    if (s === 'void') return `<span class="pill">${esc(T('st_void'))}</span>`;
    return `<span class="pill wait pulse-dot">${esc(T('st_wait'))}</span>`;
  }

  function wireReceiptRows(root) {
    root.querySelectorAll('[data-play]').forEach((b) => {
      b.onclick = async () => {
        if (b.classList.contains('speaking')) { stopSpeaking(); return; }
        const v = await api('GET', '/api/receipts/' + b.dataset.play);
        speakToggle(b, receiptText(v, true).join(' '), v.worker.lang);
      };
    });
    root.querySelectorAll('[data-copy]').forEach((b) => {
      b.onclick = async () => {
        const url = receiptUrl(b.dataset.copy);
        try { await navigator.clipboard.writeText(url); toast(T('link_copied')); } catch (e) { prompt(T('copy_link'), url); }
      };
    });
    root.querySelectorAll('[data-wa]').forEach((b) => {
      b.onclick = async () => {
        const v = await api('GET', '/api/receipts/' + b.dataset.wa);
        const rec = state.receipts.find((x) => x.id === b.dataset.wa);
        const w = (rec && workerById(rec.workerId)) || {};
        const text = receiptText(v).slice(0, -1).join('\n') + '\n\n👉 ' + receiptUrl(b.dataset.wa);
        window.open(whatsappLink(w.phone, text), '_blank', 'noopener');
      };
    });
  }

  // ======================================================================
  // TALK — మాట / बात: two people, two languages, one phone
  // ======================================================================
  const PB = window.BoloPhrases;
  const TALK_LANGS = { te: 'తెలుగు', hi: 'हिन्दी', en: 'English' };
  const SPEAK_IN = { te: 'తెలుగులో మాట్లాడండి', hi: 'हिंदी में बोलिए', en: 'Speak in English' };
  const talk = { me: null, them: null, chat: [], cat: 'site', busy: false };
  const translators = {};   // "te>hi" → Chrome on-device Translator

  function talkDefaults() {
    if (!talk.me) talk.me = TALK_LANGS[lang()] ? lang() : 'te';
    if (!talk.them) talk.them = talk.me === 'hi' ? 'te' : 'hi';
  }

  const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]);
  const hasDeviceTranslator = () => typeof self !== 'undefined' && 'Translator' in self;

  // Must start from a tap (browser rule for the first model download)
  function warmTranslator(from, to) {
    if (!hasDeviceTranslator() || from === to) return;
    const key = from + '>' + to;
    if (translators[key]) return;
    translators[key] = (async () => {
      try {
        const avail = await self.Translator.availability({ sourceLanguage: from, targetLanguage: to });
        if (avail === 'unavailable') return null;
        if (avail !== 'available') toast(T('preparing'));
        return await self.Translator.create({ sourceLanguage: from, targetLanguage: to });
      } catch (e) { return null; }
    })();
  }

  async function translateText(text, from, to) {
    const best = PB.match(text, from);
    if (best[0] && best[0].score >= 0.62) return { text: best[0].phrase[to], via: 'phrase', phrase: best[0].phrase };
    const key = from + '>' + to;
    if (translators[key]) {
      // never wait forever: the first model download can take a while
      const tr = await withTimeout(translators[key], 6000);
      if (tr) { const out = await withTimeout(tr.translate(text).catch(() => null), 6000); if (out) return { text: out, via: 'device' }; }
    }
    if (state.ai.llm.enabled) {
      try { const r = await api('POST', '/api/ai/translate', { text, from, to }); if (r.text) return r; } catch (e) { /* fall through */ }
    }
    const sugg = best.filter((b) => b.score >= 0.35).slice(0, 3).map((b) => b.phrase);
    return { text: '', via: sugg.length ? 'suggest' : 'none', suggestions: sugg };
  }

  async function sayTo(text, l) {
    const res = await speak(text, l, { useServer: state.ai.tts.enabled });
    voiceFail(res);
  }

  async function addTurn(side, text, fromPhrase) {
    const from = side === 'me' ? talk.me : talk.them;
    const to = side === 'me' ? talk.them : talk.me;
    const turn = { side, from, to, text, out: '', via: '', pending: true, suggestions: [] };
    talk.chat.push(turn);
    renderChat();
    const r = fromPhrase ? { text: fromPhrase[to], via: 'phrase' } : await translateText(text, from, to);
    Object.assign(turn, { out: r.text, via: r.via, suggestions: r.suggestions || [], pending: false });
    renderChat();
    if (turn.out) sayTo(turn.out, to);
  }

  function viaTag(v) {
    return v === 'phrase' ? '📖 ' + T('via_phrase') : v === 'device' ? '⚡ ' + T('via_device') : v === 'ai' ? '✨ ' + T('via_ai') : '';
  }

  function renderChat() {
    const $c = document.getElementById('chat');
    if (!$c) return;
    if (!talk.chat.length) { $c.innerHTML = `<div class="chat-empty">${esc(T('talk_empty'))}</div>`; return; }
    $c.innerHTML = talk.chat.map((m, i) => `
      <div class="msg ${m.side} stagger" style="--i:0">
        <div class="msg-who">${esc(m.side === 'me' ? T('me') : T('them'))} · ${esc(TALK_LANGS[m.from])} → ${esc(TALK_LANGS[m.to])}</div>
        <div class="msg-orig" lang="${m.from}">${esc(m.text)}</div>
        ${m.pending ? `<div class="msg-out muted">${esc(T('translating'))}</div>` : ''}
        ${m.out ? `<div class="msg-out" lang="${m.to}">${esc(m.out)} <button class="icon-btn say" data-say="${i}" title="🔊">🔊</button></div><div class="tiny muted">${esc(viaTag(m.via))}</div>` : ''}
        ${m.via === 'suggest' ? `<div class="tiny">${esc(T('did_you_mean'))}</div><div class="chips">${m.suggestions.map((p) => `<button class="chip pick" data-pick="${i}" data-pid="${p.id}">${esc(p[m.from])}</button>`).join('')}</div>` : ''}
        ${m.via === 'none' ? `<div class="tiny warn-text">${esc(hasDeviceTranslator() || state.ai.llm.enabled ? T('no_translate') : T('no_engine'))}</div>` : ''}
      </div>`).join('');
    $c.scrollTop = $c.scrollHeight;
    $c.querySelectorAll('[data-say]').forEach((b) => { b.onclick = () => { const m = talk.chat[Number(b.dataset.say)]; sayTo(m.out, m.to); }; });
    $c.querySelectorAll('[data-pick]').forEach((b) => {
      b.onclick = () => {
        const m = talk.chat[Number(b.dataset.pick)];
        const p = PB.PHRASES[Number(b.dataset.pid)];
        Object.assign(m, { text: p[m.from], out: p[m.to], via: 'phrase', suggestions: [] });
        renderChat(); sayTo(m.out, m.to);
      };
    });
  }

  function renderTalk() {
    talkDefaults();
    const micOk = Listener.supported();
    const opt = (sel) => Object.entries(TALK_LANGS).map(([c, n]) => `<option value="${c}" ${c === sel ? 'selected' : ''}>${n}</option>`).join('');
    const cats = Object.entries(PB.CATS);
    const list = PB.PHRASES.filter((p) => p.cat === talk.cat);
    $app.innerHTML = `
      <section class="today-head sticky-head">
        <div><div class="hello">💬 ${esc(T('nav_talk'))}</div><h1>${esc(T('talk_title'))}</h1></div>
      </section>
      <p class="muted talk-sub">${esc(T('talk_sub'))}</p>

      <section class="card talk-card">
        <div class="talk-pair">
          <label class="chip-input" title="${esc(T('me'))}">🙋 <select id="tMe" class="no-speak" aria-label="${esc(T('me'))}">${opt(talk.me)}</select></label>
          <button class="icon-pill swap" id="tSwap" title="${esc(T('swap'))}" aria-label="${esc(T('swap'))}">⇄</button>
          <label class="chip-input" title="${esc(T('them'))}">👷 <select id="tThem" class="no-speak" aria-label="${esc(T('them'))}">${opt(talk.them)}</select></label>
        </div>
        <div class="talk-mics">
          ${['me', 'them'].map((side) => {
            const l = side === 'me' ? talk.me : talk.them;
            return `<div class="talk-side ${side}">
              <div class="mic-ring small"><span class="wave-ring"></span><span class="wave-ring"></span>
                <button class="mic talk-mic ${micOk ? '' : 'disabled'}" data-side="${side}" aria-label="${esc(SPEAK_IN[l])}"><svg class="mic-svg" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7"/></svg></button>
              </div>
              <div class="talk-label" lang="${l}">${esc(SPEAK_IN[l])}</div>
              <div class="tiny muted">${esc(side === 'me' ? T('me') : T('them'))}</div>
            </div>`;
          }).join('')}
        </div>
        <div id="talkInterim" class="interim center"></div>
        <div id="chat" class="chat"></div>
        <form id="talkType" class="row gap talk-type">
          <input name="msg" class="no-speak" placeholder="${esc(T('type_msg'))}" autocomplete="off">
          <button class="btn small primary send-btn" aria-label="➤">➤</button>
          <div class="clear-row"><button type="button" class="btn small ghost" id="tClear">🧹 ${esc(T('clear_chat'))}</button></div>
        </form>
      </section>

      <section class="card">
        <h2>${esc(T('phrasebook'))}</h2>
        <p class="tiny muted">${esc(T('phrase_tip'))}</p>
        <div class="chips cats">${cats.map(([k, c]) => `<button class="chip cat ${k === talk.cat ? 'on' : ''}" data-cat="${k}">${c.icon} ${esc(c[UI.uiLang(lang())] || c.en)}</button>`).join('')}</div>
        <div class="phrase-grid">${list.map((p, i) => `
          <button class="phrase stagger" style="--i:${i}" data-phrase="${p.id}">
            <span class="ph-me" lang="${talk.me}">${esc(p[talk.me])}</span>
            <span class="ph-them" lang="${talk.them}">${esc(p[talk.them])}</span>
          </button>`).join('')}</div>
      </section>`;

    renderChat();
    const $int = document.getElementById('talkInterim');
    document.getElementById('tMe').onchange = (e) => { talk.me = e.target.value; if (talk.me === talk.them) talk.them = talk.me === 'hi' ? 'te' : 'hi'; renderTalk(); };
    document.getElementById('tThem').onchange = (e) => { talk.them = e.target.value; if (talk.me === talk.them) talk.me = talk.them === 'hi' ? 'te' : 'hi'; renderTalk(); };
    document.getElementById('tSwap').onclick = () => { [talk.me, talk.them] = [talk.them, talk.me]; renderTalk(); };
    document.getElementById('tClear').onclick = () => { talk.chat = []; renderChat(); };
    document.querySelectorAll('[data-cat]').forEach((b) => { b.onclick = () => { talk.cat = b.dataset.cat; renderTalk(); }; });
    document.querySelectorAll('[data-phrase]').forEach((b) => {
      b.onclick = () => { const p = PB.PHRASES[Number(b.dataset.phrase)]; addTurn('me', p[talk.me], p); };
    });
    document.getElementById('talkType').onsubmit = (ev) => {
      ev.preventDefault();
      const v = ev.target.msg.value.trim();
      if (!v) return;
      warmTranslator(talk.me, talk.them);
      ev.target.msg.value = '';
      addTurn('me', v);
    };
    document.querySelectorAll('.talk-mic').forEach((btn) => {
      btn.onclick = () => {
        if (!micOk) { toast(T('mic_hint_nomic'), 'warn'); return; }
        const side = btn.dataset.side;
        const from = side === 'me' ? talk.me : talk.them;
        const to = side === 'me' ? talk.them : talk.me;
        const ring = btn.parentElement;
        if (listener.active) { listener.stop(); return; }
        stopSpeaking();
        warmTranslator(from, to);
        const set = (on) => { if (btn.classList.contains('listening') !== on) chime(on); btn.classList.toggle('listening', on); ring.classList.toggle('listening', on); };
        const ok = listener.start(speechCode(from), {
          autoStopMs: 1800,
          onText: (full, interim) => { $int.textContent = (full + ' ' + interim).replace(/,\s*$/, '').trim(); },
          onEnd: (full) => { set(false); $int.textContent = ''; if (full) addTurn(side, full.replace(/,\s*$/, '')); },
          onError: (err) => { set(false); if (err !== 'aborted' && err !== 'no-speech') toast(T('voice_err') + err, 'warn'); },
        });
        if (ok) set(true);
      };
    });
  }

  // ======================================================================
  // WORK & RATES — crops, their work, rate per day or per acre (voice first)
  // ======================================================================
  let workersView = 'people';

  function viewToggle() {
    return `<div class="view-toggle sticky-head" role="tablist">
      <button class="${workersView === 'people' ? 'on' : ''}" data-view="people">${esc(T('tab_workers'))}</button>
      <button class="${workersView === 'rates' ? 'on' : ''}" data-view="rates">${esc(T('tab_rates'))}</button>
    </div>`;
  }
  function wireToggle() {
    document.querySelectorAll('[data-view]').forEach((b) => { b.onclick = () => { workersView = b.dataset.view; renderWorkers(); }; });
  }

  function renderRates() {
    const cats = state.categories;
    const usage = (kid) => state.workers.filter((w) => w.workId === kid).length;
    const l = UI.uiLang(lang());
    const otherNames = (k) => ['te', 'hi', 'en'].filter((x) => x !== l && k.names[x] && k.names[x] !== k.names[l]).map((x) => k.names[x]).join(' · ');
    $app.innerHTML = `
      ${viewToggle()}
      <section class="card add-card">
        <h1>${esc(T('rates_title'))}</h1>
        <p class="muted">${esc(T('rates_sub'))}</p>
        <div class="voice-add">
          <div class="mic-ring small"><span class="wave-ring"></span><span class="wave-ring"></span>
            <button id="workMic" class="mic small-mic" aria-label="${esc(T('add_work'))}"><svg class="mic-svg" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7"/></svg></button>
          </div>
          <div>
            <strong>${esc(T('just_say'))}</strong> ${esc(T('say_work'))}
            <div class="muted">${esc(T('eg'))} ${esc(T('work_eg'))}</div>
            <div id="workHeard" class="interim"></div>
          </div>
        </div>
        <div id="workPreview" class="parsed" hidden></div>
        <form id="addWork" class="work-form">
          <fieldset>
            <legend>${esc(T('step_crop'))}</legend>
            <div class="row gap wrap">
              <label class="field grow">${esc(T('crop'))} <select name="catId" id="wCat">${cats.map((c) => `<option value="${c.id}">${esc(catNameUI(c))}</option>`).join('')}<option value="__new">${esc(T('new_crop'))}</option></select></label>
              <label class="field grow" id="newCatField" hidden>${esc(T('new_crop_name'))} <input name="newCat" placeholder="${esc(T('new_crop_ph'))}"></label>
            </div>
          </fieldset>
          <fieldset>
            <legend>${esc(T('step_work'))}</legend>
            <div class="row gap wrap">
              <label class="field grow">${esc(T('work_name'))} <input name="name" placeholder="${esc(T('work_name_ph'))}"></label>
              <label class="field rate-field">${esc(T('rate'))} <input name="rate" type="number" min="0" step="50" value="500"></label>
              <div class="field"><span>${esc(T('unit'))}</span>
                <div class="seg unit-seg" role="group"><button type="button" data-u="day" class="on">${esc(T('unit_day'))}</button>${isSite() ? '' : `<button type="button" data-u="acre">${esc(T('unit_acre'))}</button>`}</div>
                <input type="hidden" name="unit" value="day">
              </div>
            </div>
            <p class="tiny muted" id="cropOnlyHint" hidden>${esc(T('crop_only_hint'))}</p>
          </fieldset>
          <div class="row gap end">
            <button type="button" class="btn ghost" id="wClear">${esc(T('clear'))}</button>
            <button class="btn primary" id="wSubmit">${esc(T('add_work'))}</button>
          </div>
        </form>
      </section>

      ${cats.map((c, ci) => {
        const ks = state.works.filter((k) => k.catId === c.id);
        return `<section class="card crop-card stagger" style="--i:${ci}">
          <div class="row between"><h2>${KIND_ICON()} ${esc(catNameUI(c))}</h2><span class="muted tiny">${ks.length}</span></div>
          ${ks.map((k) => `
            <div class="work-row">
              <div class="grow"><strong>${esc(workNameUI(k))}</strong><div class="tiny muted">${esc(otherNames(k))}</div></div>
              <span class="pill">${esc(T('n_people', usage(k.id)))}</span>
              <label class="rate-in">₹<input type="number" min="0" step="50" value="${k.rate}" data-rate="${k.id}" aria-label="${esc(T('rate'))}"></label>
              <select data-unit="${k.id}" aria-label="${esc(T('unit'))}"><option value="day" ${k.unit === 'day' ? 'selected' : ''}>${esc(T('unit_day'))}</option>${isSite() && k.unit !== 'acre' ? '' : `<option value="acre" ${k.unit === 'acre' ? 'selected' : ''}>${esc(T('unit_acre'))}</option>`}</select>
            </div>`).join('') || `<p class="muted tiny">—</p>`}
        </section>`;
      }).join('')}`;

    wireToggle();
    const form = document.getElementById('addWork');
    const $cat = document.getElementById('wCat');
    const $newCat = document.getElementById('newCatField');
    const $submit = document.getElementById('wSubmit');
    const $hint = document.getElementById('cropOnlyHint');
    const $prev = document.getElementById('workPreview');
    const setUnit = (u) => { form.unit.value = u; form.querySelectorAll('[data-u]').forEach((b) => b.classList.toggle('on', b.dataset.u === u)); };
    form.querySelectorAll('[data-u]').forEach((b) => { b.onclick = () => setUnit(b.dataset.u); });
    const sync = () => {
      const isNew = $cat.value === '__new';
      $newCat.hidden = !isNew;
      $hint.hidden = !isNew;
      $submit.textContent = isNew && !form.name.value.trim() ? T('add_crop') : T('add_work');
    };
    $cat.onchange = sync;
    form.name.oninput = sync;
    const showPreview = (heard, p) => {
      const cropTxt = p.catId ? catNameUI(state.categories.find((c) => c.id === p.catId)) : p.newCat ? '＋ ' + p.newCat : '';
      const chips = [
        cropTxt && `<span class="pill">${KIND_ICON()} ${esc(cropTxt)}</span>`,
        p.name && `<span class="pill">🛠️ ${esc(p.name)}</span>`,
        p.rate && `<span class="pill ok">₹${p.rate} ${esc(p.unit === 'acre' ? T('unit_acre') : T('unit_day'))}</span>`,
      ].filter(Boolean).join(' ');
      $prev.hidden = false;
      $prev.innerHTML = `<div class="tiny muted">${esc(T('you_said'))}</div><div class="said">“${esc(heard)}”</div><div class="row gap wrap">${chips}</div>`;
    };
    const clearForm = () => {
      form.reset(); setUnit('day'); $prev.hidden = true; $prev.innerHTML = '';
      document.getElementById('workHeard').textContent = ''; sync();
    };
    document.getElementById('wClear').onclick = clearForm;
    const fill = (text) => {
      const p = window.BoloParser.parseWorkSpeech(text, { categories: state.categories });
      // each new sentence replaces the previous one completely
      form.name.value = p.name || '';
      if (p.rate) form.rate.value = p.rate;
      setUnit(p.unit || 'day');
      if (p.catId) { $cat.value = p.catId; form.newCat.value = ''; }
      else if (p.newCat) { $cat.value = '__new'; form.newCat.value = p.newCat; }
      sync();
      showPreview(text, p);
    };
    const $mic = document.getElementById('workMic');
    const $ring = $mic.parentElement;
    const $heard = document.getElementById('workHeard');
    const setL = (on) => { if ($mic.classList.contains('listening') !== on) chime(on); $mic.classList.toggle('listening', on); $ring.classList.toggle('listening', on); };
    $mic.onclick = () => {
      if (!Listener.supported()) { toast(T('mic_hint_nomic'), 'warn'); return; }
      if (listener.active) { listener.stop(); return; }
      $heard.textContent = '';
      const ok = listener.start(speechCode(lang()), {
        autoStopMs: 2500,
        onText: (full, interim) => { $heard.textContent = (full + ' ' + interim).replace(/,\s*$/, '').trim(); },
        onEnd: (full) => { setL(false); $heard.textContent = ''; const t = full.replace(/[,\s]+$/, ''); if (t) { fill(t); toast(T('check_add')); } },
        onError: (e) => { setL(false); if (e !== 'aborted') toast(T('voice_err') + e, 'warn'); },
      });
      if (ok) setL(true);
    };
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      const ul = UI.uiLang(lang());
      const name = form.name.value.trim();
      const isNew = $cat.value === '__new';
      const cropName = form.newCat.value.trim();
      try {
        if (isNew && !name) {
          if (!cropName) { form.newCat.focus(); return; }
          await api('POST', '/api/categories', { names: { [ul]: cropName } });
          toast(T('work_added', cropName));
        } else {
          if (!name) { form.name.focus(); return; }
          const body = { names: { [ul]: name }, rate: form.rate.value, unit: form.unit.value };
          if (isNew) body.catNames = { [ul]: cropName || name }; else body.catId = $cat.value;
          await api('POST', '/api/works', body);
          toast(T('work_added', name));
        }
        await refresh(); renderRates();
      } catch (e) { toast(e.message, 'warn'); }
    };
    document.querySelectorAll('[data-rate]').forEach((el) => {
      el.onchange = async () => { await api('PUT', '/api/works/' + el.dataset.rate, { rate: el.value }); await refresh(); toast(T('rate_saved')); };
    });
    document.querySelectorAll('[data-unit]').forEach((el) => {
      el.onchange = async () => { await api('PUT', '/api/works/' + el.dataset.unit, { unit: el.value }); await refresh(); toast(T('rate_saved')); };
    });
  }

  // ======================================================================
  // WORKERS
  // ======================================================================
  function renderWorkers() {
    if (workersView === 'rates') return renderRates();
    const ws = state.workers;
    const totalDue = ws.reduce((s, w) => s + Math.max(0, w.balance), 0);
    $app.innerHTML = `
      ${viewToggle()}
      <section class="card add-card">
        <h1>${esc(T('add_worker_title'))}</h1>
        <div class="voice-add">
          <div class="mic-ring small"><span class="wave-ring"></span><span class="wave-ring"></span>
            <button id="addMic" class="mic small-mic" aria-label="${esc(T('add_worker_title'))}"><svg class="mic-svg" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7"/></svg></button>
          </div>
          <div>
            <strong>${esc(T('just_say'))}</strong> ${esc(T('just_say_rest'))}
            <div class="muted">${esc(T('eg'))} “Gopal, Hindi, 600” · “గోపాల్ తెలుగు 500” · “गोपाल हिंदी छह सौ”</div>
            <div id="addHeard" class="interim"></div>
          </div>
        </div>
        <form id="addWorker" class="grid-form">
          <label class="field">${esc(T('f_name'))} <input name="name" required placeholder="Gopal"></label>
          <label class="field">${esc(T('f_lang'))} <select name="lang">${langOptions('hi', false)}</select></label>
          <label class="field">${esc(T('usual_work'))} <select name="workId" id="wWork">${workOptions('', T('no_work'))}</select></label>
          <label class="field">${esc(T('f_wage'))} <input name="wage" type="number" min="0" step="10" value="600" required></label>
          <label class="field">${esc(T('f_phone'))} <input name="phone" inputmode="tel" placeholder="98xxxxxxxx"></label>
          <input type="hidden" name="aliases">
          <div class="field end-self"><button class="btn primary">${esc(T('add_worker_btn'))}</button></div>
        </form>
      </section>

      <section class="card">
        <div class="row between wrap"><h2>${esc(T('workers'))}</h2><span class="muted">${esc(T('total_due'))} <strong>${rupees(totalDue)}</strong></span></div>
        <div class="worker-grid">
          ${ws.map((w, i) => `
            <a class="worker-card stagger ${w.active === false ? 'inactive' : ''}" style="--i:${i}" href="#/worker/${w.id}">
              <div class="row gap">${avatar(dn(w))}<div class="grow"><strong>${esc(dn(w))}</strong><div class="tiny muted">${esc(langLabel(w.lang))}</div></div><span class="go">→</span></div>
              <div class="big-num ${w.balance < 0 ? 'neg' : ''}">${rupees(Math.abs(w.balance))}</div>
              <div class="tiny muted">${esc(w.balance < 0 ? T('adv_recover') : w.balance > 0 ? T('due_worker') : T('settled'))} · ${esc(T('n_days', w.days))}</div>
              ${workById(w.workId) ? `<div class="tiny work-tag">${KIND_ICON()} ${esc(workNameUI(workById(w.workId)))} · ₹${workById(w.workId).rate}${esc(workById(w.workId).unit === 'acre' ? T('per_acre') : T('per_day'))}</div>` : `<div class="tiny muted">${rupees(w.wage)}${esc(T('per_day'))}</div>`}
              <div class="row gap tiny">${w.pending ? `<span class="pill wait">${esc(T('n_waiting', w.pending))}</span>` : ''}${w.disputed ? `<span class="pill bad">${esc(T('n_disputed', w.disputed))}</span>` : ''}</div>
            </a>`).join('') || `<p class="muted">${esc(T('no_workers'))}</p>`}
        </div>
      </section>`;

    wireToggle();
    const form = document.getElementById('addWorker');
    form.workId.onchange = () => { const k = workById(form.workId.value); if (k) form.wage.value = k.rate; };
    const $mic = document.getElementById('addMic');
    const $ring = $mic.parentElement;
    const $heard = document.getElementById('addHeard');
    const fill = (text) => {
      const p = window.BoloParser.parseWorkerSpeech(text);
      if (p.name) form.name.value = p.name;
      if (p.alias && p.alias !== p.name) form.aliases.value = p.alias;
      if (p.lang) form.lang.value = p.lang;
      if (p.wage) form.wage.value = p.wage;
      const idx = window.BoloParser.buildWorkIndex(state.works, []);
      for (const word of text.split(/[\s,]+/)) {
        const key = window.BoloParser.wordKey(word);
        const hit = idx.find((e) => e.kind === 'work' && (key === e.key || (key.startsWith(e.key) && key.length - e.key.length <= 3)));
        if (hit) { form.workId.value = hit.id; if (!p.wage) form.wage.value = workById(hit.id).rate; if (p.name && window.BoloParser.wordKey(p.alias || p.name) === key) form.name.value = ''; break; }
      }
    };
    const setListening = (on) => { if ($mic.classList.contains('listening') !== on) chime(on); $mic.classList.toggle('listening', on); $ring.classList.toggle('listening', on); };
    $mic.onclick = () => {
      if (!Listener.supported()) { toast(T('mic_hint_nomic'), 'warn'); return; }
      if (listener.active) { listener.stop(); return; }
      const ok = listener.start(speechCode(lang()), {
        autoStopMs: 2500,
        onText: (full, interim) => { const t = (full + ' ' + interim).replace(/,\s*$/, '').trim(); $heard.textContent = '“' + t + '”'; fill(t); },
        onEnd: (full) => { setListening(false); if (full) { fill(full); toast(T('check_add')); } },
        onError: (e) => { setListening(false); if (e !== 'aborted') toast(T('voice_err') + e, 'warn'); },
      });
      if (ok) setListening(true);
    };
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      const fd = new FormData(form);
      try {
        await api('POST', '/api/workers', { name: fd.get('name'), aliases: fd.get('aliases'), lang: fd.get('lang'), wage: fd.get('wage'), phone: fd.get('phone'), workId: fd.get('workId') || null });
        toast(T('added', fd.get('name')));
        await refresh(); renderWorkers();
      } catch (e) { toast(e.message, 'warn'); }
    };
  }

  async function renderWorker(id) {
    const d = await api('GET', '/api/workers/' + id);
    const w = d.worker, b = d.balance;
    const byDate = {};
    for (const e of d.entries) (byDate[e.date] = byDate[e.date] || []).push(e);
    $app.innerHTML = `
      <section class="card">
        <a href="#/workers" class="muted back">${esc(T('all_workers'))}</a>
        <div class="row between wrap">
          <h1 class="row gap">${avatar(dn(w))} ${esc(dn(w))} <span class="pill">${esc(langLabel(w.lang))}</span></h1>
          <div class="balance-box ${b.balance < 0 ? 'neg' : ''}">
            <div class="tiny">${esc(b.balance < 0 ? T('adv_recover') : T('due_worker'))}</div>
            <div class="big-num">${rupees(Math.abs(b.balance))}</div>
          </div>
        </div>
        <div class="stats">
          <div><span>${b.days}</span>${esc(T('days_worked'))}</div>
          <div><span>${rupees(b.earned)}</span>${esc(T('earned'))}</div>
          <div><span>${rupees(b.advances)}</span>${esc(T('advances'))}</div>
          <div><span>${rupees(b.paid)}</span>${esc(T('paid_l'))}</div>
        </div>
        ${b.balance > 0 ? `<form id="settle" class="row gap wrap settle">
          <label class="field small">${esc(T('pay_now'))} <input name="amount" type="number" min="1" value="${b.balance}"></label>
          <button class="btn primary">${esc(T('record_pay'))}</button>
        </form>` : ''}
      </section>

      <section class="card">
        <h2>${esc(T('receipts'))}</h2>
        <div class="receipt-list">${d.receipts.filter((r) => r.status !== 'void').slice(0, 20).map((r) => receiptRow(r, -1) + (r.status === 'wrong' ? issueCard(state.receipts.find((x) => x.id === r.id) || r) : '')).join('') || `<p class="muted">${esc(T('no_receipts'))}</p>`}</div>
      </section>

      <section class="card">
        <h2>${esc(T('ledger'))}</h2>
        <div class="table-wrap"><table>
          <thead><tr><th>${esc(T('date'))}</th><th>${esc(T('what'))}</th><th class="num">${esc(T('amount'))}</th></tr></thead>
          <tbody>${Object.keys(byDate).map((date) => byDate[date].map((e) => `
            <tr class="${e.voided ? 'voided' : ''}"><td>${esc(uiDate(date))}</td>
              <td>${esc(e.type === 'work' ? (e.acres ? `${workNameUI(workById(e.workId))} · ${e.acres} ${T('acres_unit')}` : workLabel(e.units) + (e.workId ? ' · ' + workNameUI(workById(e.workId)) : '')) : e.type === 'advance' ? T('advance') : e.type === 'bonus' ? '🎁 ' + T('bonus_l') : T('payment'))}</td>
              <td class="num ${e.type === 'work' ? 'pos' : e.type === 'bonus' ? '' : 'neg'}">${e.type === 'work' ? '+' : e.type === 'bonus' ? '' : '−'}${rupees(e.amount)}</td></tr>`).join('')).join('') || `<tr><td colspan="3" class="muted">${esc(T('nothing'))}</td></tr>`}
          </tbody>
        </table></div>
      </section>

      <section class="card">
        <h2>${esc(T('edit'))}</h2>
        <form id="editWorker" class="grid-form">
          <label class="field">${esc(T('f_name'))} <input name="name" value="${esc(w.name)}"></label>
          <label class="field">${esc(T('alias_f'))} <input name="aliases" value="${esc((w.aliases || []).filter(inMyScript).join(', '))}"></label>
          <label class="field">${esc(T('f_lang'))} <select name="lang">${langOptions(w.lang, false)}</select></label>
          <label class="field">${esc(T('usual_work'))} <select name="workId">${workOptions(w.workId, T('no_work'))}</select></label>
          <label class="field">${esc(T('f_wage'))} <input name="wage" type="number" value="${w.wage}"></label>
          <label class="field">${esc(T('f_phone'))} <input name="phone" value="${esc(w.phone)}"></label>
          <label class="field">${esc(T('status'))} <select name="active"><option value="true" ${w.active !== false ? 'selected' : ''}>${esc(T('working'))}</option><option value="false" ${w.active === false ? 'selected' : ''}>${esc(T('left'))}</option></select></label>
          <div class="field end-self"><button class="btn">${esc(T('save'))}</button></div>
        </form>
      </section>`;

    wireReceiptRows($app);
    wireIssues($app);
    const settle = document.getElementById('settle');
    if (settle) settle.onsubmit = async (ev) => {
      ev.preventDefault();
      try {
        const out = await api('POST', '/api/settle', { workerId: w.id, amount: settle.amount.value, date: today() });
        toast(T('pay_saved'));
        await refresh();
        await renderWorker(id);
        const r = out.receipts[0];
        if (r) { const v = await api('GET', '/api/receipts/' + r.id); speak(receiptText(v, true).join(' '), v.worker.lang, { useServer: state.ai.tts.enabled }); }
      } catch (e) { toast(e.message, 'warn'); }
    };
    const edit = document.getElementById('editWorker');
    edit.onsubmit = async (ev) => {
      ev.preventDefault();
      const fd = new FormData(edit);
      try {
        const shown = String(fd.get('aliases') || '').split(/[,،、]/).map((a) => a.trim()).filter(Boolean);
        const kept = (w.aliases || []).filter((a) => !inMyScript(a));   // other-language names stay saved
        await api('PUT', '/api/workers/' + w.id, { name: fd.get('name'), aliases: shown.concat(kept.filter((a) => !shown.includes(a))).join(', '), lang: fd.get('lang'), wage: fd.get('wage'), phone: fd.get('phone'), workId: fd.get('workId') || null, active: fd.get('active') === 'true' });
        toast(T('saved_t')); await refresh(); renderWorker(id);
      } catch (e) { toast(e.message, 'warn'); }
    };
  }

  // ======================================================================
  // PAYDAY — Earned − Paid = Balance. Pay anyone, any amount, any day.
  // ======================================================================
  const pay = { draft: null, paid: null, open: null };

  function paySplit() {
    const ws = state.workers.filter((w) => w.active !== false || w.balance !== 0);
    return {
      owed: ws.filter((w) => w.balance > 0).sort((a, b) => b.balance - a.balance),
      adv: ws.filter((w) => w.balance < 0).sort((a, b) => a.balance - b.balance),
      even: ws.filter((w) => w.balance === 0),
    };
  }

  function payRow(w, i) {
    const bal = w.balance;
    const open = pay.open === w.id;
    const suggest = bal > 0 ? bal : (w.wage || 500);
    return `<div class="pay-row stagger ${open ? 'open' : ''}" style="--i:${i}" data-w="${w.id}">
      <div class="row gap">
        ${avatar(dn(w))}
        <a class="grow plain" href="#/worker/${w.id}"><strong>${esc(dn(w))}</strong>
          <div class="tiny muted">${esc(langLabel(w.lang))} · ${esc(w.lastPaid ? T('last_paid', uiDate(w.lastPaid)) : T('never_paid'))}</div></a>
        <div class="pay-amt ${bal < 0 ? 'neg' : bal === 0 ? 'zero' : ''}">${rupees(Math.abs(bal))}<small>${esc(bal > 0 ? T('due_worker') : bal < 0 ? T('adv_cover', '').trim() : T('settled'))}</small></div>
      </div>
      <div class="pay-actions">
        ${bal > 0 ? `<button class="btn primary" data-full="${w.id}">✓ ${esc(T('pay_full', rupees(bal)))}</button>` : ''}
        <button class="btn ghost" data-other="${w.id}" aria-expanded="${open}">${esc(bal > 0 ? T('other_amt') : bal < 0 ? T('give_more') : T('give_adv'))}</button>
      </div>
      ${open ? `<form class="pay-other" data-form="${w.id}">
        <label class="field">${esc(T('amount'))}
          <span class="amt-row"><span class="rupee-in">₹<input name="amount" type="number" inputmode="numeric" min="1" step="1" value="${suggest}" required></span>
          <button type="button" class="row-mic" data-amtmic="${w.id}" data-pick="pay" title="${esc(T('row_mic'))}" aria-label="${esc(T('row_mic'))}">🎙️</button></span></label>
        <label class="chk"><input type="checkbox" name="bonus" class="no-speak"> ${esc(T('is_bonus'))}</label>
        <div class="tiny over-text" data-over></div>
        <button class="btn primary">💸 ${esc(T('pay_full', rupees(suggest)))}</button>
      </form>` : ''}
    </div>`;
  }

  function renderPayday() {
    const { owed, adv, even } = paySplit();
    const totalOwed = owed.reduce((s, w) => s + w.balance, 0);
    const totalAdv = adv.reduce((s, w) => s - w.balance, 0);
    const micOk = Listener.supported();
    $app.innerHTML = `
      <section class="today-head sticky-head">
        <div><h1>${esc(T('pay_title'))}<span class="compact-only"> · ${rupees(totalOwed)} ${esc(T('owed_short'))}</span></h1></div>
        <button class="btn small ghost" id="paySay">${esc(T('read_aloud'))}</button>
      </section>
      <p class="muted tiny pay-sub">${esc(T('pay_sub'))}</p>

      <section class="card pay-hero">
        <div class="pay-total">
          <div class="tiny">${esc(T('owed_total'))}</div>
          <div class="huge">${rupees(totalOwed)}</div>
          <div class="muted">${esc(T('owed_people', owed.length))}</div>
          ${totalAdv ? `<span class="pill wait">${esc(T('adv_out', rupees(totalAdv)))}</span>` : ''}
        </div>
        <div class="pay-voice">
          <div class="mic-ring small"><span class="wave-ring"></span><span class="wave-ring"></span>
            <button id="payMic" class="mic small-mic ${micOk ? '' : 'disabled'}" aria-label="${esc(T('pay_say'))}"><svg class="mic-svg" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7"/></svg></button>
          </div>
          <div class="grow">
            <strong>${esc(T('pay_say'))}</strong>
            <div class="tiny muted">${esc(T('pay_eg'))}</div>
            <div id="payHeard" class="interim"></div>
          </div>
          <form id="payType" class="pay-type"><input name="t" class="no-speak" placeholder="${esc(T('pay_type'))}" autocomplete="off"><button id="payTypeGo" class="btn small" aria-label="${esc(T('understand'))}">→</button></form>
        </div>
      </section>

      <section id="payReview"></section>

      <section class="card">
        <div class="row between wrap"><h2>${esc(T('to_pay'))}</h2><span class="tiny muted">${esc(T('most_first'))}</span></div>
        <div class="pay-list">${owed.map(payRow).join('') || `<p class="muted">✓ ${esc(T('pay_none'))}</p>`}</div>
      </section>
      ${adv.length ? `<section class="card"><h2>${esc(T('adv_section'))}</h2><div class="pay-list">${adv.map(payRow).join('')}</div></section>` : ''}
      ${even.length ? `<details class="card settled-box" ${even.some((w) => w.id === pay.open) ? 'open' : ''}><summary><h2>${esc(T('settled_section', even.length))}</h2></summary><div class="pay-list">${even.map(payRow).join('')}</div></details>` : ''}`;

    if (pay.draft) renderPayDraft();
    else if (pay.paid) renderPaid();

    document.getElementById('paySay').onclick = (ev) => sayPaySummary(ev.currentTarget);

    // one tap: pay the full balance (Undo is in the toast)
    $app.querySelectorAll('[data-full]').forEach((b) => {
      b.onclick = () => { const w = workerById(b.dataset.full); if (w) payNow([{ workerId: w.id, amount: w.balance }], null, b); };
    });
    $app.querySelectorAll('[data-other]').forEach((b) => {
      b.onclick = () => {
        pay.open = pay.open === b.dataset.other ? null : b.dataset.other;
        renderPayday();
        const f = $app.querySelector(`[data-form="${pay.open}"]`);
        if (f) { f.amount.focus(); f.amount.select(); }
      };
    });
    $app.querySelectorAll('[data-form]').forEach((f) => {
      const w = workerById(f.dataset.form);
      const btn = f.querySelector('button.btn.primary');
      const over = f.querySelector('[data-over]');
      const sync = () => {
        const a = Math.round(Number(f.amount.value) || 0);
        btn.textContent = '💸 ' + T('pay_full', rupees(a));
        const op = overpay({ workerId: w.id, amount: a, bonus: f.bonus.checked });
        over.textContent = op ? '⚠️ ' + op.screen : '';
      };
      f.amount.oninput = sync; f.bonus.onchange = sync; sync();
      // 🎙️ next to the amount: say "పన్నెండు వందలు" / "మొత్తం" / "500 బోనస్" — fills the box, you still tap Pay
      f.querySelector('[data-amtmic]').onclick = (ev) => rowListen(ev.currentTarget, (text) => {
        const x = window.BoloParser.parsePayments(w.name + ' ' + text, [w]).items[0];
        if (!x) return;
        const saidAmount = x.amount != null || (x.full && w.balance > 0);
        if (x.amount != null) f.amount.value = x.amount;
        else if (x.full && w.balance > 0) f.amount.value = w.balance;
        // each new amount decides the bonus afresh: ticked only if "బోనస్" was said this time
        if (x.noBonus) f.bonus.checked = false;
        else if (x.bonus) f.bonus.checked = true;
        else if (saidAmount) f.bonus.checked = false;
        sync();
        const it = { workerId: w.id, amount: Math.round(Number(f.amount.value) || 0), bonus: f.bonus.checked };
        speak(payLines([it]).join(' '), UI.uiLang(lang()), { useServer: state.ai.tts.enabled });
      });
      f.onsubmit = (ev) => {
        ev.preventDefault();
        const a = Math.round(Number(f.amount.value) || 0);
        if (a <= 0) return;
        payNow([{ workerId: w.id, amount: a, bonus: f.bonus.checked }], null, btn);
      };
    });

    // speak who you paid
    const $mic = document.getElementById('payMic');
    const $ring = $mic.parentElement;
    const $heard = document.getElementById('payHeard');
    const setListening = (on) => { if ($mic.classList.contains('listening') !== on) { chime(on); buzz(); } $mic.classList.toggle('listening', on); $ring.classList.toggle('listening', on); };
    $mic.onclick = () => {
      if (!micOk) { toast(T('mic_hint_nomic'), 'warn'); return; }
      if (listener.active) { listener.stop(); return; }
      stopSpeaking();
      const ok = listener.start(speechCode(lang()), {
        pick: (alts, prefix) => pickBest(alts, scorePay, prefix),
        onText: (full, interim) => { $heard.textContent = '“' + (full + ' ' + interim).trim() + '”'; },
        onEnd: (full) => { setListening(false); if (full) understandPay(full); },
        onError: (e) => { setListening(false); if (e === 'not-allowed') toast(T('mic_blocked'), 'warn'); else if (e === 'no-speech') toast(T('no_speech'), 'warn'); else if (e !== 'aborted') toast(T('voice_err') + e, 'warn'); },
      });
      if (ok) { setListening(true); $heard.textContent = T('listening'); }
    };
    const $type = document.getElementById('payType');
    $type.onsubmit = (ev) => { ev.preventDefault(); const t = $type.t.value.trim(); if (t) understandPay(t); };
  }

  function understandPay(text) {
    const r = window.BoloParser.parsePayments(text, state.workers);
    const items = r.items.map((it) => ({ workerId: it.workerId, amount: it.amount, full: it.full, bonus: it.bonus }));
    if (r.all) {
      for (const w of paySplit().owed) if (!items.some((x) => x.workerId === w.id)) items.push({ workerId: w.id, amount: r.all.amount, full: r.all.amount == null, bonus: r.all.bonus });
    }
    for (const it of items) {
      const w = workerById(it.workerId);
      if (it.amount == null) it.amount = Math.max(0, w ? w.balance : 0);
    }
    if (!items.length) { toast(T('pay_heard_none'), 'warn'); return; }
    pay.draft = { transcript: text, items, unknown: r.unmatched };
    pay.paid = null;
    renderPayday();
    const rv = document.getElementById('payReview');
    if (rv) rv.scrollIntoView({ behavior: 'smooth', block: 'start' });
    readBackPay(true);
  }

  // "రాజుకి మీరు ఇవ్వాల్సింది పదమూడు వందలు, కానీ పదిహేను వందలు ఇస్తున్నారు. రెండు వందలు అడ్వాన్స్‌కి వెళ్తుంది."
  function overpay(it) {
    const w = workerById(it.workerId);
    const a = Math.round(Number(it.amount) || 0);
    if (!w || it.bonus || !a) return null;
    const l = UI.uiLang(lang());
    const name = nameIn(w, l);
    if (w.balance > 0 && a > w.balance) return { screen: T('more_than_due', rupees(a - w.balance)), say: T('over_say', name, sayAmt(w.balance), sayAmt(a), sayAmt(a - w.balance)) };
    if (w.balance <= 0) return { screen: T('adv_say', dn(w), rupees(a)), say: T('adv_say', name, sayAmt(a)) };
    return null;
  }

  const draftTotal = () => pay.draft.items.reduce((s, it) => s + (Math.round(Number(it.amount)) || 0), 0);

  function renderPayDraft() {
    const d = pay.draft;
    const $r = document.getElementById('payReview');
    $r.innerHTML = `<div class="card review pay-draft card-in">
      <h2>${esc(T('pay_check'))}</h2>
      <div class="quote">“${esc(d.transcript)}”</div>
      ${d.items.map((it, i) => {
        const w = workerById(it.workerId) || { name: '?', balance: 0 };
        return `<div class="pay-line" data-i="${i}">
          ${avatar(dn(w))}
          <div class="grow"><strong>${esc(dn(w))}</strong>
            <div class="tiny muted">${esc(w.balance >= 0 ? T('due_worker') : T('adv_cover', '').trim())} ${rupees(Math.abs(w.balance))}</div>
          </div>
          <span class="rupee-in">₹<input type="number" inputmode="numeric" min="0" value="${it.amount || ''}" data-amt aria-label="${esc(T('amount'))}"></span>
          <button class="row-mic" data-rowmic="${i}" data-pick="pay" title="${esc(T('row_mic'))}" aria-label="${esc(T('row_mic'))}">🎙️</button>
          <button class="icon-btn" data-rm aria-label="${esc(T('remove'))}" title="${esc(T('remove'))}">✕</button>
          <div class="pay-opt">
            ${it.full ? `<span class="pill ok">✓ ${esc(T('full_tag'))}</span>` : ''}
            <label class="chk tiny" title="${esc(T('is_bonus'))}"><input type="checkbox" class="no-speak" data-bonus ${it.bonus ? 'checked' : ''}> 🎁 ${esc(T('bonus_l'))}</label>
            <span class="tiny over-text" data-over></span>
          </div>
        </div>`;
      }).join('')}
      ${d.unknown.map((u) => `<div class="notice warn tiny">${esc(T('not_known', u))} <a href="#/workers">${esc(T('add'))}</a></div>`).join('')}
      <div class="row gap wrap end pay-go-row">
        <button class="btn ghost" id="payBack">${esc(T('hear_back'))}</button>
        <button class="btn ghost" id="payDiscard">${esc(T('discard'))}</button>
        <button class="btn primary big" id="payGo"></button>
      </div>
    </div>`;
    const $go = document.getElementById('payGo');
    const sync = () => {
      const total = draftTotal();
      $go.textContent = T('pay_go', rupees(total));
      $go.disabled = !d.items.length || d.items.some((it) => !(Number(it.amount) > 0));
      $r.querySelectorAll('.pay-line').forEach((row) => {
        const it = d.items[Number(row.dataset.i)];
        const w = workerById(it.workerId) || { balance: 0 };
        const amtIn = row.querySelector('[data-amt]');
        amtIn.classList.toggle('need', !(Number(it.amount) > 0));
        const op = overpay(it);
        row.querySelector('[data-over]').textContent = !(Number(it.amount) > 0) ? T('enter_amt') : op ? '⚠️ ' + op.screen : '';
      });
    };
    $r.querySelectorAll('.pay-line').forEach((row) => {
      const it = d.items[Number(row.dataset.i)];
      row.querySelector('[data-amt]').oninput = (ev) => { it.amount = Math.round(Number(ev.target.value) || 0); if (it.full) { it.full = false; const pill = row.querySelector('.pay-opt .pill'); if (pill) pill.remove(); } sync(); };
      row.querySelector('[data-bonus]').onchange = (ev) => { it.bonus = ev.target.checked; sync(); };
      row.querySelector('[data-rowmic]').onclick = (ev) => rowListen(ev.currentTarget, (text) => fixPayRow(Number(row.dataset.i), text));
      row.querySelector('[data-rm]').onclick = () => { d.items.splice(Number(row.dataset.i), 1); if (!d.items.length) pay.draft = null; renderPayday(); };
    });
    document.getElementById('payBack').onclick = (ev) => readBackPay(false, ev.currentTarget);
    document.getElementById('payDiscard').onclick = () => { stopSpeaking(); pay.draft = null; renderPayday(); };
    $go.onclick = () => payNow(d.items.map((it) => ({ workerId: it.workerId, amount: it.amount, bonus: it.bonus })), d.transcript, $go);
    sync();
  }

  function renderPaid() {
    const $r = document.getElementById('payReview');
    $r.innerHTML = `<div class="card saved card-in">
      <h2 class="row gap">${pay.paid.fresh ? CHECK_SVG : '✅'} ${esc(T('paid_done'))}</h2>
      <div class="receipt-list">${pay.paid.receipts.map((r, i) => receiptRow(r, pay.paid.fresh ? i : -1)).join('')}</div>
    </div>`;
    pay.paid.fresh = false;
    wireReceiptRows($r);
  }

  async function payNow(items, transcript, btn) {
    items = items.filter((it) => Number(it.amount) > 0);
    if (!items.length) return;
    if (btn) btn.disabled = true;
    stopSpeaking();
    const l = UI.uiLang(lang());
    const warnings = transcript ? [] : items.map(overpay).filter(Boolean).map((o) => o.say);   // voice drafts already said it
    const tx = transcript || T('pay_tx', items.map((it) => `${(workerById(it.workerId) || {}).name} ${rupees(it.amount)}${it.bonus ? ' (' + T('bonus_l') + ')' : ''}`).join(', '));
    try {
      const out = await api('POST', '/api/pay', { date: today(), transcript: tx, lang: speechCode(l), items });
      buzz([20, 60, 30]);
      const total = items.reduce((s, it) => s + Math.round(Number(it.amount)), 0);
      pay.draft = null; pay.open = null;
      pay.paid = { receipts: out.receipts, dayId: out.day.id, fresh: true };
      await refresh();
      renderPayday();
      const dayId = out.day.id;
      if (warnings.length) speak(warnings.join(' '), l, { useServer: state.ai.tts.enabled });
      toast(T('paid_toast', rupees(total)), 'ok', {
        label: T('undo'),
        run: async () => {
          await api('POST', '/api/days/' + dayId + '/void');
          buzz(10);
          if (pay.paid && pay.paid.dayId === dayId) pay.paid = null;
          await refresh(); if (currentRoute === 'pay') renderPayday();
          toast(T('undone'));
        },
      });
    } catch (e) { if (btn) btn.disabled = false; toast(e.message, 'warn'); }
  }

  function payLines(items) {
    const l = UI.uiLang(lang());
    const lines = [];
    for (const it of items) {
      lines.push(T('rb_pay_line', nameIn(workerById(it.workerId), l), sayRs(it.amount || 0)) + (it.bonus ? ', ' + T('bonus_l') : '') + '.');
      const op = overpay(it);
      if (op) lines.push(op.say);
    }
    return lines;
  }

  async function readBackPay(auto, btn) {
    if (!pay.draft) return;
    const l = UI.uiLang(lang());
    const text = [T('rb_pay_start')].concat(payLines(pay.draft.items), [T('rb_pay_end')]).join(' ');
    if (btn) return speakToggle(btn, text, l);
    if (auto && !hasVoice(l) && !state.ai.tts.enabled) return;
    await speak(text, l, { useServer: state.ai.tts.enabled });
  }

  function fixPayRow(i, text) {
    const d = pay.draft;
    const it = d && d.items[i];
    if (!it) return;
    const r = window.BoloParser.parsePayments(text, state.workers);
    const other = r.items.length === 1 && r.items[0].workerId !== it.workerId ? r.items[0] : null;
    if (other && !d.items.some((x) => x.workerId === other.workerId)) {   // the right name was said
      it.workerId = other.workerId;
      if (other.amount != null) it.amount = other.amount;
      else if (it.full) it.amount = Math.max(0, workerById(other.workerId).balance);
    }
    const w = workerById(it.workerId);
    const x = window.BoloParser.parsePayments(w.name + ' ' + text, [w]).items[0];
    let saidAmount = false;
    if (x && x.amount != null) { it.amount = x.amount; it.full = false; saidAmount = true; }
    else if (x && x.full && !other) { it.amount = Math.max(0, w.balance); it.full = true; saidAmount = true; }
    if (x && x.noBonus) it.bonus = false;
    else if (x && x.bonus) it.bonus = true;
    else if (saidAmount) it.bonus = false;   // same rule as "Other amount"

    renderPayDraft();
    toast(T('row_fixed', `${dn(w)} ${rupees(it.amount)}`));
    speak(payLines([it]).join(' '), UI.uiLang(lang()), { useServer: state.ai.tts.enabled });
  }

  async function sayPaySummary(btn) {
    const l = UI.uiLang(lang());
    const { owed, adv } = paySplit();
    const totalOwed = owed.reduce((s, w) => s + w.balance, 0);
    const totalAdv = adv.reduce((s, w) => s - w.balance, 0);
    const lines = [];
    if (!owed.length && !adv.length) lines.push(T('sum_none'));
    if (owed.length) { lines.push(T('sum_say', sayRs(totalOwed), owed.length)); lines.push(T('sum_top', nameIn(owed[0], l), sayRs(owed[0].balance))); }
    if (totalAdv) lines.push(T('sum_adv', sayRs(totalAdv)));
    return speakToggle(btn, lines.join(' '), l);
  }

  // ======================================================================
  // WORKER SAID "WRONG" — shown and spoken in the owner's language, with a quick Fix
  // ======================================================================
  // a language's name in the owner's language ("తమిళం", not "தமிழ் (Tamil)")
  const LANG_IN = {
    te: { te: 'తెలుగు', hi: 'హిందీ', ta: 'తమిళం', kn: 'కన్నడ', mr: 'మరాఠీ', bn: 'బెంగాలీ', en: 'ఇంగ్లీష్' },
    hi: { te: 'तेलुगु', hi: 'हिंदी', ta: 'तमिल', kn: 'कन्नड़', mr: 'मराठी', bn: 'बांग्ला', en: 'अंग्रेज़ी' },
    en: { te: 'Telugu', hi: 'Hindi', ta: 'Tamil', kn: 'Kannada', mr: 'Marathi', bn: 'Bengali', en: 'English' },
  };
  const langIn = (code) => (LANG_IN[UI.uiLang(lang())] || LANG_IN.en)[code] || langLabel(code);
  const openIssues = () => (state ? state.receipts.filter((r) => r.status === 'wrong' && !r.fixedBy) : []);
  const trCache = {};

  // 2.5 → "రెండున్నర" / "ढाई" / "two and a half"; whole numbers → amountWords
  function sayQty(n, l) {
    const v = Number(n) || 0;
    const half = { te: { 0.5: 'అర', 1.5: 'ఒకటిన్నర', 2.5: 'రెండున్నర', 3.5: 'మూడున్నర', 4.5: 'నాలుగున్నర', 5.5: 'ఐదున్నర' }, hi: { 0.5: 'आधा', 1.5: 'डेढ़', 2.5: 'ढाई', 3.5: 'साढ़े तीन', 4.5: 'साढ़े चार', 5.5: 'साढ़े पाँच' } };
    if (v % 1 === 0) return I18N.amountWords(v, l);
    if (half[l] && half[l][v]) return half[l][v];
    if (l === 'en' && v % 1 === 0.5) return (v > 1 ? I18N.amountWords(Math.floor(v), 'en') + ' and a half' : 'half');
    return String(v);
  }

  // → { screen, say } e.g. "మురుగన్, 7 డిసెంబర్: ఎకరాలు తప్పు అంటున్నారు. 3 కాదు, 2.5 అంటున్నారు."
  function issueText(r) {
    const w = workerById(r.workerId);
    const l = UI.uiLang(lang());
    const f = r.facts || {};
    const reason = r.reason || (r.comment ? 'other' : 'other');
    const money = reason === 'amount' || reason === 'money';
    const was = reason === 'days' ? f.units : reason === 'acres' ? f.acres
      : reason === 'amount' ? (f.earned || f.payment || f.advance) : reason === 'money' ? (f.payment || f.advance) : null;
    const head = T('rs_line', dn(w), uiDate(r.date), T('rs_' + reason));
    const headSay = T('rs_line', dn(w), uiDate(r.date), T('rs_' + reason));
    let tail = '', tailSay = '';
    if (r.correct != null) {
      const fmt = (n) => (money ? rupees(n) : String(n));
      const say = (n) => (money ? sayRs(n) + ' ' + ({ te: 'రూపాయలు', hi: 'रुपये', en: 'rupees' }[l] || '') : sayQty(n, l));
      if (was) { tail = T('rs_not', fmt(was), fmt(r.correct)); tailSay = T('rs_not', say(was), say(r.correct)); }
      else { tail = T('rs_they_say', fmt(r.correct)); tailSay = T('rs_they_say', say(r.correct)); }
    }
    return { screen: head + (tail ? ' ' + tail : ''), say: headSay + (tailSay ? ' ' + tailSay : '') };
  }

  function issueCard(r) {
    const w = workerById(r.workerId) || { lang: 'en' };
    const t = issueText(r);
    const foreign = r.comment && w.lang !== UI.uiLang(lang());
    return `<div class="issue ${r.fixedBy ? 'fixed' : ''}" data-issue="${r.id}">
      <div class="issue-head">${avatar(dn(w))}<div class="grow"><strong>⚠️ ${esc(t.screen)}</strong>
        ${r.comment ? `<div class="issue-said"><span class="tiny muted">${esc(foreign ? T('rs_said_tr') : T('rs_said'))}:</span> <span data-tr="${r.id}">${esc(foreign ? (trCache[r.id] || '…') : r.comment)}</span>
          ${foreign ? `<div class="tiny muted orig">“${esc(r.comment)}”</div>` : ''}</div>` : ''}</div></div>
      <div class="row gap wrap issue-acts">
        <button class="btn small" data-issue-say="${r.id}">${esc(T('play'))}</button>
        ${r.fixedBy ? `<span class="pill ok">✔ ${esc(T('fixed_pill'))}</span>` : `<a class="btn small primary" href="#/fix/${r.id}">${esc(T('fix_btn'))}</a>`}
      </div>
    </div>`;
  }

  // translate the worker's own words (desktop browser translator / optional key); else say so plainly
  async function wireIssues(root) {
    const l = UI.uiLang(lang());
    root.querySelectorAll('[data-issue-say]').forEach((b) => {
      b.onclick = () => {
        const r = state.receipts.find((x) => x.id === b.dataset.issueSay);
        if (!r) return;
        const said = trCache[r.id] && trCache[r.id] !== '—' ? ' ' + T('rs_said_tr') + ': ' + trCache[r.id] : (r.comment && workerById(r.workerId).lang === l ? ' ' + r.comment : '');
        speakToggle(b, speakable(issueText(r).say + said, l), l);
      };
    });
    for (const el of root.querySelectorAll('[data-tr]')) {
      const r = state.receipts.find((x) => x.id === el.dataset.tr);
      const w = r && workerById(r.workerId);
      if (!r || !w || w.lang === l) continue;
      if (trCache[r.id] === '—') { noTranslation(el, r, w); continue; }
      if (trCache[r.id]) { el.textContent = trCache[r.id]; continue; }
      const out = await translateText(r.comment, w.lang, l).catch(() => null);
      if (out && out.text) { trCache[r.id] = out.text; el.textContent = out.text; }
      else noTranslation(el, r, w);
    }
  }

  // no translator here: show their words once, labelled "in their words", and say which language
  function noTranslation(el, r, w) {
    trCache[r.id] = '—';
    el.textContent = r.comment;
    const box = el.closest('.issue-said');
    if (!box) return;
    const lab = box.querySelector('.muted'); if (lab) lab.textContent = T('rs_said') + ':';
    const orig = box.querySelector('.orig'); if (orig) orig.remove();
    if (!box.querySelector('.warn-text')) box.insertAdjacentHTML('beforeend', `<div class="tiny warn-text">${esc(T('rs_no_tr', langIn(w.lang)))}</div>`);
  }

  function issuesBanner() {
    const list = openIssues();
    if (!list.length) return '';
    return `<section class="card issues-card">
      <h2>⚠️ ${esc(list.length === 1 ? T('issue_one') : T('issues_title', list.length))}</h2>
      ${list.slice(0, 3).map(issueCard).join('')}
      ${list.length > 3 ? `<a class="btn small ghost" href="#/days">${esc(T('nav_days'))} →</a>` : ''}
    </section>`;
  }

  function updateIssueBadge() {
    const a = document.querySelector('[data-tab="days"]');
    if (!a) return;
    let b = a.querySelector('.tab-badge');
    const n = openIssues().length;
    if (!n) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('b'); b.className = 'tab-badge'; a.appendChild(b); }
    b.textContent = n;
    b.setAttribute('aria-label', T('issues_title', n));
  }

  // ---------- Fix screen: the worker's figure is already filled in ----------
  async function renderFix(token) {
    const v = await api('GET', '/api/receipts/' + token);
    const r = state.receipts.find((x) => x.id === token) || v;
    const w = workerById(r.workerId);
    if (!w) { location.hash = '#/days'; return; }
    const work = v.entries.find((e) => e.type === 'work');
    const sum = (type) => v.entries.filter((e) => e.type === type).reduce((s, e) => s + e.amount, 0);
    const f = { workId: work ? work.workId : (w.workId || ''), units: work && !work.acres ? work.units : (work ? 1 : 0), acres: work ? work.acres : 0, rate: work ? (work.rate || w.wage) : w.wage, advance: sum('advance'), payment: sum('payment') };
    const c = r.correct;
    if (c != null) {
      if (r.reason === 'days') f.units = c;
      else if (r.reason === 'acres') f.acres = c;
      else if (r.reason === 'amount') { if (work) f.rate = Math.round(c / (f.acres || f.units || 1)); else if (f.payment) f.payment = c; else f.advance = c; }
      else if (r.reason === 'money') { if (f.payment) f.payment = c; else f.advance = c; }
    }
    const isAcre = () => { const k = workById($form.workId.value); return k && k.unit === 'acre'; };
    $app.innerHTML = `
      <a class="back" href="#/days">← ${esc(T('nav_days'))}</a>
      ${issueCard(r)}
      <section class="card">
        <h2>${esc(T('fix_title', dn(w)))} · ${esc(uiDate(r.date))}</h2>
        <p class="tiny muted">${esc(T('fix_was'))}: ${esc(I18N.receiptLines(UI.uiLang(lang()), { name: dn(w), date: v.date, entries: v.entries, balance: v.balanceAfter }).slice(1, -2).join(' '))}</p>
        ${c != null ? `<p class="notice">✏️ ${esc(T('fix_prefill'))}</p>` : ''}
        <form id="fixForm" class="grid-form">
          ${state.works.length ? `<label class="field">${esc(T('work'))} <select name="workId">${workOptions(f.workId, T('no_work'))}</select></label>` : '<input type="hidden" name="workId" value="">'}
          <label class="field" data-show="units">${esc(T('f_units'))} <input name="units" type="number" inputmode="decimal" min="0" step="0.5" value="${f.units}" class="${r.reason === 'days' ? 'changed' : ''}"></label>
          <label class="field" data-show="acres">${esc(T('f_acres'))} <input name="acres" type="number" inputmode="decimal" min="0" step="0.25" value="${f.acres}" class="${r.reason === 'acres' ? 'changed' : ''}"></label>
          <label class="field">${esc(T('f_rate'))} <input name="wage" type="number" inputmode="numeric" min="0" step="10" value="${f.rate}" class="${r.reason === 'amount' && work ? 'changed' : ''}"></label>
          <label class="field">${esc(T('advance'))} ₹ <input name="advance" type="number" inputmode="numeric" min="0" step="50" value="${f.advance || ''}" placeholder="0"></label>
          <label class="field">${esc(T('paid'))} ₹ <input name="payment" type="number" inputmode="numeric" min="0" step="50" value="${f.payment || ''}" placeholder="0"></label>
          <div class="field"><strong id="fixTotal"></strong></div>
          <button class="btn primary big">${esc(T('fix_save'))}</button>
        </form>
      </section>
      <section id="fixOut"></section>`;
    const $form = document.getElementById('fixForm');
    const sync = () => {
      const acre = isAcre();
      $form.querySelector('[data-show="acres"]').hidden = !acre;
      $form.querySelector('[data-show="units"]').hidden = acre;
      const earned = (acre ? Number($form.acres.value) : Number($form.units.value)) * Number($form.wage.value) || 0;
      document.getElementById('fixTotal').textContent = T('wages') + ' ' + rupees(earned);
    };
    $form.oninput = sync; $form.onchange = sync; sync();
    addSpeakers($form);
    wireIssues($app);
    $form.onsubmit = async (ev) => {
      ev.preventDefault();
      const acre = isAcre();
      const body = { workId: $form.workId.value || null, wage: $form.wage.value, advance: $form.advance.value, payment: $form.payment.value };
      if (acre) body.acres = $form.acres.value; else body.work = $form.units.value;
      try {
        const out = await api('POST', '/api/receipts/' + token + '/fix', body);
        buzz([20, 60, 30]);
        await refresh(); updateIssueBadge();
        document.getElementById('fixOut').innerHTML = `<div class="card saved card-in"><h2 class="row gap">${CHECK_SVG} ${esc(T('fix_done'))}</h2><div class="receipt-list">${receiptRow(out.receipt, 0)}</div></div>`;
        wireReceiptRows(document.getElementById('fixOut'));
        $form.querySelector('button.btn.primary').disabled = true;
        document.getElementById('fixOut').scrollIntoView({ behavior: 'smooth' });
      } catch (e) { toast(e.message, 'warn'); }
    };
  }

  // ======================================================================
  // DAYS — history of what was spoken
  // ======================================================================
  function renderDays() {
    const days = state.days;
    const rById = Object.fromEntries(state.receipts.map((r) => [r.id, r]));
    $app.innerHTML = `
      <section class="card">
        <h1>${esc(T('days_title'))}</h1>
        <p class="muted">${esc(T('days_sub'))}</p>
        ${days.map((d, i) => {
          const rs = d.receiptIds.map((id) => rById[id]).filter(Boolean);
          const ok = rs.filter((r) => r.status === 'correct').length;
          const bad = rs.filter((r) => r.status === 'wrong' && !r.fixedBy).length;
          return `<div class="day stagger ${d.voided ? 'voided' : ''}" style="--i:${i}">
            <div class="row between wrap"><strong>${esc(uiDate(d.date))}</strong>
              <span class="row gap">${d.voided ? `<span class="pill">${esc(T('cancelled'))}</span>` : `<span class="pill ok">${esc(T('n_correct', ok))}</span>${bad ? `<span class="pill bad">${esc(T('n_wrong', bad))}</span>` : ''}<span class="pill wait">${esc(T('n_waiting', rs.length - ok - bad))}</span>`}</span></div>
            <div class="quote">“${esc(d.transcript || '—')}”</div>
            <div class="row gap wrap tiny">${rs.map((r) => { const w = workerById(r.workerId); return `<a class="chip" href="#/worker/${r.workerId}">${esc(w ? dn(w) : '?')} ${r.fixedBy ? '✏️' : r.status === 'correct' ? '✔' : r.status === 'wrong' ? '✖' : '…'}</a>`; }).join('')}
              ${d.voided ? '' : `<button class="btn small ghost" data-void="${d.id}">${esc(T('cancel_day'))}</button>`}</div>
            ${rs.filter((r) => r.status === 'wrong').map(issueCard).join('')}
          </div>`;
        }).join('') || `<p class="muted">${esc(T('no_days'))} <a href="#/today">${esc(T('title_today'))}</a></p>`}
      </section>`;
    wireIssues($app);
    $app.querySelectorAll('[data-void]').forEach((b) => {
      b.onclick = async () => {
        const id = b.dataset.void;
        try {
          await api('POST', '/api/days/' + id + '/void');
          buzz(30);
          await refresh(); renderDays(); updateIssueBadge();
          toast(T('day_cancelled'), 'ok', { label: '↩ ' + T('undo'), run: async () => {
            try { await api('POST', '/api/days/' + id + '/unvoid'); buzz(); await refresh(); if (currentRoute === 'days') renderDays(); updateIssueBadge(); } catch (e) { toast(e.message, 'warn'); }
          } });
        } catch (e) { toast(e.message, 'warn'); }
      };
    });
  }

  // ======================================================================
  // SETTINGS
  // ======================================================================
  function renderSettings() {
    const s = state.settings, a = state.ai;
    $app.innerHTML = `
      <section class="card">
        <h1>${esc(T('settings'))}</h1>
        <form id="settings" class="grid-form">
          <label class="field">${esc(T('your_name'))} <input name="employerName" value="${esc(s.employerName)}"></label>
          <label class="field">${esc(T('your_lang'))} <select name="employerLang" id="setLang">${langOptions(s.employerLang, true)}</select><span class="tiny muted">${esc(T('lang_note'))}</span></label>
          <div class="field end-self"><button class="btn">${esc(T('save'))}</button></div>
        </form>
      </section>
      ${Shell.settingsCard()}
      <section class="card try-card">
        <h2>${esc(T('try_title'))}</h2>
        ${LEDGER ? `<p class="notice">${esc(T('try_on_demo'))}</p><button class="btn small ghost" id="leaveDemo">${esc(T('try_leave'))}</button>` : `
        <p class="muted">${esc(T('try_text'))}</p>
        <div class="try-qr"><img src="/icons/try-qr.png" width="220" height="220" alt="QR code: bolo-hisaab.onrender.com/?try"><code>bolo-hisaab.onrender.com/?try</code></div>`}
      </section>
      <section class="card">
        <h2>${esc(T('services'))}</h2>
        <p class="muted">${esc(T('services_sub'))}</p>
        <ul class="status-list">
          <li><span class="pill ${Listener.supported() ? 'ok' : 'bad'}">${esc(Listener.supported() ? T('ready') : T('not_avail'))}</span> ${esc(T('voice_input'))}</li>
          <li><span class="pill ok">${esc(T('ready'))}</span> ${esc(T('builtin_parser'))}</li>
          <li><span class="pill ${a.llm.enabled ? 'ok' : ''}">${a.llm.enabled ? esc(T('on')) : 'Key not set'}</span> ${esc(a.llm.message)}</li>
          <li><span class="pill ${a.tts.enabled ? 'ok' : ''}">${a.tts.enabled ? esc(T('on')) : 'Key not set'}</span> ${esc(a.tts.message)}</li>
        </ul>
        <h3>${esc(T('voices'))}</h3>
        <div class="chips">${Object.keys(I18N.LANGS).map((l) => `<span class="chip ${hasVoice(l) ? 'has' : ''}">${esc(I18N.LANGS[l].label)} ${hasVoice(l) ? '✔' : '—'}</span>`).join('')}</div>
        <p class="tiny muted">${esc(T('voices_note'))}</p>
      </section>
      <section class="card">
        <h2>${esc(T('demo'))}</h2>
        <div class="row gap wrap">
          <button class="btn" id="resetDemo">${esc(T('reset_demo'))}</button>
          <button class="btn primary" id="ownStart">${esc(T('own_start'))}</button>
        </div>
        <div id="ownChooser" class="own-chooser" hidden>
          <p><strong>${esc(T('own_q'))}</strong></p>
          <div class="row gap wrap">
            <button class="btn big" data-kind="farm">🌾 ${esc(T('own_farm'))}</button>
            <button class="btn big" data-kind="construction">🏗️ ${esc(T('own_site'))}</button>
          </div>
        </div>
      </section>`;
    Shell.wireSettings($app);
    const f = document.getElementById('settings');
    document.getElementById('setLang').onchange = (ev) => setLanguage(ev.target.value);
    const $leave = document.getElementById('leaveDemo');
    if ($leave) $leave.onclick = () => { try { localStorage.removeItem('bh_ledger'); } catch (e) { /* ignore */ } location.href = '/'; };
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      await api('PUT', '/api/settings', { employerName: f.employerName.value, employerLang: f.employerLang.value });
      state.settings.employerName = f.employerName.value;
      toast(T('saved_t'));
    };
    document.getElementById('resetDemo').onclick = async () => {
      if (!(await Shell.dialog({ text: T('confirm_reset'), yes: T('yes_reset') }))) return;
      await api('POST', '/api/demo/reset', { seed: true }); draft = null; lastSaved = null; toast(T('demo_loaded')); location.hash = '#/today';
    };
    const $own = document.getElementById('ownStart');
    if ($own) $own.onclick = () => { const c = document.getElementById('ownChooser'); c.hidden = !c.hidden; if (!c.hidden) c.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
    document.querySelectorAll('#ownChooser [data-kind]').forEach((b) => {
      b.onclick = async () => {
        const kind = b.dataset.kind;
        const label = T(kind === 'construction' ? 'own_site' : 'own_farm');
        if (!(await Shell.dialog({ text: T('own_confirm', label), yes: T('own_yes'), danger: true }))) return;
        await api('POST', '/api/demo/reset', { seed: false, kind }); draft = null; lastSaved = null; transcript = '';
        await refresh(); toast(T('own_done')); location.hash = '#/today';
      };
    });
  }

  // ======================================================================
  // WORKER RECEIPT PAGE (#/r/:token) — big, simple, in the worker's language
  // ======================================================================
  async function renderReceipt(token) {
    let v;
    try { v = await api('GET', '/api/receipts/' + token); }
    catch (e) { $app.innerHTML = '<div class="card"><h2>Receipt not found</h2></div>'; return; }
    const t = I18N.ui(v.worker.lang);
    const lines = receiptText(v);
    const answered = v.status === 'correct' || v.status === 'wrong';
    let aiTts = false;
    try { aiTts = (await api('GET', '/api/ai/status')).tts.enabled; } catch (e) { /* ignore */ }

    $app.innerHTML = `
      <section class="receipt-card card-in" lang="${esc(v.worker.lang)}">
        <div class="r-head"><img src="/icon.svg" alt="" width="36" height="36"><span>Bolo Hisaab</span></div>
        <div class="r-lines">${lines.slice(0, -1).map((l, i) => `<p class="stagger" style="--i:${i}">${esc(l)}</p>`).join('')}</div>
        <div class="r-balance"><span>${esc(t.balanceLabel)}</span><strong>${rupees(Math.abs(v.balanceAfter))}</strong></div>
        <button class="btn listen" id="listen">🔊 ${esc(t.listen)}<span class="bars"><i></i><i></i><i></i></span></button>
        <div id="voiceMsg" class="tiny muted center"></div>
        <div id="answer">
          ${answered ? answeredHtml(v, t) : `
            <p class="r-ask">${esc(lines[lines.length - 1])}</p>
            <div class="answer-btns">
              <button class="answer ok" id="yes"><span>✅</span>${esc(t.correct)}</button>
              <button class="answer bad" id="no"><span>❌</span>${esc(t.wrong)}</button>
            </div>`}
        </div>
      </section>`;

    const spoken = receiptText(v, true).join(' ');
    const $listen = document.getElementById('listen');
    const $msg = document.getElementById('voiceMsg');
    const play = async (auto) => {
      $listen.classList.remove('nudge');
      const res = await toggleSpeak($listen, () => ({ text: spoken, lang: v.worker.lang, useServer: aiTts }), t.stop || 'Stop', { autoplay: !!auto });
      if (!res) return;   // stopped
      if (res.code === 'blocked') { $listen.classList.add('nudge'); $msg.textContent = '👆 ' + (t.tapListen || ''); return; }
      $msg.textContent = res.ok ? '' : (res.code === 'no-voice' ? UI.t(v.worker.lang, 'no_voice', langLabel(v.worker.lang)) : res.reason);
    };
    $listen.onclick = () => play(false);
    // opened from WhatsApp: speak by itself after a second, until the worker has answered
    if (!answered) setTimeout(() => { if (location.hash.includes(token) && !$listen.classList.contains('speaking')) play(true); }, 1000);

    if (!answered) {
      document.getElementById('yes').onclick = async () => {
        stopSpeaking();
        await api('POST', '/api/receipts/' + token + '/respond', { status: 'correct' });
        v.status = 'correct';
        document.getElementById('answer').innerHTML = answeredHtml(v, t);
      };
      document.getElementById('no').onclick = () => {
        stopSpeaking();
        const $a = document.getElementById('answer');
        const ents = v.entries;
        const has = (fn) => ents.some(fn);
        // only the choices that fit this receipt
        const reasons = [
          has((e) => e.type === 'work' && !e.acres) && 'days', has((e) => e.acres) && 'acres', 'amount',
          has((e) => e.workNames) && 'work', has((e) => e.type === 'advance' || e.type === 'payment') && 'money', 'other',
        ].filter(Boolean);
        const ICON = { days: '📅', acres: '🌾', amount: '💰', work: '🛠️', money: '💸', other: '💬' };
        const NEEDS_NUMBER = ['days', 'acres', 'amount', 'money'];
        let reason = '';
        const say = (text) => speak(text, v.worker.lang, { useServer: aiTts });
        const stopMics = () => { if (listener.active) listener.stop(); $a.querySelectorAll('.mic-small.listening').forEach((b) => b.classList.remove('listening')); };
        $a.innerHTML = `
          <p class="r-ask">${esc(t.whatWrong)}</p>
          <div class="reason-grid">${reasons.map((k) => `<button class="reason" data-reason="${k}"><span aria-hidden="true">${ICON[k]}</span>${esc(t.reasons[k])}</button>`).join('')}</div>
          <div id="step2"></div>`;
        say(t.whatWrong);
        $a.querySelectorAll('[data-reason]').forEach((b) => {
          b.onclick = () => {
            reason = b.dataset.reason;
            $a.querySelectorAll('[data-reason]').forEach((x) => x.classList.toggle('on', x === b));
            buzz();
            const num = NEEDS_NUMBER.includes(reason);
            document.getElementById('step2').innerHTML = `
              ${num ? `<p class="r-ask">${esc(t.rightNumber)}</p>
              <div class="row gap"><input id="num" class="big-num" type="number" inputmode="decimal" step="0.5" min="0"><button class="btn mic-small" id="numMic" aria-label="🎙️">🎙️</button></div>` : ''}
              <p class="r-ask small">${esc(t.moreSay)}</p>
              <div class="row gap"><textarea id="why" rows="2"></textarea><button class="btn mic-small" id="whyMic" aria-label="🎙️">🎙️</button></div>
              <button class="btn primary big full" id="sendWhy">${esc(t.send)}</button>`;
            say(num ? t.rightNumber : t.moreSay);
            if (num) {
              document.getElementById('num').focus();
              // tap = listen (red); the number fills in as it is heard; stops by itself once a number is
              // heard, or tap again to stop
              const $numMic = document.getElementById('numMic');
              $numMic.onclick = () => {
                if ($numMic.classList.contains('listening')) { listener.stop(); return; }
                stopMics();
                const $n = document.getElementById('num');
                const ok = listener.start(speechCode(v.worker.lang), {
                  onText: (full, interim) => {
                    const n = window.BoloParser.firstNumber((full + ' ' + interim).trim());
                    if (n != null) $n.value = n;
                    if (full && window.BoloParser.firstNumber(full) != null) listener.stop();
                  },
                  onEnd: (full) => { $numMic.classList.remove('listening'); const n = window.BoloParser.firstNumber(full); if (n != null) $n.value = n; buzz(); },
                  onError: () => { $numMic.classList.remove('listening'); },
                });
                if (ok) { $numMic.classList.add('listening'); buzz(); } else $n.focus();
              };
            }
            const $whyMic = document.getElementById('whyMic');
            $whyMic.onclick = () => {
              if ($whyMic.classList.contains('listening')) { listener.stop(); return; }
              stopMics();
              const ok = listener.start(speechCode(v.worker.lang), {
                onText: (full, interim) => { document.getElementById('why').value = (full + ' ' + interim).trim().replace(/,\s*$/, ''); },
                onEnd: () => { $whyMic.classList.remove('listening'); }, onError: () => { $whyMic.classList.remove('listening'); },
              });
              if (ok) { $whyMic.classList.add('listening'); buzz(); } else document.getElementById('why').focus();
            };
            document.getElementById('sendWhy').onclick = async () => {
              listener.stop(); stopSpeaking();
              const numEl = document.getElementById('num');
              await api('POST', '/api/receipts/' + token + '/respond', { status: 'wrong', reason, correct: numEl ? numEl.value : '', comment: document.getElementById('why').value });
              v.status = 'wrong';
              document.getElementById('answer').innerHTML = answeredHtml(v, t);
            };
          };
        });
      };
    }
  }

  function answeredHtml(v, t) {
    return `<div class="r-done pop ${v.status === 'correct' ? 'ok' : 'bad'}">
      <div class="r-done-icon">${v.status === 'correct' ? '✅' : '❌'}</div>
      <div>${esc(v.status === 'correct' ? t.correct : t.wrong)}</div>
      <p>${esc(t.thanks)}</p></div>`;
  }

  router();
})();
