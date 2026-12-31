import assert from 'node:assert/strict';
import { test } from 'node:test';
import { outlook, usualMonth, type OutlookGiven } from '../src/core/outlook.ts';

const today = '2026-10-15';
const given = (more: Partial<OutlookGiven> = {}): OutlookGiven => ({ today, cents: 100_000, due: [], regular: [], otherMonthly: 0, income: [], ...more });
const rent = { name: 'Miete', cents: 40_000, every: 1 as const, last: '2026-10-01', next: '2026-11-01', ids: [] };

test('das Geld reicht bis zum Tag vor der Abbuchung, die nicht mehr geht', () => {
  assert.deepEqual(outlook(given({ regular: [rent] })), { until: '2026-12-31', next: 'Miete' });
  assert.deepEqual(outlook(given({ regular: [{ ...rent, cents: 50_000 }] })), { until: '2026-12-31', next: 'Miete' }, 'genau null reicht noch');
});

test('Rechnungen und Steuern zählen an ihrem Tag, Überfälliges heute', () => {
  assert.deepEqual(outlook(given({ due: [{ day: '2026-12-10', cents: 100_001, what: 'Einkommensteuer' }] })), { until: '2026-12-09', next: 'Einkommensteuer' });
  assert.deepEqual(outlook(given({ due: [{ day: '2026-09-01', cents: 100_001, what: 'Großhandel' }] })), { until: '2026-10-14', next: 'Großhandel' });
});

test('ohne Ausgaben reicht es länger als ein Jahr, bei einem Minus ist es schon vorbei', () => {
  assert.deepEqual(outlook(given()), {});
  assert.deepEqual(outlook(given({ cents: -1 })), { until: '2026-10-14' });
});

test('die übrigen Ausgaben verteilen sich über den Monat und zählen offene Rechnungen nicht doppelt', () => {
  assert.equal(outlook(given({ cents: 31_000, otherMonthly: 31_000 })).until, '2026-11-13');
  const bill = { day: '2026-10-20', cents: 31_000, what: 'Großhandel' };
  assert.equal(outlook(given({ cents: 62_000, otherMonthly: 31_000, due: [bill] })).until, '2026-11-30', 'im Oktober ist die Rechnung schon der ganze Monat');
});

test('zahlen die Kunden pünktlich, reicht es länger', () => {
  assert.deepEqual(outlook(given({ regular: [rent], income: [{ day: '2026-11-20', cents: 40_000, what: 'Kunde' }] })), { until: '2026-12-31', next: 'Miete', paid: { until: '2027-01-31', next: 'Miete' } });
  assert.deepEqual(outlook(given({ regular: [rent], income: [{ day: '2026-11-20', cents: 9_000_000, what: 'Kunde' }] })).paid, {});
});

test('der übliche Monat ist der mittlere, ein großer Kauf verzerrt ihn nicht', () => {
  const lines = [['2026-06-01', 100], ['2026-07-05', 100], ['2026-08-05', 9000], ['2026-09-05', 120], ['2026-10-05', 5000]].map(([date, cents]) => ({ date: date as string, cents: -(cents as number) }));
  assert.equal(usualMonth(lines, today, '2026-06-01'), 110, 'der laufende Monat zählt nicht');
  assert.equal(usualMonth([], today, '2026-01-01'), 0, 'nichts ausgegeben');
  assert.equal(usualMonth([{ date: '2026-10-05', cents: -5000 }], today, '2026-09-02'), undefined, 'noch kein ganzer Monat');
});
