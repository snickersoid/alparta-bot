// Platform adapters. The bot core talks to the messenger only through the object returned here.
// Telegram is the reference implementation; MAX reuses the Telegram-shaped calls through max_shim.mjs.
// Pick one with BOT_PLATFORM=telegram|max (default telegram).

const RU_VOICE_FREE = [
  ['Пришлите номер детали, вопрос словами или голосовое сообщение.', 'Пришлите номер детали или вопрос словами.'],
  ['<b>Спросите словами</b> или голосом:', '<b>Спросите словами</b>:'],
  ['💬 Спросите словами или голосом, пришлите VIN', '💬 Спросите словами, пришлите VIN'],
  ['<b>Ask in your own words</b> or by voice:', '<b>Ask in your own words</b>:'],
  ['💬 Ask in your own words or by voice, send a VIN', '💬 Ask in your own words, send a VIN'],
  ['Send a part number, a question in your own words or a voice message.', 'Send a part number or a question in your own words.'],
];

// MAX does not deliver voice messages to bots, so the voice hints are removed from outgoing texts.
export const stripVoiceHints = text => RU_VOICE_FREE.reduce((t, [from, to]) => t.split(from).join(to), String(text));

function telegramApi(env, log) {
  const API = 'https://api.telegram.org/bot' + env.BOT_TOKEN;
  return async function tg(method, body, isForm) {
    for (let i = 0; i < 3; i++) {
      try {
        const r = await fetch(API + '/' + method, isForm ? { method: 'POST', body } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) });
        const d = await r.json();
        if (!d.ok && d.error_code === 429) { await new Promise(x => setTimeout(x, ((d.parameters && d.parameters.retry_after) || 2) * 1000)); continue; }
        if (!d.ok) log('tg', method, d.description);
        return d;
      } catch (e) { log('tg ошибка', method, e.message); await new Promise(x => setTimeout(x, 1500)); }
    }
    return { ok: false };
  };
}

export const TELEGRAM = {
  id: 'telegram', visitor: 'tg', channel: 'tg', suffix: '', label: '@NewALPARTABot',
  features: { botmaster: true, dailySummary: true },
  fileUrl: (env, path) => 'https://api.telegram.org/file/bot' + env.BOT_TOKEN + '/' + path,
  adaptText: text => text,
};

export const MAX = {
  id: 'max', visitor: 'max', channel: 'max', suffix: '_max', label: 'бота ALPARTA в MAX',
  features: { botmaster: false, dailySummary: false },
  fileUrl: (env, path) => path,
  adaptText: stripVoiceHints,
};

// Returns the adapter extended with the live API function and init(owners) for the given environment.
export async function createPlatform(name, env, log) {
  if (name === 'max') {
    const shim = await import('../max_shim.mjs');
    return { ...MAX, tg: shim.tg, init: owners => shim.initMax(env, owners), fileUrl: p => MAX.fileUrl(env, p) };
  }
  return { ...TELEGRAM, tg: telegramApi(env, log), init: () => {}, fileUrl: p => TELEGRAM.fileUrl(env, p) };
}
