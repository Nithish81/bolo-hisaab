/*
 * Voice in and voice out, using only what the browser already has.
 *  - Listening: Web Speech API (Chrome / Edge / Android Chrome). No key.
 *  - Speaking:  speechSynthesis with an Indian-language voice if the device
 *               has one; or Sarvam voice through the server when a key is set.
 */
(function () {
  'use strict';
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  class Listener {
    constructor() {
      this.rec = null;
      this.active = false;
      this.finalText = '';
    }
    static supported() { return !!SR; }

    /**
     * start(lang, {onText(full, interim), onEnd(full), onError(msg), pick(alternatives) → index})
     * The engine is asked for up to 5 guesses per phrase. `pick` lets the screen choose the guess
     * that makes sense (a known worker, an amount close to what is owed); default = engine's first.
     */
    start(lang, cb) {
      if (!SR) { cb.onError && cb.onError('not-supported'); return false; }
      if (this.active) this.stop();
      const rec = new SR();
      const sess = { text: cb.initial ? cb.initial.trim() + ' ' : '' };   // this session's own words
      this.sess = sess;
      rec.lang = lang;
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 5;
      this.finalText = sess.text;
      rec.onresult = (ev) => {
        let interim = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const r = ev.results[i];
          if (r.isFinal) {
            const alts = [];
            for (let k = 0; k < r.length; k++) if (r[k] && r[k].transcript && r[k].transcript.trim()) alts.push(r[k].transcript.trim());
            let idx = 0;
            if (cb.pick && alts.length > 1) { try { idx = cb.pick(alts, sess.text) || 0; } catch (e) { idx = 0; } }
            this.lastAlternatives = alts;
            sess.text += (alts[idx] || alts[0] || '') + ', ';
          } else interim += r[0].transcript;
        }
        if (this.sess === sess) this.finalText = sess.text;
        cb.onText && cb.onText(sess.text.trim(), interim.trim());
      };
      rec.onerror = (ev) => { cb.onError && cb.onError(ev.error || 'error'); };
      rec.onend = () => {
        if (this.rec === rec) this.active = false;
        cb.onEnd && cb.onEnd(sess.text.replace(/,\s*$/, '').trim());
      };
      try { rec.start(); } catch (e) { cb.onError && cb.onError(String(e.message || e)); return false; }
      this.rec = rec;
      this.active = true;
      return true;
    }
    stop() { if (this.rec) { try { this.rec.stop(); } catch (e) { /* ignore */ } } }
  }

  // ---------- speaking ----------
  let voices = [];
  function loadVoices() { voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : []; }
  if (window.speechSynthesis) {
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }

  function findVoice(bcp47) {
    if (!voices.length) loadVoices();
    const base = bcp47.split('-')[0].toLowerCase();
    return voices.find((v) => v.lang.toLowerCase() === bcp47.toLowerCase())
      || voices.find((v) => v.lang.toLowerCase().replace('_', '-').startsWith(base + '-'))
      || voices.find((v) => v.lang.toLowerCase() === base)
      || null;
  }

  let currentAudio = null;

  /**
   * speak(text, lang2, {useServer}) → Promise<{ok, via, reason}>
   */
  async function speak(text, lang2, opts) {
    stopAudio();
    const bcp = (window.BoloI18n.LANGS[lang2] || { speech: 'en-IN' }).speech;
    if (opts && opts.useServer) {
      try {
        const res = await fetch('/api/ai/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, lang: lang2 }) });
        if (res.ok) {
          const blob = await res.blob();
          const audio = new Audio(URL.createObjectURL(blob));
          currentAudio = audio;
          try { await audio.play(); } catch (e) { if (e && e.name === 'NotAllowedError') return { ok: false, code: 'blocked', reason: 'Tap to listen' }; throw e; }
          // resolve when it finishes (or is stopped), so a Play/Stop button can switch back
          await new Promise((res) => { audio.onended = res; audio.onpause = res; });
          return { ok: true, via: 'sarvam' };
        }
      } catch (e) { /* fall through to browser voice */ }
    }
    if (!window.speechSynthesis) return { ok: false, reason: 'This browser cannot speak. Please read the text.' };
    const voice = findVoice(bcp);
    if (!voice && lang2 !== 'en') {
      return { ok: false, code: 'no-voice', lang: lang2, reason: 'This browser has no ' + bcp + ' voice. Open in Microsoft Edge or on an Android phone to hear it — the text is on screen.' };
    }
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = bcp;
      if (voice) u.voice = voice;
      u.rate = 0.92;
      let started = false, done = false;
      const finish = (r) => { if (!done) { done = true; resolve(r); } };
      u.onstart = () => { started = true; };
      u.onend = () => finish({ ok: true, via: 'browser' });
      u.onerror = (e) => {
        if (e.error === 'interrupted' || e.error === 'canceled') return finish({ ok: true, stopped: true });   // the Stop button
        if (e.error === 'not-allowed') return finish({ ok: false, code: 'blocked', reason: 'Tap to listen' });
        finish({ ok: false, reason: 'Voice error: ' + (e.error || 'unknown') });
      };
      window.speechSynthesis.speak(u);
      // Phones refuse to talk on a page nobody has tapped yet (opened from a WhatsApp link).
      if (opts && opts.autoplay) setTimeout(() => { if (!started && !done) { window.speechSynthesis.cancel(); finish({ ok: false, code: 'blocked', reason: 'Tap to listen' }); } }, 2500);
    });
  }

  function stopAudio() {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    if (currentAudio) { currentAudio.pause(); currentAudio = null; }
  }
  function stopSpeaking() {
    stopAudio();
    document.querySelectorAll('.speaking[data-stop-label]').forEach((b) => resetSpeakBtn(b));
  }

  function hasVoice(lang2) {
    const bcp = (window.BoloI18n.LANGS[lang2] || { speech: 'en-IN' }).speech;
    return !!findVoice(bcp);
  }

  /**
   * One button that is Play while quiet and Stop while talking.
   * toggleSpeak(btn, () => ({text, lang, useServer}), stopLabel) → Promise<result|null>
   */
  function resetSpeakBtn(b) {
    b.classList.remove('speaking');
    if (b.dataset.playLabel != null) b.innerHTML = b.dataset.playLabel;
    delete b.dataset.stopLabel;
  }
  async function toggleSpeak(btn, get, stopLabel, extra) {
    if (btn.classList.contains('speaking')) { stopSpeaking(); return null; }
    const job = get();
    if (!job || !job.text) return null;
    stopSpeaking();
    btn.dataset.playLabel = btn.innerHTML;
    btn.dataset.stopLabel = '1';
    btn.classList.add('speaking');
    btn.innerHTML = '⏹ ' + stopLabel + (btn.querySelector('.bars') ? '<span class="bars"><i></i><i></i><i></i></span>' : '');
    const res = await speak(job.text, job.lang, Object.assign({ useServer: job.useServer }, extra || {}));
    resetSpeakBtn(btn);
    return res;
  }

  window.BoloVoice = { Listener, speak, stopSpeaking, hasVoice, toggleSpeak };
})();
