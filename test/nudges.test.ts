import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Entry } from '../src/core/books.ts';
import { nudgesFor, type NudgeFacts } from '../src/core/nudges.ts';

const today = '2026-12-26';
const invoice = (id: string, daysOverdue: number, openCents: number) => ({ id, number: `RE-${id}`, daysOverdue, openCents, reminder: 'possible' as const });
const quote = (id: string, status: string, date: string): Entry => ({ id, type: 'quotation', status, name: 'Burg Zinne', number: `AG-${id}`, date, created: `${date}T10:00:00Z`, grossCents: 11900 });
const keys = (facts: Partial<NudgeFacts>) => nudgesFor({ today, invoices: [], sources: [], transactions: [], ...facts }).map((n) => n.key);

test('fragt zuerst nach fehlendem Geld, dann nach Aufträgen ohne Rechnung, dann nach Angeboten ohne Antwort', () => {
  assert.deepEqual(keys({
    invoices: [invoice('1', 8, 5000), invoice('2', 7, 9000)],
    sources: [quote('3', 'open', '2026-12-12'), quote('4', 'accepted', '2026-12-20'), { ...quote('5', 'open', '2026-11-01'), type: 'orderconfirmation' }],
  }), ['overdue:2', 'overdue:1', 'accepted:4', 'unanswered:3']);
});

test('eine Steuer mit festem Termin kommt vor allem anderen', () => {
  assert.deepEqual(keys({ taxes: ['income:2027-03-10'], invoices: [invoice('1', 8, 5000)] }), ['steuerbeleg:income:2027-03-10', 'overdue:1']);
});

test('lässt in Ruhe, was noch läuft, schon erinnert oder längst vergessen ist', () => {
  assert.deepEqual(keys({
    invoices: [invoice('1', 6, 5000), { ...invoice('2', 30, 5000), reminder: 'done' }],
    sources: [quote('3', 'open', '2026-12-13'), quote('4', 'accepted', '2026-08-01'), quote('5', 'open', '2026-08-01')],
  }), []);
});

test('liegt das Geld vermutlich schon auf dem Konto, erinnert er nicht', () => {
  const invoices = [invoice('1', 9, 5000)], paid = { cents: 5000, purpose: '', state: 'open' };
  assert.deepEqual(keys({ invoices, transactions: [paid] }), []);
  assert.deepEqual(keys({ invoices, transactions: [{ cents: 4900, purpose: 'Rechnung RE-1', state: 'suggested' }] }), []);
  assert.deepEqual(keys({ invoices: [{ ...invoices[0]!, receivedCents: 2000 }] }), [], 'auch nicht nach einer Anzahlung');
  assert.deepEqual(keys({ invoices, transactions: [{ ...paid, state: 'assigned' }, { ...paid, cents: -5000 }] }), ['overdue:1'], 'anderes Geld zählt nicht');
});
