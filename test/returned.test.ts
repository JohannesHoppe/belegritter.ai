import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Entry } from '../src/core/books.ts';
import { alreadyPassed, meansReturn, planReturn } from '../src/core/returned.ts';
import { containsName } from '../src/core/rules.ts';

const line = (id: string, date: string, cents: number, name = 'Mühle Grünwald', purpose = '', more: { state?: string; openCents?: number; account?: string } = {}) => ({ id, account: 'Burgbank', date, cents, name, purpose, state: 'open', ...more });
const invoice = (openCents: number, more: Partial<Entry> = {}): Entry => ({ id: 'r', type: 'invoice', status: 'open', name: 'Mühle Grünwald GmbH', number: 'RE-1008', created: '', grossCents: openCents, openCents, ...more });
type L = ReturnType<typeof line>;
const plan = (said: string, all: L[], { entries = [] as Entry[], matched = [] as string[], amounts = [] as number[], name = '' } = {}) => {
  const found = planReturn({ all, entries, matched: new Set(matched), said, amounts, fits: (l) => !name || containsName(l.name, name) });
  return 'plan' in found ? { first: found.plan.first.id, back: found.plan.back?.id, voucher: found.plan.voucher?.id, fee: found.plan.feeCents, twice: found.plan.twice } : 'no' in found ? 'no' : found.choose.map((c) => c.id);
};
const paid = line('a', '2026-12-01', 23800), again = line('b', '2026-12-03', 23800), back = line('z', '2026-12-08', -23800);
const none = { voucher: undefined, fee: 0 };

test('doppelt bezahlt: als zu viel gilt die Zahlung ohne Beleg, und die richtige bleibt unberührt', () => {
  const said = 'Die Mühle Grünwald hat doppelt bezahlt, ich habe es zurücküberwiesen';
  assert.deepEqual(plan(said, [paid, again, back], { matched: ['a'] }), { ...none, first: 'b', back: 'z', twice: true });
  assert.deepEqual(plan(said, [{ ...paid, state: 'assigned' }, again, back]), { ...none, first: 'b', back: 'z', twice: true });
  assert.deepEqual(plan(said, [paid, { ...again, id: 'c' }, back], { matched: ['c'] }), { ...none, first: 'a', back: 'z', twice: true });
  assert.deepEqual(plan(said, [paid, again], { matched: ['a'] }), { ...none, first: 'b', back: undefined, twice: true }, 'noch nicht zurückgezahlt');
  assert.equal(plan(said, [again]), 'no', 'eine einzelne Zahlung ist nicht doppelt');
});

test('zu viel bezahlt: Der Beleg wird bezahlt, mit und ohne Rückzahlung', () => {
  const big = line('a', '2026-12-01', 25000), rest = line('z', '2026-12-08', -1200);
  assert.deepEqual(plan('Die Mühle hat zu viel überwiesen', [big, rest], { entries: [invoice(23800)] }), { first: 'a', back: 'z', voucher: 'r', fee: 0, twice: false });
  assert.deepEqual(plan('Die Mühle hat zu viel überwiesen', [big], { entries: [invoice(23800)] }), { first: 'a', back: undefined, voucher: 'r', fee: 0, twice: false });
  assert.deepEqual(plan('zu viel', [{ ...big, state: 'partial', openCents: 1200 }, rest]), { ...none, first: 'a', back: 'z', twice: false }, 'der Beleg ist schon verknüpft');
  assert.deepEqual(plan('zu viel', [big, rest], { entries: [invoice(23700)] }), { first: 'a', back: undefined, voucher: 'r', fee: 0, twice: false }, 'geht der Rest nicht genau auf, gehört die Rückzahlung nicht dazu');
  assert.equal(plan('zu viel', [big, rest], { entries: [invoice(23800, { status: 'overdue' })] }) !== 'no', true, 'überfällig ist auch offen');
  assert.equal(plan('zu viel', [big, rest], { entries: [invoice(23800), invoice(23800, { id: 's' })] }), 'no', 'zwei Belege kämen infrage');
  assert.equal(plan('zu viel', [big, rest], { entries: [invoice(23800, { type: 'purchaseinvoice' })] }), 'no');
  assert.deepEqual(plan('Ich habe zu viel bezahlt', [line('a', '2026-12-01', -9000, 'Kistenwerk'), line('z', '2026-12-04', 1000, 'Kistenwerk')], { entries: [invoice(8000, { type: 'purchaseinvoice', name: 'Kistenwerk' })] }), { first: 'a', back: 'z', voucher: 'r', fee: 0, twice: false });
});

test('Rücklastschrift: auch wenn nur die Bank dasteht, mit und ohne Gebühr', () => {
  const said = 'Die Lastschrift ist zurückgegangen', chargeback = (cents: number) => line('z', '2026-12-08', cents, 'Burgbank', 'Rücklastschrift mangels Deckung');
  assert.deepEqual(plan(said, [paid, chargeback(-23800)], { matched: ['a'] }), { ...none, first: 'a', back: 'z', twice: false });
  assert.equal(plan(said, [{ ...paid, state: 'assigned' }, chargeback(-24300)]), 'no', 'mit Gebühr genügt der Name der Bank nicht');
  const told = { ...chargeback(-24300), purpose: 'Rücklastschrift RE-1008' };
  assert.deepEqual(plan(said, [{ ...paid, purpose: 'RE-1008 danke', state: 'assigned' }, line('x', '2026-12-07', 24000, 'Kistenwerk'), told]), { first: 'a', back: 'z', voucher: undefined, fee: 500, twice: false });
  assert.equal(plan(said, [paid, chargeback(-27000)]), 'no', 'so hoch ist keine Gebühr');
  assert.deepEqual(plan(said, [line('a', '2026-12-01', -5000, 'Turmhost'), line('z', '2026-12-02', 5000, 'Turmhost', 'Rückgabe')]), { ...none, first: 'a', back: 'z', twice: false });
});

test('was nicht zusammengehört, bleibt getrennt, und bei mehreren fragt er', () => {
  assert.equal(plan('doppelt', [paid, line('z', '2026-12-08', -23800, 'Kistenwerk')]), 'no');
  assert.equal(plan('doppelt', [paid, { ...back, account: 'PayPal' }]), 'no');
  assert.deepEqual(plan('zurück', [paid, { ...back, date: '2026-11-30' }]), { ...none, first: 'z', back: 'a', twice: false }, 'die Rückzahlung ist immer die spätere');
  assert.equal(plan('doppelt', [paid, { ...back, date: '2027-04-01' }]), 'no');
  const bank = line('z', '2026-12-08', -5000, 'Burgbank', 'Rücklastschrift Kistenwerk');
  assert.equal(plan('Lastschrift zurück', [line('k', '2026-12-02', 5000, 'Kistenwerk'), line('m', '2026-12-07', 5000), bank], { name: 'Mühle Grünwald' }), 'no', 'die Rücklastschrift gehört zu einer anderen Zahlung');
  const ofBank = { ...bank, cents: -5350 };
  assert.deepEqual(plan('Lastschrift geplatzt', [line('k', '2026-12-02', 5000, 'Kistenwerk', '', { state: 'assigned' }), line('m', '2026-12-07', 9000, 'Burgbank', 'Umbuchung', { state: 'assigned' }), ofBank]), { first: 'k', back: 'z', voucher: undefined, fee: 350, twice: false }, 'eine andere Zahlung mit dem Namen der Bank ist nicht gemeint');
  const others = [line('k', '2026-12-02', 5000, 'Kistenwerk'), line('l', '2026-12-05', -5000, 'Kistenwerk')];
  assert.deepEqual(plan('zurückgezahlt', [paid, back, ...others]), ['z', 'l']);
  assert.deepEqual(plan('zurückgezahlt', [paid, back, ...others], { name: 'Kistenwerk' }), { ...none, first: 'k', back: 'l', twice: false });
  assert.deepEqual(plan('zurückgezahlt', [paid, back, ...others], { amounts: [23800] }), { ...none, first: 'a', back: 'z', twice: false });
});

test('schon gebucht ist nur, was mit genau diesem Betrag auf Durchlaufende Posten steht', () => {
  const over = { first: line('a', '2026-12-01', 25000), back: line('z', '2026-12-08', -1200), feeCents: 0, twice: false, chargeback: false };
  assert.equal(alreadyPassed(['RE-1008, 238,00 €', 'Durchlaufende Posten (1370), 12,00 €'], over), true);
  assert.equal(alreadyPassed(['Durchlaufende Posten (1370), 13,00 €'], over), false);
  assert.equal(alreadyPassed(['RE-1008, 12,00 €'], over), false);
});

test('erkennt am Satz, dass Geld zurückging, und lässt anderes in Ruhe', () => {
  for (const text of ['Die Schmiede Amboss hat doppelt bezahlt, ich habe es zurücküberwiesen', 'Die Lastschrift vom Turmhost ist geplatzt', 'Die Mühle hat 12 € zu viel überwiesen', 'Es gab eine Rücklastschrift über 238 €', 'Ich habe das Kistenwerk zweimal bezahlt']) assert.equal(meansReturn(text), true, text);
  for (const text of ['Habe ich etwas doppelt bezahlt?', 'Der Beleg ist doppelt', 'Neue Regel: Rücklastschriften sind Kontogebühren', 'Zeig mir die Rücklastschrift', 'Die Schmiede hat bezahlt', 'Der Umsatz ist doppelt, blende ihn aus']) assert.equal(meansReturn(text), false, text);
});
