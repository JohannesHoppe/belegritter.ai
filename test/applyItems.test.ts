import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyItems, type ItemsWish } from '../src/core/applyItems.ts';
import type { Position } from '../src/core/changeItems.ts';

const draft: Position[] = [{ name: 'Workshop', quantity: 2, unit: 'Tag', unitCents: 125_000, discountPercent: 0, taxPercent: 19 }, { name: 'Anfahrt', quantity: 1, unit: 'pauschal', unitCents: 6000, discountPercent: 0, taxPercent: 19 }];
const wish = (over: Partial<ItemsWish>): ItemsWish => ({ change: [], remove: [], add: [], ...over });

test('ändert Menge, Preis und Rabatt, streicht, ergänzt und nennt alles beim Namen', () => {
  const done = applyItems(draft, wish({ change: [{ at: 0, quantity: 3, unitCents: 85_000 }], remove: [1], add: [{ name: 'Material', quantity: 1, unit: '', unitCents: 4000 }], discount: { percent: 5 } }));
  assert.ok(!('why' in done));
  assert.deepEqual(done.items, [{ ...draft[0]!, quantity: 3, unitCents: 85_000 }, undefined]);
  assert.deepEqual(done.added, [{ name: 'Material', quantity: 1, unit: 'pauschal', unitCents: 4000, taxPercent: 19 }]);
  assert.deepEqual(done.said.map((s) => s.replaceAll('\u00a0', ' ')), ['Workshop: Menge 3 statt 2', 'Workshop: 850,00 € statt 1.250,00 € je Tag', 'Ohne: Anfahrt', 'Neu: Material', 'Rabatt auf alles: 5 %']);
  assert.equal(draft[0]!.quantity, 2, 'die Vorlage bleibt');
});

test('was nicht aufgeht, wird nie still übergangen', () => {
  for (const [over, why] of [
    [{ change: [{ at: 2, quantity: 1 }] }, /Position 3 gibt es/], [{ change: [{ at: 0, quantity: 3 }], remove: [0] }, /zweimal/], [{ change: [{ at: 0, quantity: 0 }] }, /größer als null/], [{ change: [{ at: 0, unitCents: -5 }] }, /größer als null/],
    [{ change: [{ at: 0, discountPercent: 100 }] }, /zwischen 0 und 100/], [{ discount: { percent: 120 } }, /zwischen 0 und 100/], [{ change: [{ at: 0, quantity: 2 }] }, /ändert sich nichts/], [{ remove: [0, 1] }, /keine Position übrig/],
    [{ add: [{ name: 'Buch', quantity: 1, unit: 'Stück', unitCents: 2000, taxPercent: 16 }] }, /Steuersatz.*0 % oder 7 % oder 19 %/], [{ add: [{ name: ' ', quantity: 1, unit: '', unitCents: 1 }] }, /Bezeichnung/],
  ] satisfies [Partial<ItemsWish>, RegExp][]) {
    const done = applyItems(draft, wish(over));
    assert.ok('why' in done, JSON.stringify(over));
    assert.match(done.why, why);
  }
  const mixed = applyItems([draft[0]!, { ...draft[1]!, taxPercent: 7 }], wish({ add: [{ name: 'Buch', quantity: 1, unit: 'Stück', unitCents: 2000 }] }));
  assert.ok('why' in mixed);
  assert.match(mixed.why, /Steuersatz.*7 % oder 19 %/);
});

test('eine neue Position darf einen anderen Steuersatz haben, aber nicht, wenn der Beleg keine Umsatzsteuer ausweist', () => {
  const tax = { name: 'Kurtaxe', quantity: 32, unit: 'Übernachtung', unitCents: 200 };
  const without = applyItems(draft, wish({ add: [{ ...tax, taxPercent: 0 }, { ...tax, name: 'Buch', taxPercent: 7 }] }));
  assert.ok(!('why' in without));
  assert.deepEqual([without.added.map((i) => i.taxPercent), without.said], [[0, 7], ['Neu: Kurtaxe, ohne Umsatzsteuer', 'Neu: Buch, mit 7 % Umsatzsteuer']]);
  const free = applyItems(draft.map((i) => ({ ...i, taxPercent: 0 })), wish({ add: [{ ...tax, taxPercent: 19 }] }));
  assert.ok('why' in free);
  assert.match(free.why, /Möglich ist hier 0 %/);
});
