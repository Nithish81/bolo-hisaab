'use strict';
/*
 * Optional permanent storage in Neon Postgres, with no libraries:
 * Neon accepts SQL over HTTPS (POST https://<host>/sql), the same way its own
 * serverless driver talks to it. Each ledger is one row: id + the whole JSON document.
 *
 * Set DATABASE_URL (Neon connection string) to turn it on. Without it, or if Neon is
 * unreachable, the app keeps working from its JSON file exactly as before.
 */

const DATABASE_URL = process.env.DATABASE_URL || '';

function endpoints(url) {
  const host = new URL(url).hostname;
  const list = ['https://' + host + '/sql'];
  if (host.includes('-pooler')) list.push('https://' + host.replace('-pooler', '') + '/sql');
  return list;
}

async function query(sql, params) {
  if (!DATABASE_URL) throw new Error('DATABASE_URL not set');
  let lastErr = null;
  for (const ep of endpoints(DATABASE_URL)) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 10000);
      const res = await fetch(ep, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'Neon-Connection-String': DATABASE_URL,
          'Neon-Raw-Text-Output': 'true',
          'Neon-Array-Mode': 'true',
        },
        body: JSON.stringify({ query: sql, params: params || [] }),
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      const text = await res.text();
      if (!res.ok) throw new Error('Neon ' + res.status + ': ' + text.slice(0, 200));
      return JSON.parse(text).rows || [];
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

let ready = null;
function init() {
  if (!DATABASE_URL) return Promise.resolve(false);
  ready = ready || query('CREATE TABLE IF NOT EXISTS ledgers (id text PRIMARY KEY, doc text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())')
    .then(() => true);
  return ready;
}

async function loadLedger(id) {
  const rows = await query('SELECT doc FROM ledgers WHERE id = $1', [id]);
  return rows.length ? rows[0][0] : null;
}

async function saveLedger(id, doc) {
  await query('INSERT INTO ledgers (id, doc, updated_at) VALUES ($1, $2, now()) ON CONFLICT (id) DO UPDATE SET doc = EXCLUDED.doc, updated_at = now()', [id, doc]);
}

module.exports = { enabled: () => !!DATABASE_URL, init, loadLedger, saveLedger, query };
