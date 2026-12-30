// Client of the AI consultant (the same service that powers the site widget).
// Platform independent: the host passes its sender, language check and logger.
// It keeps a short per-user conversation history and renders replies as Telegram-style HTML.

export function createConsultant({ env, platformId, say, typing, isEn, esc, log, onAnswered, fetchImpl = fetch }) {
  const hist = new Map();   // user id -> latest messages of the conversation

  function toHtml(s) {
    return esc(String(s || '')).replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/^#{1,4}\s*(.+)$/gm, '<b>$1</b>').replace(/^\s*[-*]\s+/gm, '• ');
  }

  async function ask(chat, u, q) {
    typing(chat); const timer = setInterval(() => typing(chat), 4500);
    try {
      const h = hist.get(u.id) || [];
      const r = await fetchImpl(env.CHAT_URL, { method: 'POST', headers: { 'content-type': 'application/json', 'x-widget-key': env.WIDGET_KEY, 'x-visitor': platformId + u.id }, body: JSON.stringify({ message: isEn(chat) ? q + '\n\n(Please answer in English.)' : q, history: h.slice(-12) }), signal: AbortSignal.timeout(180000) });
      const d = await r.json();
      const reply = String(d.reply || 'Не получилось ответить, попробуйте переформулировать.');
      hist.set(u.id, [...h, { role: 'user', content: q }, { role: 'assistant', content: reply }].slice(-16));
      onAnswered(u, q);
      let text = toHtml(reply);
      const cards = (d.cards || []).slice(0, 6);
      if (cards.length) text += '\n\n' + cards.map(c => `▫️ <b>${esc(c.brand)} ${esc(c.number)}</b>${c.name ? ' — ' + esc(String(c.name).slice(0, 70)) : ''}\n   ${esc(c.price || '')}${c.term ? ', ' + esc(c.term) : ''}${c.avail ? ', в наличии ' + esc(c.avail) : ''}${c.link ? ` · <a href="${esc(c.link)}">открыть</a>` : ''}`).join('\n');
      text += isEn(chat) ? '\n\n<i>For reference only. Powered by ALPARTA.</i>' : '\n\n<i>Подбор справочный. Работает на технологии ALPARTA.</i>';
      if (text.length > 4000) text = text.slice(0, 3990) + '…';
      await say(chat, text, { raw: true, reply_markup: { inline_keyboard: [[{ text: '🔄 Начать новый разговор', callback_data: 'reset' }]] } });
    } catch (e) { log('консультант', e.message); await say(chat, 'Консультант сейчас не ответил. Попробуйте ещё раз через минуту.'); }
    finally { clearInterval(timer); }
  }

  // Speech to text through the consultant service; returns { text } or an empty object on any failure.
  async function transcribe(buf) {
    const r = await fetchImpl(env.CHAT_URL + '/voice', { method: 'POST', headers: { 'content-type': 'audio/ogg', 'x-widget-key': env.WIDGET_KEY || '' }, body: buf, signal: AbortSignal.timeout(300000) }).catch(() => null);
    return r ? await r.json().catch(() => ({})) : {};
  }

  const resetHistory = id => hist.delete(id);
  return { ask, toHtml, transcribe, resetHistory, history: id => hist.get(id) || [] };
}
