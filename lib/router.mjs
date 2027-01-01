// Pure routing helpers for incoming bot messages. No I/O and no globals,
// so both platform adapters (Telegram and MAX) share exactly the same rules.

// Deep links that arrive as "/start <prefix>_<code>".
// n_ customer requests, l_ site login, x_ extension login, m_ MAX notifications.
const START_LINKS = [
  ['lead', /^\/start n_([A-Za-z0-9_-]{16,40})$/],
  ['site_login', /^\/start l_([A-Za-z0-9_-]{16,40})$/],
  ['ext_login', /^\/start x_([A-Za-z0-9_-]{16,40})$/],
  ['max_link', /^\/start m_([A-Za-z0-9_-]{16,40})$/],
];

// Returns { kind, code } for a deep link or null for any other text.
export function parseStartLink(text) {
  const t = String(text || '').trim();
  for (const [kind, re] of START_LINKS) {
    const m = re.exec(t);
    if (m) return { kind, code: m[1] };
  }
  return null;
}

// Slash commands that have a fixed answer. "/start" and "/help" share one answer.
export function commandOf(text) {
  const t = String(text || '').trim();
  if (t.startsWith('/start') || t === '/help') return 'start';
  if (t === '/ext') return 'ext';
  if (t === '/list') return 'list';
  if (t === '/new') return 'new';
  return null;
}

// Kind of a message for the request log: voice | file | command | list | card | ask.
// asList and asNumber are the recognizers of the host bot (they decide what looks like a part list or number).
export function classifyMessage(m, text, { asList, asNumber }) {
  if (m.voice || m.audio) return 'voice';
  if (m.document) return 'file';
  if (/^\//.test(text)) return 'command';
  if (asList(text)) return 'list';
  if (asNumber(text)) return 'card';
  return 'ask';
}
