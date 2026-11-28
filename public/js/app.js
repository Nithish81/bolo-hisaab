/*
 * Bolo Hisaab — web app (employer screens + worker receipt page).
 * Plain JavaScript, no build step. Hash routes:
 *   #/today  #/workers  #/worker/:id  #/days  #/settings  #/r/:token (worker receipt)
 */
(function () {
  'use strict';
  const { parse } = window.BoloParser;
  const I18N = window.BoloI18n;
  const { Listener, speak, stopSpeaking, hasVoice } = window.BoloVoice;

  const $app = document.getElementById('app');
  const listener = new Listener();
  let state = null;          // last /api/state
  let draft = null;          // today's parsed, editable result
  let lastSaved = null;      // last saved day result (receipts)

  // ---------- helpers ----------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rupees = (n) => '₹' + I18N.fmtAmt(n);
  const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const workerById = (id) => (state && state.workers.find((w) => w.id === id)) || null;
  const receiptUrl = (token) => location.origin + '/#/r/' + token;
  const langLabel = (code) => (I18N.LANGS[code] || I18N.SPEECH_ONLY[code] || { label: code }).label;

  async function api(method, url, body) {
    const res = await fetch(url, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || ('HTTP ' + res.status)), { status: res.status, code: data.code });
    return data;
  }

  async function refresh() { state = await api('GET', '/api/state'); return state; }

  let toastTimer = null;
  function toast(msg, kind) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.className = 'toast ' + (kind || '');
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3800);
  }

  function workLabel(units) {
    if (units === null || units === undefined || units === '') return '—';
    if (units === 0) return 'Absent';
    if (units === 0.5) return 'Half day';
    if (units === 1) return 'Full day';
    return units + ' days';
  }

  function langOptions(selected, includeSpeechOnly) {
    const all = Object.assign({}, I18N.LANGS, includeSpeechOnly ? I18N.SPEECH_ONLY : {});
    return Object.entries(all).map(([code, l]) => `<option value="${code}" ${code === selected ? 'selected' : ''}>${esc(l.label)}</option>`).join('');
  }

  function speechCode(lang2) { return (I18N.LANGS[lang2] || I18N.SPEECH_ONLY[lang2] || { speech: 'en-IN' }).speech; }

  function receiptText(view) {
    return I18N.receiptLines(view.worker.lang, { name: view.worker.name, date: view.date, entries: view.entries, balance: view.balanceAfter });
  }

  function whatsappLink(phone, text) {
    const digits = String(phone || '').replace(/\D/g, '');
    const num = digits.length === 10 ? '91' + digits : digits;
    return 'https://wa.me/' + num + '?text=' + encodeURIComponent(text);
  }

  // ---------- router ----------
  function setTab(name) {
    document.querySelectorAll('#tabs a').forEach((a) => a.classList.toggle('active', a.dataset.tab === name));
  }

  async function router() {
    stopSpeaking();
    if (listener.active) listener.stop();
    const hash = location.hash.replace(/^#\/?/, '') || 'today';
    const [page, arg] = hash.split('/');
    document.body.classList.toggle('worker-mode', page === 'r');
    try {
      if (page === 'r') return renderReceipt(arg);
      await refresh();
      if (page === 'workers') { setTab('workers'); return renderWorkers(); }
      if (page === 'worker') { setTab('workers'); return renderWorker(arg); }
      if (page === 'days') { setTab('days'); return renderDays(); }
      if (page === 'settings') { setTab('settings'); return renderSettings(); }
      setTab('today');
      return renderToday();
    } catch (e) {
      $app.innerHTML = `<div class="card error"><h2>Something went wrong</h2><p>${esc(e.message)}</p><button class="btn" onclick="location.reload()">Reload</button></div>`;
    }
  }
  window.addEventListener('hashchange', router);

  // ======================================================================
  // TODAY — 1 speak · 2 check · 3 receipts
  // ======================================================================
  const EXAMPLES = {
    te: 'అందరూ వచ్చారు, లక్ష్మి సగం రోజు, మురుగన్ రాలేదు. రమేష్ కి 500 అడ్వాన్స్ ఇచ్చాను',
    hi: 'सब आए, राजू आधा दिन, मुरुगन नहीं आया, रमेश को 500 एडवांस दिया',
    en: 'Everyone came, Lakshmi half day, Murugan absent, Ramesh 500 advance, Suresh paid 2000',
    ta: 'எல்லாரும் வந்தாங்க, லக்ஷ்மி அரை நாள், ரமேஷ் 500 அட்வான்ஸ்',
    kn: 'ಎಲ್ಲರೂ ಬಂದರು, ಲಕ್ಷ್ಮಿ ಅರ್ಧ ದಿನ, ರಮೇಶ್ 500 ಅಡ್ವಾನ್ಸ್',
  };
  const HELLO = { te: 'నమస్కారం', hi: 'नमस्ते', ta: 'வணக்கம்', kn: 'ನಮಸ್ಕಾರ', mr: 'नमस्कार', bn: 'নমস্কার', en: 'Hello' };

  let transcript = '';     // what was heard / typed, kept across re-renders
  let typing = false;      // keyboard mode

  const initials = (n) => String(n || '?').trim().split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
  const avatar = (name) => {
    let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) % 360;
    return `<span class="avatar" style="--h:${h}">${esc(initials(name))}</span>`;
  };

  function stepper(active) {
    const steps = ['Speak', 'Check', 'Receipts'];
    return `<ol class="stepper">${steps.map((s, i) => `<li class="${i + 1 < active ? 'done' : i + 1 === active ? 'active' : ''}"><span>${i + 1 < active ? '✓' : i + 1}</span>${s}</li>`).join('')}</ol>`;
  }

  function renderToday() {
    const s = state.settings;
    const lang = s.employerLang || 'te';
    const active = state.workers.filter((w) => w.active !== false);
    const micOk = Listener.supported();
    const step = lastSaved ? 3 : draft ? 2 : 1;
    const firstName = (s.employerName || '').split(/[\s(]/)[0];
    $app.innerHTML = `
      <section class="today-head">
        <div>
          <div class="hello">${esc(HELLO[lang] || 'Hello')}${firstName ? ', ' + esc(firstName) : ''} 👋</div>
          <h1>Speak today's hisaab</h1>
        </div>
        <div class="row gap wrap">
          <label class="chip-input">📅 <input type="date" id="date" value="${esc((draft && draft.date) || today())}"></label>
          <label class="chip-input">🗣️ <select id="lang">${langOptions(lang, true)}</select></label>
        </div>
      </section>
      ${stepper(step)}

      <section class="card speak-card">
        <div class="mic-zone">
          <button id="mic" class="mic ${micOk ? '' : 'disabled'}" aria-label="Tap and speak"><span class="mic-icon">🎙️</span></button>
          <div id="micHint" class="mic-hint">${micOk ? 'Tap and say who came, half day, absent, advance, paid' : 'Voice needs Chrome or Edge — tap ⌨️ to type'}</div>
        </div>

        <div id="bubble" class="bubble ${transcript || typing ? '' : 'empty'} ${typing ? 'editing' : ''}">
          <textarea id="transcript" rows="2" ${typing ? '' : 'readonly'} placeholder="${typing ? 'Type here… e.g. ' + esc(EXAMPLES[lang] || EXAMPLES.en) : 'Your words will appear here'}">${esc(transcript)}</textarea>
          <div id="interim" class="interim"></div>
          <div class="bubble-actions">
            <button class="icon-pill" id="typeBtn" title="Type or edit">${typing ? '✓ Done' : '⌨️ Type / edit'}</button>
            <button class="icon-pill" id="clearBtn" title="Clear" ${transcript ? '' : 'hidden'}>✕ Clear</button>
            <span class="grow"></span>
            <button class="icon-pill" id="example">💡 Example</button>
          </div>
        </div>
        <div class="row gap wrap center-row" id="understandRow" ${transcript && (typing || !draft) ? '' : 'hidden'}>
          <button id="understand" class="btn primary">✨ Understand</button>
        </div>
        <p class="tiny muted center">Made a mistake while speaking? Just say it again — <em>"not 500, I gave him 200"</em> — the last thing you say wins.</p>
      </section>

      <section id="review"></section>

      <section class="card soft">
        <div class="row between"><h2>Your workers <span class="muted">(${active.length})</span></h2><a href="#/workers" class="btn small ghost">＋ Add</a></div>
        <div class="people">${active.map((w) => `<a class="person" href="#/worker/${w.id}">${avatar(w.name)}<span>${esc(w.name)}<small>${rupees(w.wage)} · ${esc(w.lang)}</small></span></a>`).join('') || '<span class="muted">No workers yet.</span>'}</div>
      </section>`;

    const $t = document.getElementById('transcript');
    const $lang = document.getElementById('lang');
    const $mic = document.getElementById('mic');
    const $interim = document.getElementById('interim');
    const $hint = document.getElementById('micHint');
    const $bubble = document.getElementById('bubble');
    const syncButtons = () => {
      transcript = $t.value;
      $bubble.classList.toggle('empty', !transcript && !typing);
      document.getElementById('clearBtn').hidden = !transcript;
      document.getElementById('understandRow').hidden = !transcript;
    };

    $lang.onchange = () => {
      state.settings.employerLang = $lang.value;
      api('PUT', '/api/settings', { employerLang: $lang.value }).catch(() => {});
    };
    const grow = () => { $t.style.height = 'auto'; $t.style.height = Math.max(48, $t.scrollHeight) + 'px'; };
    $t.oninput = () => { syncButtons(); grow(); };
    grow();

    document.getElementById('typeBtn').onclick = () => {
      if (typing && $t.value.trim()) { typing = false; transcript = $t.value; understand(); return; }
      typing = !typing; transcript = $t.value; renderToday();
      if (typing) { const el = document.getElementById('transcript'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    };
    document.getElementById('clearBtn').onclick = () => { clearToday(); };

    $mic.onclick = () => {
      if (!micOk) { toast('Voice input needs Chrome or Edge. Tap ⌨️ to type.', 'warn'); return; }
      if (listener.active) { listener.stop(); return; }
      $bubble.classList.remove('empty');
      const ok = listener.start(speechCode($lang.value), {
        initial: $t.value,
        onText: (full, interim) => { $t.value = full.replace(/,\s*$/, ''); $interim.textContent = interim; transcript = $t.value; grow(); },
        onEnd: (full) => {
          $mic.classList.remove('listening'); $interim.textContent = '';
          $hint.textContent = 'Tap again to add more, or ✕ Clear to start over';
          if (full) { $t.value = full; transcript = full; understand(); } else syncButtons();
        },
        onError: (err) => {
          $mic.classList.remove('listening');
          const msg = err === 'not-allowed' ? 'Microphone is blocked. Allow it from the address bar, or tap ⌨️ to type.'
            : err === 'no-speech' ? 'Did not hear anything. Try again, a little closer to the mic.'
              : err === 'network' ? 'Voice input needs internet (Chrome sends audio to its speech service).'
                : err === 'language-not-supported' ? 'This browser cannot listen in that language. Try Chrome, or type.'
                  : err === 'aborted' ? '' : 'Voice input error: ' + err;
          if (msg) toast(msg, 'warn');
        },
      });
      if (ok) { $mic.classList.add('listening'); $hint.textContent = 'Listening… tap to stop'; }
    };

    document.getElementById('example').onclick = () => {
      typing = false; transcript = EXAMPLES[$lang.value] || EXAMPLES.te; $t.value = transcript; understand();
    };
    document.getElementById('understand').onclick = () => { typing = false; transcript = $t.value; understand(); };

    if (draft) renderReview();
    else if (lastSaved) renderSaved(lastSaved);
  }

  function clearToday() {
    if (listener.active) listener.stop();
    transcript = ''; typing = false; draft = null; lastSaved = null;
    renderToday();
  }

  async function understand() {
    const text = (transcript || '').trim();
    if (!text) { toast('Say or type something first.', 'warn'); return; }
    const date = (document.getElementById('date') || {}).value || today();
    const langSel = (document.getElementById('lang') || {}).value || state.settings.employerLang || 'te';
    const active = state.workers.filter((w) => w.active !== false);
    let result = null;
    if (state.ai.llm.enabled) {
      try { result = await api('POST', '/api/ai/parse', { transcript: text }); }
      catch (e) { toast('AI parser failed (' + e.message + '). Using built-in parser.', 'warn'); }
    }
    const local = parse(text, active);
    if (!result) result = local;
    lastSaved = null;
    draft = {
      date, transcript: text, lang: speechCode(langSel), unmatched: result.unmatched || [],
      newNames: local.newNames || [],
      items: result.items.map((it) => {
        const w = workerById(it.workerId);
        return { workerId: it.workerId, name: w ? w.name : it.name, lang: w ? w.lang : '', wage: w ? w.wage : 0, work: it.work, advance: it.advance || 0, payment: it.payment || 0, flags: it.flags || [] };
      }),
    };
    renderToday();
    const rv = document.getElementById('review');
    if (rv) rv.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---------- step 2: check ----------
  function amountWarning(it) {
    const big = it.wage ? it.wage * 5 : 5000;
    const w = [];
    if (it.advance > big) w.push(`Advance ${rupees(it.advance)} is more than 5 days' wage — check it`);
    if (it.payment > big * 4) w.push(`Payment ${rupees(it.payment)} looks very high — check it`);
    return w;
  }

  function workSeg(it, i) {
    const opts = [[1, 'Full'], [0.5, 'Half'], [0, 'Absent']];
    const isDays = it.work !== null && it.work > 1;
    return `<div class="seg" role="group" aria-label="Work">
      ${opts.map(([v, l]) => `<button type="button" class="${it.work === v ? 'on' : ''}" data-i="${i}" data-work="${v}">${l}</button>`).join('')}
      <span class="seg-days ${isDays ? 'on' : ''}">
        <button type="button" data-i="${i}" data-days="-1" aria-label="fewer days">−</button>
        <b>${isDays ? it.work : '·'}</b> days
        <button type="button" data-i="${i}" data-days="1" aria-label="more days">＋</button>
      </span>
    </div>`;
  }

  function renderReview() {
    const $r = document.getElementById('review');
    if (!$r || !draft) return;
    const notListed = state.workers.filter((w) => w.active !== false && !draft.items.some((i) => i.workerId === w.id));
    const total = draft.items.reduce((s, it) => s + (Number(it.work) || 0) * it.wage, 0);
    const adv = draft.items.reduce((s, it) => s + (Number(it.advance) || 0), 0);
    const paid = draft.items.reduce((s, it) => s + (Number(it.payment) || 0), 0);
    $r.innerHTML = `
      <div class="card review">
        <div class="row between wrap">
          <h2>Check · ${esc(I18N.fmtDate(draft.date, 'en'))}</h2>
          <span class="muted tiny">Tap anything to change it</span>
        </div>

        ${draft.newNames.map((n, k) => `
          <div class="newname" data-k="${k}">
            <div>👤 New name heard: <strong>${esc(n.name)}</strong>${n.heard !== n.name ? ` <span class="muted">(${esc(n.heard)})</span>` : ''}</div>
            <form class="row gap wrap" data-newname="${k}">
              <select name="lang" title="Their language">${langOptions('hi', false)}</select>
              <input name="wage" type="number" min="0" step="10" value="600" title="Wage per day" style="width:90px">
              <input name="name" value="${esc(n.name)}" title="Name" style="width:120px">
              <button class="btn small primary">＋ Add ${esc(n.name)}</button>
            </form>
          </div>`).join('')}
        ${draft.unmatched.length && !draft.newNames.length ? `<div class="notice warn">Could not match a worker in: ${draft.unmatched.map((u) => `<em>“${esc(u)}”</em>`).join(', ')}.</div>` : ''}
        ${draft.items.length ? '' : '<div class="notice">Nobody recognised yet. Add a worker below, or speak the names clearly.</div>'}

        <div class="entry-list">
          ${draft.items.map((it, i) => {
            const warns = amountWarning(it);
            const unclear = it.flags.includes('amount-type-unclear');
            return `<div class="entry ${unclear || warns.length ? 'flag' : ''}">
              <div class="entry-head">
                ${avatar(it.name)}
                <div class="grow"><strong>${esc(it.name)}</strong><div class="tiny muted">₹<input class="inline-num" type="number" min="0" step="10" data-i="${i}" data-f="wage" value="${it.wage}">/day</div></div>
                <div class="earned">${rupees((Number(it.work) || 0) * it.wage)}</div>
                <button class="icon-btn" data-remove="${i}" title="Remove">✕</button>
              </div>
              ${workSeg(it, i)}
              <div class="money">
                <label>Advance ₹<input type="number" min="0" step="50" data-i="${i}" data-f="advance" value="${it.advance || ''}" placeholder="0"></label>
                <label>Paid ₹<input type="number" min="0" step="50" data-i="${i}" data-f="payment" value="${it.payment || ''}" placeholder="0"></label>
              </div>
              ${unclear ? `<div class="ask">Was ${rupees(it.payment)} an <button data-i="${i}" data-as="advance">advance</button> or a <button data-i="${i}" data-as="payment">wage payment</button>?</div>` : ''}
              ${warns.map((w) => `<div class="ask">⚠️ ${esc(w)}</div>`).join('')}
              ${it.flags.includes('corrected') ? '<div class="tiny ok-text">✓ Used your correction</div>' : ''}
            </div>`;
          }).join('')}
        </div>

        ${notListed.length ? `<select id="addRow" class="add-row"><option value="">＋ Add someone else to this day…</option>${notListed.map((w) => `<option value="${w.id}">${esc(w.name)}</option>`).join('')}</select>` : ''}

        <div class="totals">
          <div><span>Wages</span><strong>${rupees(total)}</strong></div>
          <div><span>Advance</span><strong>${rupees(adv)}</strong></div>
          <div><span>Paid</span><strong>${rupees(paid)}</strong></div>
        </div>
        <div class="row gap end">
          <button class="btn ghost" id="discard">Discard</button>
          <button class="btn primary big" id="confirm" ${draft.items.length ? '' : 'disabled'}>✅ Confirm & make receipts</button>
        </div>
      </div>`;

    $r.querySelectorAll('[data-f]').forEach((el) => {
      el.onchange = () => {
        const it = draft.items[Number(el.dataset.i)];
        it[el.dataset.f] = Number(el.value) || 0;
        if (el.dataset.f === 'advance' || el.dataset.f === 'payment') it.flags = it.flags.filter((x) => x !== 'amount-type-unclear');
        renderReview();
      };
    });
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
          await api('POST', '/api/workers', { name: form.name.value, aliases, lang: form.lang.value, wage: form.wage.value });
          toast(form.name.value + ' added ✓');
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
      if (w) { draft.items.push({ workerId: w.id, name: w.name, lang: w.lang, wage: w.wage, work: 1, advance: 0, payment: 0, flags: [] }); renderReview(); }
    };
    document.getElementById('discard').onclick = clearToday;
    document.getElementById('confirm').onclick = confirmDay;
  }

  async function confirmDay() {
    const btn = document.getElementById('confirm');
    btn.disabled = true; btn.textContent = 'Saving…';
    try {
      const out = await api('POST', '/api/days', {
        date: draft.date, transcript: draft.transcript, lang: draft.lang, source: 'voice',
        items: draft.items.map((it) => ({ workerId: it.workerId, work: it.work, wage: it.wage, advance: it.advance, payment: it.payment })),
      });
      await refresh();
      draft = null; transcript = ''; typing = false; lastSaved = out;
      renderToday();
      const rv = document.getElementById('review');
      if (rv) rv.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      toast('Could not save: ' + e.message, 'warn');
      btn.disabled = false; btn.textContent = '✅ Confirm & make receipts';
    }
  }

  // ---------- step 3: receipts ----------
  function renderSaved(out) {
    const $r = document.getElementById('review');
    if (!$r) return;
    $r.innerHTML = `
      <div class="card saved">
        <div class="row between wrap">
          <h2>✅ Saved — ${out.receipts.length} receipt${out.receipts.length === 1 ? '' : 's'} ready</h2>
          <button class="btn small ghost" id="newDay">🎙️ Speak another</button>
        </div>
        <p class="muted">Play each receipt to the worker in their language, or send it on WhatsApp. They answer ✅ or ❌.</p>
        <div class="receipt-list">${out.receipts.map((r) => receiptRow(r)).join('')}</div>
      </div>`;
    wireReceiptRows($r);
    document.getElementById('newDay').onclick = clearToday;
  }

  function receiptRow(r) {
    const w = workerById(r.workerId) || { name: '?', lang: 'en', phone: '' };
    return `<div class="receipt-row" data-token="${r.id}">
      <div class="row gap">${avatar(w.name)}<div><strong>${esc(w.name)}</strong> <span class="pill">${esc(langLabel(w.lang))}</span>
        <div class="tiny muted">${esc(I18N.fmtDate(r.date, 'en'))} · balance ${rupees(r.balanceAfter)} · ${statusBadge(r.status)}</div></div></div>
      <div class="row gap wrap">
        <button class="btn small" data-play="${r.id}">🔊 Play</button>
        <a class="btn small ghost" href="#/r/${r.id}" target="_blank" rel="noopener">📱 Worker view</a>
        <button class="btn small ghost wa" data-wa="${r.id}">WhatsApp</button>
        <button class="btn small ghost" data-copy="${r.id}" title="Copy link">🔗</button>
      </div>
    </div>`;
  }

  function statusBadge(s) {
    if (s === 'correct') return '<span class="pill ok">✔ correct</span>';
    if (s === 'wrong') return '<span class="pill bad">✖ says wrong</span>';
    if (s === 'void') return '<span class="pill">cancelled</span>';
    return '<span class="pill wait">waiting</span>';
  }

  function wireReceiptRows(root) {
    root.querySelectorAll('[data-play]').forEach((b) => {
      b.onclick = async () => {
        const v = await api('GET', '/api/receipts/' + b.dataset.play);
        const res = await speak(receiptText(v).join(' '), v.worker.lang, { useServer: state.ai.tts.enabled });
        if (!res.ok) toast(res.reason, 'warn');
      };
    });
    root.querySelectorAll('[data-copy]').forEach((b) => {
      b.onclick = async () => {
        const url = receiptUrl(b.dataset.copy);
        try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch (e) { prompt('Copy this link', url); }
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
  // WORKERS
  // ======================================================================
  function renderWorkers() {
    const ws = state.workers;
    const totalDue = ws.reduce((s, w) => s + Math.max(0, w.balance), 0);
    const lang = state.settings.employerLang || 'te';
    $app.innerHTML = `
      <section class="card add-card">
        <h1>Add a worker</h1>
        <div class="voice-add">
          <button id="addMic" class="mic small-mic" aria-label="Speak to add a worker"><span class="mic-icon">🎙️</span></button>
          <div>
            <strong>Just say it:</strong> name, their language, daily wage
            <div class="muted">e.g. “Gopal, Hindi, 600” · “గోపాల్ తెలుగు 500” · “गोपाल हिंदी छह सौ”</div>
            <div id="addHeard" class="interim"></div>
          </div>
        </div>
        <form id="addWorker" class="grid-form">
          <label class="field">Name <input name="name" required placeholder="Gopal"></label>
          <label class="field">Their language <select name="lang">${langOptions('hi', false)}</select></label>
          <label class="field">Wage per day ₹ <input name="wage" type="number" min="0" step="10" value="600" required></label>
          <label class="field">Phone <span class="muted">(WhatsApp)</span> <input name="phone" inputmode="tel" placeholder="98xxxxxxxx"></label>
          <input type="hidden" name="aliases">
          <div class="field end-self"><button class="btn primary">＋ Add worker</button></div>
        </form>
      </section>

      <section class="card">
        <div class="row between wrap"><h2>Workers</h2><span class="muted">Total due: <strong>${rupees(totalDue)}</strong></span></div>
        <div class="worker-grid">
          ${ws.map((w) => `
            <a class="worker-card ${w.active === false ? 'inactive' : ''}" href="#/worker/${w.id}">
              <div class="row gap">${avatar(w.name)}<div class="grow"><strong>${esc(w.name)}</strong><div class="tiny muted">${esc(langLabel(w.lang))}</div></div></div>
              <div class="big-num ${w.balance < 0 ? 'neg' : ''}">${rupees(Math.abs(w.balance))}</div>
              <div class="tiny muted">${w.balance < 0 ? 'advance to recover' : w.balance > 0 ? 'due to worker' : 'settled'} · ${w.days} day${w.days === 1 ? '' : 's'} · ${rupees(w.wage)}/day</div>
              <div class="row gap tiny">${w.pending ? `<span class="pill wait">${w.pending} waiting</span>` : ''}${w.disputed ? `<span class="pill bad">${w.disputed} disputed</span>` : ''}</div>
            </a>`).join('') || '<p class="muted">No workers yet.</p>'}
        </div>
      </section>`;

    const form = document.getElementById('addWorker');
    const $mic = document.getElementById('addMic');
    const $heard = document.getElementById('addHeard');
    const fill = (text) => {
      const p = window.BoloParser.parseWorkerSpeech(text);
      if (p.name) form.name.value = p.name;
      if (p.alias && p.alias !== p.name) form.aliases.value = p.alias;
      if (p.lang) form.lang.value = p.lang;
      if (p.wage) form.wage.value = p.wage;
    };
    $mic.onclick = () => {
      if (!Listener.supported()) { toast('Voice input needs Chrome or Edge.', 'warn'); return; }
      if (listener.active) { listener.stop(); return; }
      const ok = listener.start(speechCode(lang), {
        onText: (full, interim) => { const t = (full + ' ' + interim).trim(); $heard.textContent = '“' + t + '”'; fill(t); },
        onEnd: (full) => { $mic.classList.remove('listening'); if (full) { fill(full); toast('Check the details and tap Add'); } },
        onError: (e) => { $mic.classList.remove('listening'); if (e !== 'aborted') toast('Voice input: ' + e, 'warn'); },
      });
      if (ok) $mic.classList.add('listening');
    };
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      const fd = new FormData(form);
      try {
        await api('POST', '/api/workers', { name: fd.get('name'), aliases: fd.get('aliases'), lang: fd.get('lang'), wage: fd.get('wage'), phone: fd.get('phone') });
        toast(fd.get('name') + ' added ✓');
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
        <a href="#/workers" class="muted">← All workers</a>
        <div class="row between wrap">
          <h1>${esc(w.name)} <span class="pill">${esc(langLabel(w.lang))}</span></h1>
          <div class="balance-box ${b.balance < 0 ? 'neg' : ''}">
            <div class="tiny">${b.balance < 0 ? 'Advance to recover' : 'Due to worker'}</div>
            <div class="big-num">${rupees(Math.abs(b.balance))}</div>
          </div>
        </div>
        <div class="stats">
          <div><span>${b.days}</span>days worked</div>
          <div><span>${rupees(b.earned)}</span>earned</div>
          <div><span>${rupees(b.advances)}</span>advances</div>
          <div><span>${rupees(b.paid)}</span>paid</div>
        </div>
        ${b.balance > 0 ? `<form id="settle" class="row gap wrap settle">
          <label class="field small">Pay now ₹ <input name="amount" type="number" min="1" value="${b.balance}"></label>
          <button class="btn primary">💸 Record payment & send receipt</button>
        </form>` : ''}
      </section>

      <section class="card">
        <h2>Receipts</h2>
        <div class="receipt-list">${d.receipts.filter((r) => r.status !== 'void').slice(0, 20).map((r) => receiptRow(r) + (r.comment ? `<div class="comment">💬 ${esc(r.comment)}</div>` : '')).join('') || '<p class="muted">No receipts yet.</p>'}</div>
      </section>

      <section class="card">
        <h2>Ledger</h2>
        <div class="table-wrap"><table>
          <thead><tr><th>Date</th><th>What</th><th class="num">Amount</th></tr></thead>
          <tbody>${Object.keys(byDate).map((date) => byDate[date].map((e) => `
            <tr class="${e.voided ? 'voided' : ''}"><td>${esc(date)}</td>
              <td>${e.type === 'work' ? workLabel(e.units) : e.type === 'advance' ? 'Advance' : 'Payment'}</td>
              <td class="num ${e.type === 'work' ? 'pos' : 'neg'}">${e.type === 'work' ? '+' : '−'}${rupees(e.amount)}</td></tr>`).join('')).join('') || '<tr><td colspan="3" class="muted">Nothing yet</td></tr>'}
          </tbody>
        </table></div>
      </section>

      <section class="card">
        <h2>Edit</h2>
        <form id="editWorker" class="grid-form">
          <label class="field">Name <input name="name" value="${esc(w.name)}"></label>
          <label class="field">Name as you say it <input name="aliases" value="${esc((w.aliases || []).join(', '))}"></label>
          <label class="field">Language <select name="lang">${langOptions(w.lang, false)}</select></label>
          <label class="field">Wage per day ₹ <input name="wage" type="number" value="${w.wage}"></label>
          <label class="field">Phone <input name="phone" value="${esc(w.phone)}"></label>
          <label class="field">Status <select name="active"><option value="true" ${w.active !== false ? 'selected' : ''}>Working</option><option value="false" ${w.active === false ? 'selected' : ''}>Left</option></select></label>
          <div class="field end-self"><button class="btn">Save</button></div>
        </form>
      </section>`;

    wireReceiptRows($app);
    const settle = document.getElementById('settle');
    if (settle) settle.onsubmit = async (ev) => {
      ev.preventDefault();
      try {
        const out = await api('POST', '/api/settle', { workerId: w.id, amount: settle.amount.value, date: today() });
        toast('Payment saved — receipt ready');
        await refresh();
        await renderWorker(id);
        const r = out.receipts[0];
        if (r) { const v = await api('GET', '/api/receipts/' + r.id); speak(receiptText(v).join(' '), v.worker.lang, { useServer: state.ai.tts.enabled }); }
      } catch (e) { toast(e.message, 'warn'); }
    };
    const edit = document.getElementById('editWorker');
    edit.onsubmit = async (ev) => {
      ev.preventDefault();
      const fd = new FormData(edit);
      try {
        await api('PUT', '/api/workers/' + w.id, { name: fd.get('name'), aliases: fd.get('aliases'), lang: fd.get('lang'), wage: fd.get('wage'), phone: fd.get('phone'), active: fd.get('active') === 'true' });
        toast('Saved'); await refresh(); renderWorker(id);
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
        <h1>Days</h1>
        <p class="muted">Every day you spoke, exactly as you said it, and how each worker answered.</p>
        ${days.map((d) => {
          const rs = d.receiptIds.map((id) => rById[id]).filter(Boolean);
          const ok = rs.filter((r) => r.status === 'correct').length;
          const bad = rs.filter((r) => r.status === 'wrong').length;
          return `<div class="day ${d.voided ? 'voided' : ''}">
            <div class="row between wrap"><strong>${esc(I18N.fmtDate(d.date, 'en'))}</strong>
              <span class="row gap">${d.voided ? '<span class="pill">Cancelled</span>' : `<span class="pill ok">${ok} correct</span>${bad ? `<span class="pill bad">${bad} wrong</span>` : ''}<span class="pill wait">${rs.length - ok - bad} waiting</span>`}</span></div>
            <div class="quote">“${esc(d.transcript || '—')}”</div>
            <div class="row gap wrap tiny">${rs.map((r) => { const w = workerById(r.workerId); return `<a class="chip" href="#/worker/${r.workerId}">${esc(w ? w.name : '?')} ${r.status === 'correct' ? '✔' : r.status === 'wrong' ? '✖' : '…'}</a>`; }).join('')}
              ${d.voided ? '' : `<button class="btn small ghost" data-void="${d.id}">Cancel this day</button>`}</div>
          </div>`;
        }).join('') || '<p class="muted">No days yet. <a href="#/today">Speak today’s hisaab</a>.</p>'}
      </section>`;
    $app.querySelectorAll('[data-void]').forEach((b) => {
      b.onclick = async () => {
        if (!confirm('Cancel this whole day? Its entries will not count.')) return;
        await api('POST', '/api/days/' + b.dataset.void + '/void');
        await refresh(); renderDays();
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
        <h1>Settings</h1>
        <form id="settings" class="grid-form">
          <label class="field">Your name <input name="employerName" value="${esc(s.employerName)}"></label>
          <label class="field">You speak <select name="employerLang">${langOptions(s.employerLang, true)}</select></label>
          <div class="field end-self"><button class="btn">Save</button></div>
        </form>
      </section>
      <section class="card">
        <h2>Voice & AI services</h2>
        <p class="muted">Bolo Hisaab works fully without any keys. Keys only add optional upgrades.</p>
        <ul class="status-list">
          <li><span class="pill ${Listener.supported() ? 'ok' : 'bad'}">${Listener.supported() ? 'Ready' : 'Not available'}</span> Voice input (browser speech recognition)</li>
          <li><span class="pill ok">Ready</span> Built-in multilingual parser</li>
          <li><span class="pill ${a.llm.enabled ? 'ok' : ''}">${a.llm.enabled ? 'On' : 'Key not set'}</span> ${esc(a.llm.message)}</li>
          <li><span class="pill ${a.tts.enabled ? 'ok' : ''}">${a.tts.enabled ? 'On' : 'Key not set'}</span> ${esc(a.tts.message)}</li>
        </ul>
        <h3>Voices on this device</h3>
        <div class="chips">${Object.keys(I18N.LANGS).map((l) => `<span class="chip">${esc(I18N.LANGS[l].label)} ${hasVoice(l) ? '✔' : '—'}</span>`).join('')}</div>
        <p class="tiny muted">If a language shows —, receipts are still shown as text in that language. Android Chrome includes Indian voices.</p>
      </section>
      <section class="card">
        <h2>Demo data</h2>
        <div class="row gap wrap">
          <button class="btn" id="resetDemo">Reset to demo workers</button>
          <button class="btn ghost danger" id="clearAll">Start empty</button>
        </div>
      </section>`;
    const f = document.getElementById('settings');
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      await api('PUT', '/api/settings', { employerName: f.employerName.value, employerLang: f.employerLang.value });
      toast('Saved');
    };
    document.getElementById('resetDemo').onclick = async () => {
      if (!confirm('Replace all data with the demo workers?')) return;
      await api('POST', '/api/demo/reset', { seed: true }); draft = null; toast('Demo data loaded'); location.hash = '#/today';
    };
    document.getElementById('clearAll').onclick = async () => {
      if (!confirm('Delete everything and start empty?')) return;
      await api('POST', '/api/demo/reset', { seed: false }); draft = null; toast('All data cleared'); location.hash = '#/workers';
    };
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
      <section class="receipt-card" lang="${esc(v.worker.lang)}">
        <div class="r-head"><img src="/icon.svg" alt="" width="36" height="36"><span>Bolo Hisaab</span></div>
        <div class="r-lines">${lines.slice(0, -1).map((l) => `<p>${esc(l)}</p>`).join('')}</div>
        <div class="r-balance"><span>${esc(t.balanceLabel)}</span><strong>${rupees(Math.abs(v.balanceAfter))}</strong></div>
        <button class="btn listen" id="listen">🔊 ${esc(t.listen)}</button>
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

    const play = async () => {
      const res = await speak(lines.join(' '), v.worker.lang, { useServer: aiTts });
      document.getElementById('voiceMsg').textContent = res.ok ? '' : res.reason;
    };
    document.getElementById('listen').onclick = play;

    if (!answered) {
      document.getElementById('yes').onclick = async () => {
        await api('POST', '/api/receipts/' + token + '/respond', { status: 'correct' });
        v.status = 'correct';
        document.getElementById('answer').innerHTML = answeredHtml(v, t);
      };
      document.getElementById('no').onclick = () => {
        const $a = document.getElementById('answer');
        $a.innerHTML = `
          <p class="r-ask">${esc(t.wrongPrompt)}</p>
          <div class="row gap"><textarea id="why" rows="3"></textarea><button class="btn mic-small" id="whyMic">🎙️</button></div>
          <button class="btn primary big full" id="sendWhy">${esc(t.send)}</button>`;
        document.getElementById('whyMic').onclick = () => {
          const ok = listener.start(speechCode(v.worker.lang), {
            onText: (full, interim) => { document.getElementById('why').value = (full + ' ' + interim).trim(); },
            onEnd: () => {}, onError: () => {},
          });
          if (!ok) document.getElementById('why').focus();
        };
        document.getElementById('sendWhy').onclick = async () => {
          listener.stop();
          await api('POST', '/api/receipts/' + token + '/respond', { status: 'wrong', comment: document.getElementById('why').value });
          v.status = 'wrong';
          document.getElementById('answer').innerHTML = answeredHtml(v, t);
        };
      };
    }
  }

  function answeredHtml(v, t) {
    return `<div class="r-done ${v.status === 'correct' ? 'ok' : 'bad'}">
      <div class="r-done-icon">${v.status === 'correct' ? '✅' : '❌'}</div>
      <div>${esc(v.status === 'correct' ? t.correct : t.wrong)}</div>
      <p>${esc(t.thanks)}</p></div>`;
  }

  router();
})();
