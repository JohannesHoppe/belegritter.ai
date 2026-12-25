import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LexwareError, type PublicApi } from '../src/lexware/publicApi.ts';
import type { ReminderWish } from '../src/core/reminder.ts';
import { reminderIn, writeReminder } from '../src/core/reminder.ts';
import { createReminder, planReminder, readLetters, resolveReminders, type ReminderPlan } from '../src/lexware/reminder.ts';
import { Logbook } from '../src/storage/logbook.ts';

const invoice = { voucherStatus: 'open', voucherNumber: 'RE-7', voucherDate: '2026-11-01T00:00:00.000+01:00', dueDate: '2026-11-15T00:00:00.000+01:00', language: 'de', address: { contactId: 'k1', name: 'Zugbrücke GmbH', contactPerson: 'Kim Graben' }, taxConditions: { taxType: 'net' }, totalPrice: { currency: 'EUR' }, relatedVouchers: [] as object[] };

function setUp(over: Partial<typeof invoice> = {}, { openAmount = 71.4, answer = 'ok' as 'ok' | 'refused' | 'lost' | 'broken' | 'vanished' } = {}) {
  const state = structuredClone({ ...invoice, ...over });
  const letters = new Map<string, object>([['alt', { title: 'Zahlungserinnerung', voucherDate: '2026-12-01T00:00:00.000+01:00' }]]);
  const sent: { path: string; body: Record<string, unknown> }[] = [];
  const api = {
    get: async <T>(path: string) => structuredClone(path.startsWith('/payments/') ? { openAmount } : path.startsWith('/dunnings/') ? letters.get(path.slice(10)) : state) as T,
    post: async <T>(path: string, body: Record<string, unknown>) => {
      sent.push({ path, body });
      atSending.push(logbook.unresolvedReminders().map((e) => [e.invoiceId, e.outcome]));
      if (answer === 'refused') throw new LexwareError('Lexware antwortet mit 406.', 406);
      if (answer === 'lost') throw new Error('Zeitüberschreitung.');
      if (answer === 'broken') throw new LexwareError('Lexware antwortet mit 503.', 503);
      if (answer === 'vanished') return { id: 'm1' } as T;
      const id = `m${letters.size + 1}`;
      letters.set(id, body);
      state.relatedVouchers.push({ id, voucherNumber: `RE-7_${letters.size}`, voucherType: 'dun' });
      return { id } as T;
    },
  } as unknown as PublicApi;
  let clock = Date.now();
  const logbook = new Logbook(':memory:', () => new Date(clock));
  const atSending: unknown[] = [];
  const plan = (wish: ReminderWish = { kind: 'reminder', feeCents: 0 }) => planReminder(api, 'r1', wish, '2026-12-24');
  const create = (p: ReminderPlan) => createReminder(api, logbook, { plan: p, today: '2026-12-24', trigger: { kind: 'user', device: 'desktop' } });
  const go = async (wish?: ReminderWish) => create(await plan(wish));
  return { api, state, sent, logbook, go, plan, create, atSending, wait: (minutes: number) => { clock += minutes * 60_000; return clock; } };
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
  await assert.rejects(go(), /schon etwas: Zahlungserinnerung vom 24\.12\.2026\. Der nächste Schritt wäre eine Mahnung/);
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

test('Mahnung: Gebühr und Frist, nach einer Erinnerung, und jede weitere zählt hoch', async () => {
  const { sent, logbook, go, api } = setUp({ relatedVouchers: [{ id: 'alt', voucherType: 'dun' }] });
  const wish: ReminderWish = { kind: 'dunning', feeCents: 500, payUntil: '2027-01-07' };
  assert.equal((await go(wish)).outcome, 'done');
  const { title, introduction, lineItems } = sent[0]!.body as { title: string; introduction: string; lineItems: { name: string; unitPrice: object }[] };
  assert.equal(title, 'Mahnung');
  assert.match(introduction.replace(/\s/g, ' '), /Trotz unseres Schreibens vom 01\.12\.2026 sind noch 71,40 € offen\. Dazu kommt eine Mahngebühr von 5,00 €\. Bitte überweisen Sie 76,40 € bis zum 07\.01\.2027\./);
  assert.deepEqual(lineItems.map((i) => [i.name, i.unitPrice]), [['Offener Betrag aus Rechnung RE-7', { currency: 'EUR', netAmount: 71.4, taxRatePercentage: 0 }], ['Mahngebühr', { currency: 'EUR', netAmount: 5, taxRatePercentage: 0 }]]);
  assert.equal((await go(wish)).outcome, 'done');
  assert.equal(sent[1]!.body['title'], '2. Mahnung');
  assert.equal((await readLetters(api, 'r1')).length, 3);
  assert.deepEqual(logbook.list().map((e) => 'invoiceId' in e && [e.feeCents, e.known?.length]), [[500, 1], [500, 2]]);
  await assert.rejects(go({ ...wish, feeCents: 7141 }), /höher als der offene Betrag/);
  logbook.close();
});

test('Mahnung: Kam seit dem Zeigen etwas dazu, geht nichts hinaus, und ein altes Schreiben gilt nicht als neues', async () => {
  const wish: ReminderWish = { kind: 'dunning', feeCents: 0, payUntil: '2027-01-07' };
  const changed = setUp(), plan = await changed.plan(wish);
  changed.state.relatedVouchers.push({ id: 'alt', voucherType: 'dun' });
  await assert.rejects(changed.create(plan), /inzwischen etwas geändert/);
  assert.equal(changed.sent.length, 0);
  const lost = setUp({ relatedVouchers: [{ id: 'alt', voucherType: 'dun' }] }, { answer: 'lost' });
  assert.equal((await lost.go(wish)).outcome, 'unclear');
  await resolveReminders(lost.api, lost.logbook, lost.wait(11));
  assert.equal(lost.logbook.list()[0]!.outcome, 'failed');
  for (const { logbook } of [changed, lost]) logbook.close();
});

test('Art, Gebühr und Frist stehen im Satz', () => {
  for (const [text, wish] of [
    ['Erinnere die Schmiede Amboss an ihre Rechnung', { kind: 'reminder', feeCents: 0 }],
    ['Erinnere die Schmiede, sie soll bis zum 10.1. zahlen', { kind: 'reminder', feeCents: 0, payUntil: '2027-01-10' }],
    ['Mahn die Schmiede Amboss', { kind: 'dunning', feeCents: 0, payUntil: '2027-01-07' }],
    ['Mahn die Schmiede Amboss mit 5 € Gebühr', { kind: 'dunning', feeCents: 500, payUntil: '2027-01-07' }],
    ['Mahnung über 119,00 € an die Schmiede, Mahngebühr 7,50 €, Frist eine Woche', { kind: 'dunning', feeCents: 750, payUntil: '2026-12-31' }],
    ['Mahn RE-7 ohne Gebühr, innerhalb von 10 Tagen', { kind: 'dunning', feeCents: 0, payUntil: '2027-01-03' }],
    ['Mahnung an die Mühle bis 31.12.2026', { kind: 'dunning', feeCents: 0, payUntil: '2026-12-31' }],
    ['Mahn die Schmiede, die ist seit 30 Tagen überfällig', { kind: 'dunning', feeCents: 0, payUntil: '2027-01-07' }],
  ] as const) assert.deepEqual(reminderIn(text, '2026-12-24'), wish, text);
  for (const text of ['Mahn die Schmiede mit Gebühr', 'Mahn die Schmiede bis zum 31.2.', 'Mahn die Schmiede bis zum 1.12.2026']) assert.ok('unclear' in reminderIn(text, '2026-12-24'), text);
  assert.match(writeReminder({ kind: 'dunning', feeCents: 0, payUntil: '2027-01-07' }, { number: 'RE-7', date: '2026-11-01', due: '2026-11-15', openCents: 100, earlier: [] }).introduction, /Bisher sind noch/);
});
