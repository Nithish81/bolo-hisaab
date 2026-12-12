/*
 * The app around the screens: install as an app, offline, easy-to-read settings,
 * a proper in-app "are you sure?" box, and the 3-screen welcome guide.
 * app.js calls BoloShell.init({...}) once; everything here works with no keys.
 */
(function () {
  'use strict';
  let ctx = null;                        // { T, lang, setLanguage, speakToggle }
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
  };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const T = (...a) => ctx.T(...a);
  const buzz = (p) => { try { if (LS.get('bh_vibrate', 'on') !== 'off' && navigator.vibrate) navigator.vibrate(p || 15); } catch (e) { /* ignore */ } };

  // ---------- easy to read ----------
  const SIZES = ['a', 'a1', 'a2'];                  // A · A+ · A++
  function applyPrefs() {
    const el = document.documentElement;
    const size = LS.get('bh_text', 'a1');
    SIZES.forEach((s) => el.classList.toggle('text-' + s, s === size));
    el.classList.toggle('hc', LS.get('bh_contrast', 'off') === 'on');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = el.classList.contains('hc') ? '#000000' : '#1f4d3a';
  }
  applyPrefs();                                     // before first paint of the screens

  function sizeButtons(cls) {
    const cur = LS.get('bh_text', 'a1');
    return `<div class="seg size-seg ${cls || ''}" role="radiogroup" aria-label="${esc(T('text_size'))}">${SIZES.map((s, i) =>
      `<button type="button" role="radio" aria-checked="${s === cur}" class="${s === cur ? 'on' : ''}" data-size="${s}"><span style="font-size:${1 + i * 0.22}em">A${'+'.repeat(i)}</span></button>`).join('')}</div>`;
  }
  function wireSize(root, after) {
    root.querySelectorAll('[data-size]').forEach((b) => {
      b.onclick = () => { LS.set('bh_text', b.dataset.size); applyPrefs(); buzz(); root.querySelectorAll('[data-size]').forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); }); if (after) after(); };
    });
  }
  function switchRow(key, label, def) {
    const on = LS.get(key, def) === 'on';
    return `<div class="switch-row"><label class="sw-label" for="pf_${key}">${esc(label)}</label>
      <button type="button" class="spk sw-spk" data-say="${esc(label)}" aria-label="🔊">🔊</button>
      <label class="sw-hit"><input type="checkbox" role="switch" id="pf_${key}" data-pref="${key}" ${on ? 'checked' : ''}><i class="sw" aria-hidden="true"></i></label></div>`;
  }

  /** Settings card: text size, sunlight mode, vibration, install, guide again */
  function settingsCard() {
    const inst = isStandalone() ? `<span class="pill ok">${esc(T('installed_already'))}</span>`
      : (deferred || isIOS()) ? `<button class="btn primary" type="button" id="instBtn">📲 ${esc(T('install_app'))}</button>` : '';
    return `<section class="card">
      <h2>${esc(T('easy_title'))}</h2>
      <div class="field"><span>${esc(T('text_size'))}</span>${sizeButtons()}</div>
      ${switchRow('bh_contrast', T('sun_mode'), 'off')}
      ${'vibrate' in navigator ? switchRow('bh_vibrate', T('vibrate'), 'on') : ''}
      ${'ontouchstart' in window ? switchRow('bh_swipe', T('swipe_tabs'), 'on') : ''}
      <div class="row gap wrap" style="margin-top:12px">${inst}<button class="btn ghost" type="button" id="guideAgain">👋 ${esc(T('guide_again'))}</button></div>
    </section>`;
  }
  function wireSettings(root) {
    wireSize(root);
    root.querySelectorAll('[data-pref]').forEach((c) => {
      c.onchange = () => { LS.set(c.dataset.pref, c.checked ? 'on' : 'off'); applyPrefs(); buzz(); };
    });
    root.querySelectorAll('.sw-spk').forEach((b) => { b.onclick = () => ctx.speakToggle(b, b.dataset.say, ctx.uiLang()); });
    const ib = root.querySelector('#instBtn');
    if (ib) ib.onclick = () => installNow();
    const g = root.querySelector('#guideAgain');
    if (g) g.onclick = () => guide(true);
  }

  // ---------- service worker + offline ----------
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => { /* not fatal */ }); });
  }
  let offlineShown = false;
  function setOffline(on) {
    if (on === offlineShown) return;
    offlineShown = on;
    let bar = document.getElementById('offlineBar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'offlineBar'; bar.className = 'offline-bar'; bar.setAttribute('role', 'status');
      document.body.insertBefore(bar, document.getElementById('app'));
    }
    bar.textContent = '📶 ' + T('offline_bar');
    bar.hidden = !on;
  }
  window.addEventListener('online', () => setOffline(false));

  // ---------- install as an app ----------
  let deferred = null;
  const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) && !window.MSStream;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; if (LS.get('bh_saved_once', '') && ctx) maybeOfferInstall(); });
  window.addEventListener('appinstalled', () => { deferred = null; hideInstall(); if (ctx) window.dispatchEvent(new CustomEvent('bh-toast', { detail: T('install_done') })); });

  function hideInstall() { const b = document.getElementById('installBar'); if (b) b.remove(); }

  /** After the first day is saved: offer "Install" (unless dismissed in the last 7 days). */
  function maybeOfferInstall(justSaved) {
    if (justSaved) LS.set('bh_saved_once', '1');
    if (!LS.get('bh_saved_once', '') || isStandalone()) return;
    if (Date.now() < Number(LS.get('bh_install_hide', '0'))) return;
    if (!deferred && !isIOS()) return;
    if (document.getElementById('installBar') || document.body.classList.contains('worker-mode')) return;
    const bar = document.createElement('div');
    bar.id = 'installBar'; bar.className = 'install-bar'; bar.setAttribute('role', 'dialog');
    bar.innerHTML = `<img src="/icons/icon-192.png" alt="" width="44" height="44">
      <div class="ib-text"><strong>${esc(T('install_title'))}</strong><small>${esc(isIOS() && !deferred ? T('install_ios') : T('install_sub'))}</small></div>
      <div class="ib-acts">${deferred ? `<button class="btn primary" type="button" id="ibYes">📲 ${esc(T('install_btn'))}</button>` : ''}<button class="btn ghost" type="button" id="ibNo">${esc(T('install_later'))}</button></div>`;
    document.body.appendChild(bar);
    const no = bar.querySelector('#ibNo');
    no.onclick = () => { LS.set('bh_install_hide', String(Date.now() + 7 * 864e5)); hideInstall(); };
    const yes = bar.querySelector('#ibYes');
    if (yes) yes.onclick = () => installNow();
  }
  async function installNow() {
    if (!deferred) {
      if (isIOS()) window.dispatchEvent(new CustomEvent('bh-toast', { detail: T('install_ios') }));
      return;
    }
    buzz();
    deferred.prompt();
    try { const r = await deferred.userChoice; if (r && r.outcome === 'accepted') hideInstall(); } catch (e) { /* ignore */ }
    deferred = null;
  }

  // ---------- "are you sure?" box (instead of the browser's confirm) ----------
  function dialog(opts) {
    return new Promise((resolve) => {
      const prev = document.activeElement;
      const wrap = document.createElement('div');
      wrap.className = 'dlg-back';
      wrap.innerHTML = `<div class="dlg" role="alertdialog" aria-modal="true" aria-labelledby="dlgT">
        <div class="dlg-icon">${opts.danger ? '⚠️' : '❓'}</div>
        <p id="dlgT" class="dlg-text">${esc(opts.text)}</p>
        <div class="dlg-acts">
          <button class="btn big ${opts.preferNo ? 'primary' : 'ghost'}" type="button" data-a="no">${esc(opts.no || T('keep'))}</button>
          <button class="btn big ${opts.preferNo ? 'ghost' : (opts.danger ? 'danger-fill' : 'primary')}" type="button" data-a="yes">${esc(opts.yes)}</button>
        </div></div>`;
      document.body.appendChild(wrap);
      buzz(25);
      const done = (v) => { document.removeEventListener('keydown', onKey); wrap.classList.add('out'); setTimeout(() => wrap.remove(), 180); if (prev && prev.focus) prev.focus(); resolve(v); };
      const onKey = (e) => { if (e.key === 'Escape') done(false); };
      document.addEventListener('keydown', onKey);
      wrap.addEventListener('click', (e) => { if (e.target === wrap) done(false); });
      wrap.querySelector('[data-a="no"]').onclick = () => done(false);
      wrap.querySelector('[data-a="yes"]').onclick = () => { buzz(); done(true); };
      wrap.querySelector('[data-a="no"]').focus();
    });
  }

  // ---------- welcome guide: 3 screens, once, Skip any time ----------
  function guide(force) {
    if (!force && LS.get('bh_guide_done', '')) return;
    if (document.getElementById('guide')) return;
    let step = 0;
    const el = document.createElement('div');
    el.id = 'guide'; el.className = 'guide-back';
    document.body.appendChild(el);
    const close = () => { LS.set('bh_guide_done', '1'); el.classList.add('out'); setTimeout(() => el.remove(), 200); };
    const LANGS = [['te', 'తెలుగు'], ['hi', 'हिन्दी'], ['en', 'English']];
    function draw() {
      const L = ctx.lang();
      const body = step === 0
        ? `<div class="g-art">👋</div><h2>${esc(T('g1_title'))}</h2><p>${esc(T('g1_sub'))}</p>
           <div class="g-langs">${LANGS.map(([c, n]) => `<button type="button" class="g-lang ${L === c ? 'on' : ''}" data-l="${c}">${L === c ? '✓ ' : ''}${n}</button>`).join('')}</div>
           ${sizeButtons('g-size')}`
        : step === 1
          ? `<div class="g-art"><span class="g-mic">🎙️</span></div><h2>${esc(T('g2_title'))}</h2><p>${esc(T('g2_sub'))}</p>
             <div class="g-eg">“${esc(T('g2_eg'))}”</div>
             <button type="button" class="btn listen" id="gListen">🔊 ${esc(T('g2_listen'))}</button>`
          : `<div class="g-art">🧾 ✓ ✗ 💸</div><h2>${esc(T('g3_title'))}</h2><p>${esc(T('g3_sub'))}</p>`;
      el.innerHTML = `<div class="guide" role="dialog" aria-modal="true">
        <button type="button" class="g-skip" id="gSkip">${esc(T('g_skip'))}</button>
        <div class="g-body">${body}</div>
        <div class="g-dots">${[0, 1, 2].map((i) => `<i class="${i === step ? 'on' : ''}"></i>`).join('')}</div>
        <div class="g-acts">${step > 0 ? `<button type="button" class="btn big ghost" id="gBack">←</button>` : ''}
          <button type="button" class="btn big primary" id="gNext">${esc(step === 2 ? T('g_start') : T('g_next'))} ${step === 2 ? '✓' : '→'}</button></div>
      </div>`;
      el.querySelector('#gSkip').onclick = close;
      el.querySelector('#gNext').onclick = () => { buzz(); if (step === 2) close(); else { step++; draw(); } };
      const back = el.querySelector('#gBack');
      if (back) back.onclick = () => { step--; draw(); };
      el.querySelectorAll('[data-l]').forEach((b) => { b.onclick = () => { buzz(); ctx.setLanguage(b.dataset.l); draw(); }; });
      wireSize(el);
      const ls = el.querySelector('#gListen');
      if (ls) ls.onclick = () => ctx.speakToggle(ls, T('g2_eg'), ctx.uiLang());
      const first = el.querySelector('#gNext'); if (first) first.focus();
    }
    draw();
  }

  function init(c) {
    ctx = c;
    applyPrefs();
    window.addEventListener('bh-toast', (e) => ctx.toast(e.detail));
  }

  window.BoloShell = { init, applyPrefs, settingsCard, wireSettings, setOffline, maybeOfferInstall, installNow, dialog, guide, buzz };
})();
