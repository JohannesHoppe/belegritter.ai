import { randomUUID } from 'node:crypto';
import type { Page } from 'playwright-core';
import { assignPayments, type Assignment } from '../core/assignPayment.ts';
import type { Entry } from '../core/books.ts';
import { euro } from '../core/decide.ts';
import { describeRule } from '../core/describeRule.ts';
import type { Rule } from '../core/rules.ts';
import { payables } from '../flow/payables.ts';
import { acceptProposal, processReceipts, type Result } from '../flow/processReceipts.ts';
import { proposal, showChange } from '../flow/showReceipts.ts';
import { resolveOpen } from '../lexware/bookVoucher.ts';
import type { PublicApi } from '../lexware/publicApi.ts';
import { readEntries } from '../lexware/readBooks.ts';
import { assignTransaction, checkAccount, NotSignedIn, readTransactions, resolveMovements, type Transaction } from '../lexware/transactions.ts';
import { inEuro } from '../rates/ecb.ts';
import type { Logbook } from '../storage/logbook.ts';
import type { QuestionStore } from '../storage/questionStore.ts';
import type { RuleStore } from '../storage/ruleStore.ts';
import type { TextStore } from '../storage/textStore.ts';
import { Busy, Stopped, type Live } from './live.ts';
import type { Answer, Job, LogRow, Overview, QuestionRow, ReceiptRow, RuleDraft, RuleRow, Stage, TransactionRow } from './protocol.ts';

/** Ein Fehler, dessen Text für den Nutzer gedacht ist. */
export class Refused extends Error {
  readonly code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}

export interface Tools {
  live: Live;
  api: Pick<PublicApi, 'get' | 'put' | 'download'>;
  rules: RuleStore; questions: QuestionStore; logbook: Logbook; texts: TextStore;
  /** Wirft, wenn sich auf diesem Rechner noch keine Belege lesen lassen. */
  checkReading: () => void;
  loadReading: () => Promise<void>;
  readFile: (file: Uint8Array) => Promise<string>;
  translate: (sentence: string) => Promise<Rule>;
  /** Die Seite im Lexware-Fenster. */
  page: () => Promise<Page>;
  today: () => string;
}

const writing: Job[] = ['bookReceipts', 'linkTransactions'];

/** Der Arbeitsplatz hinter der Oberfläche. Er kennt den letzten Stand und führt Aufträge aus, immer nur einen. */
export class Workbench {
  readonly #tools: Tools;
  #company = '';
  #entries: Entry[] = [];
  #receipts = new Map<string, ReceiptRow>();
  #transactions: { transaction: Transaction; match?: Assignment }[] = [];
  #signedIn: Overview['signedIn'] = 'unknown';
  readonly #drafts = new Map<string, Rule>();

  constructor(tools: Tools) { this.#tools = tools; }

  /** Vor der ersten Anzeige: Welcher Betrieb ist das, und was liegt an? */
  start(): Promise<void> {
    return this.#tools.live.exclusive(undefined, async () => {
      this.#company = (await this.#tools.api.get<{ companyName: string }>('/profile')).companyName;
      await this.#refresh();
    });
  }

  /** Geschrieben wird bisher nur im Übungsbetrieb. Jedes andere Konto ist nur zum Lesen da. */
  get stage(): Stage { return this.#company === 'Elektro Ritterberg' ? 'test' : 'read'; }

  overview(): Overview {
    const booked = this.#log().filter((e) => e.outcome === 'done' && 'voucherId' in e);
    const paid = booked.filter((e) => 'after' in e && e.after.status === 'paid').length;
    return {
      stage: this.stage, companyName: this.#company, signedIn: this.#signedIn, canRead: this.#canRead(),
      open: { receipts: this.#waiting().filter((e) => !this.#asked().has(e.id)).length, questions: this.#tools.questions.open().length, transactions: this.#transactions.filter((t) => t.transaction.state !== 'assigned').length },
      done: { receipts: booked.length - paid, transactions: paid },
    };
  }

  receipts(): ReceiptRow[] {
    const asked = this.#asked();
    const waiting = this.#waiting().map((e): ReceiptRow => this.#receipts.get(e.id) ?? asked.get(e.id) ?? {
      id: e.id, supplier: e.name || 'Unbekannter Lieferant', ...(e.number ? { number: e.number } : {}), ...(e.date ? { date: e.date } : {}), ...(e.grossCents > 0 ? { grossCents: e.grossCents } : {}),
      state: 'waiting', shares: [], reason: 'Noch nicht angesehen.',
    });
    return [...waiting, ...[...this.#receipts.values()].filter((r) => r.state === 'booked')];
  }

  questions(): QuestionRow[] {
    return this.#tools.questions.open().map(({ id, askedAt, receipt, decision }) => ({
      id, askedAt, ...facts(receipt), doubts: decision.questions.map((q) => q.message),
      ...(decision.shares.length > 0 && receipt.supplier ? { proposal: shares(decision.shares) } : {}),
    }));
  }

  async answer(id: number, { answer }: Answer): Promise<void> {
    const { live, api, questions, logbook } = this.#tools;
    await live.exclusive('answer', async () => {
      const question = questions.open().find((q) => q.id === id);
      const settled = () => new Refused('settled', 'Diese Frage ist schon erledigt.');
      if (!question) throw settled();
      try {
        if (answer === 'leave') {
          if (!questions.answer(id, { kind: 'leave', device: 'desktop' })) throw settled();
          this.#receipts.set(question.receipt.id, { id: question.receipt.id, ...facts(question.receipt), state: 'left', shares: [], reason: 'Darum kümmerst du dich selbst.' });
          return;
        }
        this.#mustMayWrite();
        const booking = await live.step('local', `Ich buche ${question.receipt.supplier ?? 'den Beleg'}, wie du gesagt hast.`, () => acceptProposal({ api, questions, logbook }, question, 'desktop'));
        if (!booking) throw settled();
        if (booking.outcome !== 'done') throw new Refused('notBooked', `${booking.outcome === 'failed' ? 'Nicht gebucht' : 'Unklar, ob gebucht'}: ${booking.detail}`);
        this.#receipts.set(question.receipt.id, { id: question.receipt.id, ...facts(question.receipt), state: 'booked', shares: shares(question.decision.shares), reason: 'Von dir bestätigt.' });
      } finally {
        live.send({ type: 'changed', what: ['overview', 'questions', 'receipts', 'log'] });
      }
    });
  }

  transactions(): TransactionRow[] {
    return this.#transactions.map(({ transaction: { id, account, date, name, purpose, cents, state }, match }) => ({
      id, account, date, name, purpose, cents, state, ...(match ? { match: { sure: match.kind === 'vouchers' && match.sure, message: match.message } }
        : state === 'suggested' ? { match: { sure: false, message: 'Lexware schlägt hier selbst etwas vor. Nimm es dort an oder lehne es ab.' } } : {}),
    }));
  }

  rules(): RuleRow[] { return this.#tools.rules.list().map(({ id, rule }) => ({ id, text: rule.text, meaning: describeRule(rule) })); }

  async draftRule(text: string): Promise<RuleDraft> {
    const rule = await this.#tools.live.step('local', 'Das Modell auf deinem Rechner übersetzt deine Regel.', () => this.#tools.translate(text));
    const meaning = describeRule(rule);
    const same = this.rules().find((r) => r.meaning === meaning);
    const draft = randomUUID();
    if (!same) this.#drafts.set(draft, rule);
    return { draft, text: rule.text, meaning, ...(same ? { sameAs: same.id } : {}) };
  }

  saveRule(draft: string): RuleRow {
    const rule = this.#drafts.get(draft);
    if (!rule) throw new Refused('unknownDraft', 'Diesen Entwurf gibt es nicht mehr. Schreib die Regel bitte noch einmal.');
    this.#drafts.delete(draft);
    const { id } = this.#tools.rules.add(rule);
    this.#tools.live.send({ type: 'changed', what: ['rules'] });
    return { id, text: rule.text, meaning: describeRule(rule) };
  }

  removeRule(id: number): void {
    const found = this.#tools.rules.list().find((r) => r.id === id);
    if (!found) throw new Refused('unknownRule', 'Diese Regel gibt es nicht mehr.');
    this.#tools.rules.remove(found.id, found.version);
    this.#tools.live.send({ type: 'changed', what: ['rules'] });
  }

  log(): LogRow[] {
    return this.#log().reverse().map((e) => ({
      id: e.id, at: e.at, subject: e.subject, change: showChange(e), reason: e.reason, outcome: e.outcome ?? 'unclear', by: e.trigger.kind, ...(e.detail ? { detail: e.detail } : {}),
    }));
  }

  /** Beginnt den Auftrag und kommt sofort zurück. Wie es ausgeht, steht in den Schritten. */
  begin(job: Job): void {
    if (writing.includes(job)) this.#mustMayWrite();
    const { live } = this.#tools;
    if (live.busy) throw new Busy();
    void live.exclusive(job, async () => {
      try {
        await this.#run(job);
      } catch (error) {
        if (error instanceof NotSignedIn) this.#signedIn = false;
        live.note('local', live.stopping || error instanceof Stopped ? 'Angehalten. Ich mache nichts weiter.' : (error as Error).message.split('\n')[0]!, error instanceof Stopped ? 'done' : 'failed');
      } finally {
        live.send({ type: 'changed', what: ['overview', 'receipts', 'questions', 'transactions', 'log'] });
      }
    });
  }

  #run(job: Job): Promise<void> {
    switch (job) {
      case 'loadReading': return this.#loadReading();
      case 'signIn': return this.#signIn();
      case 'previewReceipts': return this.#receiptsJob(false);
      case 'bookReceipts': return this.#receiptsJob(true);
      case 'readTransactions': return this.#readTransactions().then(() => {});
      case 'linkTransactions': return this.#linkTransactions();
    }
  }

  async #loadReading(): Promise<void> {
    await this.#tools.loadReading();
    this.#tools.live.note('local', 'Die Texterkennung ist da. Ab jetzt lese ich deine Belege auf diesem Rechner.');
  }

  #canRead(): boolean {
    try { this.#tools.checkReading(); return true; } catch { return false; }
  }

  /** Der Nutzer meldet sich selbst an. Belegritter wartet nur, bis das Dashboard zu sehen ist. */
  async #signIn(): Promise<void> {
    const { live } = this.#tools;
    const page = await this.#tools.page();
    await live.step('browser', 'Bitte melde dich im Lexware-Fenster an. Ich warte so lange.', async () => {
      await page.goto('https://app.lexware.de/dashboard/');
      const heading = page.locator('h1').filter({ hasText: /\S/ }).first();
      while (!(page.url().includes('/dashboard') && await heading.isVisible().catch(() => false))) {
        live.mayContinue();
        await page.waitForTimeout(1000);
      }
    });
    await this.#checkAccount(page);
  }

  async #checkAccount(page: Page): Promise<void> {
    await this.#tools.live.step('browser', 'Ich prüfe, ob das richtige Konto angemeldet ist.', () => checkAccount(page, this.#company));
    this.#signedIn = true;
  }

  async #receiptsJob(write: boolean): Promise<void> {
    const { live, api, rules, questions, logbook, texts, today } = this.#tools;
    this.#tools.checkReading();
    if (write) await resolveOpen(api, logbook);
    const readFile = (file: Uint8Array) => live.step('local', 'Ich lese den Text auf dem Beleg.', () => this.#tools.readFile(file));
    const results = await processReceipts({ api, rules, questions, logbook, texts, readFile, today: today() }, {
      write, mayContinue: () => live.mayContinue(),
      report: (result) => {
        const row = receiptRow(result);
        this.#receipts.set(row.id, row);
        live.note('local', `${row.supplier}: ${row.reason}`, result.did === 'booked' && result.booking.outcome !== 'done' ? 'failed' : 'done');
        live.send({ type: 'changed', what: ['receipts', ...(write ? ['questions', 'log'] as const : [])] });
      },
    });
    live.note('local', results.length === 0 ? 'Es gibt keine ungeprüften Belege.' : `Fertig. ${results.length} ${results.length === 1 ? 'Beleg' : 'Belege'} angesehen.`);
    await this.#refresh();
  }

  async #readTransactions(): Promise<Page> {
    const { live, api, texts } = this.#tools;
    const page = await this.#tools.page();
    await this.#checkAccount(page);
    live.mayContinue();
    const all = await live.step('browser', 'Ich lese die Umsätze in Lexware.', () => readTransactions(page));
    live.mayContinue();
    this.#entries = await readEntries(api);
    const open = all.filter((t) => t.state === 'open');
    const matches = assignPayments(open, await payables(this.#entries, (id) => texts.ofVoucher(id), this.#company, inEuro));
    this.#transactions = all.map((transaction) => {
      const match = matches[open.indexOf(transaction)];
      return { transaction, ...(match ? { match } : {}) };
    });
    live.note('local', `${all.length} Umsätze gelesen, ${open.length} ohne Zuordnung.`);
    return page;
  }

  async #linkTransactions(): Promise<void> {
    const { live, api, logbook } = this.#tools;
    const before = await this.#tools.page();
    await this.#checkAccount(before);
    await resolveOpen(api, logbook);
    await resolveMovements(before, logbook);
    const page = await this.#readTransactions();
    for (const row of this.#transactions) {
      const { transaction, match } = row;
      if (match?.kind !== 'vouchers' || !match.sure) continue;
      live.mayContinue();
      try {
        const { outcome, detail } = await live.step('browser', `Ich verknüpfe ${transaction.name} über ${euro(transaction.cents)}.`, () => assignTransaction(page, api, logbook, {
          transaction, voucherIds: match.ids, reason: match.message, trigger: { kind: 'user', device: 'desktop' },
        }));
        if (outcome === 'done') row.transaction = { ...transaction, state: 'assigned' };
        live.note('local', outcome === 'done' ? `Verknüpft und nachgesehen: ${match.message}` : detail, outcome === 'done' ? 'done' : 'failed');
        live.send({ type: 'changed', what: ['transactions', 'overview', 'log'] });
        if (outcome === 'unclear') return live.note('local', 'Ich höre hier auf. Bitte sieh in Lexware nach.', 'failed');
      } catch (error) {
        // Diese eine Zuordnung geht nicht. Die nächste kann trotzdem gehen, solange das Fenster offen ist.
        if (page.isClosed() || error instanceof NotSignedIn) throw error;
        live.note('local', (error as Error).message.split('\n')[0]!, 'failed');
      }
    }
    live.note('local', 'Fertig mit den eindeutigen Umsätzen.');
  }

  async #refresh(): Promise<void> { this.#entries = await readEntries(this.#tools.api); }

  #waiting(): Entry[] {
    return this.#entries.filter((e) => ['purchaseinvoice', 'purchasecreditnote'].includes(e.type) && e.status === 'unchecked' && !['booked', 'left'].includes(this.#receipts.get(e.id)?.state ?? ''));
  }

  /** Belege, zu denen eine Rückfrage offen ist, auch aus einer früheren Sitzung. */
  #asked(): Map<string, ReceiptRow> {
    return new Map(this.#tools.questions.open().map(({ receipt, decision }) => [receipt.id, {
      id: receipt.id, ...facts(receipt), state: 'question', shares: shares(decision.shares), reason: decision.questions.map((q) => q.message).join(' '),
    }]));
  }

  #log() { return this.#tools.logbook.list(); }

  #mustMayWrite(): void {
    if (this.stage === 'read') throw new Refused('readOnly', 'In deinem Konto sehe ich bisher nur nach und ändere nichts.');
  }
}

const shares = (list: { category: string; grossCents: number; taxPercent: number }[]) => list.map(({ category, grossCents, taxPercent }) => ({ category, grossCents, taxPercent }));

const facts = (r: { supplier?: string; number?: string; date?: string; grossCents?: number }) => ({
  supplier: r.supplier ?? 'Unbekannter Lieferant', ...(r.number ? { number: r.number } : {}), ...(r.date ? { date: r.date } : {}), ...(r.grossCents !== undefined ? { grossCents: r.grossCents } : {}),
});

function receiptRow(result: Result): ReceiptRow {
  const { receipt, decision } = result;
  const doubts = decision.questions.map((q) => q.message).join(' ');
  const [state, reason]: [ReceiptRow['state'], string] = result.did === 'booked'
    ? result.booking.outcome === 'done' ? ['booked', `Gebucht: ${proposal(decision)}`] : ['question', result.booking.detail]
    : result.did === 'left' ? ['left', 'Darum kümmerst du dich selbst.']
    : decision.action === 'book' ? ['clear', `Eindeutig: ${proposal(decision)}`] : ['question', doubts];
  return { id: receipt.id, ...facts(receipt), state, shares: shares(decision.shares), reason };
}
