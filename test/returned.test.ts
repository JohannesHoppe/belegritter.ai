import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Entry } from '../src/core/books.ts';
import { alreadyPassed, planReturn, type ReturnKind } from '../src/core/returned.ts';
import { containsName } from '../src/core/rules.ts';

const line = (id: string, date: string, cents: number, name = 'Mühle Grünwald', purpose = '', more: { state?: string; openCents?: number; account?: string } = {}) => ({ id, account: 'Burgbank', date, cents, name, purpose, state: 'open', ...more });
const invoice = (openCents: number, more: Partial<Entry> = {}): Entry => ({ id: 'r', type: 'invoice', status: 'open', name: 'Mühle Grünwald GmbH', number: 'RE-1008', created: '', grossCents: openCents, openCents, ...more });
type L = ReturnType<typeof line>;
const plan = (kind: ReturnKind, all: L[], { entries = [] as Entry[], matched = [] as string[], amounts = [] as number[], name = '' } = {}) => {
  const found = planReturn({ all, entries, matched: new Set(matched), kind, amounts, fits: (l) => !name || containsName(l.name, name) });
  return 'plan' in found ? { first: found.plan.first.id, back: found.plan.back?.id, voucher: found.plan.voucher?.id, fee: found.plan.feeCents, twice: found.plan.twice } : 'no' in found ? 'no' : found.choose.map((c) => c.id);
};
const paid = line('a', '2026-12-01', 23800), again = line('b', '2026-12-03', 23800), back = line('z', '2026-12-08', -23800);
const none = { voucher: undefined, fee: 0 };

test('doppelt bezahlt: als zu viel gilt die Zahlung ohne Beleg, und die richtige bleibt unberührt', () => {
  assert.deepEqual(plan('twice', [paid, again, back], { matched: ['a'] }), { ...none, first: 'b', back: 'z', twice: true });
  assert.deepEqual(plan('twice', [{ ...paid, state: 'assigned' }, again, back]), { ...none, first: 'b', back: 'z', twice: true });
  assert.deepEqual(plan('twice', [paid, { ...again, id: 'c' }, back], { matched: ['c'] }), { ...none, first: 'a', back: 'z', twice: true });
  assert.deepEqual(plan('twice', [paid, again], { matched: ['a'] }), { ...none, first: 'b', back: undefined, twice: true }, 'noch nicht zurückgezahlt');
  assert.equal(plan('twice', [again]), 'no', 'eine einzelne Zahlung ist nicht doppelt');
});

test('zu viel bezahlt: Der Beleg wird bezahlt, mit und ohne Rückzahlung', () => {
  const big = line('a', '2026-12-01', 25000), rest = line('z', '2026-12-08', -1200);
  assert.deepEqual(plan('tooMuch', [big, rest], { entries: [invoice(23800)] }), { first: 'a', back: 'z', voucher: 'r', fee: 0, twice: false });
  assert.deepEqual(plan('tooMuch', [big], { entries: [invoice(23800)] }), { first: 'a', back: undefined, voucher: 'r', fee: 0, twice: false });
  assert.deepEqual(plan('tooMuch', [{ ...big, state: 'partial', openCents: 1200 }, rest]), { ...none, first: 'a', back: 'z', twice: false }, 'der Beleg ist schon verknüpft');
  assert.deepEqual(plan('tooMuch', [big, rest], { entries: [invoice(23700)] }), { first: 'a', back: undefined, voucher: 'r', fee: 0, twice: false }, 'geht der Rest nicht genau auf, gehört die Rückzahlung nicht dazu');
  assert.equal(plan('tooMuch', [big, rest], { entries: [invoice(23800, { status: 'overdue' })] }) !== 'no', true, 'überfällig ist auch offen');
  assert.equal(plan('tooMuch', [big, rest], { entries: [invoice(23800), invoice(23800, { id: 's' })] }), 'no', 'zwei Belege kämen infrage');
  assert.equal(plan('tooMuch', [big, rest], { entries: [invoice(23800, { type: 'purchaseinvoice' })] }), 'no');
  assert.deepEqual(plan('tooMuch', [line('a', '2026-12-01', -9000, 'Kistenwerk'), line('z', '2026-12-04', 1000, 'Kistenwerk')], { entries: [invoice(8000, { type: 'purchaseinvoice', name: 'Kistenwerk' })] }), { first: 'a', back: 'z', voucher: 'r', fee: 0, twice: false });
});

test('Rücklastschrift: auch wenn nur die Bank dasteht, mit und ohne Gebühr', () => {
  const chargeback = (cents: number) => line('z', '2026-12-08', cents, 'Burgbank', 'Rücklastschrift mangels Deckung');
  assert.deepEqual(plan('chargeback', [paid, chargeback(-23800)], { matched: ['a'] }), { ...none, first: 'a', back: 'z', twice: false });
  assert.equal(plan('chargeback', [{ ...paid, state: 'assigned' }, chargeback(-24300)]), 'no', 'mit Gebühr genügt der Name der Bank nicht');
  const told = { ...chargeback(-24300), purpose: 'Rücklastschrift RE-1008' };
  assert.deepEqual(plan('chargeback', [{ ...paid, purpose: 'RE-1008 danke', state: 'assigned' }, line('x', '2026-12-07', 24000, 'Kistenwerk'), told]), { first: 'a', back: 'z', voucher: undefined, fee: 500, twice: false });
  assert.equal(plan('chargeback', [paid, chargeback(-27000)]), 'no', 'so hoch ist keine Gebühr');
  assert.deepEqual(plan('chargeback', [line('a', '2026-12-01', -5000, 'Turmhost'), line('z', '2026-12-02', 5000, 'Turmhost', 'Rückgabe')]), { ...none, first: 'a', back: 'z', twice: false });
});

test('was nicht zusammengehört, bleibt getrennt, und bei mehreren fragt er', () => {
  assert.equal(plan('twice', [paid, line('z', '2026-12-08', -23800, 'Kistenwerk')]), 'no');
  assert.equal(plan('twice', [paid, { ...back, account: 'PayPal' }]), 'no');
  assert.deepEqual(plan('chargeback', [paid, { ...back, date: '2026-11-30' }]), { ...none, first: 'z', back: 'a', twice: false }, 'die Rückzahlung ist immer die spätere');
  assert.equal(plan('twice', [paid, { ...back, date: '2027-04-01' }]), 'no');
  const bank = line('z', '2026-12-08', -5000, 'Burgbank', 'Rücklastschrift Kistenwerk');
  assert.equal(plan('chargeback', [line('k', '2026-12-02', 5000, 'Kistenwerk'), line('m', '2026-12-07', 5000), bank], { name: 'Mühle Grünwald' }), 'no', 'die Rücklastschrift gehört zu einer anderen Zahlung');
  const ofBank = { ...bank, cents: -5350 };
  assert.deepEqual(plan('chargeback', [line('k', '2026-12-02', 5000, 'Kistenwerk', '', { state: 'assigned' }), line('m', '2026-12-07', 9000, 'Burgbank', 'Umbuchung', { state: 'assigned' }), ofBank]), { first: 'k', back: 'z', voucher: undefined, fee: 350, twice: false }, 'eine andere Zahlung mit dem Namen der Bank ist nicht gemeint');
  const others = [line('k', '2026-12-02', 5000, 'Kistenwerk'), line('l', '2026-12-05', -5000, 'Kistenwerk')];
  assert.deepEqual(plan('chargeback', [paid, back, ...others]), ['z', 'l']);
  assert.deepEqual(plan('chargeback', [paid, back, ...others], { name: 'Kistenwerk' }), { ...none, first: 'k', back: 'l', twice: false });
  assert.deepEqual(plan('chargeback', [paid, back, ...others], { amounts: [23800] }), { ...none, first: 'a', back: 'z', twice: false });
});

test('schon gebucht ist nur, was mit genau diesem Betrag auf Durchlaufende Posten steht', () => {
  const over = { first: line('a', '2026-12-01', 25000), back: line('z', '2026-12-08', -1200), feeCents: 0, twice: false, chargeback: false };
  assert.equal(alreadyPassed(['RE-1008, 238,00 €', 'Durchlaufende Posten (1370), 12,00 €'], over), true);
  assert.equal(alreadyPassed(['Durchlaufende Posten (1370), 13,00 €'], over), false);
  assert.equal(alreadyPassed(['RE-1008, 12,00 €'], over), false);
});

test('eine gemeinsame Jahreszahl verbindet keine zwei Zahlungen', () => {
  const tavern = line('t', '2026-12-07', -11500, 'Weinstube', 'Abendessen 07.12.2026'), hotel = line('h', '2026-12-08', -11900, 'Hotel Schlossblick', 'Zimmer 2026');
  const back = line('z', '2026-12-12', 12400, 'Burgbank', 'Rückgabe Lastschrift 12.12.2026, 124,00');
  assert.equal(plan('chargeback', [tavern, hotel, back]), 'no');
});
