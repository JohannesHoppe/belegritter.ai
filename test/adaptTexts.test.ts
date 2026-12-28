import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adaptTexts, type Adaption } from '../src/agent/adaptTexts.ts';
import { Aliases } from '../src/core/aliases.ts';
import { localModel } from '../src/agent/localModel.ts';
import { playedModel, sentTo } from './fixtures/playedModel.ts';

const move: Omit<Adaption, 'texts'> = { kind: 'quotation', from: 'Schmiede Amboss GmbH', fromCity: 'Hamburg', to: 'Burg Zinne GmbH', toCity: 'Berlin', lines: ['1 Stunde Montage: 100,00 €'] };

test('Einleitung und Schluss kommen vom Modell, auch wenn erst der zweite Vorschlag passt', async (t) => {
  const introduction = 'Sehr geehrter Herr Amboss, danke für das Gespräch am 3. Mai. Wir bieten an:', remark = 'Zahlbar in 14 Tagen.';
  const { model, requests } = await playedModel(t, (n) => ({ einleitung: n === 1 ? introduction : 'Sehr geehrte Damen und Herren, wir bieten an:', schluss: remark }));
  assert.deepEqual(await adaptTexts({ ...move, texts: { introduction, remark } }, model), { introduction: 'Sehr geehrte Damen und Herren, wir bieten an:', remark, left: [] });
  assert.match(sentTo(requests[1]!).prompt, /„Amboss“ steht noch darin/);
});

test('bleibt das Modell beim alten Kunden oder erfindet es etwas, kürzt der Code', async (t) => {
  for (const [introduction, said, expected] of [
    ['Hallo Herr Amboss, wie besprochen. Wir bieten an:', 'Hallo Herr Amboss!', 'Sehr geehrte Damen und Herren,\nWir bieten an:'], ['Wir bieten an:', 'Wir bieten 20 % Rabatt an:', 'Wir bieten an:'], ['Wir bieten an:', 'Liebe [Name], wir bieten an:', 'Wir bieten an:'], ['Wie besprochen.', 'Wie besprochen.', undefined],
  ] as const) {
    const { model } = await playedModel(t, () => ({ einleitung: said, schluss: '' })), { introduction: now, left } = await adaptTexts({ ...move, texts: { introduction } }, model);
    assert.deepEqual([now, left], [expected, expected ? [] : ['introduction']], introduction);
  }
});

test('in den Positionen wechselt nur, was den Kunden nennt', async (t) => {
  const items = [{ name: 'Montage vor Ort, in Hamburg', description: 'Werk Altona' }, { name: 'Anfahrt' }, { name: 'Hamburger Dachziegel, 20 Stück' }, { name: 'Kabel 3x1,5' }];
  const { model, requests } = await playedModel(t, () => ({ positionen: ['Montage vor Ort, in Berlin', 'Werk Berlin', 'Anfahrt Berlin', 'Berliner Dachziegel, 30 Stück', 'Kabel 5x2,5 in Berlin'] }));
  assert.deepEqual(await adaptTexts({ ...move, texts: { items } }, model), { items: [{ name: 'Montage vor Ort, in Berlin', description: 'Werk Berlin' }, ...items.slice(1)], left: [] });
  assert.match(sentTo(requests[0]!).prompt, /Montage vor Ort, in Berlin/, 'den bekannten Ort tauscht der Code vorher');
});

test('verrutschte Zeilen zählen nicht, und derselbe Kunde behält seine Positionen', async (t) => {
  const { model, requests } = await playedModel(t, () => ({ positionen: ['Montage in Berlin'] })), items = [{ name: 'Montage in Altona' }, { name: 'Tor der Schmiede Amboss' }];
  assert.deepEqual(await adaptTexts({ ...move, texts: { items } }, model), { items, left: ['items'] });
  assert.deepEqual(await adaptTexts({ ...move, to: move.from, toCity: 'Hamburg', texts: { items } }, model), { items, left: [] });
  assert.equal(requests.length, 1);
});

test('ohne Modell tauscht der Code Name und Ort und sagt, was fehlte', async () => {
  // Auf Port 1 hört niemand.
  const model = localModel('http://127.0.0.1:1/v1', 'gespielt');
  const { items, introduction, trouble } = await adaptTexts({ ...move, texts: { introduction: 'Für Schmiede Amboss GmbH in Hamburg:', items: [{ name: 'Montage in Hamburg' }] } }, model);
  assert.deepEqual([items, introduction], [[{ name: 'Montage in Berlin' }], 'Für Burg Zinne GmbH in Berlin:']);
  assert.match(trouble ?? '', /Richte bitte in der Übersicht deinen Assistenten ein/);
});

test('Namen von Personen gehen nur als Platzhalter hinaus, und geprüft wird mit den echten', async (t) => {
  const aliases = new Aliases();
  aliases.learn([{ name: 'Zita Amboss' }]);
  const { model, requests } = await playedModel(t, () => ({ einleitung: 'Sehr geehrte Damen und Herren, für [Person 1] bieten wir an:', schluss: '' }));
  const { introduction } = await adaptTexts({ ...move, to: 'Zita Amboss', texts: { introduction: 'Hallo\nFrau Rabe, für Schmiede Amboss GmbH bieten wir an:' } }, model, aliases);
  assert.equal(introduction, 'Sehr geehrte Damen und Herren, für Zita Amboss bieten wir an:');
  assert.ok(requests.length > 0);
  for (const { prompt } of requests.map(sentTo)) assert.doesNotMatch(prompt, /Zita|Rabe/);
});

test('wer nur in der Anrede steht, geht ebenfalls als Platzhalter hinaus, auch an späteren Stellen', async (t) => {
  const { model, requests } = await playedModel(t, () => ({ einleitung: 'Sehr geehrte Damen und Herren, wir bieten an:', schluss: '' }));
  await adaptTexts({ ...move, texts: { introduction: 'Hallo Herr Tannenzapfen, wir bieten an:', remark: 'Rückfragen klärt Tannenzapfen gern.' } }, model, new Aliases());
  assert.ok(requests.length > 0);
  for (const { prompt } of requests.map(sentTo)) assert.doesNotMatch(prompt, /Tannenzapfen/);
});
