'use strict';
/*
 * OPTIONAL upgrades. The app never needs these: when a key is not set,
 * the endpoints answer "key not set" and the browser uses the free,
 * built-in path (rule-based parser + browser voice).
 *
 *  LLM_API_KEY     – any OpenAI-compatible chat API (OpenAI, Groq, OpenRouter, Sarvam...)
 *                    used to understand free-form speech the rules miss.
 *  SARVAM_API_KEY  – Sarvam AI Bulbul text-to-speech for natural Indian voices.
 */

const cfg = () => ({
  llmKey: process.env.LLM_API_KEY || '',
  llmBase: (process.env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
  llmModel: process.env.LLM_MODEL || 'gpt-4o-mini',
  sarvamKey: process.env.SARVAM_API_KEY || '',
  sarvamSpeaker: process.env.SARVAM_SPEAKER || 'anushka',
});

function status() {
  const c = cfg();
  return {
    llm: { enabled: !!c.llmKey, model: c.llmKey ? c.llmModel : null, message: c.llmKey ? 'AI parser on' : 'LLM_API_KEY not set — using built-in rule parser' },
    tts: { enabled: !!c.sarvamKey, message: c.sarvamKey ? 'Sarvam voice on' : 'SARVAM_API_KEY not set — using the browser voice' },
  };
}

class KeyNotSet extends Error { constructor(name) { super(name + ' not set'); this.code = 'KEY_NOT_SET'; } }

async function withTimeout(promise, ms) {
  let t;
  const timeout = new Promise((_, rej) => { t = setTimeout(() => rej(new Error('timeout')), ms); });
  try { return await Promise.race([promise, timeout]); } finally { clearTimeout(t); }
}

async function llmParse(transcript, workers) {
  const c = cfg();
  if (!c.llmKey) throw new KeyNotSet('LLM_API_KEY');
  const roster = workers.map((w) => ({ id: w.id, name: w.name, aliases: w.aliases || [] }));
  const system = [
    'You turn what an Indian employer said about daily-wage workers into JSON.',
    'Speech may be in any Indian language, any script, or mixed with English.',
    'Return ONLY JSON: {"items":[{"workerId":string,"work":number|null,"advance":number,"payment":number}],"unmatched":[string]}',
    'work: 1 full day, 0.5 half day, 0 absent, N for N days, null if not mentioned.',
    'advance = money given ahead of wages. payment = wages paid. Use workerId from the roster only.',
    'If "everyone came" is said, give work 1 to every roster worker not otherwise mentioned.',
    'Put phrases about people not in the roster in "unmatched".',
  ].join(' ');
  const res = await withTimeout(fetch(c.llmBase + '/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + c.llmKey },
    body: JSON.stringify({
      model: c.llmModel,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: JSON.stringify({ roster, transcript }) },
      ],
    }),
  }), 20000);
  if (!res.ok) throw new Error('LLM error ' + res.status);
  const body = await res.json();
  const text = body.choices && body.choices[0] && body.choices[0].message && body.choices[0].message.content;
  const out = JSON.parse(text || '{}');
  const valid = new Set(workers.map((w) => w.id));
  const items = (out.items || []).filter((i) => valid.has(i.workerId)).map((i) => ({
    workerId: i.workerId,
    name: (workers.find((w) => w.id === i.workerId) || {}).name,
    work: i.work === null || i.work === undefined ? null : Number(i.work),
    advance: Number(i.advance) || 0,
    payment: Number(i.payment) || 0,
    flags: ['ai'],
  }));
  return { transcript, items, unmatched: out.unmatched || [], source: 'llm' };
}

const SARVAM_LANG = { te: 'te-IN', hi: 'hi-IN', ta: 'ta-IN', kn: 'kn-IN', mr: 'mr-IN', bn: 'bn-IN', en: 'en-IN', gu: 'gu-IN', ml: 'ml-IN', pa: 'pa-IN', or: 'od-IN' };

async function tts(text, lang) {
  const c = cfg();
  if (!c.sarvamKey) throw new KeyNotSet('SARVAM_API_KEY');
  const res = await withTimeout(fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'api-subscription-key': c.sarvamKey },
    body: JSON.stringify({ text: String(text).slice(0, 1500), target_language_code: SARVAM_LANG[lang] || 'en-IN', speaker: c.sarvamSpeaker, model: 'bulbul:v2' }),
  }), 20000);
  if (!res.ok) throw new Error('Sarvam error ' + res.status);
  const body = await res.json();
  const b64 = body.audios && body.audios[0];
  if (!b64) throw new Error('no audio returned');
  return Buffer.from(b64, 'base64');
}

const LANG_NAMES = { te: 'Telugu', hi: 'Hindi', en: 'English', ta: 'Tamil', kn: 'Kannada', mr: 'Marathi', bn: 'Bengali' };

async function translate(text, from, to) {
  const c = cfg();
  if (!c.llmKey) throw new KeyNotSet('LLM_API_KEY');
  const res = await withTimeout(fetch(c.llmBase + '/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + c.llmKey },
    body: JSON.stringify({
      model: c.llmModel, temperature: 0,
      messages: [
        { role: 'system', content: `Translate what an employer or a worker at an Indian building site or farm said from ${LANG_NAMES[from] || from} to ${LANG_NAMES[to] || to}. Use simple, polite, spoken ${LANG_NAMES[to] || to} in its own script. Reply with the translation only.` },
        { role: 'user', content: String(text).slice(0, 500) },
      ],
    }),
  }), 15000);
  if (!res.ok) throw new Error('LLM error ' + res.status);
  const body = await res.json();
  return { text: ((body.choices && body.choices[0] && body.choices[0].message && body.choices[0].message.content) || '').trim(), via: 'ai' };
}

module.exports = { status, llmParse, tts, translate, KeyNotSet };
