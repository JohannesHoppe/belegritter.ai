import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asksForMore, commandNames, commands, knownSentence, lookIn } from '../src/core/commands.ts';
import { nextSteps, topics, type Situation } from '../src/core/nextSteps.ts';

const calm: Situation = { mayWrite: true, questions: 0, receipts: 0, inbox: 0, transactionsRead: true, toLink: 0, withoutReceipt: 0, mailbox: false, overdue: 0, today: '2026-12-24' };
const names = (s: Partial<Situation>, last?: Parameters<typeof nextSteps>[1]) => nextSteps({ ...calm, ...s }, last).map((n) => n.command);

test('Vorschläge: das Dringendste zuerst, und immer genug für vier', () => {
  assert.deepEqual(names({ questions: 2, inbox: 1, receipts: 3, overdue: 1 }).slice(0, 4), ['openQuestions', 'uploadReceipts', 'bookReceipts', 'openInvoices']);
  assert.deepEqual(names({}), ['readMonth', 'suggestRules', 'checkBooks']);
  assert.ok(names({ today: '2027-01-08' }).includes('prepareVat'));
  assert.ok(names({ withoutReceipt: 1, mailbox: true }).includes('searchMail'));
});

test('Vorschläge bei „Nur ansehen“ ändern nichts in Lexware', () => {
  const all = names({ mayWrite: false, questions: 1, inbox: 1, receipts: 1, toLink: 1, overdue: 1 }, 'previewReceipts');
  assert.deepEqual(all.filter((n) => commands[n].effect === 'write'), []);
});

test('Vorschläge: nie dasselbe noch einmal, danach das, was meist folgt', () => {
  assert.ok(!names({ receipts: 1 }, 'bookReceipts').includes('bookReceipts'));
  assert.equal(names({}, 'readMonth')[0], 'fetchBwa');
});

test('jeder Vorschlag ist ein Satz, den Belegritter ohne Modell versteht', () => {
  const everything = [...nextSteps({ ...calm, questions: 1, inbox: 1, receipts: 1, transactionsRead: false, toLink: 1, withoutReceipt: 1, mailbox: true, overdue: 1, today: '2027-01-05' }), ...commandNames.flatMap((last) => nextSteps(calm, last))];
  for (const { command } of everything) assert.equal(knownSentence(commands[command].say)?.command, command, command);
});

test('die Hilfe nennt jedes Kommando genau einmal', () => {
  assert.deepEqual(Object.values(topics).flat().sort(), commandNames.filter((n) => n !== 'help').sort());
  for (const text of ['Wie kannst du mir helfen?', 'Was kann ich hier machen?', 'Was kannst du machen?', 'Wie kannst du mir hier helfen?', 'Hilfe']) assert.equal(knownSentence(text)?.command, 'help', text);
});

test('was der Nutzer sehen will, steht im Satz', () => {
  assert.deepEqual(lookIn('Zeig mir die Rechnung RE-1007'), { kind: 'document', newest: false, number: 'RE-1007' });
  assert.deepEqual(lookIn('Zeig mir den Umsatz vom 14.12.2026 über 39,90 €'), { kind: 'transaction', newest: false });
  assert.deepEqual(lookIn('Zeig mir den Beleg zur Zahlung an Turmfunk'), { kind: 'document', newest: false });
  assert.deepEqual(lookIn('Zeig mir die letzte Rechnung von Turmfunk'), { kind: 'document', types: ['purchaseinvoice', 'purchasecreditnote'], newest: true });
  assert.deepEqual(lookIn('Zeig mir das letzte Angebot'), { kind: 'document', types: ['quotation'], newest: true });
  assert.equal(lookIn('Zeig mir die Rechnungen an die Schmiede').types?.[0], 'invoice');
  assert.equal(lookIn('Zeig mir die Belege aus dem letzten Monat').newest, false);
  assert.equal(lookIn('Zeig mir die Belege von 2026').number, undefined);
  assert.equal(lookIn('Zeig mir den Beleg über 1250 €').number, undefined);
  assert.equal(lookIn('Zeig mir den Beleg 20260117').number, '20260117');
});

test('stornierte Rechnungen ansehen ist erlaubt, stornieren nicht', () => {
  assert.equal(asksForMore('Zeig mir die stornierte Rechnung', { command: 'show' }), false);
  assert.equal(asksForMore('Storniere die Rechnung RE-1007', { command: 'show' }), true);
});
