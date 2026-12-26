import assert from 'node:assert/strict';
import { test } from 'node:test';
import { commands } from '../src/core/commands.ts';
import { nextSteps, type Situation } from '../src/core/nextSteps.ts';

const calm: Situation = { mayWrite: true, questions: 0, receipts: 0, inbox: 0, transactionsRead: true, toLink: 0, withoutReceipt: 0, amazon: false, mailbox: false, overdue: 0, today: '2026-12-24' };
const names = (s: Partial<Situation>, last?: Parameters<typeof nextSteps>[1]) => nextSteps({ ...calm, ...s }, last).map((n) => n.command);

test('Vorschläge: das Dringendste zuerst, und immer genug für vier', () => {
  assert.deepEqual(names({ questions: 2, inbox: 1, receipts: 3, overdue: 1 }).slice(0, 4), ['openQuestions', 'uploadReceipts', 'bookReceipts', 'openInvoices']);
  assert.deepEqual(names({}), ['readMonth', 'suggestRules', 'checkBooks']);
  assert.ok(names({ today: '2027-01-08' }).includes('prepareVat'));
  assert.ok(!names({ today: '2027-01-08', smallBusiness: true }).includes('prepareVat'));
  assert.ok(!names({ smallBusiness: true }, 'readMonth').includes('prepareVat'));
  assert.ok(names({ withoutReceipt: 1, mailbox: true }).includes('searchMail'));
});

test('Vorschläge bei „Nur ansehen“ ändern nichts in Lexware', () => {
  const all = names({ mayWrite: false, questions: 1, inbox: 1, receipts: 1, toLink: 1, overdue: 1 }, 'previewReceipts');
  assert.deepEqual(all.filter((n) => commands[n].effect === 'write'), []);
});

test('Vorschläge: nie dasselbe noch einmal, danach das, was meist folgt', () => {
  assert.ok(!names({ receipts: 1 }, 'bookReceipts').includes('bookReceipts'));
  assert.equal(names({}, 'readMonth')[0], 'fetchBwa');
  assert.ok(!names({ withoutReceipt: 1 }, 'readTransactions').includes('searchAmazon'), 'Amazon nur, wenn dort etwas fehlt');
  assert.ok(names({ withoutReceipt: 1, amazon: true }).includes('searchAmazon'));
});
