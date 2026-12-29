import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { toReading, type Reading } from '../src/agent/readReceipt.ts';
import { messagesIn } from '../src/agent/ledger.ts';
import { decide } from '../src/core/decide.ts';
import type { Rule } from '../src/core/rules.ts';
import type { PublicApi } from '../src/lexware/publicApi.ts';
import { Live, watchedApi } from '../src/server/live.ts';
import { Chat } from '../src/server/chat.ts';
import { Workbench } from '../src/server/workbench.ts';
import { ChatStore } from '../src/storage/chatStore.ts';
import { FollowUpStore } from '../src/storage/followUpStore.ts';
import { Logbook } from '../src/storage/logbook.ts';
import { NoteStore } from '../src/storage/noteStore.ts';
import { PermissionStore } from '../src/storage/permissionStore.ts';
import { QuestionStore } from '../src/storage/questionStore.ts';
import { RuleStore } from '../src/storage/ruleStore.ts';
import { TextStore } from '../src/storage/textStore.ts';

const answer = {
  art: 'rechnung' as const, lieferant: 'Turmfunk  Telekom\nGmbH', empfaenger: 'Elektro Ritterberg', belegnummer: 'TF-1', datum: '2026-12-01', waehrung: 'EUR', gesamtbetrag: 39.9, ibans: ['DE80 1234 5678 0000 0010 01', 'unleserlich'],
  preiseMitSteuer: false, empfaengerSchuldetSteuer: false, positionen: [{ text: 'Büroanschluss', betrag: 33.53, steuersatz: 19 }],
};
const rule: Rule = { type: 'book', name: 'Telefon', text: 'Turmfunk ist immer Telekommunikation.', when: { suppliers: ['Turmfunk'] }, category: 'Telekommunikation', autonomous: true };
const reading: Reading = toReading(answer, 'Elektro Ritterberg', 'Claude Sonnet 5.6');

test('was ein Modell abliest, wird geprüft übernommen, und Unlesbares bleibt leer', () => {
  assert.deepEqual(reading, { kind: 'invoice', readBy: 'Claude Sonnet 5.6', supplier: 'Turmfunk Telekom GmbH', number: 'TF-1', date: '2026-12-01', grossCents: 3990, ibans: ['DE80123456780000001001'], positions: [{ text: 'Büroanschluss', taxPercent: 19, netCents: 3353 }] });
  const empty = toReading({ ...answer, lieferant: ' ', belegnummer: '', datum: '1.12.26', gesamtbetrag: null, ibans: [], positionen: [] }, 'Elektro Ritterberg', 'Claude Sonnet 5.6');
  assert.equal(toReading({ ...answer, datum: '2026-02-30' }, '', 'm').date, undefined, 'diesen Tag gibt es nicht');
  assert.deepEqual(empty, { kind: 'invoice', readBy: 'Claude Sonnet 5.6', ibans: [], positions: [] });
  assert.deepEqual(toReading({ ...answer, empfaenger: 'Burg Zinne GmbH' }, 'Elektro Ritterberg', 'm').foreignNames, ['Burg Zinne GmbH']);
  assert.equal(toReading({ ...answer, empfaengerSchuldetSteuer: true }, '', 'm').taxOnMe, true);
  assert.deepEqual(toReading({ ...answer, waehrung: 'usd' }, '', 'm').foreign, { currency: 'USD', cents: 3990 });
});

test('Gutschriften sind negativ, gleich wie sie gedruckt sind, und Bonpreise verlieren ihre Steuer', () => {
  for (const sign of [1, -1]) {
    const credit = toReading({ ...answer, art: 'gutschrift', gesamtbetrag: 39.9 * sign, positionen: [{ text: 'Anschluss', betrag: 33.53 * sign, steuersatz: 19 }] }, '', 'm');
    assert.deepEqual([credit.kind, credit.grossCents, credit.positions[0]!.netCents], ['creditNote', -3990, -3353]);
  }
  assert.equal(Math.round(toReading({ ...answer, preiseMitSteuer: true, positionen: [{ text: 'Kaffee', betrag: 1.19, steuersatz: 19 }] }, '', 'm').positions[0]!.netCents), 100);
});

test('auch wenn alles stimmt, bucht er einen abgelesenen Beleg nie von selbst', () => {
  const booked = [1, 2, 3].map((n) => ({ ...reading, id: `alt-${n}`, number: `TF-0${n}${n}`, date: `2026-0${n}-01`, categories: ['Telekommunikation'] }));
  const context = { rules: [rule], booked, today: '2026-12-24' }, { readBy: _, ...own } = reading;
  assert.equal(decide({ ...own, id: 'neu' }, context).action, 'book');
  const decision = decide({ ...reading, id: 'neu' }, context);
  assert.deepEqual([decision.action, decision.questions.map((q) => q.reason), decision.shares.map((s) => s.category)], ['ask', ['readBy'], ['Telekommunikation']]);
});

test('im Protokoll steht, dass die Datei hinausging, aber nicht ihr Inhalt', () => {
  const [sent] = messagesIn([{ role: 'user', content: [{ type: 'file', mediaType: 'application/pdf', data: { type: 'data', data: 'JVBERi0' } }, { type: 'text', text: 'Lies diesen Beleg.' }] }]);
  assert.equal(sent, 'Du und der Belegritter: Die Datei des Belegs, ganz und unverändert.\nLies diesen Beleg.');
});

async function setUp(t: TestContext, { withReader = true, fails = false } = {}) {
  const inbox = await mkdtemp(join(tmpdir(), 'belegritter-')), live = new Live(), mind = { model: 'Claude Sonnet 5.6', company: 'Anthropic' }, sent: { pdfs: number; own: string }[] = [], state = { files: ['d1'], text: 'verschmiert', fails, withReader };
  const stores = { rules: new RuleStore(':memory:'), questions: new QuestionStore(':memory:'), texts: new TextStore(':memory:'), logbook: new Logbook(':memory:'), permissions: new PermissionStore(':memory:') };
  stores.rules.add(rule);
  stores.permissions.set('betrieb', true);
  const row = { id: 'a', voucherType: 'purchaseinvoice', voucherStatus: 'unchecked', voucherDate: '2026-12-01T00:00:00.000+01:00', createdDate: '2026-12-01T00:00:00.000+01:00', updatedDate: '2026-12-01T00:00:00.000+01:00', contactName: 'Turmfunk Telekom GmbH', totalAmount: 39.9, currency: 'EUR', archived: false };
  const workbench = new Workbench({
    ...stores, live, inbox, today: () => '2026-12-24', checkReading: () => {}, loadReading: async () => {}, readFile: async () => state.text, mind, adaptTexts: () => Promise.reject(new Error('Ohne KI.')), page: () => Promise.reject(new Error('Ohne Fenster.')),
    get reader() { return state.withReader ? async (pdfs: Uint8Array[], own: string) => { sent.push({ pdfs: pdfs.length, own }); if (state.fails) throw new Error('Anthropic ist gerade überlastet.'); return reading; } : undefined; },
    api: watchedApi({
      get: async <T>(path: string) => (path === '/profile' ? { companyName: 'Elektro Ritterberg', organizationId: 'betrieb' } : path === '/posting-categories' ? [{ id: 'tele', name: 'Telekommunikation', type: 'outgo' }]
        : path.startsWith('/contacts') ? { content: [], last: true } : path.startsWith('/voucherlist') ? { content: [row], totalPages: 1, last: true } : { voucherStatus: 'unchecked', files: state.files, voucherItems: [] }) as T,
      download: async () => Buffer.from('%PDF-1.4'),
    } as unknown as PublicApi, live),
  });
  await workbench.start();
  const chat = new Chat({ store: new ChatStore(':memory:'), notes: new NoteStore(':memory:'), followUps: new FollowUpStore(':memory:'), workbench, live, mind, today: () => '2026-12-24', assistant: async ({ questions }) => { await questions.send((await questions.list())[0]!.id); return ''; } });
  t.after(async () => { chat.close(); for (const s of Object.values(stores)) s.close(); await rm(inbox, { recursive: true, force: true }); });
  const look = async () => { await workbench.begin({ job: 'bookReceipts' }); return workbench.questions()[0]!; };
  return { workbench, stores, sent, state, look, chat, mind };
}

test('ein schlecht gelesener Beleg: anbieten, einmal senden, als neue Rückfrage vorlegen und sich das merken', async (t) => {
  const { workbench, stores, sent, look, state } = await setUp(t);
  const before = await look();
  assert.deepEqual([before.maySend, before.proposal, sent.length], [true, undefined, 0], 'ohne Ja geht nichts hinaus');
  const { question } = await workbench.readAgain(before.id), [row] = workbench.questions();
  assert.equal(row!.id, question);
  assert.deepEqual([row!.number, row!.maySend, row!.proposal?.map((s) => s.category)], ['TF-1', undefined, ['Telekommunikation']]);
  assert.match(row!.doubts.join(' '), /hat Claude Sonnet 5.6 abgelesen/);
  assert.deepEqual([sent, stores.logbook.list()], [[{ pdfs: 1, own: 'Elektro Ritterberg' }], []]);
  assert.equal((await look()).id, question, 'der nächste Durchgang fragt dasselbe');
  await assert.rejects(workbench.readAgain(before.id), { code: 'settled' });
  await assert.rejects(workbench.readAgain(question!), { code: 'readable' });
  assert.equal(sent.length, 1);
  // Tauscht der Nutzer die Datei, gilt das Abgelesene nicht mehr, und für die neue braucht es ein neues Ja.
  state.files = ['d2'];
  assert.deepEqual([(await look()).maySend, sent.length], [true, 1]);
});

test('das Ja gilt nur für den Anbieter, nach dem gefragt war', async (t) => {
  const { sent, look, chat, mind: using } = await setUp(t);
  await look();
  const ask = () => chat.page().messages.filter((m) => m.state === 'waiting');
  chat.say('Lass ihn ablesen');
  await chat.settled();
  assert.match(ask()[0]!.text, /an Anthropic schicken/);
  Object.assign(using, { model: 'GPT 6', company: 'OpenAI' });
  await chat.answer(ask()[0]!.id, true);
  await chat.settled();
  assert.equal(sent.length, 0);
  assert.match(ask()[0]!.text, /an OpenAI schicken/);
  await chat.answer(ask()[0]!.id, true);
  await chat.settled();
  assert.equal(sent.length, 1);
});

test('nennt der Nutzer die Angaben selbst, geht nichts hinaus, und er sieht, dass sie von ihm stammen', async (t) => {
  const { workbench, sent, look, state } = await setUp(t, { withReader: false });
  const { id, poor } = await look();
  assert.equal(poor, true);
  const { question } = await workbench.tellReceipt(id, { supplier: 'Turmfunk Telekom GmbH', date: '2026-12-01', grossCents: 3990, taxPercent: 19, what: 'Telefon' }), [row] = workbench.questions();
  assert.deepEqual([row!.id, row!.grossCents, row!.poor, sent.length], [question, 3990, undefined, 0]);
  assert.match(row!.doubts.join(' '), /stammen von dir/);
  assert.deepEqual((await workbench.planAnswer(question!, { category: 'Telekommunikation' })).shares.map((s) => [s.category, s.grossCents]), [['Telekommunikation', 3990]]);
  const next = await workbench.tellReceipt(question!, { taxPercent: 0, what: 'Telefon', grossCents: 4090 });
  assert.deepEqual([workbench.questions()[0]!.id, workbench.questions()[0]!.grossCents], [next.question, 4090], 'er darf sich berichtigen');
  // Eine andere Datei ist ein anderer Beleg.
  state.files = ['d2'];
  assert.equal((await look()).poor, true);
});

test('lautet der Beleg auf eine fremde Währung, genügt der abgebuchte Betrag', async (t) => {
  const { workbench, look, state, stores } = await setUp(t, { withReader: false });
  state.text = 'Turmfunk Telekom GmbH\nInvoice\nInvoice number: TF-1\nInvoice date: 2026-12-01\nService  $100.00\nTotal  $100.00';
  const { id, poor } = await look();
  stores.questions.ask({ ...stores.questions.open().find((q) => q.id === id)!.receipt, foreign: { currency: 'USD', cents: 10_000 } }, { action: 'ask', shares: [], questions: [{ reason: 'currency', message: 'Es gilt der abgebuchte Betrag.' }] });
  const [asked] = workbench.questions();
  assert.deepEqual([poor === true && asked!.poor, asked!.foreign?.replace(/\s/g, ' ')], [undefined, '100,00 USD']);
  await workbench.tellReceipt(asked!.id, { grossCents: 9240, taxPercent: 0, what: 'Dienst' });
  const [row] = workbench.questions();
  assert.equal(row!.grossCents, 9240);
  assert.match(row!.doubts.join(' ').replace(/\s/g, ' '), /lautet über 100,00 USD. Du hast mir dafür 92,40 € genannt/);
});

test('scheitert das Ablesen oder ist kein Anbieter eingerichtet, bleibt die Rückfrage, wie sie ist', async (t) => {
  const { workbench, look, state } = await setUp(t, { fails: true });
  const { id } = await look();
  await assert.rejects(workbench.readAgain(id), /überlastet/);
  assert.deepEqual([workbench.questions()[0]!.id, workbench.questions()[0]!.maySend], [id, true]);
  state.withReader = false;
  assert.equal(workbench.questions()[0]!.maySend, undefined);
  await assert.rejects(workbench.readAgain(id), { code: 'aiOff' });
});

test('im Gespräch: Der Assistent darf nur fragen, erst das Ja schickt den Beleg, und danach kommt die Frage zum Buchen', async (t) => {
  const { look, sent, chat } = await setUp(t);
  await look();
  chat.say('Lass Claude den Beleg ablesen');
  await chat.settled();
  const [asked] = chat.page().waiting;
  assert.match(asked!.text, /Darf ich ihn an Anthropic schicken, damit Claude Sonnet 5.6 ihn abliest/);
  assert.equal(sent.length, 0);
  await chat.answer(asked!.id, true);
  await chat.settled();
  assert.equal(sent.length, 1);
  assert.match(chat.page().waiting.at(-1)!.text, /so buchen/);
});

test('was nur aus der Abbuchung stammt, gilt nicht als abgelesen: Nach dem Ja geht der Beleg wirklich hinaus', async (t) => {
  const { workbench, stores, sent, look } = await setUp(t);
  const { id } = await look();
  stores.texts.putReading('a', ['d1'], { kind: 'invoice', supplier: 'Turmfunk Telekom GmbH', grossCents: 3990, ibans: [], positions: [] });
  await workbench.readAgain(id);
  assert.deepEqual([sent.length, workbench.questions()[0]!.number], [1, 'TF-1']);
});
