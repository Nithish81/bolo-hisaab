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
  // TODAY — speak the day, check, confirm
  // ======================================================================
  const EXAMPLES = {
    te: 'అందరూ వచ్చారు, లక్ష్మి సగం రోజు, మురుగన్ రాలేదు. రమేష్ కి 500 అడ్వాన్స్ ఇచ్చాను',
    hi: 'सब आए, राजू आधा दिन, मुरुगन नहीं आया, रमेश को 500 एडवांस दिया',
    en: 'Everyone came, Lakshmi half day, Murugan absent, Ramesh 500 advance, Suresh paid 2000',
    ta: 'எல்லாரும் வந்தாங்க, லக்ஷ்மி அரை நாள், ரமேஷ் 500 அட்வான்ஸ்',
    kn: 'ಎಲ್ಲರೂ ಬಂದರು, ಲಕ್ಷ್ಮಿ ಅರ್ಧ ದಿನ, ರಮೇಶ್ 500 ಅಡ್ವಾನ್ಸ್',
  };

  function renderToday() {
    const s = state.settings;
    const lang = s.employerLang || 'te';
    const active = state.workers.filter((w) => w.active !== false);
    const micOk = Listener.supported();
    $app.innerHTML = `
      <section class="card hero">
        <div class="row between wrap">
          <div>
            <h1>Speak today's hisaab</h1>
            <p class="muted">Say who came, half day, absent, advance and payments — in your own language.</p>
          </div>
          <div class="row gap wrap">
            <label class="field small">Date <input type="date" id="date" value="${esc((draft && draft.date) || today())}"></label>
            <label class="field small">I speak <select id="lang">${langOptions(lang, true)}</select></label>
          </div>
        </div>

        <div class="mic-wrap">
          <button id="mic" class="mic ${micOk ? '' : 'disabled'}" aria-label="Tap and speak">
            <span class="mic-icon">🎙️</span>
          </button>
          <div id="micHint" class="mic-hint">${micOk ? 'Tap the mic and speak. Tap again to stop.' : 'Voice input needs Chrome or Edge. You can type below (or dictate with Wispr Flow).'}</div>
        </div>

        <label class="field">What you said <span class="muted">(you can edit or type)</span>
          <textarea id="transcript" rows="3" placeholder="e.g. ${esc(EXAMPLES[lang] || EXAMPLES.en)}">${esc((draft && draft.transcript) || '')}</textarea>
        </label>
        <div id="interim" class="interim"></div>
        <div class="row gap wrap">
          <button id="understand" class="btn primary">✨ Understand</button>
          <button id="example" class="btn ghost">Try an example</button>
          ${state.ai.llm.enabled ? '<span class="pill ok">AI parser on</span>' : '<span class="pill" title="Set LLM_API_KEY to use an AI model. The built-in parser works without it.">Built-in parser</span>'}
        </div>
      </section>

      <section id="review"></section>

      <section class="card">
        <h2>Workers today <span class="muted">(${active.length})</span></h2>
        <div class="chips">${active.map((w) => `<a class="chip" href="#/worker/${w.id}">${esc(w.name)} <small>${rupees(w.wage)}/day · ${esc(w.lang)}</small></a>`).join('') || '<span class="muted">No workers yet. <a href="#/workers">Add workers</a></span>'}</div>
      </section>`;

    const $t = document.getElementById('transcript');
    const $lang = document.getElementById('lang');
    const $mic = document.getElementById('mic');
    const $interim = document.getElementById('interim');
    const $hint = document.getElementById('micHint');

    $lang.onchange = async () => {
      state.settings.employerLang = $lang.value;
      $t.placeholder = 'e.g. ' + (EXAMPLES[$lang.value] || EXAMPLES.en);
      api('PUT', '/api/settings', { employerLang: $lang.value }).catch(() => {});
    };

    $mic.onclick = () => {
      if (!micOk) { toast('Voice input needs Chrome or Edge. Please type instead.', 'warn'); $t.focus(); return; }
      if (listener.active) { listener.stop(); return; }
      const ok = listener.start(speechCode($lang.value), {
        initial: $t.value,
        onText: (full, interim) => { $t.value = full.replace(/,\s*$/, ''); $interim.textContent = interim; },
        onEnd: (full) => {
          $mic.classList.remove('listening'); $interim.textContent = '';
          $hint.textContent = 'Tap the mic and speak. Tap again to stop.';
          if (full) { $t.value = full; understand(); }
        },
        onError: (err) => {
          $mic.classList.remove('listening');
          const msg = err === 'not-allowed' ? 'Microphone permission was blocked. Allow the mic in the address bar, or type instead.'
            : err === 'no-speech' ? 'Did not hear anything. Try again, a little closer to the mic.'
              : err === 'network' ? 'Voice input needs internet (the browser sends audio to its speech service).'
                : err === 'language-not-supported' ? 'This browser does not support that language for voice input. Try Chrome, or type.'
                  : 'Voice input error: ' + err;
          toast(msg, 'warn');
        },
      });
      if (ok) { $mic.classList.add('listening'); $hint.textContent = 'Listening… speak now. Tap to stop.'; }
    };

    document.getElementById('example').onclick = () => {
      $t.value = EXAMPLES[$lang.value] || EXAMPLES.te;
      understand();
    };
    document.getElementById('understand').onclick = understand;

    async function understand() {
      const text = $t.value.trim();
      if (!text) { toast('Say or type something first.', 'warn'); return; }
      const date = document.getElementById('date').value || today();
      let result = null;
      if (state.ai.llm.enabled) {
        try { result = await api('POST', '/api/ai/parse', { transcript: text }); }
        catch (e) { toast('AI parser failed (' + e.message + '). Using built-in parser.', 'warn'); }
      }
      if (!result) result = parse(text, active);
      draft = {
        date, transcript: text, lang: speechCode($lang.value), unmatched: result.unmatched || [],
        items: result.items.map((it) => {
          const w = workerById(it.workerId);
          return { workerId: it.workerId, name: w ? w.name : it.name, wage: w ? w.wage : 0, work: it.work, advance: it.advance || 0, payment: it.payment || 0, flags: it.flags || [] };
        }),
      };
      renderReview();
    }

    if (draft) renderReview();
  }

  function renderReview() {
    const $r = document.getElementById('review');
    if (!$r || !draft) return;
    const notListed = state.workers.filter((w) => w.active !== false && !draft.items.some((i) => i.workerId === w.id));
    const total = draft.items.reduce((s, it) => s + (Number(it.work) || 0) * it.wage, 0);
    $r.innerHTML = `
      <div class="card review">
        <div class="row between wrap">
          <h2>Check and confirm · ${esc(I18N.fmtDate(draft.date, 'en'))}</h2>
          <span class="muted">Wages today: <strong>${rupees(total)}</strong></span>
        </div>
        ${draft.unmatched.length ? `<div class="notice warn">Could not match a worker in: ${draft.unmatched.map((u) => `<em>“${esc(u)}”</em>`).join(', ')}. <a href="#/workers">Add the worker</a> or add a row below.</div>` : ''}
        ${draft.items.length ? '' : '<div class="notice">Nobody recognised yet. Add rows below or try speaking the names clearly.</div>'}
        <div class="table-wrap"><table class="review-table">
          <thead><tr><th>Worker</th><th>Work</th><th>Wage/day</th><th>Advance ₹</th><th>Paid ₹</th><th>Earned</th><th></th></tr></thead>
          <tbody>
            ${draft.items.map((it, i) => `
              <tr class="${it.flags.includes('amount-type-unclear') ? 'flag' : ''}">
                <td><strong>${esc(it.name)}</strong>${it.flags.includes('amount-type-unclear') ? '<div class="tiny warn-text">Amount: advance or payment? Check.</div>' : ''}</td>
                <td><select data-i="${i}" data-f="work">
                  ${[['', '—'], ['1', 'Full day'], ['0.5', 'Half day'], ['0', 'Absent'], ['2', '2 days'], ['3', '3 days'], ['4', '4 days'], ['5', '5 days'], ['6', '6 days'], ['7', '7 days']]
                    .map(([v, l]) => `<option value="${v}" ${String(it.work === null ? '' : it.work) === v ? 'selected' : ''}>${l}</option>`).join('')}
                  ${it.work !== null && ![0, 0.5, 1, 2, 3, 4, 5, 6, 7].includes(Number(it.work)) ? `<option value="${it.work}" selected>${it.work} days</option>` : ''}
                </select></td>
                <td><input type="number" min="0" step="10" data-i="${i}" data-f="wage" value="${it.wage}"></td>
                <td><input type="number" min="0" step="50" data-i="${i}" data-f="advance" value="${it.advance || ''}" placeholder="0"></td>
                <td><input type="number" min="0" step="50" data-i="${i}" data-f="payment" value="${it.payment || ''}" placeholder="0"></td>
                <td class="num">${rupees((Number(it.work) || 0) * it.wage)}</td>
                <td><button class="icon-btn" data-remove="${i}" title="Remove">✕</button></td>
              </tr>`).join('')}
          </tbody>
        </table></div>
        ${notListed.length ? `<div class="row gap wrap add-row">
          <select id="addRow"><option value="">+ Add a worker to this day…</option>${notListed.map((w) => `<option value="${w.id}">${esc(w.name)}</option>`).join('')}</select>
        </div>` : ''}
        <div class="row gap wrap end">
          <button class="btn ghost" id="discard">Discard</button>
          <button class="btn primary big" id="confirm" ${draft.items.length ? '' : 'disabled'}>✅ Confirm & make receipts</button>
        </div>
      </div>`;

    $r.querySelectorAll('[data-f]').forEach((el) => {
      el.onchange = () => {
        const it = draft.items[Number(el.dataset.i)];
        const f = el.dataset.f;
        if (f === 'work') it.work = el.value === '' ? null : Number(el.value);
        else it[f] = Number(el.value) || 0;
        if (f === 'advance' || f === 'payment') it.flags = it.flags.filter((x) => x !== 'amount-type-unclear');
        renderReview();
      };
    });
    $r.querySelectorAll('[data-remove]').forEach((el) => {
      el.onclick = () => { draft.items.splice(Number(el.dataset.remove), 1); renderReview(); };
    });
    const add = document.getElementById('addRow');
    if (add) add.onchange = () => {
      const w = workerById(add.value);
      if (w) { draft.items.push({ workerId: w.id, name: w.name, wage: w.wage, work: 1, advance: 0, payment: 0, flags: [] }); renderReview(); }
    };
    document.getElementById('discard').onclick = () => { draft = null; $r.innerHTML = ''; };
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
      lastSaved = out;
      draft = null;
      await refresh();
      renderSaved(out);
    } catch (e) {
      toast('Could not save: ' + e.message, 'warn');
      btn.disabled = false; btn.textContent = '✅ Confirm & make receipts';
    }
  }

  function renderSaved(out) {
    const $r = document.getElementById('review');
    document.getElementById('transcript').value = '';
    $r.innerHTML = `
      <div class="card saved">
        <h2>Saved ✅ Receipts ready for ${out.receipts.length} worker${out.receipts.length === 1 ? '' : 's'}</h2>
        <p class="muted">Each worker hears their own receipt in their language and answers Correct / Wrong. Play it to them now, or send the link on WhatsApp.</p>
        <div class="receipt-list">${out.receipts.map((r) => receiptRow(r)).join('')}</div>
      </div>`;
    wireReceiptRows($r);
  }

  function receiptRow(r) {
    const w = workerById(r.workerId) || { name: '?', lang: 'en', phone: '' };
    return `<div class="receipt-row" data-token="${r.id}">
      <div><strong>${esc(w.name)}</strong> <span class="pill">${esc(langLabel(w.lang))}</span>
        <div class="tiny muted">${esc(I18N.fmtDate(r.date, 'en'))} · Balance after: ${rupees(r.balanceAfter)} · ${statusBadge(r.status)}</div></div>
      <div class="row gap wrap">
        <button class="btn small" data-play="${r.id}">🔊 Play</button>
        <a class="btn small ghost" href="#/r/${r.id}" target="_blank" rel="noopener">Open worker view</a>
        <button class="btn small ghost" data-wa="${r.id}">WhatsApp</button>
        <button class="btn small ghost" data-copy="${r.id}">Copy link</button>
      </div>
    </div>`;
  }

  function statusBadge(s) {
    if (s === 'correct') return '<span class="pill ok">✔ Worker said correct</span>';
    if (s === 'wrong') return '<span class="pill bad">✖ Worker said wrong</span>';
    if (s === 'void') return '<span class="pill">Cancelled</span>';
    return '<span class="pill wait">Waiting for worker</span>';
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
    $app.innerHTML = `
      <section class="card">
        <div class="row between wrap"><h1>Workers</h1><span class="muted">Total due to workers: <strong>${rupees(totalDue)}</strong></span></div>
        <div class="worker-grid">
          ${ws.map((w) => `
            <a class="worker-card ${w.active === false ? 'inactive' : ''}" href="#/worker/${w.id}">
              <div class="row between"><strong>${esc(w.name)}</strong><span class="pill">${esc(w.lang)}</span></div>
              <div class="big-num ${w.balance < 0 ? 'neg' : ''}">${rupees(Math.abs(w.balance))}</div>
              <div class="tiny muted">${w.balance < 0 ? 'advance to recover' : w.balance > 0 ? 'due to worker' : 'settled'} · ${w.days} days · ${rupees(w.wage)}/day</div>
              <div class="row gap tiny">${w.pending ? `<span class="pill wait">${w.pending} waiting</span>` : ''}${w.disputed ? `<span class="pill bad">${w.disputed} disputed</span>` : ''}</div>
            </a>`).join('') || '<p class="muted">No workers yet.</p>'}
        </div>
      </section>
      <section class="card">
        <h2>Add a worker</h2>
        <form id="addWorker" class="grid-form">
          <label class="field">Name <input name="name" required placeholder="Ramesh"></label>
          <label class="field">Name as you say it <span class="muted">(optional)</span>
            <span class="row gap"><input name="aliases" placeholder="రమేష్, रमेश"><button type="button" class="btn small" id="sayName" title="Speak the name">🎙️</button></span>
          </label>
          <label class="field">Worker's language <select name="lang">${langOptions('hi', false)}</select></label>
          <label class="field">Wage per day ₹ <input name="wage" type="number" min="0" step="10" value="600" required></label>
          <label class="field">Phone (for WhatsApp) <input name="phone" inputmode="tel" placeholder="98xxxxxxxx"></label>
          <div class="field end-self"><button class="btn primary">Add worker</button></div>
        </form>
      </section>`;

    const form = document.getElementById('addWorker');
    document.getElementById('sayName').onclick = () => {
      const lang = state.settings.employerLang || 'te';
      const ok = listener.start(speechCode(lang), {
        onText: (full, interim) => { form.aliases.value = (full || interim).replace(/[,.]\s*$/, ''); },
        onEnd: () => {},
        onError: (e) => toast('Voice input: ' + e, 'warn'),
      });
      if (ok) toast('Say the name now…');
      else toast('Voice input needs Chrome or Edge.', 'warn');
    };
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      const fd = new FormData(form);
      try {
        await api('POST', '/api/workers', { name: fd.get('name'), aliases: fd.get('aliases'), lang: fd.get('lang'), wage: fd.get('wage'), phone: fd.get('phone') });
        toast('Worker added');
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
