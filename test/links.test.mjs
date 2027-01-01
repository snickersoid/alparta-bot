// Contract tests for deep-link handling on both platforms.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLinkHandler, LINKS } from '../lib/links.mjs';

const CODE = 'AbCdEfGh12345678_-xyz';
const M = { from: { id: 7, username: 'ann' }, chat: { id: 7 } };
const U = { name: 'Ann', username: 'ann' };

function harness(platformId, reply) {
  const sent = [], flags = [], calls = [];
  const fetchImpl = async (url, opt) => { calls.push({ url, body: JSON.parse(opt.body), secret: opt.headers['x-link-secret'] }); if (reply instanceof Error) throw reply; return { json: async () => reply }; };
  const handle = createLinkHandler({ env: { BOT_LINK_SECRET: 's3', SITE_API: 'http://site.local' }, platformId, say: async (chat, text, extra) => sent.push({ chat, text, extra }), esc: s => s, adFlag: (u, f) => flags.push(f), menu: { menu: true }, fetchImpl });
  return { handle, sent, flags, calls };
}

test('every link declares the platforms that accept it', () => {
  assert.deepEqual(LINKS.lead.platforms, ['telegram', 'max']);
  assert.deepEqual(LINKS.site_login.platforms, ['telegram']);
  assert.deepEqual(LINKS.ext_login.platforms, ['telegram']);
  assert.deepEqual(LINKS.max_link.platforms, ['max']);
});

test('Telegram: site login confirms through the site API and sets the ad flag', async () => {
  const h = harness('telegram', { ok: true, go: 'https://site/go' });
  assert.equal(await h.handle(M, '/start l_' + CODE, U, 7), true);
  assert.equal(h.calls[0].url, 'http://site.local/api/tglogin');
  assert.equal(h.calls[0].secret, 's3');
  assert.equal(h.calls[0].body.code, CODE);
  assert.deepEqual(h.flags, ['site']);
  assert.match(h.sent[0].text, /Вход на alparta\.ru подтверждён/);
  assert.equal(h.sent[0].extra.reply_markup.inline_keyboard[0][0].url, 'https://site/go');
});

test('MAX ignores Telegram-only links so they fall through to the normal /start', async () => {
  const h = harness('max', { ok: true });
  assert.equal(await h.handle(M, '/start l_' + CODE, U, 7), false);
  assert.equal(await h.handle(M, '/start x_' + CODE, U, 7), false);
  assert.equal(h.calls.length, 0);
});

test('Telegram ignores the MAX-only link', async () => {
  const h = harness('telegram', { ok: true });
  assert.equal(await h.handle(M, '/start m_' + CODE, U, 7), false);
  assert.equal(h.calls.length, 0);
});

test('both platforms accept the customer-request link', async () => {
  for (const p of ['telegram', 'max']) {
    const h = harness(p, { ok: true, shop: 'Shop' });
    assert.equal(await h.handle(M, '/start n_' + CODE, U, 7), true);
    assert.equal(h.calls[0].url, 'http://site.local/api/leads/tglink');
    assert.match(h.sent[0].text, /Shop/);
    assert.deepEqual(h.sent[0].extra, { reply_markup: { menu: true } });
  }
});

test('MAX link posts the chat id and reports an expired code', async () => {
  const h = harness('max', { ok: false });
  assert.equal(await h.handle(M, '/start m_' + CODE, U, 7), true);
  assert.deepEqual(h.calls[0].body.max, { id: 7, chat: 7, name: 'Ann' });
  assert.match(h.sent[0].text, /Ссылка устарела/);
});

test('a network failure is reported to the user and still counts as handled', async () => {
  const h = harness('telegram', new Error('down'));
  assert.equal(await h.handle(M, '/start x_' + CODE, U, 7), true);
  assert.match(h.sent[0].text, /сервис не ответил/);
});

test('plain text is not a link', async () => {
  const h = harness('telegram', { ok: true });
  assert.equal(await h.handle(M, 'OC90', U, 7), false);
});
