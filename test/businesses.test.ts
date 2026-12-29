import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Order } from '../src/core/orders.ts';
import { readText } from '../src/core/readText.ts';
import { howPaid } from '../src/core/transfer.ts';
import { readDocument } from '../src/documents/readDocument.ts';
import { textPdf } from '../src/documents/textPdf.ts';
import type { Business } from '../src/practice/business.ts';
import { outgoCategories } from '../src/practice/categories.ts';
import { gross, lines } from '../src/practice/paper.ts';
import { PracticeLexware } from '../src/practice/practiceLexware.ts';
import { Live } from '../src/server/live.ts';
import type { Shown } from '../src/agent/tools.ts';
import { openPractice } from '../src/server/practice.ts';
import { businesses } from '../testdaten/betriebe/alle.ts';

const today = '2026-12-24';

test('jeder Übungsbeleg lässt sich lesen wie ein echter', async () => {
  // Jeder Betrieb wird nur einmal aufgebaut, denn dabei entstehen alle seine Dateien.
  for (const business of Object.values(businesses)) { const lexware = new PracticeLexware({ business, today, read: async () => '' }); for (const told of [...business.booked, ...business.unpaid].map((b) => b.paper).concat(business.waiting, business.inFolder, (business.later ?? []).flatMap((a) => a.papers ?? []))) {
    const paper = lexware.paper(told);
    const text = await readDocument(textPdf(lines(paper, business)), 'ohne-modelle'), read = readText(text, business.company);
    assert.deepEqual([read.supplier, read.number, read.date, read.foreign ?? read.grossCents, read.ibans, read.positions], paper.currency
      ? [paper.supplier, paper.number, paper.date, { currency: paper.currency, cents: gross(paper) }, [], []]
      : [paper.supplier, paper.number, paper.date, gross(paper), paper.iban ? [paper.iban] : [], paper.positions]);
    if (!paper.iban && !paper.currency) assert.equal(howPaid(text), 'paid');
  } }
});

test('gebucht wird im Übungsbetrieb nur auf Kategorien, die es in Lexware gibt', () => {
  for (const [name, { booked, unpaid, rules }] of Object.entries(businesses)) for (const category of [...[...booked, ...unpaid].map((b) => b.category), ...rules.flatMap((r) => (r.type === 'book' ? [r.category] : []))]) assert.ok(outgoCategories.includes(category), `${name}: ${category}`);
});

test('Dollar-Rechnung: Die Abbuchung nennt den Betrag, nach dem Ja steht sie unter § 13b, und die Zahlung hängt daran', async (t) => {
  const live = new Live(), business = businesses['itdienst']!;
  const { workbench, close } = await openPractice({ business, live, visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  // Ohne den vielleicht doppelten Beleg, denn für ihn liest er gleich die Umsätze.
  await workbench.begin({ job: 'bookReceipts', receipts: workbench.receipts().filter((r) => !r.supplier.startsWith('Blechkiste')).map((r) => r.id) });
  const asked = () => workbench.questions().find((q) => q.number === 'PF-30417');
  assert.deepEqual([asked()?.supplier, asked()?.grossCents, asked()?.proposal], ['Pixel Forge Inc.', undefined, undefined]);
  await workbench.begin({ job: 'readTransactions' });
  const now = asked()!;
  assert.equal(now.grossCents, 4170);
  assert.match(now.doubts.join(' '), /45,00 USD\. Abgebucht wurden dafür am 16\.12\.2026 41,70.€, dieser Betrag gilt\. .*§ 13b/);
  const line = () => workbench.transactions().find((l) => l.name === 'Pixel Forge Inc.')!;
  assert.match(line().match!.message, /sobald der Beleg gebucht ist/);
  const category = 'Lizenzen und Konzessionen §13b Drittland', { shares, doubts } = await workbench.planAnswer(now.id, { category });
  assert.deepEqual(shares, [{ category, grossCents: 4170, taxPercent: 19, owed: true }]);
  assert.doesNotMatch(doubts.join(' '), /Umsatzsteuer/, 'mit der Kategorie ist das entschieden');
  await workbench.answer(now.id, { answer: 'book' }, { category });
  const { text } = await workbench.begin({ job: 'linkTransactions' });
  // Was übrig bleibt, nennt er beim Namen, solange es wenige sind.
  const left = workbench.transactions().filter((l) => l.state !== 'assigned');
  assert.ok(left.length > 4 ? text.endsWith('noch offen.') : left.every((l) => text.includes(l.name)), text);
  assert.equal(line().state, 'assigned');
  assert.equal(workbench.receiptsLike((e) => e.number === 'PF-30417')[0]!.status, 'paid');
});

test('nennt ein Lieferant aus Irland keine deutsche Steuernummer, berechnet aber deutsche Steuer, fragt er nach', async () => {
  const business = businesses['ferien']!, paper = business.waiting.find((p) => p.number === 'NW-3307')!;
  const text = await readDocument(textPdf(lines(new PracticeLexware({ business, today, read: async () => '' }).paper(paper), business)), 'ohne-modelle');
  assert.match(readText(text, business.company).doubts?.join(' ') ?? '', /sitzt im Ausland/);
});

test('sieht sich der Assistent neue Belege an, erfährt er auch, was sie zu Steuer und Zahlung sagen', async (t) => {
  let before: Shown[] = [], seen: Shown[] = [];
  const { chat, close } = await openPractice({ business: businesses['ferien']!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0, minds: { assistant: async ({ run }) => { before = await run({ command: 'show', said: '', kind: 'document', name: 'Nestwärme', unseen: true }, 'Suchen'); seen = await run({ command: 'previewReceipts', said: '', unseen: true }, 'Ansehen'); return 'Nestwärme bucht selbst ab.'; } } });
  t.after(close);
  chat.say('Was steht auf der Rechnung von Nestwärme?');
  await chat.settled();
  assert.match(before[0]!.items!.join('\n'), /Nestwärme.*noch nicht gebucht[\s\S]*Auf dem Beleg von Nestwärme.*No VAT ID on file for this host/);
  const told = seen.flatMap((s) => s.items ?? []).filter((line) => line.startsWith('Auf dem Beleg von'));
  assert.ok(told.some((line) => /Nestwärme.*No VAT ID on file for this host\. Will be debited from your account\./.test(line)), told.join('\n'));
  assert.ok(told.some((line) => /Gemeinde Musterstadt.*Abgabe laut Satzung, keine Umsatzsteuer\./.test(line)), told.join('\n'));
  assert.doesNotMatch(chat.page().messages.map((m) => m.text).join(), /debited/);
});

test('fragt jemand, ob er eine neue Rechnung überweisen kann, erfährt der Assistent von der fremden Bankverbindung, auch wenn der Beleg noch nicht gebucht ist', async (t) => {
  const orders: Order[] = [{ command: 'show', said: '', kind: 'document', name: 'Stadtwerke', cents: [253470] }, { command: 'unpaidBills', said: '', name: 'Stadtwerke' }];
  for (const order of orders) {
    let seen: Shown[] = [];
    const { chat, workbench, close } = await openPractice({ business: businesses['baeckerei']!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0, minds: { assistant: async ({ run }) => { seen = await run({ ...order, unseen: true }, 'Nachsehen'); return 'Gut.'; } } });
    t.after(close);
    chat.say('Kann ich die Rechnung der Stadtwerke überweisen?');
    await chat.settled();
    assert.match(seen.flatMap((s) => [s.text, ...s.items ?? []]).join('\n'), /SB-40026.*noch nicht gebucht: .*Vorsicht, möglicher Betrug.*andere Bankverbindung/, order.command);
    assert.ok(workbench.receipts().some((r) => r.number === 'SB-40026' && r.state === 'doubtful'), 'gebucht ist damit nichts');
  }
});

test('alle Bankverbindungen der Übungsbetriebe haben eine richtige Prüfziffer', () => {
  const ibans = [...new Set(JSON.stringify(businesses).match(/DE\d{20}/g))];
  assert.ok(ibans.length > 20);
  assert.deepEqual(ibans.filter((iban) => BigInt(`${iban.slice(4)}1314${iban.slice(2, 4)}`) % 97n !== 1n), []);
});

test('nennt jemand zur Überweisung des Lieferdienstes die Rechnung und dessen Provision, behandelt er sie als Auszahlung', async (t) => {
  const business = businesses['imbiss']!, paper = business.waiting.find((p) => p.number === 'FS-124')!;
  for (const [shown, yes] of [[business, 'Rechnung buchen'], [{ ...business, waiting: [], unpaid: [{ paper, category: 'Prämie/Provision' }] }, 'Auszahlung zuordnen']] satisfies [Business, string][]) {
    const { workbench, chat, close } = await openPractice({ business: shown, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
    t.after(close);
    await workbench.start();
    await chat.order({ command: 'linkPayment', said: '', name: 'Flinke Sohle', cents: [64300], numbers: ['RE-0151', 'FS-124'] });
    const last = chat.page().messages.at(-1)!;
    assert.equal(last.yes, yes, last.text);
    assert.match([last.text, ...last.items ?? []].join(), /357,00.€/);
  }
});

test('zieht ein Kunde die Künstlersozialabgabe ab, bleibt der Rest der Rechnung offen und gilt nicht als Skonto', async (t) => {
  const { workbench, close } = await openPractice({ business: businesses['design']!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  await workbench.begin({ job: 'readTransactions' });
  const paid = workbench.transactions().find((l) => l.name === 'Café Milchschaum')!;
  assert.equal(paid.confirm, 'partial');
  assert.match(paid.match!.message, /1\.021,00.€ von 1\.070,00.€\. Danach sind noch 49,00.€ offen/);
  assert.doesNotMatch(paid.match!.message, /Skonto/);
});
