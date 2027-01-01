// Contract tests for the platform adapters.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TELEGRAM, MAX, stripVoiceHints, createPlatform } from '../lib/platform.mjs';

test('Telegram and MAX differ only where the messengers differ', () => {
  assert.equal(TELEGRAM.visitor, 'tg');
  assert.equal(MAX.visitor, 'max');
  assert.equal(TELEGRAM.suffix, '');
  assert.equal(MAX.suffix, '_max');
  assert.equal(TELEGRAM.features.botmaster, true);
  assert.equal(MAX.features.botmaster, false);
  assert.equal(TELEGRAM.features.dailySummary, true);
  assert.equal(MAX.features.dailySummary, false);
});

test('file URLs: Telegram builds a file-API URL, MAX returns the path as is', () => {
  assert.equal(TELEGRAM.fileUrl({ BOT_TOKEN: 'T' }, 'a/b.ogg'), 'https://api.telegram.org/file/botT/a/b.ogg');
  assert.equal(MAX.fileUrl({}, 'https://cdn.example/x'), 'https://cdn.example/x');
});

test('MAX removes the voice hints, Telegram keeps the text unchanged', () => {
  const ru = 'Пришлите номер детали, вопрос словами или голосовое сообщение.';
  assert.equal(TELEGRAM.adaptText(ru), ru);
  assert.equal(MAX.adaptText(ru), 'Пришлите номер детали или вопрос словами.');
  assert.equal(stripVoiceHints('💬 Ask in your own words or by voice, send a VIN now'), '💬 Ask in your own words, send a VIN now');
  assert.equal(stripVoiceHints('nothing to change'), 'nothing to change');
});

test('createPlatform builds the Telegram adapter by default', async () => {
  const p = await createPlatform(undefined, { BOT_TOKEN: 'T' }, () => {});
  assert.equal(p.id, 'telegram');
  assert.equal(typeof p.tg, 'function');
  assert.equal(p.fileUrl('x'), 'https://api.telegram.org/file/botT/x');
  assert.doesNotThrow(() => p.init(['1']));
});
