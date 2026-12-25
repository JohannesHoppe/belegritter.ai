import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LexwareError, type PublicApi } from '../src/lexware/publicApi.ts';
import { createReminder, resolveReminders } from '../src/lexware/reminder.ts';
import { Logbook } from '../src/storage/logbook.ts';

const invoice = { voucherStatus: 'open', voucherNumber: 'RE-7', voucherDate: '2026-11-01T00:00:00.000+01:00', dueDate: '2026-11-15T00:00:00.000+01:00', language: 'de', address: { contactId: 'k1', name: 'Zugbrücke GmbH', contactPerson: 'Kim Graben' }, taxConditions: { taxType: 'net' }, totalPrice: { currency: 'EUR' }, relatedVouchers: [] as object[] };

function setUp(over: Partial<typeof invoice> = {}, { openAmount = 71.4, answer = 'ok' as 'ok' | 'refused' | 'lost' | 'broken' | 'vanished' } = {}) {
  const state = structuredClone({ ...invoice, ...over });
  const sent: { path: string; body: Record<string, unknown> }[] = [];
  const api = {
    get: async <T>(path: string) => structuredClone(path.startsWith('/payments/') ? { openAmount } : state) as T,
    post: async <T>(path: string, body: Record<string, unknown>) => {
      sent.push({ path, body });
      atSending.push(logbook.unresolvedReminders().map((e) => [e.invoiceId, e.outcome]));
      if (answer === 'refused') throw new LexwareError('Lexware antwortet mit 406.', 406);
      if (answer === 'lost') throw new Error('Zeitüberschreitung.');
      if (answer === 'broken') throw new LexwareError('Lexware antwortet mit 503.', 503);
      if (answer === 'vanished') return { id: 'm1' } as T;
      state.relatedVouchers.push({ id: 'm1', voucherNumber: 'RE-7_1', voucherType: 'dun' });
      return { id: 'm1' } as T;
    },
  } as unknown as PublicApi;
  let clock = Date.now();
  const logbook = new Logbook(':memory:', () => new Date(clock));
  const atSending: unknown[] = [];
  const go = () => createReminder(api, logbook, { invoiceId: 'r1', today: '2026-12-24', trigger: { kind: 'user', device: 'desktop' } });
  return { api, state, sent, logbook, go, atSending, wait: (minutes: number) => { clock += minutes * 60_000; return clock; } };
}

test('Zahlungserinnerung: nur der offene Betrag, ohne neue Umsatzsteuer, und nie eine zweite', async () => {
  const { sent, logbook, go, atSending } = setUp();
  assert.equal((await go()).outcome, 'done');
  assert.deepEqual(atSending, [[['r1', undefined]]], 'die Absicht steht im Logbuch, bevor etwas hinausgeht');
  const { path, body } = sent[0]!;
  assert.equal(path, '/dunnings?precedingSalesVoucherId=r1');
  const [item] = body['lineItems'] as { unitPrice: object }[];
  assert.deepEqual(item!.unitPrice, { currency: 'EUR', netAmount: 71.4, taxRatePercentage: 0 });
  assert.deepEqual(body['address'], { contactId: 'k1', name: 'Zugbrücke GmbH' });
  assert.match(String(body['introduction']), /RE-7 vom 01\.11\.2026 war am 15\.11\.2026 fällig\. Offen sind noch 71,40/);
  assert.equal(logbook.list()[0]!.outcome, 'done');
  await assert.rejects(go(), /schon eine mit der Nummer RE-7_1/);
  assert.equal(sent.length, 1);
  logbook.close();
});

test('Zahlungserinnerung: Rechnung mit Bruttopreisen', async () => {
  const { sent, logbook, go } = setUp({ taxConditions: { taxType: 'gross' } });
  await go();
  assert.deepEqual((sent[0]!.body['lineItems'] as { unitPrice: object }[])[0]!.unitPrice, { currency: 'EUR', grossAmount: 71.4, taxRatePercentage: 0 });
  logbook.close();
});

test('Zahlungserinnerung: abgelehnt, bevor etwas geschrieben wird', async () => {
  const cases: [ReturnType<typeof setUp>, RegExp][] = [
    [setUp({ voucherStatus: 'paid' }), /nicht mehr offen/], [setUp({}, { openAmount: 0 }), /nicht mehr offen/], [setUp({ dueDate: '2026-12-24T00:00:00.000+01:00' }), /noch nicht überfällig/],
    [setUp({ totalPrice: { currency: 'USD' } }), /nicht auf Euro/], [setUp({ language: 'en' }), /nicht auf Deutsch/],
  ];
  for (const [{ go, sent, logbook }, why] of cases) {
    await assert.rejects(go(), why);
    assert.deepEqual([sent.length, logbook.list().length], [0, 0]);
    logbook.close();
  }
});

test('Zahlungserinnerung: Absage ist gescheitert, Schweigen ist unklar und klärt sich später', async () => {
  const refused = setUp({}, { answer: 'refused' });
  assert.equal((await refused.go()).outcome, 'failed');
  refused.logbook.close();
  const lost = setUp({}, { answer: 'lost' });
  assert.equal((await lost.go()).outcome, 'unclear');
  lost.state.relatedVouchers.push({ id: 'm1', voucherType: 'dun' });
  await resolveReminders(lost.api, lost.logbook);
  assert.equal(lost.logbook.list()[0]!.outcome, 'done');
  assert.equal(lost.sent.length, 1);
  lost.logbook.close();
});

test('Zahlungserinnerung: solange offen ist, ob die erste ankam, geht keine zweite hinaus', async () => {
  for (const answer of ['lost', 'broken', 'vanished'] as const) {
    const { api, go, sent, logbook, wait } = setUp({}, { answer });
    assert.equal((await go()).outcome, 'unclear', answer);
    await resolveReminders(api, logbook, wait(9));
    await assert.rejects(go(), /blieb offen, ob es geklappt hat/);
    assert.equal(sent.length, 1);
    await resolveReminders(api, logbook, wait(2));
    assert.equal(logbook.list()[0]!.outcome, 'failed', 'nach zehn Minuten kommt nichts mehr');
    await go();
    assert.equal(sent.length, 2);
    logbook.close();
  }
});
