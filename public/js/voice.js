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
     * start(lang, {onText(full, interim), onEnd(full), onError(msg)})
     */
    start(lang, cb) {
      if (!SR) { cb.onError && cb.onError('not-supported'); return false; }
      if (this.active) this.stop();
      const rec = new SR();
      rec.lang = lang;
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      this.finalText = cb.initial ? cb.initial.trim() + ' ' : '';
      rec.onresult = (ev) => {
        let interim = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const r = ev.results[i];
          if (r.isFinal) this.finalText += r[0].transcript.trim() + ', ';
          else interim += r[0].transcript;
        }
        cb.onText && cb.onText(this.finalText.trim(), interim.trim());
      };
      rec.onerror = (ev) => { cb.onError && cb.onError(ev.error || 'error'); };
      rec.onend = () => {
        this.active = false;
        cb.onEnd && cb.onEnd(this.finalText.replace(/,\s*$/, '').trim());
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
    stopSpeaking();
    const bcp = (window.BoloI18n.LANGS[lang2] || { speech: 'en-IN' }).speech;
    if (opts && opts.useServer) {
      try {
        const res = await fetch('/api/ai/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, lang: lang2 }) });
        if (res.ok) {
          const blob = await res.blob();
          currentAudio = new Audio(URL.createObjectURL(blob));
          await currentAudio.play();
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
      u.onend = () => resolve({ ok: true, via: 'browser' });
      u.onerror = (e) => resolve({ ok: false, reason: 'Voice error: ' + (e.error || 'unknown') });
      window.speechSynthesis.speak(u);
    });
  }

  function stopSpeaking() {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    if (currentAudio) { currentAudio.pause(); currentAudio = null; }
  }

  function hasVoice(lang2) {
    const bcp = (window.BoloI18n.LANGS[lang2] || { speech: 'en-IN' }).speech;
    return !!findVoice(bcp);
  }

  window.BoloVoice = { Listener, speak, stopSpeaking, hasVoice };
})();
