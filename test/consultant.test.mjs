// Contract tests for the consultant client with a fake HTTP layer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createConsultant } from '../lib/consultant.mjs';

function make(reply, opts = {}) {
  const sent = [], answered = [], reqs = [];
  const fetchImpl = async (url, o) => { reqs.push({ url, headers: o.headers, body: o.body && typeof o.body === 'string' ? JSON.parse(o.body) : o.body }); return { json: async () => reply }; };
  const c = createConsultant({ env: { CHAT_URL: 'http://chat.local/api/chat', WIDGET_KEY: 'k' }, platformId: opts.platformId || 'tg', say: async (chat, text, extra) => sent.push({ chat, text, extra }), typing: () => {}, isEn: () => !!opts.en, esc: s => String(s).replace(/[<>&]/g, '_'), log: () => {}, onAnswered: (u, q) => answered.push([u.id, q]), fetchImpl });
  return { c, sent, answered, reqs };
}

test('ask sends the visitor id with the platform prefix and keeps history', async () => {
  const t = make({ reply: 'Hello **bold**', cards: [{ brand: 'B', number: 'N1', price: '10', link: 'http://x' }] }, { platformId: 'max' });
  await t.c.ask(5, { id: 42 }, 'question');
  assert.equal(t.reqs[0].headers['x-visitor'], 'max42');
  assert.equal(t.reqs[0].headers['x-widget-key'], 'k');
  assert.match(t.sent[0].text, /<b>bold<\/b>/);
  assert.match(t.sent[0].text, /▫️ <b>B N1<\/b>/);
  assert.deepEqual(t.answered, [[42, 'question']]);
  assert.equal(t.c.history(42).length, 2);
  await t.c.ask(5, { id: 42 }, 'second');
  assert.equal(t.reqs[1].body.history.length, 2);
  t.c.resetHistory(42);
  assert.equal(t.c.history(42).length, 0);
});

test('English users get the English footer and the answer hint', async () => {
  const t = make({ reply: 'ok' }, { en: true });
  await t.c.ask(1, { id: 1 }, 'q');
  assert.match(t.reqs[0].body.message, /Please answer in English/);
  assert.match(t.sent[0].text, /For reference only/);
});

test('toHtml escapes markup and converts markdown bold and bullets', () => {
  const { c } = make({});
  assert.equal(c.toHtml('<a> **x**\n- item'), '_a_ <b>x</b>\n• item');
});

test('transcribe returns the recognised text or an empty object on failure', async () => {
  const ok = make({ text: 'brake pads' });
  assert.deepEqual(await ok.c.transcribe(Buffer.from('x')), { text: 'brake pads' });
  assert.equal(ok.reqs[0].url, 'http://chat.local/api/chat/voice');
  assert.equal(ok.reqs[0].headers['content-type'], 'audio/ogg');
  const bad = createConsultant({ env: { CHAT_URL: 'http://c' }, platformId: 'tg', say() {}, typing() {}, isEn: () => false, esc: s => s, log() {}, onAnswered() {}, fetchImpl: async () => { throw new Error('down'); } });
  assert.deepEqual(await bad.transcribe(Buffer.from('x')), {});
});
