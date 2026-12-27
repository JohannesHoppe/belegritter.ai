import assert from 'node:assert/strict';
import { test } from 'node:test';
import { doubledReceipts, type ReceiptCard } from '../src/core/doubledReceipts.ts';

const card = (id: string, over: Partial<ReceiptCard> = {}): ReceiptCard => ({ id, type: 'purchaseinvoice', status: 'unchecked', names: ['Turmfunk GmbH'], number: 'TF-0815', created: '2026-12-01', grossCents: 3990, ...over });
const pairs = (...cards: ReceiptCard[]) => doubledReceipts(cards).map(({ drop, keep }) => `${drop.id} neben ${keep.id}`);

test('es bleibt der bezahlte vor dem gebuchten vor dem ungebuchten, sonst der ältere', () => {
  const open = { status: 'open', openCents: 3990 };
  assert.deepEqual(pairs(card('neu', { created: '2026-12-05' }), card('alt')), ['neu neben alt']);
  assert.deepEqual(pairs(card('alt'), card('gebucht', { ...open, created: '2026-12-05' })), ['alt neben gebucht']);
  assert.deepEqual(pairs(card('gebucht', open), card('bezahlt', { status: 'paid', created: '2026-12-05' })), ['gebucht neben bezahlt']);
  assert.deepEqual(pairs(card('a'), card('b', { created: '2026-12-02' }), card('c', { created: '2026-12-03' })), ['b neben a', 'c neben a']);
});

test('was eine Zahlung hat oder sich unterscheidet, ist nie zu löschen', () => {
  const paid = { status: 'paid' };
  assert.deepEqual(pairs(card('a', paid), card('b', paid)), []);
  assert.deepEqual(pairs(card('a', paid), card('b', { status: 'open', openCents: 1000 })), [], 'eine Teilzahlung hängt daran');
  assert.deepEqual(pairs(card('a'), card('b', { status: 'voided' })), []);
  for (const other of [{ grossCents: 3991 }, { number: 'TF-0816' }, { names: ['Rabenpost'] }, { type: 'purchasecreditnote' }]) assert.deepEqual(pairs(card('a'), card('b', other)), [], JSON.stringify(other));
  const { number: _, ...nameless } = card('b');
  assert.deepEqual(pairs(card('a'), nameless), [], 'ohne Nummer ist es nicht sicher');
});
