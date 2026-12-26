import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AboutStore } from '../src/server/aboutStore.ts';
import { topics, type Topic } from '../src/knowledge/topics.ts';
import { trades, tradeText, type Trade } from '../src/knowledge/trades.ts';

test('jedes Thema nennt seine Quellen, und jede Betriebsart bleibt kurz genug für jede Nachricht', () => {
  for (const [name, topic] of Object.entries<Topic>(topics)) {
    assert.ok(topic.sources.length > 0, name);
    for (const source of topic.sources) assert.match(source, /^\d{6}-[a-z0-9-]+$/, name);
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

test('kennt diese Fassung eine Betriebsart nicht, bleiben die übrigen Angaben', () => {
  assert.deepEqual(new AboutStore({ own: JSON.stringify({ trades: ['raumfahrt', 'laden'], text: 'Dazu Reparaturen.' }) }).now, { trades: ['laden'], text: 'Dazu Reparaturen.' });
});
