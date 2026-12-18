import fs from 'fs';
import path from 'path';
const DATA_DIR = path.join(path.dirname(new URL(import.meta.url).pathname), 'data');
// Telegram -> MAX adapter for the ALPARTA bot.
// maxbot.mjs shares all logic with bot.mjs; tg(method, body) calls are routed here and translated to the MAX API.
// Messages to owners/admins (OWNERS = Telegram IDs) still go to Telegram through the bot itself.
const API = 'https://platform-api.max.ru';
let TOKEN = '', TG = '', OWNERS = [], marker = null;
export function initMax(env, owners) { TOKEN = env.MAX_BOT_TOKEN; TG = 'https://api.telegram.org/bot' + env.BOT_TOKEN; OWNERS = owners.map(String); }
const log = (...a) => console.log(new Date().toISOString().slice(5, 19).replace('T', ' '), '[max]', ...a);

async function max(method, path, body, query) {
  const u = new URL(API + path); for (const [k, v] of Object.entries(query || {})) if (v != null) u.searchParams.set(k, v);
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(u, { method, headers: { Authorization: TOKEN, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(path === '/updates' ? 70000 : 30000) });
      if (r.status === 429) { await new Promise(x => setTimeout(x, 2000)); continue; }
      const d = await r.json().catch(() => ({}));
      if (!r.ok) log(method, path, r.status, JSON.stringify(d).slice(0, 200));
      else if (method === "POST" && path === "/messages") log("отправлено chat=" + (query && query.chat_id) + " mid=" + (d.message && d.message.body && d.message.body.mid));
      return { ok: r.ok, ...d };
    } catch (e) { log('ошибка', path, e.message); await new Promise(x => setTimeout(x, 1500)); }
  }
  return { ok: false };
}
// Telegram keyboard -> MAX buttons
function keyboard(rm) {
  if (!rm || !rm.inline_keyboard) return [];
  const buttons = rm.inline_keyboard.map(row => row.map(b => b.url ? { type: 'link', text: b.text, url: b.url } : { type: 'callback', text: b.text, payload: String(b.callback_data || '') }));
  return [{ type: 'inline_keyboard', payload: { buttons } }];
}
// Telegram HTML is almost fully supported by MAX; drop <tg-spoiler> and other rare tags
const html = t => String(t || '').replace(/<\/?(tg-spoiler|span|blockquote)[^>]*>/g, '');
async function uploadFile(blob, name) {
  const up = await max('POST', '/uploads', null, { type: 'file' }); if (!up.url) return null;
  const fd = new FormData(); fd.append('data', blob, name);
  const r = await fetch(up.url, { method: 'POST', body: fd, signal: AbortSignal.timeout(60000) }); const d = await r.json().catch(() => ({}));
  return d.token || up.token || null;
}
async function realTg(method, body, isForm) {
  try { const r = await fetch(TG + '/' + method, isForm ? { method: 'POST', body } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) }); return await r.json(); } catch { return { ok: false }; }
}

export async function tg(method, body, isForm) {
  if (isForm) {   // sendDocument: FormData with chat_id, caption, document
    const chat = body.get('chat_id'); const doc = body.get('document'); const caption = body.get('caption') || '';
    if (OWNERS.includes(String(chat))) return realTg(method, body, true);
    const token = await uploadFile(doc, doc.name || 'file.xlsx');
    if (!token) return max('POST', '/messages', { text: html(caption) + '\n\nНе получилось приложить файл, попробуйте ещё раз.', format: 'html' }, { chat_id: chat });
    // an uploaded file is not ready instantly: retry until MAX accepts the attachment
    for (let i = 0; i < 6; i++) {
      const r = await max('POST', '/messages', { text: html(caption), format: 'html', attachments: [{ type: 'file', payload: { token } }] }, { chat_id: chat });
      if (r.ok) return r; await new Promise(x => setTimeout(x, 1500));
    }
    return { ok: false };
  }
  const chat = body && body.chat_id;
  if (chat != null && OWNERS.includes(String(chat))) return realTg(method, body);
  switch (method) {
    case 'sendMessage': {
      const r = await max('POST', '/messages', { text: html(body.text), format: 'html', attachments: keyboard(body.reply_markup) }, { chat_id: chat, disable_link_preview: body.disable_web_page_preview ? true : undefined });
      return { ok: r.ok, result: { message_id: r.message && r.message.body && r.message.body.mid } };
    }
    case 'sendPhoto': {
      const r = await max('POST', '/messages', { text: html(body.caption || ''), format: 'html', attachments: [{ type: 'image', payload: { url: body.photo } }] }, { chat_id: chat });
      return { ok: r.ok };
    }
    case 'sendChatAction': return max('POST', `/chats/${chat}/actions`, { action: 'typing_on' });
    case 'answerCallbackQuery': return { ok: true };   // MAX does not require answering a button press
    case 'getFile': return { ok: true, result: { file_path: body.file_id } };   // file_id here is a direct MAX file URL
    case 'getUpdates': return getUpdates();
    case 'setMyCommands': case 'setMyDescription': case 'setMyShortDescription': case 'setMyName': return { ok: true };
    default: log('метод не поддержан', method); return { ok: false };
  }
}

// MAX updates -> Telegram shape, so onMessage/onCallback from bot.mjs work unchanged
let seq = 1;
const from = u => ({ id: u.user_id, first_name: u.first_name || u.name || '', last_name: u.last_name || '', username: u.username || '' });
async function getUpdates() {
  const d = await max('GET', '/updates', null, { marker, timeout: 50, types: 'message_created,message_callback,bot_started,bot_added,bot_removed' });
  if (!d.ok) return { ok: false };
  if (d.marker != null) marker = d.marker;
  const result = [];
  for (const u of d.updates || []) {
    const lang = u.user_locale || '';
    if (u.update_type === 'bot_added' || u.update_type === 'bot_removed') {
      // channels and groups the bot was added to: the id is needed for channel posts
      try {
        const f = path.join(DATA_DIR, 'max_chats.json');
        let all = {}; try { all = JSON.parse(fs.readFileSync(f, 'utf8')); } catch {}
        all[u.chat_id] = { added: u.update_type === 'bot_added', is_channel: !!u.is_channel, by: u.user && u.user.user_id, at: new Date().toISOString() };
        fs.writeFileSync(f, JSON.stringify(all, null, 1));
        console.log('[max] ' + u.update_type + ' chat ' + u.chat_id);
      } catch (e) { console.log('[max] max_chats', e.message); }
      continue;
    }
    if (u.update_type === 'bot_started') {
      result.push({ update_id: seq++, message: { chat: { id: u.chat_id, type: 'private' }, from: { ...from(u.user), language_code: lang }, text: '/start' + (/^[A-Za-z0-9_-]{1,64}$/.test(String(u.payload || '')) ? ' ' + u.payload : '') } });   // deep link ?start=<payload>
    } else if (u.update_type === 'message_created' && u.message && u.message.sender && !u.message.sender.is_bot) {
      const m = u.message, b = m.body || {}, att = b.attachments || [];
      if (m.recipient && m.recipient.chat_type && m.recipient.chat_type !== 'dialog') continue;   // the bot stays silent in groups
      const msg = { chat: { id: m.recipient.chat_id, type: 'private' }, from: { ...from(m.sender), language_code: lang }, text: b.text || '' };
      // attachment shape for debugging (types and fields only, no links or tokens)
      if (att.length) try { fs.appendFileSync(path.join(DATA_DIR, 'max_att.jsonl'), JSON.stringify({ at: new Date().toISOString(), uid: m.sender.user_id, text: !!b.text, att: att.map(a => ({ type: a.type, keys: Object.keys(a).filter(k => k !== 'payload'), payload: Object.keys(a.payload || {}) })) }) + '\n'); } catch {}
      const urlOf = a => { const pl = a && a.payload || {}; return pl.url || pl.download_url || pl.src || (pl.urls && Object.values(pl.urls)[0]) || null; };
      const au = att.find(a => /^(audio|voice|voice_message)$/.test(a.type)), fi = att.find(a => a.type === 'file'), vi = att.find(a => a.type === 'video');
      if (au && urlOf(au)) msg.voice = { file_id: urlOf(au) };
      else if (au && au.payload && au.payload.token) {
        const d = await max('GET', '/audios/' + au.payload.token).catch(() => ({}));
        if (urlOf({ payload: d })) msg.voice = { file_id: urlOf({ payload: d }) };
      }
      if (!msg.voice && vi && !b.text) {   // video message: take the audio from the video
        let u = urlOf(vi);
        if (!u && vi.payload && vi.payload.token) { const d = await max('GET', '/videos/' + vi.payload.token).catch(() => ({})); u = d && d.urls ? Object.values(d.urls)[0] : null; }
        if (u) msg.voice = { file_id: u };
      }
      if (!msg.voice && au) console.log('[max] голосовое без ссылки:', JSON.stringify(Object.keys(au.payload || {})));
      if (!b.text && att.length && !msg.voice && !(fi && urlOf(fi))) {
        max('POST', '/messages', { text: 'Такое вложение я пока не понимаю. Пришлите номер детали или вопрос текстом, голосовым сообщением или файлом Excel со списком.' }, { chat_id: m.recipient.chat_id }).catch(() => {});
        continue;
      }
      if (fi && fi.payload && fi.payload.url) { msg.document = { file_id: fi.payload.url, file_name: fi.filename || '' }; }
      result.push({ update_id: seq++, message: msg });
    } else if (u.update_type === 'message_callback' && u.callback) {
      const chatId = u.message && u.message.recipient ? u.message.recipient.chat_id : null;
      max('POST', '/answers', { notification: '…' }, { callback_id: u.callback.callback_id }).catch(() => {});
      result.push({ update_id: seq++, callback_query: { id: u.callback.callback_id, from: from(u.callback.user), data: u.callback.payload || '', message: chatId ? { chat: { id: chatId } } : null } });
    }
  }
  return { ok: true, result };
}
