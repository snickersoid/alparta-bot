// Contract tests for the shared router: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStartLink, commandOf, classifyMessage } from '../lib/router.mjs';

const CODE = 'AbCdEfGh12345678_-xyz';

test('parseStartLink recognises every deep link kind', () => {
  assert.deepEqual(parseStartLink('/start n_' + CODE), { kind: 'lead', code: CODE });
  assert.deepEqual(parseStartLink('/start l_' + CODE), { kind: 'site_login', code: CODE });
  assert.deepEqual(parseStartLink('/start x_' + CODE), { kind: 'ext_login', code: CODE });
  assert.deepEqual(parseStartLink('/start m_' + CODE), { kind: 'max_link', code: CODE });
});

test('parseStartLink rejects short codes, other payloads and plain text', () => {
  assert.equal(parseStartLink('/start n_short'), null);
  assert.equal(parseStartLink('/start ad_campaign'), null);
  assert.equal(parseStartLink('/start'), null);
  assert.equal(parseStartLink('hello'), null);
  assert.equal(parseStartLink(null), null);
});

test('commandOf maps fixed commands', () => {
  assert.equal(commandOf('/start'), 'start');
  assert.equal(commandOf('/start ad_x__y'), 'start');
  assert.equal(commandOf('/help'), 'start');
  assert.equal(commandOf('/ext'), 'ext');
  assert.equal(commandOf('/list'), 'list');
  assert.equal(commandOf('/new'), 'new');
  assert.equal(commandOf('/lab'), null);
  assert.equal(commandOf('OC90'), null);
});

test('classifyMessage follows the documented priority', () => {
  const rec = { asList: t => t.includes('\n'), asNumber: t => /^[A-Z0-9]{4,}$/.test(t) };
  assert.equal(classifyMessage({ voice: {} }, '', rec), 'voice');
  assert.equal(classifyMessage({ audio: {} }, '', rec), 'voice');
  assert.equal(classifyMessage({ document: {} }, '', rec), 'file');
  assert.equal(classifyMessage({}, '/lab', rec), 'command');
  assert.equal(classifyMessage({}, 'A1\nB2', rec), 'list');
  assert.equal(classifyMessage({}, 'OC90', rec), 'card');
  assert.equal(classifyMessage({}, 'brake pads for a car', rec), 'ask');
});
