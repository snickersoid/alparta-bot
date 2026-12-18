// ALPARTA bot for the MAX messenger. Same logic as bot.mjs, API calls go through max_shim.mjs.
// Part number -> card (cross-references by brand, OEM numbers, fitting vehicles) from the extension API (bot access by shared secret,
// per-user limit). Free-text question, VIN or voice -> the same AI consultant as on the sites (CHAT_URL).
// A list of numbers or an Excel/CSV file -> price lookup (/parts/bulk) and an Excel table.
import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import ExcelJS from 'exceljs';

const DIR = path.dirname(new URL(import.meta.url).pathname);
const env = Object.fromEntries(fs.readFileSync(path.join(DIR, '.env'), 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const TG = 'https://api.telegram.org/bot' + env.BOT_TOKEN;
const FILE = 'https://api.telegram.org/file/bot' + env.BOT_TOKEN;
const OWNERS = String(env.OWNER_TG_ID || '0').split(',').map(x => x.trim()).filter(Boolean);
initMax(env, OWNERS);   // owner and admins: all service messages
const LIST_MAX = 200, LIST_DAY = 500;          // items per list and per day per user
fs.mkdirSync(path.join(DIR, 'data'), { recursive: true });
const USERS_F = path.join(DIR, 'data', 'users_max.json');
let users = {}; try { users = JSON.parse(fs.readFileSync(USERS_F, 'utf8')); } catch {}
let saveT = null; const saveUsers = () => { clearTimeout(saveT); saveT = setTimeout(() => fs.writeFileSync(USERS_F, JSON.stringify(users)), 2000); };
const log = (...a) => console.log(new Date().toISOString().slice(5, 19).replace('T', ' '), ...a);
const esc = s => String(s == null ? '' : s).replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
const day = () => new Date().toISOString().slice(0, 10);
// Telegram button callback data is limited to 64 bytes
const cb = s => { let t = String(s); while (Buffer.byteLength(t) > 64) t = t.slice(0, -1); return t; };
// "My consultant" section: handled by an external master-bot service (MASTER_ROUTE_URL), which takes its updates
// (/bots, mb: buttons, setup steps, follow-up answers) and replies with this bot's token without polling.
// Everything else goes through the regular ALPARTA logic. Disabled in maxbot.mjs (MB_ON = false).
const MB_ON = false;
const MB_SECRET = crypto.createHash('sha256').update('mb-route:' + String(env.BOT_TOKEN || '').trim()).digest('hex');
async function mbRoute(upd) {
  try {
    const r = await fetch(env.MASTER_ROUTE_URL, { method: 'POST', headers: { 'content-type': 'application/json', 'x-mb-secret': MB_SECRET }, body: JSON.stringify(upd), signal: AbortSignal.timeout(4000) });
    return !!(await r.json()).handled;
  } catch { return false; }
}

import { tg, initMax } from './max_shim.mjs';
// ---------- language: Russian for ru/uk/be/kk and neighbours, otherwise English ----------
const RU_LANGS = /^(ru|uk|be|kk|uz|ky|hy|az|tg|tk|ro|mo)/i;
const isEn = chat => { const u = users[String(chat)]; return !!(u && u.lang && !RU_LANGS.test(u.lang)); };
const EN = [
  ['<b>Привет! Я ALPARTA</b>', '<b>Hi! I am ALPARTA</b>'],
  ['🧩 Расширение для браузера', '🧩 Browser extension'], ['🗄 ALPARTA Data', '🗄 ALPARTA Data'],
  ['💬 Спросить консультанта', '💬 Ask the assistant'], ['📋 Показать больше', '📋 Show more'], ['🧩 Искать на любом сайте — расширение', '🧩 Search on any site — extension'],
  ['🔄 Начать новый разговор', '🔄 New conversation'], ['🧩 Установить бесплатно', '🧩 Install for free'],
  ['Аналоги других брендов', 'Cross-references (other brands)'], ['Оригинальные номера', 'OEM numbers'], ['Замены номера:', 'Superseded numbers:'],
  ['Ставится на', 'Fits'], ['модификаций', 'vehicle variants'], ['Аналогов в базе не нашлось.', 'No cross-references found.'],
  ['Данные ALPARTA Data · alparta.ru. Перед покупкой сверьте деталь по VIN.', 'Data: ALPARTA Data · alparta.ru. Check the part by VIN before buying.'],
  ['На сегодня лимит карточек исчерпан (150 в день). Завтра лимит обновится. Можно спросить консультанта словами.', 'Today\'s limit of part cards is used up (150 per day). It resets tomorrow. You can still ask the assistant.'],
  ['На сегодня лимит карточек исчерпан. Завтра лимит обновится.', 'Today\'s limit of part cards is used up. It resets tomorrow.'],
  ['База не успела ответить. Попробуйте ещё раз через минуту или пришлите список покороче.', 'The database did not respond in time. Try again in a minute or send a shorter list.'],
  ['База не успела ответить. Попробуйте ещё раз через минуту.', 'The database did not respond in time. Please try again in a minute.'],
  ['Это не похоже на номер детали. Пришлите артикул целиком, например <code>OC90</code>, или задайте вопрос словами.', 'This does not look like a part number. Send the full number, e.g. <code>OC90</code>, or ask in your own words.'],
  ['в базе не найден. Проверьте номер или спросите консультанта словами — он поищет по машине.', 'was not found. Check the number or ask the assistant — it can search by vehicle.'],
  ['Номер <code>', 'Number <code>'],
  ['Подбор справочный. Работает на технологии ALPARTA.', 'For reference only. Powered by ALPARTA.'],
  ['Консультант сейчас не ответил. Попробуйте ещё раз через минуту.', 'The assistant did not respond. Please try again in a minute.'],
  ['На сегодня лимит проверки списков', 'Today\'s list checking limit'], ['позиций в день) исчерпан. Для больших объёмов есть кабинет', 'items per day) is used up. For larger volumes use the account at'],
  ['Проверяю', 'Checking'], ['поз. по базе…', 'items…'], ['<b>Готово:</b> найдено', '<b>Done:</b> found'], [' из ', ' of '],[', с ценой рынка', ', with market price'], ['…полностью в таблице', '…full list in the spreadsheet'],
  ['Не получилось получить запись.', 'Could not get the recording.'],
  ['Не разобрал запись, попробуйте ещё раз или напишите текстом.', 'Could not recognise the recording, please try again or type your question.'],
  ['✅ <b>Вход на alparta.ru подтверждён.</b>\nВернитесь в браузер — кабинет уже открывается.', '✅ <b>Sign-in to alparta.ru confirmed.</b>\nGo back to your browser — your account is opening.'],
  ['Ссылка для входа устарела. Нажмите «Войти через Telegram» на сайте ещё раз.', 'The sign-in link has expired. Press «Sign in with Telegram» on the site again.'],
  ['Не получилось подтвердить вход, сервис не ответил. Попробуйте через минуту.', 'Could not confirm the sign-in, the service did not respond. Try again in a minute.'],
  ['✅ <b>Расширение ALPARTA подключено к вашему аккаунту.</b>\nВернитесь в браузер — всё уже работает: 600 карточек в день вместо 150.\n\nА здесь, в боте, тоже можно искать детали по номеру и спрашивать консультанта.', '✅ <b>The ALPARTA extension is now linked to your account.</b>\nGo back to your browser — it already works: 600 part cards per day instead of 150.\n\nYou can also search parts and ask the assistant right here in the bot.'],
  ['Ссылка для входа устарела. Нажмите «Войти» в расширении ещё раз.', 'The sign-in link has expired. Press «Sign in» in the extension again.'],
  ['Не получилось подключить расширение. Попробуйте ещё раз.', 'Could not link the extension. Please try again.'],
  ['Не получилось подключить расширение, сервис не ответил. Попробуйте через минуту.', 'Could not link the extension, the service did not respond. Try again in a minute.'],
  ['<b>Расширение ALPARTA для браузера</b>\nВыделите номер детали на любом сайте — и увидите аналоги, оригинальные номера и машины. Внутри тот же ИИ-консультант.', '<b>ALPARTA browser extension</b>\nSelect a part number on any website to see cross-references, OEM numbers and fitting vehicles. The same AI assistant is built in.'],
  ['Пришлите номера деталей, по одному в строке (можно с брендом и вашей ценой: <code>BOSCH 0451103316 520</code>), или файл Excel/CSV. До', 'Send part numbers, one per line (optionally with brand and your price: <code>BOSCH 0451103316 520</code>), or an Excel/CSV file. Up to'],
  ['позиций за раз. В ответ — таблица с ценой рынка, аналогами и сравнением с вашей ценой.', 'items at a time. You will get a spreadsheet with market price, cross-references and comparison with your price.'],
  ['Начали новый разговор. Спрашивайте.', 'New conversation started. Ask away.'],
  ['В файле не нашёл номеров деталей. Нужна колонка с артикулами, можно с брендом и ценой.', 'No part numbers found in the file. It needs a column with part numbers, optionally with brand and price.'],
  ['Не получилось прочитать файл. Пришлите .xlsx или .csv.', 'Could not read the file. Please send .xlsx or .csv.'],
  ['Пришлите номер детали или вопрос словами.', 'Send a part number, a question in your own words or a voice message.'],
];
const toEn = t => EN.reduce((a, [ru, en]) => a.split(ru).join(en), String(t));
const kbEn = rm => rm && rm.inline_keyboard ? { inline_keyboard: rm.inline_keyboard.map(r => r.map(b => ({ ...b, text: toEn(b.text) }))) } : rm;
const say = (chat, text, extra = {}) => {
  const raw = extra.raw; if (raw) { extra = { ...extra }; delete extra.raw; }
  if (isEn(chat)) { text = text === HELLO ? HELLO_EN : raw ? text : toEn(text); if (extra.reply_markup) extra = { ...extra, reply_markup: kbEn(extra.reply_markup) }; }
  return tg('sendMessage', { chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true, ...extra });
};
const typing = (chat, action = 'typing') => tg('sendChatAction', { chat_id: chat, action });

const SITE = 'https://alparta.ru/?utm_source=tgbot', EXT = 'https://alparta.ru/extension/?utm_source=tgbot', KD = 'https://alparta.ru/?utm_source=alparta-tgbot';
const NEWS = 'https://t.me/alpartanews';
const MENU = { inline_keyboard: [[{ text: '🧩 Расширение для браузера', url: EXT }], [{ text: '🌐 alparta.ru', url: SITE }, { text: '🗄 ALPARTA Data', url: KD }], [{ text: '📰 Новости ALPARTA', url: NEWS }]] };
const HELLO = `<b>Привет! Я ALPARTA</b> — помощник по автозапчастям.

<b>Пришлите номер детали</b>, например <code>OC90</code> или <code>MANN W712/75</code>: покажу аналоги других брендов, оригинальные номера и машины, на которые она ставится.

<b>Спросите словами</b>: «колодки на Солярис 2017», VIN машины — ответит ИИ-консультант, подберёт детали с ценами.

<b>Пришлите список номеров</b> (по одному в строке) или файл Excel/CSV — проверю все сразу и пришлю таблицу с ценами рынка.

Бесплатно. Данные — база ALPARTA Data, сервис <a href="${SITE}">alparta.ru</a>. Есть и расширение для браузера: ищите аналоги прямо на сайтах магазинов.

${MB_ON ? '🤖 <b>Свой ИИ-консультант для бизнеса</b> в вашем боте Telegram, в MAX и на сайте: /bots\n\n' : ''}📰 Новости и новые функции: <a href="${NEWS}">@alpartanews</a>
💬 Бот ALPARTA есть в Telegram и в MAX: <a href="https://t.me/NewALPARTABot">@NewALPARTABot</a> · MAX`;
const HELLO_EN = `<b>Hi! I am ALPARTA</b> — your auto parts assistant.

<b>Send a part number</b>, e.g. <code>OC90</code> or <code>MANN W712/75</code>: I will show cross-references from other brands, OEM numbers and the vehicles it fits.

<b>Ask in your own words</b>: «front brake pads for Hyundai Solaris 2017» or a VIN — the AI assistant will pick parts with prices.

<b>Send a list of part numbers</b> (one per line) or an Excel/CSV file — I will check them all and send a spreadsheet with market prices.

Free. Data: ALPARTA Data database, service <a href="${SITE}">alparta.ru</a>. There is also a browser extension to look up cross-references right on shop websites.

${MB_ON ? '🤖 <b>Your own AI consultant for business</b> in your Telegram bot, in MAX and on your website (in Russian): /bots\n\n' : ''}📰 News and updates: <a href="${NEWS}">@alpartanews</a>
💬 ALPARTA bot is in Telegram and MAX: <a href="https://t.me/NewALPARTABot">@NewALPARTABot</a> · MAX`;

// ---------- users and limits ----------
function user(from) {
  const id = String(from.id); const isNew = !users[id];
  if (isNew) users[id] = { id, first: new Date().toISOString(), cards: 0, asks: 0, lists: 0 };
  Object.assign(users[id], { name: [from.first_name, from.last_name].filter(Boolean).join(' '), username: from.username || '', last: new Date().toISOString(), lang: from.language_code || users[id].lang || '' });
  saveUsers();
  if (isNew) for (const OWNER of OWNERS) tg('sendMessage', { chat_id: OWNER, text: `🆕 Новый пользователь бота ALPARTA в MAX: ${users[id].name}${users[id].username ? ' (@' + users[id].username + ')' : ''}\nВсего: ${Object.keys(users).length}` });
  return users[id];
}
// ---------- ads: first-touch source and its events ----------
// /start ad_<campaign>[__<group>] or src_<name>. src = first touch (never overwritten), src_last = latest. Events go to data/ad_events.jsonl.
const AD_F = path.join(DIR, 'data', 'ad_events.jsonl');
const AD_RE = /^\/start (ad|src)_([A-Za-z0-9_-]{1,56})$/;
function adLog(u, ev, key, extra) { try { fs.appendFileSync(AD_F, JSON.stringify({ at: new Date().toISOString(), uid: u.id, ev, key, ...extra }) + '\n'); } catch {} }
function adStart(u, key, wasNew) {
  const now = new Date().toISOString(), first = !u.src;
  if (first) { u.src = key; u.src_at = now; if (!wasNew) u.adev = { ask1: u.asks >= 1 ? 1 : 0, ask5: u.asks >= 5 ? 1 : 0, card: u.cards >= 1 ? 1 : 0, list: u.lists >= 1 ? 1 : 0 }; }
  u.src_last = key; u.src_last_at = now; saveUsers();
  adLog(u, 'start', first ? key : u.src, { first, last: key, isNew: !!wasNew });
}
// one event per first-touch source, once per person
function adFlag(u, ev) { if (!u || !u.src) return; u.adev = u.adev || {}; if (u.adev[ev]) return; u.adev[ev] = 1; saveUsers(); adLog(u, ev, u.src); }
function adSummaryLines() {
  let rows = []; try { rows = fs.readFileSync(AD_F, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)); } catch { return []; }
  const since = Date.now() - 864e5, by = {};
  for (const e of rows) { if (new Date(e.at).getTime() < since) continue; const k = e.key; const o = by[k] || (by[k] = {}); (o[e.ev] || (o[e.ev] = new Set())).add(e.uid); }
  const c = (o, k) => (o[k] ? o[k].size : 0);
  return Object.entries(by).sort((a, b) => c(b[1], 'start') - c(a[1], 'start')).map(([k, o]) => `<b>${esc(k)}</b> — стартов ${c(o, 'start')}, задали вопрос ${c(o, 'ask1')}, 5+ вопросов ${c(o, 'ask5')}, карточек ${c(o, 'card')}, расширение ${c(o, 'ext')}, вход на сайт ${c(o, 'site')}`);
}
function spend(u, what, n, max) { const k = what + ':' + day(); u[k] = (u[k] || 0) + n; if (u[k] > max) { u[k] -= n; return false; } saveUsers(); return true; }

// ---------- recognition ----------
const isVin = s => /^[A-HJ-NPR-Z0-9]{17}$/i.test(s) && /\d/.test(s) && /[A-Z]/i.test(s);
function asNumber(text) {
  const t = text.trim(); if (t.length > 50 || /\n/.test(t)) return null;
  const toks = t.split(/\s+/).filter(Boolean); if (!toks.length || toks.length > 4) return null;
  if (toks.length === 1 && isVin(toks[0])) return null;
  const digits = x => (x.match(/\d/g) || []).length;
  // Russian words (except a short brand) mean a question, not a part number
  if (toks.filter(x => /[а-яё]{3,}/i.test(x) && !digits(x)).length) return null;
  const nums = toks.filter(x => digits(x) >= 2 && x.replace(/[^0-9a-zа-я]/gi, '').length >= 4);
  if (!nums.length) return null;
  let n = nums.sort((a, b) => digits(b) / b.length - digits(a) / a.length)[0], b = toks.filter(x => x !== n).join(' ');
  if (toks.length > 2 && toks.filter(x => /^\d+$/.test(x)).length >= 2) { n = toks.filter(x => /^\d+$/.test(x)).join(''); b = toks.filter(x => !/^\d+$/.test(x)).join(' '); }
  return { n, b };
}
function parseLine(s) {
  const toks = String(s).split(/[\t;]+|\s{2,}|\s+/).map(x => x.trim()).filter(Boolean); if (!toks.length) return null;
  let price = null; if (toks.length >= 2) { const l = toks[toks.length - 1].replace(/\s/g, ''); if (/^\d+([.,]\d{1,2})?$/.test(l) && !/^\d{6,}$/.test(l)) { price = Number(l.replace(',', '.')); toks.pop(); } }
  if (toks.length === 1) return { brand: '', number: toks[0], price };
  const dg = t => (t.match(/\d/g) || []).length / Math.max(1, t.length);
  let bi = -1, bs = -1; toks.forEach((t, i) => { const d = dg(t); if (d >= bs && d > 0) { bs = d; bi = i; } }); if (bi < 0) bi = toks.length - 1;
  return { brand: toks.filter((_, i) => i !== bi).join(' ').slice(0, 40), number: toks[bi].slice(0, 40), price };
}
function asList(text) {
  const lines = text.split(/\r?\n/).map(x => x.trim()).filter(Boolean); if (lines.length < 2) return null;
  const items = lines.map(parseLine).filter(x => x && /\d/.test(x.number) && x.number.replace(/[^0-9a-z]/gi, '').length >= 3);
  return items.length >= Math.max(2, lines.length * 0.6) ? items : null;
}

// ---------- part card ----------
async function extCard(uid, n, b) {
  const r = await fetch(env.EXT_API + '/card?n=' + encodeURIComponent(n) + (b ? '&b=' + encodeURIComponent(b) : ''), { headers: { 'x-alparta-bot': env.EXT_BOT_SECRET, 'x-alparta-user': uid }, signal: AbortSignal.timeout(45000) });
  return r.json();
}
function cardText(d, full) {
  const L = [`<b>${esc(d.brand)} ${esc(d.number)}</b>${d.name ? '\n' + esc(d.name) : ''}`];
  if (d.attrs && d.attrs.length) L.push(d.attrs.slice(0, 4).map(([k, v]) => `${esc(k)}: ${esc(v)}`).join(' · '));
  if (d.analogs && d.analogs.length) {
    L.push(`\n<b>🔁 Аналоги других брендов</b> (${d.analogsTotal || d.analogs.length}):`);
    for (const g of d.analogs.slice(0, full ? 30 : 8)) L.push(`<b>${esc(g.brand)}</b>: ${g.items.slice(0, full ? 6 : 3).map(x => '<code>' + esc(x.number) + '</code>' + (x.sure ? '✓' : '')).join(', ')}`);
  } else L.push('\nАналогов в базе не нашлось.');
  if (d.oem && d.oem.length) {
    const by = {}; for (const o of d.oem) (by[o.brand] = by[o.brand] || []).push(o.number);
    L.push(`\n<b>🏷 Оригинальные номера</b> (${d.oemTotal || d.oem.length}):`);
    for (const [br, nums] of Object.entries(by).slice(0, full ? 12 : 4)) L.push(`<b>${esc(br)}</b>: ${nums.slice(0, full ? 8 : 4).map(x => '<code>' + esc(x) + '</code>').join(', ')}`);
  }
  if (d.replacements && d.replacements.length) L.push(`\n<b>🔄 Замены номера:</b> ${d.replacements.slice(0, 6).map(x => '<code>' + esc(x.number || x) + '</code>').join(', ')}`);
  if (d.applic && d.applic.length) {
    L.push(`\n<b>🚗 Ставится на</b> (${d.applicTotal || ''} модификаций):`);
    L.push(d.applic.slice(0, full ? 12 : 6).map(m => `${esc(m.make)} ${esc((m.models || []).slice(0, full ? 4 : 2).map(x => String(x.model).replace(/\s*\(.*?\)/g, '')).join(', '))}`).join('\n'));
  }
  L.push('\n<i>Данные ALPARTA Data · alparta.ru. Перед покупкой сверьте деталь по VIN.</i>');
  let t = L.join('\n'); if (t.length > 4000) t = t.slice(0, 3990) + '…';
  return t;
}
const cardKb = (d) => ({ inline_keyboard: [
  [{ text: '💬 Спросить консультанта', callback_data: cb('ask|' + d.brand + ' ' + d.number) }],
  ...((d.analogsTotal || 0) > 8 || (d.oemTotal || 0) > 4 ? [[{ text: '📋 Показать больше', callback_data: cb('more|' + d.number.slice(0, 25) + '|' + d.brand.slice(0, 25)) }]] : []),
  [{ text: '🧩 Искать на любом сайте — расширение', url: EXT }],
] });
async function showCard(chat, u, n, b, full) {
  if (!spend(u, 'cards', 1, 150)) return say(chat, 'На сегодня лимит карточек исчерпан (150 в день). Завтра лимит обновится. Можно спросить консультанта словами.');
  typing(chat); const t0 = Date.now();
  let d; try { d = await extCard(u.id, n, b); } catch (e) { return say(chat, 'База не успела ответить. Попробуйте ещё раз через минуту.'); }
  if (!d || d.error === 'limit') return say(chat, 'На сегодня лимит карточек исчерпан. Завтра лимит обновится.');
  if (d.error === 'bad_number') return say(chat, 'Это не похоже на номер детали. Пришлите артикул целиком, например <code>OC90</code>, или задайте вопрос словами.');
  if (!d.ok) return say(chat, 'База не успела ответить. Попробуйте ещё раз через минуту.');
  if (!d.found) return say(chat, `Номер <code>${esc(n)}</code> в базе не найден. Проверьте номер или спросите консультанта словами — он поищет по машине.`, { reply_markup: { inline_keyboard: [[{ text: '💬 Спросить консультанта', callback_data: cb('ask|' + n) }]] } });
  u.cards++; saveUsers(); adFlag(u, 'card'); log('карточка', u.id, d.brand, d.number, Date.now() - t0, 'мс');
  if (!full && d.photos && d.photos[0]) await tg('sendPhoto', { chat_id: chat, photo: env.EXT_API + '/img/' + d.photos[0] + '.jpg', caption: `${d.brand} ${d.number}${d.name ? ' — ' + d.name : ''}`.slice(0, 1000) });
  return say(chat, cardText(d, full), { reply_markup: cardKb(d) });
}

// ---------- AI consultant ----------
const hist = new Map();   // id -> latest messages of the conversation
function toHtml(s) {
  return esc(String(s || '')).replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/^#{1,4}\s*(.+)$/gm, '<b>$1</b>').replace(/^\s*[-*]\s+/gm, '• ');
}
async function ask(chat, u, q) {
  typing(chat); const timer = setInterval(() => typing(chat), 4500);
  try {
    const h = hist.get(u.id) || [];
    const r = await fetch(env.CHAT_URL, { method: 'POST', headers: { 'content-type': 'application/json', 'x-widget-key': env.WIDGET_KEY, 'x-visitor': 'max' + u.id }, body: JSON.stringify({ message: isEn(chat) ? q + '\n\n(Please answer in English.)' : q, history: h.slice(-12) }), signal: AbortSignal.timeout(180000) });
    const d = await r.json();
    const reply = String(d.reply || 'Не получилось ответить, попробуйте переформулировать.');
    hist.set(u.id, [...h, { role: 'user', content: q }, { role: 'assistant', content: reply }].slice(-16));
    u.asks++; saveUsers(); log('вопрос', u.id, q.slice(0, 60)); adFlag(u, 'ask1'); if (u.asks >= 5) adFlag(u, 'ask5');
    let text = toHtml(reply);
    const cards = (d.cards || []).slice(0, 6);
    if (cards.length) text += '\n\n' + cards.map(c => `▫️ <b>${esc(c.brand)} ${esc(c.number)}</b>${c.name ? ' — ' + esc(String(c.name).slice(0, 70)) : ''}\n   ${esc(c.price || '')}${c.term ? ', ' + esc(c.term) : ''}${c.avail ? ', в наличии ' + esc(c.avail) : ''}${c.link ? ` · <a href="${esc(c.link)}">открыть</a>` : ''}`).join('\n');
    text += isEn(chat) ? '\n\n<i>For reference only. Powered by ALPARTA.</i>' : '\n\n<i>Подбор справочный. Работает на технологии ALPARTA.</i>';
    if (text.length > 4000) text = text.slice(0, 3990) + '…';
    await say(chat, text, { raw: true, reply_markup: { inline_keyboard: [[{ text: '🔄 Начать новый разговор', callback_data: 'reset' }]] } });
  } catch (e) { log('консультант', e.message); await say(chat, 'Консультант сейчас не ответил. Попробуйте ещё раз через минуту.'); }
  finally { clearInterval(timer); }
}

// ---------- list check ----------
async function checkList(chat, u, items) {
  items = items.slice(0, LIST_MAX);
  if (!spend(u, 'list', items.length, LIST_DAY)) return say(chat, `На сегодня лимит проверки списков (${LIST_DAY} позиций в день) исчерпан. Для больших объёмов есть кабинет <a href="https://alparta.ru/register?p=procenka&utm_source=tgbot">alparta.ru</a>.`);
  await say(chat, `Проверяю ${items.length} поз. по базе…`); typing(chat, 'upload_document');
  let R;
  try {
    const r = await fetch(env.KB_PARTS_URL + '/parts/bulk?token=' + encodeURIComponent(env.KB_PARTS_TOKEN), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items: items.map(({ brand, number }) => ({ brand, number })) }), signal: AbortSignal.timeout(150000) });
    R = (await r.json()).results || [];
  } catch (e) { return say(chat, 'База не успела ответить. Попробуйте ещё раз через минуту или пришлите список покороче.'); }
  u.lists++; saveUsers(); adFlag(u, 'list'); log('список', u.id, items.length);
  const rows = R.map((x, i) => { const c = (x.cards || [])[0] || {}; const my = items[i].price, mk = c.min_price != null ? Number(c.min_price) : null;
    return [x.input, c.brand || '', c.number || '', c.name || (x.found ? '' : 'не найдено'), c.crosses ?? '', c.appl ?? '', mk, c.offers ?? '', my, my && mk ? Math.round((my - mk) / mk * 1000) / 10 : null, c.price_offers_low ? 'мало предложений' : '']; });
  const found = R.filter(x => x.found).length, priced = rows.filter(r => r[6]).length;
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('Проверка');
  ws.columns = ['Запрос', 'Бренд', 'Артикул', 'Наименование', 'Аналогов', 'Применяемость', 'Мин. цена рынка', 'Предложений', 'Ваша цена', 'Разница, %', 'Примечание'].map((h, i) => ({ header: h, width: [18, 14, 18, 40, 10, 14, 16, 12, 12, 12, 20][i] }));
  ws.getRow(1).font = { bold: true }; rows.forEach(r => ws.addRow(r));
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  const top = rows.slice(0, 10).map(r => `• <code>${esc(r[0])}</code> — ${r[3] ? esc(String(r[3]).slice(0, 40)) : '—'}${r[6] ? ', от ' + Number(r[6]).toLocaleString('ru-RU') + ' ₽' : ''}`).join('\n');
  const fd = new FormData();
  fd.append('chat_id', chat); fd.append('parse_mode', 'HTML');
  fd.append('caption', (isEn(chat) ? toEn : (x => x))(`<b>Готово:</b> найдено ${found} из ${R.length}, с ценой рынка ${priced}.\n\n${top}${rows.length > 10 ? '\n…полностью в таблице' : ''}`).slice(0, 1020));
  fd.append('document', new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'alparta-proverka-' + day() + '.xlsx');
  await tg('sendDocument', fd, true);
}
async function listFromFile(doc) {
  const f = await tg('getFile', { file_id: doc.file_id }); if (!f.ok) throw new Error('файл');
  const buf = Buffer.from(await (await fetch(f.result.file_path)).arrayBuffer());
  const name = (doc.file_name || '').toLowerCase(); let lines = [];
  if (name.endsWith('.xlsx')) { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf); wb.worksheets[0].eachRow(r => lines.push((r.values || []).slice(1).map(v => v && typeof v === 'object' ? (v.text || v.result || '') : (v ?? '')).join('\t'))); }
  else { let t = buf.toString('utf8'); if (t.includes('�')) t = new TextDecoder('windows-1251').decode(buf); lines = t.split(/\r?\n/).map(l => l.replace(/;/g, '\t')); }
  if (lines.length && !/\d{3}/.test(lines[0])) lines.shift();   // header
  return lines.map(parseLine).filter(x => x && /\d/.test(x.number));
}

// ---------- voice ----------
async function voice(chat, u, v) {
  typing(chat);
  const f = await tg('getFile', { file_id: v.file_id }); if (!f.ok) return say(chat, 'Не получилось получить запись.');
  const buf = Buffer.from(await (await fetch(f.result.file_path)).arrayBuffer());
  const r = await fetch(env.CHAT_URL + '/voice', { method: 'POST', headers: { 'content-type': 'audio/ogg' }, body: buf, signal: AbortSignal.timeout(300000) });
  const d = await r.json().catch(() => ({}));
  if (!d.text) return say(chat, esc(d.error || 'Не разобрал запись, попробуйте ещё раз или напишите текстом.'));
  await say(chat, `🎙 <i>${esc(d.text)}</i>`);
  return ask(chat, u, d.text);
}

// ---------- update handling ----------
async function onMessage(m) {
  // handoff: a shop manager replies (Reply) to the bot's message about a customer request from the consultant window -> the reply goes to the customer chat
  if (m.reply_to_message && (m.text || m.caption) && m.from) {
    try {
      const T = String(env.INTERNAL_TOKEN || '');
      const r = await fetch(env.HANDOFF_API + '/api/chat/handoff/tgreply', { method: 'POST', headers: { 'content-type': 'application/json', 'x-internal-token': T }, body: JSON.stringify({ chat_id: m.chat.id, reply_to: m.reply_to_message.message_id, text: m.text || m.caption, from: m.from.first_name || '' }), signal: AbortSignal.timeout(10000) });
      const d = await r.json().catch(() => ({}));
      if (d.ok) { await tg('sendMessage', { chat_id: m.chat.id, text: d.closed ? '✅ Обращение закрыто.' : '✅ Ответ отправлен клиенту в чат.', reply_to_message_id: m.message_id }); return; }
    } catch (e) { log('handoff-reply', e.message); }
  }
  const chat = m.chat.id; if (m.chat.type !== 'private') return;
  const wasNew = !users[String(m.from.id)];
  const u = user(m.from); const text = String(m.text || m.caption || '').trim();
  { const am = AD_RE.exec(text); if (am) adStart(u, am[1] + '_' + am[2], wasNew); }   // ads: /start ad_... (then handled as a regular /start)
  // customer requests to a shop: /start n_<code from the alparta.ru cabinet, "Customer requests" section>
  // /start m_<code from the alparta.ru cabinet>: shop consultant notifications to this MAX chat
  const mxm = /^\/start m_([A-Za-z0-9_-]{16,40})$/.exec(text);
  if (mxm) {
    try {
      const r = await fetch(env.SITE_API + '/api/leads/maxlink', { method: 'POST', headers: { 'content-type': 'application/json', 'x-link-secret': env.BOT_LINK_SECRET || '' }, body: JSON.stringify({ code: mxm[1], max: { id: m.from.id, chat: m.chat.id, name: u.name } }), signal: AbortSignal.timeout(15000) });
      const d = await r.json();
      if (d.ok) return say(chat, `✅ <b>Готово: сюда будут приходить уведомления консультанта${d.shop ? ' магазина «' + esc(d.shop) + '»' : ''}.</b>\nЗаявки покупателей и «VIN без результата» со ссылкой, чтобы перехватить диалог и ответить покупателю. Что присылать, настраивается в кабинете alparta.ru, раздел «Консультант».`, { reply_markup: MENU });
      return say(chat, 'Ссылка устарела. Откройте кабинет alparta.ru, раздел «Консультант», и нажмите «Привязать MAX» ещё раз.');
    } catch (e) { return say(chat, 'Не получилось привязать, сервис не ответил. Попробуйте через минуту.'); }
  }
  const nm = /^\/start n_([A-Za-z0-9_-]{16,40})$/.exec(text);
  if (nm) {
    try {
      const r = await fetch(env.SITE_API + '/api/leads/tglink', { method: 'POST', headers: { 'content-type': 'application/json', 'x-link-secret': env.BOT_LINK_SECRET || '' }, body: JSON.stringify({ code: nm[1], tg: { id: m.from.id, name: u.name, username: m.from.username } }), signal: AbortSignal.timeout(15000) });
      const d = await r.json();
      if (d.ok) return say(chat, `✅ <b>Готово: сюда будут приходить заявки покупателей${d.shop ? ' магазина «' + esc(d.shop) + '»' : ''}.</b>\nКогда покупатель оставит телефон или почту в окне консультанта на сайте, заявка придёт сразу, а каждое утро в 9:00 — сводка за сутки.\nОтвязать можно в кабинете alparta.ru, раздел «Заявки покупателей».`, { reply_markup: MENU });
      return say(chat, 'Ссылка устарела. Откройте кабинет alparta.ru → «Заявки покупателей» и нажмите «Привязать Telegram» ещё раз.');
    } catch (e) { return say(chat, 'Не получилось привязать, сервис не ответил. Попробуйте через минуту.'); }
  }
  // alparta.ru login via Telegram: /start l_<code from the login page>
  const lm = null;
  if (lm) {
    try {
      const r = await fetch(env.SITE_API + '/api/tglogin', { method: 'POST', headers: { 'content-type': 'application/json', 'x-link-secret': env.BOT_LINK_SECRET || '' }, body: JSON.stringify({ code: lm[1], tg: { id: m.from.id, name: u.name, username: u.username } }), signal: AbortSignal.timeout(15000) });
      const d = await r.json();
      if (d.ok) adFlag(u, 'site');
      if (d.ok) return say(chat, '✅ <b>Вход на alparta.ru подтверждён.</b>\nНажмите кнопку ниже — и вы в ' + (d.admin ? 'админке' : 'кабинете') + '. (Если страница входа ещё открыта в браузере, она войдёт сама.) Кнопка действует 15 минут и срабатывает один раз.', { reply_markup: d.go ? { inline_keyboard: [[{ text: '✅ Войти на сайт', url: d.go }]] } : MENU });
      return say(chat, 'Ссылка для входа устарела. Нажмите «Войти через Telegram» на сайте ещё раз.');
    } catch (e) { return say(chat, 'Не получилось подтвердить вход, сервис не ответил. Попробуйте через минуту.'); }
  }
  // browser extension login via Telegram: /start x_<code from the extension login page>
  const xm = null;
  if (xm) {
    try {
      const r = await fetch(env.SITE_API + '/api/xlink/tg', { method: 'POST', headers: { 'content-type': 'application/json', 'x-link-secret': env.BOT_LINK_SECRET || '' }, body: JSON.stringify({ code: xm[1], tg: { id: m.from.id, name: u.name, username: u.username } }), signal: AbortSignal.timeout(15000) });
      const d = await r.json();
      if (d.ok) adFlag(u, 'ext');
      if (d.ok) return say(chat, '✅ <b>Расширение ALPARTA подключено к вашему аккаунту.</b>\nВернитесь в браузер — всё уже работает: 600 карточек в день вместо 150.\n\nА здесь, в боте, тоже можно искать детали по номеру и спрашивать консультанта.', { reply_markup: MENU });
      return say(chat, d.error === 'expired' ? 'Ссылка для входа устарела. Нажмите «Войти» в расширении ещё раз.' : 'Не получилось подключить расширение. Попробуйте ещё раз.');
    } catch (e) { return say(chat, 'Не получилось подключить расширение, сервис не ответил. Попробуйте через минуту.'); }
  }
  if (MB_ON && await mbRoute({ message: m })) return;   // "My consultant" section
  // log for the ALPARTA admin panel: what kinds of requests the bot receives
  try { const kind = m.voice || m.audio ? 'voice' : m.document ? 'file' : /^\//.test(text) ? 'command' : asList(text) ? 'list' : asNumber(text) ? 'card' : 'ask';
    fs.appendFileSync(path.join(path.dirname(USERS_F), 'log_max.jsonl'), JSON.stringify({ at: new Date().toISOString(), uid: m.from.id, name: u.name || '', username: m.from.username || '', kind, q: kind === 'voice' ? '[голосовое]' : kind === 'file' ? '[файл] ' + ((m.document && m.document.file_name) || '') : text.slice(0, 1500) }) + '\n'); } catch {}
  if (text.startsWith('/start') || text === '/help') return say(chat, HELLO, { reply_markup: MENU });
  if (text === '/ext') return say(chat, '<b>Расширение ALPARTA для браузера</b>\nВыделите номер детали на любом сайте — и увидите аналоги, оригинальные номера и машины. Внутри тот же ИИ-консультант.', { reply_markup: { inline_keyboard: [[{ text: '🧩 Установить бесплатно', url: EXT }]] } });
  if (text === '/list') return say(chat, 'Пришлите номера деталей, по одному в строке (можно с брендом и вашей ценой: <code>BOSCH 0451103316 520</code>), или файл Excel/CSV. До ' + LIST_MAX + ' позиций за раз. В ответ — таблица с ценой рынка, аналогами и сравнением с вашей ценой.');
  if (text === '/new') { hist.delete(u.id); return say(chat, 'Начали новый разговор. Спрашивайте.'); }
  if (m.voice || m.audio) return voice(chat, u, m.voice || m.audio);
  if (m.document) {
    try { const items = await listFromFile(m.document); if (!items.length) return say(chat, 'В файле не нашёл номеров деталей. Нужна колонка с артикулами, можно с брендом и ценой.'); return checkList(chat, u, items); }
    catch (e) { return say(chat, 'Не получилось прочитать файл. Пришлите .xlsx или .csv.'); }
  }
  if (!text) return say(chat, 'Пришлите номер детали или вопрос словами.');
  const list = asList(text); if (list) return checkList(chat, u, list);
  const num = asNumber(text); if (num) return showCard(chat, u, num.n, num.b);
  return ask(chat, u, text.slice(0, 1500));
}
async function onCallback(q) {
  if (MB_ON && /^mb:/.test(String(q.data || ''))) { if (!(await mbRoute({ callback_query: q }))) tg('answerCallbackQuery', { callback_query_id: q.id, text: 'Раздел временно недоступен, попробуйте через минуту' }); return; }
  const chat = q.message && q.message.chat.id; tg('answerCallbackQuery', { callback_query_id: q.id });
  if (!chat) return; const u = user(q.from); const [act, a, b] = String(q.data || '').split('|');
  if (act === 'ask') return ask(chat, u, `${a} — подберите, пожалуйста, аналоги и цены`);
  if (act === 'more') return showCard(chat, u, a, b, true);
  if (act === 'reset') { hist.delete(u.id); return say(chat, 'Начали новый разговор. Спрашивайте.'); }
}

// ---------- startup ----------
async function setup() {
  const C = {
    ru: [['start', 'Что умеет бот'], ['list', 'Проверить список номеров'], ['new', 'Новый разговор с консультантом'], ['ext', 'Расширение для браузера'], ['bots', 'Мой ИИ-консультант для бизнеса']],
    en: [['start', 'What the bot can do'], ['list', 'Check a list of part numbers'], ['new', 'New conversation with the assistant'], ['ext', 'Browser extension'], ['bots', 'My AI consultant for business']],
  };
  const D = {
    ru: 'ALPARTA — помощник по автозапчастям.\n\n🔁 Пришлите номер детали — покажу аналоги других брендов, оригинальные номера и машины, на которые она ставится.\n💬 Спросите словами, пришлите VIN — ИИ-консультант подберёт детали с ценами.\n📋 Пришлите список номеров или Excel — проверю всё сразу и пришлю таблицу.\n\nБесплатно. Данные ALPARTA Data.\nСайт: alparta.ru · расширение для браузера: alparta.ru/extension\n📰 Новости: @alpartanews',
    en: 'ALPARTA — your auto parts assistant.\n\n🔁 Send a part number — get cross-references from other brands, OEM numbers and fitting vehicles.\n💬 Ask in your own words, send a VIN — the AI assistant picks parts with prices.\n📋 Send a list of numbers or an Excel file — get a spreadsheet back.\n\nFree. Data: ALPARTA Data.\nWebsite: alparta.ru · browser extension: alparta.ru/extension\n📰 News: @alpartanews',
  };
  const S = {
    ru: 'Аналоги автозапчастей по номеру, ИИ-консультант и проверка списков. Бесплатно. alparta.ru',
    en: 'Auto parts cross-references by number, AI assistant and list checks. Free. alparta.ru',
  };
  const N = { ru: 'ALPARTA — аналоги автозапчастей', en: 'ALPARTA — auto parts cross-reference' };
  for (const [lc, lang] of [['', 'ru'], ['ru', 'ru'], ['en', 'en']]) {
    const x = lc ? { language_code: lc } : {};
    await tg('setMyCommands', { commands: C[lang].map(([command, description]) => ({ command, description })), ...x });
    await tg('setMyDescription', { description: D[lang], ...x });
    await tg('setMyShortDescription', { short_description: S[lang], ...x });
    await tg('setMyName', { name: N[lang], ...x });
  }
}
// ---------- daily owner summary, 20:00 Moscow time ----------
const STATE_F = path.join(DIR, 'data', 'state_max.json');
let state = {}; try { state = JSON.parse(fs.readFileSync(STATE_F, 'utf8')); } catch {}
async function summary() {
  const AD_BLOCK = async () => { const ad = adSummaryLines(); let sa = {}; try { sa = await (await fetch(env.SITE_API + '/api/internal/ads-summary', { headers: { 'x-link-secret': env.BOT_LINK_SECRET || '' }, signal: AbortSignal.timeout(20000) })).json(); } catch {} const sl = (sa.lines || []).map(x => esc(x)); return ad.length || sl.length ? ['', '<b>📣 Реклама за сутки</b>', ...ad.map(x => 'Бот: ' + x), ...sl.map(x => 'Сайт: ' + x)] : ['', 'Реклама: переходов по меткам за сутки не было']; };
  const get = async (url, h) => { try { return await (await fetch(url, { headers: h, signal: AbortSignal.timeout(20000) })).json(); } catch { return {}; } };
  const [ex, site] = await Promise.all([get(env.EXT_API + '/stats', { 'x-alparta-bot': env.EXT_BOT_SECRET, 'x-alparta-user': '0' }), get(env.SITE_API + '/api/internal/stats', { 'x-link-secret': env.BOT_LINK_SECRET || '' })]);
  const today = (ex.days || []).find(d => d.day === day()) || {}, t = ex.today || {};
  const e = k => Math.max(Number(today[k]) || 0, Number(t[k]) || 0);
  const U = Object.values(users), since = Date.now() - 864e5;
  const newU = U.filter(u => new Date(u.first).getTime() > since).length;
  const act = U.filter(u => new Date(u.last).getTime() > since).length;
  const sum = k => U.reduce((a, u) => a + (Number(u[k + ':' + day()]) || 0), 0);
  const L = [`<b>📊 ALPARTA за сутки</b>`, '',
    `<b>Расширение</b>: новых установок ${e('keys')}, карточек ${e('cards')} (найдено ${e('found')}), упёрлись в лимит ${e('denied')}, входов в аккаунт ${site.extLinked ?? '—'} (всего вошедших ${site.extLinkedAll ?? '—'})`,
    `<b>Бот @NewALPARTABot</b>: новых ${newU}, активных ${act}, всего ${U.length}; карточек ${sum('cards')}, позиций в списках ${sum('list')}`,
    `<b>Сайт alparta.ru</b>: новых аккаунтов ${site.usersNew ?? '—'} (всего ${site.users ?? '—'}), заявок ${site.requests ?? '—'} (открыто ${site.openRequests ?? '—'}), с сайта ${site.leads ?? '—'}, ждут ссылку на расширение ${site.extWait ?? '—'}, проценок ${site.procenka ?? '—'}, поисков на главной ${site.demo ?? '—'}`];
  for (const OWNER of OWNERS) await tg('sendMessage', { chat_id: OWNER, text: L.concat(await AD_BLOCK()).join('\n'), parse_mode: 'HTML', disable_web_page_preview: true });
}
setInterval(() => {
  const msk = new Date(Date.now() + 3 * 3600e3);
  if (false && state.summary !== day()) { state.summary = day(); fs.writeFileSync(STATE_F, JSON.stringify(state)); summary().catch(e => log('сводка', e.message)); }
}, 60e3).unref?.();
if (process.argv.includes('--summary-now')) summary().then(() => process.exit(0));
let offset = 0, busy = new Map();
async function loop() {
  await setup(); log('бот запущен');
  for (const id of OWNERS) tg('setMyCommands', { scope: { type: 'chat', chat_id: Number(id) }, commands: [['start', 'Что умеет бот'], ['bots', 'Мой ИИ-консультант'], ['mb_all', 'Все консультанты клиентов']].map(([command, description]) => ({ command, description })) }).catch(() => {});
  for (;;) {
    const d = await tg('getUpdates', { offset, timeout: 50, allowed_updates: ['message', 'callback_query'] });
    if (!d.ok) { await new Promise(r => setTimeout(r, 3000)); continue; }
    for (const upd of d.result) {
      offset = upd.update_id + 1;
      const from = (upd.message || upd.callback_query || {}).from; if (!from) continue;
      // one job per person at a time, the rest are queued
      const prev = busy.get(from.id) || Promise.resolve();
      const job = prev.then(() => upd.message ? onMessage(upd.message) : onCallback(upd.callback_query)).catch(e => log('ошибка', e.stack || e.message));
      busy.set(from.id, job); job.then(() => { if (busy.get(from.id) === job) busy.delete(from.id); });
    }
  }
}
if (!process.argv.includes('--summary-now')) loop();
