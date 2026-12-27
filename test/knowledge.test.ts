import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AboutStore } from '../src/server/aboutStore.ts';
import { addressOf, topics, type Topic } from '../src/knowledge/topics.ts';
import { trades, tradeText, type Trade } from '../src/knowledge/trades.ts';

test('jedes Thema nennt seine Quellen, und jede Betriebsart bleibt kurz genug für jede Nachricht', () => {
  for (const [name, topic] of Object.entries<Topic>(topics)) {
    assert.ok(topic.sources.length > 0, name);
    for (const source of topic.sources) assert.match(source, /^(\d{6}-[a-z0-9-]+|ustg_1980\/(__\d+[a-z]?|anlage_\d))$/, name);
    assert.ok(topic.text.length < 900, `${name} ist zu lang`);
  }
  for (const [name, trade] of Object.entries<Trade>(trades)) {
    assert.ok(trade.everyday.length + trade.watch.length < 700, `${name} ist zu lang`);
    // Zahlen und Steuersätze brauchen eine Quelle und stehen deshalb nur in den Themen.
    assert.doesNotMatch(trade.everyday + trade.watch, /\d|%|€/, name);
  }
  assert.equal(tradeText([]), '');
  assert.match(tradeText(['friseur', 'kurse']), /^Betriebsart Friseur.*trinkgeld.*\nBetriebsart Kurse/);
});

test('eine Quelle führt zur Hilfe von Lexware oder zum Gesetz', () => {
  assert.equal(addressOf('548227-was-sind-bewirtungskosten'), 'https://help.lexware.de/de-form/articles/548227-was-sind-bewirtungskosten');
  assert.equal(addressOf('ustg_1980/__12'), 'https://www.gesetze-im-internet.de/ustg_1980/__12.html');
});

test('kennt diese Fassung eine Betriebsart nicht, bleiben die übrigen Angaben', () => {
  assert.deepEqual(new AboutStore({ own: JSON.stringify({ trades: ['raumfahrt', 'laden'], text: 'Dazu Reparaturen.' }) }).now, { trades: ['laden'], text: 'Dazu Reparaturen.' });
});
