// Deep-link handlers shared by both platforms ("/start <prefix>_<code>").
// One table describes every link: which platforms accept it, which site endpoint confirms it
// and what the user is told. A link that the current platform does not accept is not handled here,
// so the message falls through to the regular /start answer.
import { parseStartLink } from './router.mjs';

const SERVICE_DOWN = 'сервис не ответил. Попробуйте через минуту.';

// Each entry: platforms, endpoint on the site API, request body, success text and failure text.
export const LINKS = {
  lead: {
    platforms: ['telegram', 'max'], path: '/api/leads/tglink',
    body: (code, m, u) => ({ code, tg: { id: m.from.id, name: u.name, username: m.from.username } }),
    ok: (d, { esc }) => `✅ <b>Готово: сюда будут приходить заявки покупателей${d.shop ? ' магазина «' + esc(d.shop) + '»' : ''}.</b>\nКогда покупатель оставит телефон или почту в окне консультанта на сайте, заявка придёт сразу, а каждое утро в 9:00 — сводка за сутки.\nОтвязать можно в кабинете alparta.ru, раздел «Заявки покупателей».`,
    okMenu: true,
    expired: () => 'Ссылка устарела. Откройте кабинет alparta.ru → «Заявки покупателей» и нажмите «Привязать Telegram» ещё раз.',
    error: 'Не получилось привязать, ' + SERVICE_DOWN,
  },
  site_login: {
    platforms: ['telegram'], path: '/api/tglogin', flag: 'site',
    body: (code, m, u) => ({ code, tg: { id: m.from.id, name: u.name, username: u.username } }),
    ok: d => '✅ <b>Вход на alparta.ru подтверждён.</b>\nНажмите кнопку ниже — и вы в ' + (d.admin ? 'админке' : 'кабинете') + '. (Если страница входа ещё открыта в браузере, она войдёт сама.) Кнопка действует 15 минут и срабатывает один раз.',
    markup: (d, menu) => d.go ? { inline_keyboard: [[{ text: '✅ Войти на сайт', url: d.go }]] } : menu,
    expired: () => 'Ссылка для входа устарела. Нажмите «Войти через Telegram» на сайте ещё раз.',
    error: 'Не получилось подтвердить вход, ' + SERVICE_DOWN,
  },
  ext_login: {
    platforms: ['telegram'], path: '/api/xlink/tg', flag: 'ext',
    body: (code, m, u) => ({ code, tg: { id: m.from.id, name: u.name, username: u.username } }),
    ok: () => '✅ <b>Расширение ALPARTA подключено к вашему аккаунту.</b>\nВернитесь в браузер — всё уже работает: 600 карточек в день вместо 150.\n\nА здесь, в боте, тоже можно искать детали по номеру и спрашивать консультанта.',
    okMenu: true,
    expired: d => d.error === 'expired' ? 'Ссылка для входа устарела. Нажмите «Войти» в расширении ещё раз.' : 'Не получилось подключить расширение. Попробуйте ещё раз.',
    error: 'Не получилось подключить расширение, ' + SERVICE_DOWN,
  },
  max_link: {
    platforms: ['max'], path: '/api/leads/maxlink',
    body: (code, m, u) => ({ code, max: { id: m.from.id, chat: m.chat.id, name: u.name } }),
    ok: (d, { esc }) => `✅ <b>Готово: сюда будут приходить уведомления консультанта${d.shop ? ' магазина «' + esc(d.shop) + '»' : ''}.</b>\nЗаявки покупателей и «VIN без результата» со ссылкой, чтобы перехватить диалог и ответить покупателю. Что присылать, настраивается в кабинете alparta.ru, раздел «Консультант».`,
    okMenu: true,
    expired: () => 'Ссылка устарела. Откройте кабинет alparta.ru, раздел «Консультант», и нажмите «Привязать MAX» ещё раз.',
    error: 'Не получилось привязать, ' + SERVICE_DOWN,
  },
};

// Returns a function handle(m, text, u, chat) -> Promise<boolean>; true means the message was fully handled.
export function createLinkHandler({ env, platformId, say, esc, adFlag, menu, fetchImpl = fetch }) {
  const base = env.SITE_API || 'http://127.0.0.1:3255';
  return async function handle(m, text, u, chat) {
    const link = parseStartLink(text);
    if (!link) return false;
    const spec = LINKS[link.kind];
    if (!spec || !spec.platforms.includes(platformId)) return false;
    try {
      const r = await fetchImpl(base + spec.path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-link-secret': env.BOT_LINK_SECRET || '' }, body: JSON.stringify(spec.body(link.code, m, u)), signal: AbortSignal.timeout(15000) });
      const d = await r.json();
      if (d.ok && spec.flag) adFlag(u, spec.flag);
      if (d.ok) {
        const extra = spec.markup ? { reply_markup: spec.markup(d, menu) } : spec.okMenu ? { reply_markup: menu } : {};
        await say(chat, spec.ok(d, { esc }), extra);
      } else await say(chat, spec.expired(d));
    } catch (e) { await say(chat, spec.error); }
    return true;
  };
}
