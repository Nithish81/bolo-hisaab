/*
 * Voice in and voice out, using only what the browser already has.
 *  - Listening: Web Speech API (Chrome / Edge / Android Chrome). No key.
 *  - Speaking:  speechSynthesis with an Indian-language voice if the device
 *               has one; or Sarvam voice through the server when a key is set.
 */
(function () {
  'use strict';
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const IS_MOBILE = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  // ---------- short vibration (can be switched off in Settings) ----------
  function vib(p) {
    try { if (localStorage.getItem('bh_vibrate') === 'off') return; if (navigator.vibrate) navigator.vibrate(p || 15); } catch (e) { /* ignore */ }
  }

  /*
   * Live mic level → CSS variable --lvl (0..1) on <html>, plus class "mic-live" while listening.
   * Laptop: a real loudness meter. Phone (Android cannot share the mic between the speech engine
   * and a meter): the level jumps each time words arrive and slowly settles, so it still "moves with you".
   */
  const Level = {
    v: 0, raf: 0, stream: null, ctx: null, an: null, buf: null,
    set(v) { this.v = v; document.documentElement.style.setProperty('--lvl', v.toFixed(3)); },
    bump() { this.set(Math.min(1, 0.55 + Math.random() * 0.45)); },
    async start() {
      const el = document.documentElement;
      el.classList.add('mic-live');
      this.set(0.15);
      cancelAnimationFrame(this.raf);
      const tick = () => {
        if (this.an) {
          this.an.getByteTimeDomainData(this.buf);
          let sum = 0;
          for (let i = 0; i < this.buf.length; i++) { const x = (this.buf[i] - 128) / 128; sum += x * x; }
          const rms = Math.sqrt(sum / this.buf.length);
          this.set(Math.max(this.v * 0.8, Math.min(1, rms * 4.5)));
        } else this.set(Math.max(0.12, this.v * 0.94));
        this.raf = requestAnimationFrame(tick);
      };
      this.raf = requestAnimationFrame(tick);
      if (IS_MOBILE || !(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) return;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!el.classList.contains('mic-live')) { stream.getTracks().forEach((t) => t.stop()); return; }
        this.stream = stream;
        this.ctx = this.ctx || new (window.AudioContext || window.webkitAudioContext)();
        const src = this.ctx.createMediaStreamSource(stream);
        this.an = this.ctx.createAnalyser(); this.an.fftSize = 512;
        this.buf = new Uint8Array(this.an.fftSize);
        src.connect(this.an);
      } catch (e) { /* no meter: the word-driven level still works */ }
    },
    stop() {
      cancelAnimationFrame(this.raf);
      if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null; this.an = null;
      document.documentElement.classList.remove('mic-live');
      this.set(0);
    },
  };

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
        let interim = '', gotFinal = false;
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const r = ev.results[i];
          if (r.isFinal) {
            const alts = [];
            for (let k = 0; k < r.length; k++) if (r[k] && r[k].transcript && r[k].transcript.trim()) alts.push(r[k].transcript.trim());
            let idx = 0;
            if (cb.pick && alts.length > 1) { try { idx = cb.pick(alts, sess.text) || 0; } catch (e) { idx = 0; } }
            this.lastAlternatives = alts;
            sess.text += (alts[idx] || alts[0] || '') + ', ';
            gotFinal = true;
          } else interim += r[0].transcript;
        }
        Level.bump();
        // autoStopMs: stop by itself after a short silence once words have arrived
        // (Android keeps listening until told to stop)
        if (cb.autoStopMs && this.rec === rec) {
          clearTimeout(this.autoT);
          if (gotFinal || interim) this.autoT = setTimeout(() => { if (this.rec === rec) this.stop(); }, gotFinal ? cb.autoStopMs : cb.autoStopMs + 1500);
        }
        if (this.sess === sess) this.finalText = sess.text;
        cb.onText && cb.onText(sess.text.trim(), interim.trim());
      };
      rec.onerror = (ev) => { cb.onError && cb.onError(ev.error || 'error'); };
      rec.onend = () => {
        if (this.rec === rec) { this.active = false; clearTimeout(this.autoT); Level.stop(); vib(10); }
        cb.onEnd && cb.onEnd(sess.text.replace(/,\s*$/, '').trim());
      };
      try { rec.start(); } catch (e) { cb.onError && cb.onError(String(e.message || e)); return false; }
      this.rec = rec;
      this.active = true;
      Level.start(); vib(20);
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
