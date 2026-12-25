/** Die Szenarien für Belege aus docs/testszenarien.md im Testkonto: hochladen, von Lexware erkennen lassen, lesen, entscheiden, buchen, zurücklesen. Legt je Lauf 32 Belege an. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, type Browser } from 'playwright-core';
import type { Rule } from '../../src/core/rules.ts';
import { readDocument } from '../../src/documents/readDocument.ts';
import { acceptProposal, processReceipts, type Flow, type Result } from '../../src/flow/processReceipts.ts';
import { readEntries } from '../../src/lexware/readBooks.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { QuestionStore } from '../../src/storage/questionStore.ts';
import { RuleStore } from '../../src/storage/ruleStore.ts';
import { TextStore } from '../../src/storage/textStore.ts';
import { grossCents, receipts, type Receipt } from '../../testdaten/belege.ts';
import { euro, html } from '../../testdaten/erzeugen.ts';
import { rules } from '../../testdaten/regeln.ts';
import { createScans, photograph } from '../../testdaten/scans.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';

const models = process.env.BELEGRITTER_MODELLE ?? new URL('../../data/modelle', import.meta.url).pathname;
// Eigene Lieferanten je Lauf, damit frühere Läufe nicht als Vergleich zählen.
const run = String(Date.now()).slice(-7);
const own = (r: Receipt): Receipt => ({ ...r, number: `${r.number}-${run}`, supplier: { ...r.supplier, name: r.supplier.name.replace(/^(\S+(?: Federkiel)?)/, `$1 ${run}`) } });
const base = (scenario: string) => own(receipts.find((r) => r.scenario === scenario)!);
const from = (scenario: string, name: string, changes: Partial<Receipt> = {}): Receipt => ({ ...base(scenario), scenario: name, number: `${name}-${run}`, ...changes });
const supplier = (name: string) => ({ name: `${name} ${run}`, address: 'Hohlweg 13, 30003 Beispielheim' });

/** Drei gewöhnliche Rechnungen je Lieferant. Erst der Vergleich mit ihnen macht das selbstständige Buchen möglich. */
const history = ['A1', 'A2', 'A3', 'A4'].flatMap((s) => ['08', '09', '10'].map((month) => ({ ...from(s, `${s}V${month}`), date: `2026-${month}-10` })));

const cases: Receipt[] = [
  ...['A1', 'A2', 'A3', 'A4', 'A6', 'B1', 'B2', 'B3', 'B5', 'D1'].map(base),
  from('A1', 'B6', { date: '2026-11-06' }),
  from('A1', 'B7alt', { date: '2023-11-05' }),
  from('A1', 'B7neu', { date: '2027-02-05' }),
  from('D1', 'C1', { supplier: supplier('Gauklerbedarf'), note: '' }),
  from('D1', 'C2', { supplier: supplier('Zwillingsburg'), note: '' }),
  from('A3', 'C3', { positions: [...base('A3').positions, { text: '2 Kaffee', netCents: 588, taxPercent: 19 }] }),
  from('A1', 'C4', { date: '2026-11-07' }),
  from('A1', 'C5', { date: '2026-11-08', recipient: ['Bäckerei Mühlrad', 'Mehlgasse 2', '12345 Musterstadt'] }),
  from('A1', 'C6', { date: '2026-11-09', positions: [{ text: 'Roaming im Ausland', netCents: 3990, taxPercent: 0 }] }),
];

const twins: Rule[] = ['Materialeinkauf', 'Bürobedarf'].map((category) => ({ type: 'book', name: category, text: `Zwillingsburg ist ${category}.`, when: { suppliers: ['Zwillingsburg'] }, category, autonomous: true }));

let api: PublicApi;
let browser: Browser;
let flow: Flow;
const ids = new Map<string, string>();
const scenarioOf = (id: string) => [...ids].find(([, value]) => value === id)![0];

before(async () => {
  api = await openTestAccount();
  const known = new Set((await api.get<{ name: string }[]>('/posting-categories')).map((c) => c.name));
  const missing = [...rules, ...twins].flatMap((r) => (r.type === 'book' && !known.has(r.category) ? [r.category] : []));
  assert.deepEqual(missing, [], 'Diese Kategorien gibt es im Testkonto nicht.');
  const store = new RuleStore(':memory:');
  for (const rule of [...rules, ...twins]) store.add(rule);
  flow = { api, rules: store, questions: new QuestionStore(':memory:'), logbook: new Logbook(':memory:'), texts: new TextStore(':memory:'), readFile: (file) => readDocument(file, models), today: '2026-12-24' };

  browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();
  for (const r of [...history, ...cases]) {
    let source = html(r);
    // Der Betrag ist hundertfach zu hoch, die Positionen stimmen.
    if (r.scenario === 'B6') source = source.replace(`<strong>${euro(grossCents(r))}</strong>`, `<strong>${euro(grossCents(r) * 100)}</strong>`);
    if (r.scenario === 'C4') source += '<style>body{filter:blur(7px)}</style>';
    await page.setContent(source);
    const [file, type, name] = r.scenario === 'C4'
      ? [await photograph(page, 'jpeg'), 'image/jpeg', `${r.number}.jpg`] : [await page.pdf({ format: 'A4' }), 'application/pdf', `${r.number}.pdf`];
    ids.set(r.scenario, (await api.upload(new Uint8Array(file), name, type)).voucherId);
  }
  // B4: dieselbe Rechnung wie A4, noch einmal als Scan.
  const [scan] = await createScans([{ receipt: base('A4'), level: 'sauber' }], Number(run));
  ids.set('B4', (await api.upload(scan!.jpeg, `B4-${run}.jpg`, 'image/jpeg')).voucherId);

  const wanted = new Set(ids.values());
  for (const deadline = Date.now() + 480_000; (await readEntries(api)).filter((e) => wanted.has(e.id) && e.status === 'unchecked').length < wanted.size;) {
    assert.ok(Date.now() < deadline, 'Lexware hat nach acht Minuten nicht alle Belege erkannt.');
    await sleep(5000);
  }
});
after(() => browser?.close());

const go = (scenarios: string[]) => processReceipts(flow, { write: true, only: new Set(scenarios.map((s) => ids.get(s)!)) });
const summary = (results: Result[]) => Object.fromEntries(results
  .map((r) => [scenarioOf(r.receipt.id), [r.did === 'booked' ? r.booking.outcome : r.did, ...r.decision.questions.map((q) => q.reason)].join(' ')] as const).sort(([a], [b]) => a.localeCompare(b)));

test('Vorgeschichte: Neues wird gefragt und nach dem Ja gebucht', async () => {
  const results = await go(history.map((r) => r.scenario));
  assert.deepEqual([...new Set(results.map((r) => r.did))], ['asked'], JSON.stringify(summary(results)));
  for (const question of flow.questions.open()) assert.equal((await acceptProposal(flow, question, 'desktop'))?.outcome, 'done');
});

test('Alltag läuft allein, alles andere wird zur Rückfrage', async () => {
  const results = [...await go(cases.map((r) => r.scenario)), ...await go(['B4'])];
  const { C4: unreadable, ...clear } = summary(results);
  assert.deepEqual(clear, {
    A1: 'done', A2: 'done', A3: 'done', A4: 'done', A6: 'done',
    B1: 'asked amount', B2: 'asked fewComparisons', B3: 'asked fewComparisons', B4: 'asked duplicate', B5: 'asked iban amount', B6: 'asked sum amount', B7alt: 'asked date', B7neu: 'asked date',
    C1: 'asked noRule', C2: 'asked conflict', C3: 'asked private fewComparisons', C5: 'asked recipient', C6: 'asked noTax', D1: 'asked noRule',
  });
  assert.match(unreadable!, /^asked .*incomplete/, 'Unleserliches wird gefragt, nicht geraten');

  const of = (scenario: string) => results.find((r) => scenarioOf(r.receipt.id) === scenario)!;
  assert.deepEqual(of('A4').decision.shares.map((s) => [s.category, s.taxPercent]), [['Materialeinkauf', 19], ['Zeitschriften/Bücher', 7]]);
  const says = (scenario: string) => of(scenario).decision.questions.map((q) => q.message).join(' ');
  assert.match(says('B1'), /1\.900,00.€ ist ungewöhnlich, üblich sind 39,90.€/);
  assert.match(says('C1'), /Für „Kugelschreiber mit Aufdruck, 200 Stück“ .*gibt es noch keine Regel/);
  assert.deepEqual([of('A6').receipt.kind, Math.abs(of('A6').receipt.grossCents!)], ['creditNote', Math.abs(grossCents(base('A6')))]);
  assert.match(says('C2'), /Materialeinkauf.*Bürobedarf|Bürobedarf.*Materialeinkauf/);
  assert.deepEqual([of('B2'), of('B3')].map((r) => [...new Set(r.decision.shares.map((s) => s.category))]), [['Abschluss- und Prüfungskosten'], ['Privat']], 'die Rückfrage bringt den richtigen Vorschlag mit');
});

test('Lexware bestätigt es: Gebuchtes ist offen, Gefragtes unberührt', async () => {
  for (const [scenario, id] of ids) {
    const { voucherStatus } = await api.get<{ voucherStatus: string }>(`/vouchers/${id}`);
    const booked = /^A/.test(scenario);
    assert.ok(booked ? ['open', 'overdue'].includes(voucherStatus) : voucherStatus === 'unchecked', `${scenario}: ${voucherStatus}`);
  }
});
