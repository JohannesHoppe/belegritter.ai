import { CustomerAbroad } from '../src/lexware/salesDraft.ts';
import type { CompanyFacts } from '../src/core/companyFacts.ts';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import type { Assistant, OpenWork, Past, Shown, Steps, Turn } from '../src/agent/assistant.ts';
import type { Nudge } from '../src/core/nudges.ts';
import { LimitReached, NoAnswer } from '../src/agent/ledger.ts';
import { LexwareError } from '../src/lexware/publicApi.ts';
import type { SalesTexts, SalesWish } from '../src/core/salesDraft.ts';
import { agrees, commands, type CommandName } from '../src/core/commands.ts';
import type { NamedItemsWish } from '../src/core/applyItems.ts';
import type { Order } from '../src/core/orders.ts';
import type { ReturnKind } from '../src/core/returned.ts';
import type { Rule } from '../src/core/rules.ts';
import type { StandingWish } from '../src/core/standing.ts';
import { noMeals } from '../src/core/mealAllowance.ts';
import { noTrip } from '../src/core/trip.ts';
import type { Entry } from '../src/core/books.ts';
import type { Target } from '../src/core/carryForward.ts';
import type { Differs, Source } from '../src/lexware/carryForward.ts';
import type { Template } from '../src/lexware/salesDraft.ts';
import type { DraftChange } from '../src/lexware/changeDraft.ts';
import type { OwnPayment } from '../src/lexware/payPrivately.ts';
import type { ReceiptPair } from '../src/core/doubledReceipts.ts';
import type { DoubledReceipt } from '../src/lexware/deleteReceipt.ts';
import type { DraftView, Lack } from '../src/lexware/finishDraft.ts';

const doubledCard = { type: 'purchaseinvoice', status: 'unchecked', names: ['Rabenpost Kurier GmbH'], created: '2026-12-10' };
import type { ContactFacts } from '../src/core/contactFacts.ts';
import type { ContactEdit, NewContact } from '../src/lexware/editContact.ts';
import type { ContactCard } from '../src/core/doubledContacts.ts';
import { findDoubles } from '../src/core/doubled.ts';
import type { Transaction } from '../src/lexware/transactions.ts';
import { onlyCompanyCar } from '../src/core/decide.ts';
import { bySupplier, Chat, steady, usualLines, type ChatTask, type Hints } from '../src/server/chat.ts';
import type { TransferRow } from '../src/flow/transfers.ts';
import { Live } from '../src/server/live.ts';
import type { LogRow, MailSetup, NewJob, Stage } from '../src/server/protocol.ts';
import { readOnlyText, Refused, type Outcome, type Workbench } from '../src/server/workbench.ts';
import { ChatStore } from '../src/storage/chatStore.ts';
import { FollowUpStore } from '../src/storage/followUpStore.ts';
import { NoteStore } from '../src/storage/noteStore.ts';
import { testFolder } from './fixtures/testFolder.ts';

const invoice = (id: string, customer: string, daysOverdue: number) => ({ id, customer, number: `RE-${id}`, openCents: 11900, grossCents: 11900, daysOverdue, reminder: 'possible' as const });

/** Ein Auftrag ohne die Worte des Nutzers. */
type Frozen<T> = T extends object ? { readonly [K in keyof T]: Frozen<T[K]> } : T;
type Wanted = Order extends infer O ? O extends Order ? Frozen<Omit<O, 'said'>> : never : never;

/** Ein Gespräch vor einem gespielten Arbeitsplatz. Der merkt sich nur, was er tun sollte. */
const textOf = (past: Past) => ('steps' in past ? JSON.stringify(past.steps) : past.text);
function setUp(t: TestContext, { period = false, overYear = false, smallBusiness = false, noPrivate = '', twice = false, inbox = 0, trusted = true, perhapsBooked = undefined as string | undefined, doubts = [] as object[], receipts = [] as object[], lines = undefined as object[] | undefined, mailState = 'on' as MailSetup['state'], stage = 'work' as Stage, patienceMs = 1, path = ':memory:', outcome = { ok: true, stopped: false, text: 'Fertig. 2 Belege angesehen.', problems: [] } as Outcome, drafts = new Set<string>(), namelessQuote = false, openQuote = false, log = [] as Partial<LogRow>[], payees = ['Tankstelle am Burgtor', 'Tankstelle am Burgtor', 'Kistenwerk'], reports = undefined as (() => never) | undefined, price = (): number => 9000, mailTo = ['kunde@beispiel.invalid'], no = '', choices = false, transactionsRead = false, onlyBack = false, inCash = undefined as { date: string; cents: number } | undefined, noEInvoice = false, forRules = [] as string[], drafted = [] as boolean[], lacking = undefined as Lack | undefined, assistant = undefined as Assistant | undefined, hints = undefined as Hints | undefined, goOn = undefined as (() => void) | undefined } = {}) {
  const did: string[] = [], adapted: string[] = [];
  const live = new Live();
  let finish = () => {}, facts: CompanyFacts | undefined;
  const workbench = {
    stage, smallBusiness, limitNotice: (cents: number) => (smallBusiness && cents > 0 ? 'Damit kommst du über die Grenze.' : undefined), taxFree: smallBusiness, get companyFacts() { return facts; },
    rereadCompany: async () => { facts = { legalForm: did.includes('reread') ? 'Gesellschaft mit beschränkter Haftung (GmbH)' : 'Einzelunternehmen', profit: 'cash' }; did.push('reread'); }, freshen: async () => {}, questions: () => doubts, receipts: () => receipts, justBooked: () => [], remarks: () => ['Bei Zahlung bis 24.12.2026 abzüglich 2 % Skonto'], transactions: () => lines ?? (transactionsRead || did.includes('readTransactions') ? [{ id: 'u9', name: 'Mühle Grünwald', date: '2026-12-20', purpose: 'Anzahlung', cents: 5000, state: 'open', confirm: 'link', match: { sure: false, message: 'Bezahlt RE-1008.' } }] : []),
    confirmTransaction: async (id: string, shown: string) => { did.push(`confirm ${id} ${shown}`); if (!outcome.ok) throw new Refused('notBooked', outcome.text); },
    unbooked: 2,
    situation: () => ({ mayWrite: stage !== 'read', questions: 1, receipts: 2, inbox, transactionsRead: true, toLink: 0, withoutReceipt: 0, mailbox: false, overdue: 0, today: '2026-12-24' }),
    documentsLike: (fits: (entry: object, alsoCalled: string) => boolean) => [
      { id: 'd1', type: 'purchaseinvoice', status: 'open', name: 'Turmfunk', number: 'TF-20', date: '2026-12-02', grossCents: 3990 },
      { id: 'd2', type: 'invoice', status: 'draft', name: 'Schmiede Amboss', number: 'RE-1007', date: '2026-11-20', grossCents: 11900 },
      ...(openQuote ? [{ id: 'd9', type: 'quotation', status: 'open', name: 'Ziegelei Torhaus', number: 'AG-90', date: '2026-12-01', grossCents: 7000 }] : []),
      { id: 'd5', type: 'invoice', status: 'open', name: 'Mühle Grünwald', number: 'RE-1008', date: '2026-11-10', grossCents: 23800, openCents: 23800 },
      { id: 'b4', type: 'purchaseinvoice', status: 'overdue', name: 'Baumarkt Zinne', number: 'BZ-1', date: '2026-12-11', grossCents: 2500, openCents: 2500 },
      { id: 'd3', type: 'purchaseinvoice', status: 'paid', name: 'Turmfunk', number: 'TF-19', date: '2026-11-02', grossCents: 4760 },
      { id: 'd4', type: 'purchaseinvoice', status: 'paid', name: 'Sammellieferant', number: 'K-3', date: '2026-10-02', grossCents: 700 },
    ].filter((e) => fits(e, e.id === 'd4' ? 'Kistenwerk' : '')),
    transactionsLike: (fits: (line: object) => boolean) => [{ id: 'u1', name: 'Turmfunk', purpose: 'TF-20', date: '2026-12-05', cents: -3990 }, { id: 'u2', name: 'Burgbank', purpose: 'Kontoführung', date: '2026-12-01', cents: -890 }].filter(fits),
    overview: () => ({ companyName: 'Elektro Ritterberg', open: { receipts: 1, questions: 1, transactions: 0, left: 0 }, toPay: { count: 0, cents: 0, names: [], rests: [], untraced: [] }, transactionsRead: true, missing: [], late: { rows: [] }, paidTwice: [] }),
    handover: (month: string) => ({ count: 4, todos: [{ kind: 'unchecked', message: '2 Belege sind noch nicht gebucht.', items: [] }], ...(month === '2026-10' ? { earlier: { at: '2026-11-03T10:00:00Z', unclear: false } } : {}) }),
    reports: reports ?? (() => ({ export: { month: '2026-11', files: ['/Belege/steuerberater/November.zip'], count: 3, expected: 4 }, invoices: [invoice('1', 'Mühle Grünwald', 12), invoice('2', 'Schmiede Amboss', 3)], months: [] })),
    begin: (order: NewJob) => { did.push(`${order.job} ${order.month ?? ''}${'onlyAsk' in order ? 'nur fragen' : ''}`.trim()); return new Promise<Outcome>((resolve) => { finish = () => resolve(outcome); }); },
    splittable: (amounts: number[], fits: (line: object) => boolean) => payees.map((name, i) => ({ id: `u${i + 1}`, name, date: i === 1 ? '2026-12-20' : '2026-12-14' }))
      .map(({ id, ...line }) => ({ id, line: { ...line, purpose: 'Karte', cents: -10000 }, partCents: amounts[0]!, wholeCents: 10000, ...(id === 'u2' ? { no: 'Lexware schlägt selbst etwas vor.' } : {}) })).filter((s) => fits(s.line)),
    assignedTo: (fits: (line: object) => boolean) => payees.map((name, i) => ({ id: `u${i + 1}`, name, date: i === 1 ? '2026-12-20' : '2026-12-14', purpose: 'Karte', cents: -10000 })).filter(fits),
    viewAssigned: async () => ['Privatentnahmen allgemein (2100), 100,00 €'],
    planLink: (_: string, ids: string[], discount: boolean) => (ids.length > 1 ? { leftCents: 0, discountCents: 0 } : discount ? { leftCents: 0, discountCents: 18800 } : { leftCents: 18800, discountCents: 0, maybeDiscount: true }), linkPayment: async (id: string, vouchers: string[], { leftCents, discountCents }: { leftCents: number; discountCents: number }) => { did.push(`link ${id} ${vouchers.join('+')} ${leftCents}${discountCents ? ` Skonto ${discountCents}` : ''}`); },
    release: async (id: string, was: string[]) => { did.push(`release ${id} ${was.length}`); },
    names: async () => { if (no === 'names') throw new Error('Lexware antwortet nicht.'); return [{ name: 'Burg Zinne' }]; },
    contactCards: async () => [card('70004', 'Kistenwerk'), card('70005', 'Kistenwerk GmbH'), card('70006', 'Rabenpost'), card('70007', 'Sammellieferant'), card('70008', 'Sammellieferant'), card('10009', 'Burg Zinne', { roles: ['customer'] }), card('70009', 'Burg Zinne'), card('70010', 'Turmfunk', { archived: true })],
    planContactEdit: async (id: string, facts: ContactFacts) => ({ id, name: 'Rabenpost', changes: facts.email === 'alt@rabenpost.example' ? [] : [`E-Mail: ${facts.email} (bisher alt@rabenpost.example)`], hints: [], body: {} }),
    planNewContact: async ({ name, role, person }: NewContact, facts: ContactFacts) => (name === 'Turmfunk' ? { exists: card('70010', name, { archived: true }) } : { name, changes: [`${person ? 'Person' : 'Firma'}: ${name}, als ${role}`, ...(facts.address ? [`Rechnungsadresse: ${facts.address.street}`] : [])], hints: [], body: {} }),
    saveContact: async ({ id, name, changes }: ContactEdit) => { did.push(`contact ${id ?? 'neu'} ${name}: ${changes.join('; ')}`); return id ?? 'k-neu'; },
    imprint: async (site: string, name: string) => { did.push(`imprint ${site}`); return { address: { street: 'Am Wall 3', zip: '12345', city: 'Zinnstadt' }, owner: `${name} GmbH`, others: [], host: 'gasthof.example' }; },
    viewTemplate: async ({ id, kind }: Pick<Template, 'id' | 'kind'>, wish?: NamedItemsWish): Promise<Template> => ({ ...(wish ? { changes: { wish, said: ['Schleifen: Menge 5 statt 1'] } } : {}), id, kind, number: 'RE-1007', customer: 'Schmiede Amboss', date: '2026-11-20', grossCents: 11900, lines: ['1 Stunde Schleifen in Hamburg: 100,00 €'], totals: ['Netto 100,00 €', '19 % Umsatzsteuer 19,00 €'], ...(period ? { period: true as const } : {}), city: 'Hamburg', texts: { introduction: 'Hallo Karl,', remark: 'Danke!', items: [{ name: 'Schleifen in Hamburg' }] } }),
    adaptTexts: async (_template: Template, to: string, toCity?: string) => { adapted.push(`${to}, ${toCity}`); return { remark: 'Danke!', items: [{ name: `Schleifen in ${toCity}` }], left: ['introduction' as const] }; },
    draftLikeLast: async ({ id }: Template, contact: { id: string; name: string }, texts: SalesTexts) => { did.push(`like ${id} ${contact.id} ${contact.name}`); adapted.push(JSON.stringify(texts)); if (no === 'entwurf') throw new Error('Lexware antwortet nicht.'); return { id: 'neu1' }; },
    countDocuments: async (ids: string[]) => new Map(ids.map((id) => [id, id === 'c70005' ? 3 : 0])),
    archiveContacts: async (contacts: ContactCard[], back: boolean) => { did.push(`archive ${contacts.map((c) => c.number).join()} ${back}`); return outcome.ok ? { done: contacts.length } : { done: 0, problem: outcome.text }; },
    doubles: (fits: (line: object) => boolean, loose: boolean) => findDoubles([twin('h1', 'assigned', 'Miete'), twin('h2', 'open', 'Miete'), ...(loose ? [twin('h3', 'open', 'Miete Dezember')] : []), ...(no ? [twin('h4', 'assigned', 'Miete')] : [])].filter((l) => no !== 'einzeln' || l.id === 'h2').filter((l) => no !== 'fest' || l.state === 'assigned').filter(fits), loose),
    unassigned: (fits: (line: object) => boolean) => [twin('h2', 'open', 'Miete')].filter(fits),
    hideTransactions: async (rows: { hide: { id: string }; keep?: { id: string } }[]) => { did.push(`hide ${rows.map((r) => `${r.hide.id}<${r.keep?.id ?? ''}`).join()}`); return outcome.ok ? { done: rows.length } : { done: 1, problem: outcome.text }; },
    hiddenTransactions: async () => [{ ...twin('h9', 'open', 'Miete'), hidden: 'yes' }],
    showAgain: async ({ id }: { id: string }) => { did.push(`showAgain ${id}`); },
    ...(noPrivate ? { noPrivate } : {}), privatelyPaid: async () => (twice ? [{ id: 'd9', type: 'purchaseinvoice', status: 'paid', name: 'Burgbank', number: 'BB-9', date: '2026-11-02', grossCents: 890 }] : []),
    withoutReceipt: (fits: (line: object) => boolean) => [...payees, 'Burgbank', 'Burgbank'].map((name, i) => ({ id: `u${i + 1}`, name, date: i === 4 ? '2026-12-01' : '2026-11-02', purpose: name === 'Burgbank' ? 'Kontoführung' : 'Karte', cents: -890 })).filter(fits),
    transits: (amounts: number[], fits: (line: object) => boolean, cash?: { direction?: string }) => {
      const [out, into, rent, atm] = [['o', 'Burgbank', '2026-12-10', -50000], ['i', 'Rücklage', '2026-12-11', 50000], ['r', 'Burgbank', '2026-12-12', -30000], ['c', 'Burgbank', '2026-12-13', -20000]].map(([id, account, date, cents]) => ({ id, account, date, cents, name: 'Umbuchung', purpose: '' }));
      const all = cash ? [{ ids: ['c'], lines: [atm!] }] : [{ ids: ['o', 'i'], lines: [out!, into!] }, ...(amounts.length > 0 ? [{ ids: ['r'], lines: [rent!], ...(no ? { no } : {}) }] : [])];
      return all.filter((f) => (amounts.length === 0 || amounts.includes(Math.abs(Number(f.lines[0]!.cents)))) && f.lines.some(fits));
    },
    planReturn: async (kind: ReturnKind) => {
      const line = (id: string, cents: number) => ({ id, account: 'Burgbank', date: '2026-12-10', name: 'Schmiede Amboss', purpose: '', cents, state: 'open' });
      const plan = { first: line('p', 11900), back: line('q', -11900), feeCents: 0, twice: true, chargeback: false };
      if (no) return { no };
      if (kind === 'tooMuch') return { plan: { first: line('p', 12500), voucher: { id: 'd2', number: 'RE-1007', name: 'Schmiede Amboss', openCents: 11900 }, feeCents: 0, twice: false, chargeback: false }, was: [], onlyBack: false };
      if (kind === 'chargeback') return { plan: { ...plan, twice: false, chargeback: true, feeCents: 500 }, was: ['RE-1007, 119,00 €'], onlyBack: false };
      return choices ? { choose: [plan.back, plan.first] } : { plan: overYear ? { ...plan, first: { ...plan.first, date: '2025-12-30' }, back: { ...plan.back, date: '2026-01-08' } } : plan, was: [], onlyBack };
    },
    bookReturn: async ({ plan, was, onlyBack }: { plan: { first: { id: string }; back?: { id: string } }; was: string[]; onlyBack: boolean }) => { did.push(`return ${plan.first.id} ${plan.back?.id ?? 'ohne'} ${was.length} ${onlyBack}`); },
    planPayout: ({ numbers, statement = '' }: { numbers: string[]; statement?: string }) => {
      const text = `${numbers.join()} ${statement}`, payout = { id: 'z', account: 'Burgbank', date: '2026-12-15', name: 'Stripe', purpose: '', cents: 13500, state: 'open' };
      const entry = (id: string, type: string, openCents: number) => ({ id, type, status: 'open', name: 'Mühle Grünwald', number: id, created: '', grossCents: openCents, openCents });
      if (no) return { no };
      if (!/RE-1/.test(text)) return { payout, open: [entry('RE-1', 'invoice', 8000)] };
      return { plan: { payout, entries: [entry('RE-1', 'invoice', 16000), entry('GU-1', 'creditnote', 2000)], feeCents: /ST-7/.test(text) ? 0 : 500 } };
    },
    companyName: 'Elektro Ritterberg', mailState,
    cashBook: async () => ({ balance: 6000, entries: [{ id: 'k1', date: '2026-12-11', name: 'Porto (6800)', purpose: 'Marken', cents: -2500 }] }),
    enterCash: async ({ date, cents, for: what }: Parameters<Workbench['enterCash']>[0]) => { did.push(`cash ${date} ${cents} ${'voucherId' in what ? what.voucherId : what.category}`); },
    cancelCash: async ({ id }: { id: string }, why: string) => { did.push(`cancelCash ${id} ${why}`); },
    ownPayment: async (voucherId: string) => (voucherId === 'b5' ? { voucherId, cents: 700, date: '2026-12-12' } : undefined),
    undoPrivate: async ({ voucherId, cents }: OwnPayment) => { did.push(`undo ${voucherId} ${cents}`); },
    payPrivately: async (id: string, cents: number, date: string) => { did.push(`privately ${id} ${cents} ${date}`); },
    paymentsFor: () => [],
    balances: async (month: string) => {
      did.push(`balances ${month}`);
      return [{ balance: { account: 'Burgbank', cash: false, openingCents: 100, bookedCents: 50000 }, lines: [{ date: '2026-11-20', name: 'Mühle', purpose: '', cents: -1000, openCents: -1000 }] }, { balance: { account: 'Kasse', cash: true, openingCents: 100, bookedCents: 2000 }, lines: [] }];
    },
    planTakings: async (takings: object) => ({ takings, vouchers: [{ side: 'cash', number: 'KASSE-1', name: 'Tageseinnahmen bar', cents: 23100, items: [{ category: 'Einnahmen', taxPercent: 7, cents: 23100, taxCents: 1511 }] }] }),
    bookTakings: async ({ vouchers }: { vouchers: { cents: number }[] }) => { did.push(`takings ${vouchers[0]!.cents}`); },
    planTaxReceipts: async () => [{ rate: { tax: 'income', day: '2026-12-10', cents: 50000 }, number: 'Einkommensteuer-2026-12-10', name: 'Einkommensteuer', payee: 'Finanzamt', begun: false }],
    bookTaxReceipt: async ({ number }: { number: string }) => { did.push(`tax ${number}`); return 'b9'; },
    planOwn: async (own: object, category: string) => ({ own, category, number: 'EIGEN-1', begun: false }),
    bookOwn: async ({ own, category }: { own: { cents: number }; category: string }) => { did.push(`own ${own.cents} ${category}`); return 'b9'; },
    planTrip: async (trip: object) => ({ trip, number: 'FAHRT-1', begun: did.includes('trip kaputt'), others: [] }),
    bookTrip: async ({ trip, begun }: { trip: { km: number; why: string; deposit: boolean }; begun: boolean }) => {
      if (trip.why === 'Panne' && !begun) { did.push('trip kaputt'); throw new Error('Die Verbindung brach ab.'); }
      did.push(`trip ${trip.km} ${trip.deposit}`);
    },
    bookPayout: async ({ payout, entries, feeCents }: { payout: { id: string }; entries: object[]; feeCents: number }, tax: string) => { did.push(`payout ${payout.id} ${entries.length} ${feeCents} ${tax}`); },
    cashSide: async (id: string) => { did.push(`cashSide ${id}`); return inCash; },
    bookTransits: async (pairs: string[][], enter: boolean) => { did.push(`transit ${pairs.map((p) => p.join('+')).join()}${enter ? ' mit Kasse' : ''}`); return outcome.ok ? { done: pairs.length } : { done: 0, problem: outcome.text }; },
    bookTogether: async (ids: string[], category: string) => { did.push(`together ${ids.join()} ${category}`); return outcome.ok ? { done: ids.length } : { done: 1, problem: outcome.text }; },
    outlook: () => ({
      read: true, money: { cents: 300_000, day: '2026-12-24' }, until: '2027-02-14', next: 'Miete', paid: { cents: 50_000 }, monthlyCents: 89_000, otherCents: 40_000, dueCents: 20_000,
      costs: [{ name: 'Miete', cents: 85_000, every: 1, next: '2027-01-01' }, { name: 'Stadtwerke', cents: 12_000, varies: true, every: 3, next: '2027-01-15' }],
    }),
    reviewTaxes: async ({ from }: { from: string }) => {
      const entry = { id: 't', type: 'purchaseinvoice', status: 'paid', name: 'Stadt Musterstadt', number: 'Gewerbesteuer 2026', date: '2026-05-15', created: '2026-05-15', grossCents: 30_000 };
      return from < '2026' ? { seen: 2, odd: [] } : { seen: 2, odd: [{ entry, categories: ['Sonstige Ausgaben'], tax: 'trade', expected: 'Gewerbesteuer' }] };
    },
    fetchBwa: async ({ label }: { label: string }) => { did.push(`bwa ${label}`); return { label, file: '/Belege/auswertungen/BWA.pdf', sums: ['Summe der Betriebsausgaben: 39,90 €'] }; },
    taxes: () => ({}),
    vat: async (months: string[]) => { did.push(`vat ${months.join()}`); return { count: 3, incomeTaxCents: 1900, expenseTaxCents: 2500, vatCents: -600, todos: months.length === 1 ? ['2 Belege sind noch nicht gebucht.'] : [] }; },
    planStanding: async (wish: object) => { did.push('planStanding'); return { ...wish, supplier: 'Hausverwaltung Zinne GmbH', account: 'Miete (6310)', tax: '19%' }; },
    planTransfers: async (name?: string) => ({ left: 0, rows: transferRows().filter((r) => !name || r.supplier === name) }),
    prepareTransfers: async (orders: { voucherId: string }[]) => { did.push(`transfers ${orders.map((o) => o.voucherId).join()}`); return { done: orders.length, problems: [] }; },
    setTaxNumber: (number: string) => { did.push(`taxNumber ${number}`); },
    draftStanding: async (plan: { supplier: string; cents: number; first: string }) => { did.push(`standing ${plan.supplier} ${plan.cents} ${plan.first}`); },
    receiptsLike: (fits: (entry: object, alsoCalled: string) => boolean) => [
      { id: 'b1', name: 'Rabenpost Kurier GmbH', number: 'RP-880', date: '2026-12-01', grossCents: 1690 }, { id: 'b2', name: 'Rabenpost Kurier GmbH', number: 'RP-881', date: '2026-12-09', grossCents: 1845 }, { id: 'b3', name: 'Tanken', number: 'Q-77', date: '2026-12-10', grossCents: 5000 },
      { id: 'b4', type: 'purchaseinvoice', status: 'overdue', name: 'Baumarkt Zinne', number: 'BZ-1', date: '2026-12-11', grossCents: 2500, openCents: 2500 },
      ...['b7', 'b8'].map((id, i) => ({ id, type: 'purchaseinvoice', status: 'open', name: 'Seifensieder', number: `SF-${i}`, date: '2026-12-12', grossCents: 900, openCents: 900 })),
      ...['b5', 'b6'].map((id, i) => ({ id, type: 'purchaseinvoice', status: 'paid', name: 'Kerzenladen', number: `KZ-${i}`, date: '2026-12-11', grossCents: 700, openCents: 0 })),
    ].filter((e) => fits(e, e.id === 'b3' ? 'Drachenöl Tankstelle, Nr. Q-77' : '')),
    planRebook: async (e: { id: string; name: string; number: string }, category: string) => ({ voucherId: e.id, supplier: e.name, number: e.number, from: 'Bürobedarf', to: category, credit: false, items: [{ category: 'Bürobedarf', taxPercent: 19, grossCents: 1690, taxCents: 270 }] }),
    bookRules: (name: string | undefined, texts: string[]) => [{ id: 1, text: 'Turmfunk ist immer Telekommunikation.' }, { id: 2, text: 'Rabenpost ist Porto.' }, { id: 3, text: 'Große Rabenpost-Rechnungen sind Werbung.' }].filter((r) => (name ? r.text.includes(name) : texts.includes(r.text))),
    planRuleFix: async (id: number, category: string) => ({ id, version: 1, text: 'Turmfunk ist immer Telekommunikation.', booked: ['Turmfunk, Nr. 0815, 39,90 €: Telekommunikation'], ...(category === 'Internet' ? { fixed: { text: 'Turmfunk ist immer Internet.' }, meaning: 'Belege von „Turmfunk“ bekommen die Kategorie „Internet“.' } : {}) }),
    fixRule: ({ id }: { id: number }) => { did.push(`fixRule ${id}`); },
    rebook: async (plan: { voucherId: string; to: string }) => { did.push(`rebook ${plan.voucherId} ${plan.to}`); },
    splitLoan: async (id: string, cents: number, shown: number) => { did.push(`loan ${id} ${cents} von ${shown}`); },
    splitPrivate: async (id: string, cents: number, shown: number) => { did.push(`split ${id} ${cents} von ${shown}`); },
    sources: (target: Target) => (target === 'deliverynote' ? [{ id: 'o1', type: 'orderconfirmation', status: 'open', name: 'Turmfunk', number: 'AB-5', grossCents: 7000 }, { id: 'r1', type: 'invoice', status: 'paid', name: 'Turmfunk', number: 'RE-5', grossCents: 7000 }] : [])
      .concat([{ id: 'a1', name: 'Schmiede Amboss GmbH', number: 'AG-1', grossCents: 11900 }, { id: 'a2', name: 'Mühle Grünwald', number: 'AG-2', grossCents: 5000 }, ...(namelessQuote ? [{ id: 'a3', name: '', number: 'AG-3', grossCents: 100 }] : [])].map((q) => ({ ...q, type: 'quotation', status: 'open' }))) as Entry[],
    projects: async (kind: string, fits: (customer: string) => boolean) => [{ id: 'p1', type: 'quotation', number: 'AG-7', customer: 'Burg Zinne', grossCents: 595000 }, ...(kind === 'downPayment' ? [{ id: 'p2', type: 'orderconfirmation', number: 'AB-8', customer: 'Burg Zinne', grossCents: 119000 }] : [])].filter((p) => fits(p.customer)),
    planDownPayment: async ({ cents, percent }: { cents?: number; percent?: number }, of: { project?: { number: string }; customer?: string }) => {
      did.push(`plan ${cents ?? `${percent} %`} ${of.project?.number ?? of.customer}`);
      return { ...of, contact: { id: 'k', name: of.customer ?? 'Burg Zinne', number: '1' }, tax: { type: 'net', percent: 19 }, totals: { netCents: 200000, taxCents: 38000, grossCents: 238000 }, earlierCents: of.project ? 1000 : 0 };
    },
    planClosing: async (project: object) => ({ project, contactId: 'k', lines: ['1 Zugbrücke: 5.000,00 €'], deducted: [{ number: 'RE-1', grossCents: 238000 }], claimCents: 357000 }),
    createProjectInvoice: async (plan: object) => { did.push('claimCents' in plan ? 'closing' : 'down'); },
    previewComplaint: async (receipt: { number: string }) => { did.push(`plan complaint ${receipt.number}`); return no ? undefined : { complaint: { ...receipt, version: 1, to: mailTo, subject: 'Korrektur notwendig', text: 'Bitte korrigieren.', attachments: ['Pruefbericht.pdf'] } }; },
    sendComplaint: async ({ voucherId, number }: { voucherId: string; number: string }) => { did.push(`complain ${voucherId} ${number}`); },
    planSeries: async (invoiceId: string, wish: object) => ({ ...wish, invoiceId, number: 'RE-7', contactId: 'k', customer: 'Mühle Grünwald', grossCents: 10710, lines: ['1 Wartung: 90,00 €'], service: 'day' }),
    series: async () => [{ id: 's1', customer: 'Mühle Grünwald', grossCents: 5000, rhythm: 'monatlich', next: '2027-01-01', sends: false }, { id: 's2', customer: 'Burg Zinne', grossCents: 7000, rhythm: 'monatlich', sends: true }],
    changeSeries: async ({ id }: { id: string }, next?: string) => { did.push(`changeSeries ${id} ${next ?? 'halt'}`); },
    createSeries: async ({ interval, first }: { interval: string; first: string }, without: boolean) => { did.push(`series ${interval} ${first} ${without}`); return noEInvoice && !without ? ['Steuernummer ergänzen'] : undefined; },
    viewSource: async ({ id }: Source, _target: Target, { changes }: Differs = {}) => ({ totals: ['Netto 100,00 €, dazu 19 % Umsatzsteuer: 19,00 €'], said: changes ? ['Schleifen: Menge 5 statt 1'] : [], ...{ a1: { number: 'AG-1', customer: 'Schmiede Amboss GmbH', grossCents: 11900, lines: ['1 Stunde Schleifen: 100,00 €'] }, a2: { number: 'AG-2', customer: 'Mühle Grünwald', grossCents: 5000, lines: [] }, o1: { number: 'AB-5', customer: 'Turmfunk', grossCents: 7000, lines: ['1 Stunde Funk'] } }[id]! }),
    carryForward: async ({ id }: Source, target: Target, cents: number, { serviceDay }: Differs = {}) => { did.push(`${target} ${id} ${cents}`); adapted.push(`${target} ${serviceDay}`); return { id: 'neu', number: 'NR-1' }; },
    mayBookAlone: () => trusted, perhapsBooked: () => perhapsBooked, remarkPayments: async (rows: { id: string; remark?: { text: string; settled: boolean } }[]) => { for (const { id, remark } of rows) did.push(`remark ${id} ${remark ? `${remark.settled} ${remark.text}` : 'weg'}`); },
    inbox: async () => ({ folder: '/Belege', waiting: Array.from({ length: inbox }, (_, n) => `Turmfunk-${n + 1}.pdf`) }),
    proposeSales: async (wish: { customer: string; items: { name: string }[] }) => { if (wish.customer === 'Seilbahn Muster AG') throw new CustomerAbroad({ customer: wish.customer, country: 'CH', kind: 'quotation', text: wish.items.map((i) => i.name).join() }); drafts.add('neu'); return { draft: 'neu', kind: 'invoice', customer: 'Schmiede Amboss', items: [], prices: 'net', taxes: [{ percent: 19, cents: 0 }], netCents: price(), taxCents: 0, grossCents: price(), date: '2026-12-24' }; },
    createSales: async (draft: string) => { if (!drafts.delete(draft)) throw new Refused('unknownDraft', 'weg'); did.push(`createSales ${price()}`); },
    planReminder: async (invoiceId: string, wish: { kind: string; feeCents: number }) => ({ invoiceId, wish, customer: 'Schmiede Amboss', number: `RE-${invoiceId}`, title: wish.kind === 'dunning' ? 'Mahnung' : 'Zahlungserinnerung', earlier: wish.kind === 'dunning' ? [{ id: 'l1', title: 'Zahlungserinnerung', date: '2026-12-01' }] : [], totalCents: 11900 + wish.feeCents, introduction: 'Unsere Rechnung ist offen.' }),
    letters: async (id: string) => (id === '2' ? [{ id: 'l1', title: 'Zahlungserinnerung', date: '2026-12-01' }, { id: 'l2', title: 'Mahnung', date: '2026-12-20' }] : []),
    remind: async (id: string, plan: { wish: { feeCents: number } }) => { did.push(`remind ${id}${plan.wish.feeCents ? ` ${plan.wish.feeCents}` : ''}`); },
    viewInvoice: async (id: string, credit?: number | 'whole') => { did.push(`viewInvoice ${id} ${credit ?? ''}`.trim()); return { invoice: { id, number: 'RE-1008', customer: 'Mühle Grünwald', date: '2026-11-10', grossCents: 23800, openCents: 23800, status: 'open', version: 1, lines: ['4 Stunde Beratung: 200,00 €'] }, ...(no ? { no } : {}) }; },
    planDraftChange: async ({ id, kind, wish, fields }: Pick<DraftChange, 'id' | 'kind' | 'wish' | 'fields'>): Promise<DraftChange> => ({ id, kind, wish, fields, customer: 'Schmiede Amboss', version: 1, said: ['Beratung: Menge 3 statt 2'], lines: ['3 Stunde Beratung: 270,00 €'], beforeCents: 21420, grossCents: 32130 }),
    changeDraft: async ({ id, fields }: DraftChange) => { did.push(`change ${id} ${JSON.stringify(fields.change)}`); },
    viewDraft: async ({ id, kind }: Pick<DraftView, 'id' | 'kind'>) => ({ id, kind, number: '', customer: 'Schmiede Amboss', grossCents: 11900, version: 1, lines: ['1 Stunde Schleifen'], totals: ['Netto 100,00 €, dazu 19 % Umsatzsteuer: 19,00 €'] }),
    doubled: () => [1690, 1845].map((grossCents, i) => ({ drop: { ...doubledCard, id: `x${i}`, number: `RP-88${i}`, grossCents }, keep: { ...doubledCard, id: `b${i}`, status: 'paid', number: `RP-88${i}`, grossCents } })),
    viewDoubled: async (pair: ReceiptPair) => ({ ...pair, number: pair.drop.number ?? '', version: 1, ...(no ? { no } : {}) }),
    deleteReceipt: async ({ drop }: DoubledReceipt) => { did.push(`delete ${drop.id}`); },
    deleteDraft: async ({ id }: DraftView) => { did.push(`delete ${id}`); },
    finishDraft: async ({ id }: DraftView, despite: Lack[]) => { did.push(`finish ${id}${despite.length > 0 ? ` trotz ${despite.join()}` : ''}`); return lacking && despite.length === 0 ? { lacks: [lacking] } : { number: 'RE-1007' }; },
    markQuote: async ({ id, as }: { id: string; as: string }) => { did.push(`mark ${id} ${as}`); },
    writeOff: async (id: string, cents: number, why: string) => { did.push(`writeOff ${id} ${cents} ${why}`); },
    cancelInvoice: async ({ id }: { id: string }, reason: string) => { did.push(`cancel ${id} ${reason}`.trim()); },
    draftFollowUp: async ({ id }: { id: string }, follow: { kind: string; grossCents?: number }) => { did.push(`followUp ${id} ${follow.kind} ${follow.grossCents ?? ''}`.trim()); },
    previewMail: async (order: { id: string; kind: string }) => { did.push(`previewMail ${order.id} ${order.kind}`); return { mail: { ...order, number: 'RE-1007', customer: 'Schmiede Amboss', grossCents: 11900, draft: true, version: 3, to: mailTo, subject: 'Rechnung RE-1007', text: 'Guten Tag,\n\nanbei die Rechnung.', attachments: ['Rechnung.pdf'], customerLink: true }, before: 'Am 1.12.2026 habe ich das schon einmal verschickt.' }; },
    sendMail: async (mail: { id: string; version: number }) => { did.push(`sendMail ${mail.id} ${mail.version}`); },
    log: () => log, bookings: () => log.filter((e) => e.outcome === 'done'),
    draftRule: (rule?: { autonomous?: boolean }) => { drafted.push(rule?.autonomous === true); drafts.add('neu'); return { draft: 'neu', meaning: 'Turmhost ist Internet.', notes: [] }; },
    openFor: () => forRules, soldItems: async (id: string) => (id === 'd9' ? ['Position: 45 Personen Buffet, je 14,90 €'] : []),
    bookedBefore: (rules: Rule[]) => (rules.some((r) => r.type === 'ask' && r.when.before) ? [{ id: 'o1', supplier: 'Turmfunk Telekom GmbH', number: 'TT-8120', date: '2026-06-09', grossCents: 2975, state: 'booked', shares: [], reason: '' }] : []),
    saveRule: ({ draft }: { draft: string }) => { if (!drafts.delete(draft)) throw new Refused('unknownDraft', 'weg'); did.push(`saveRule ${draft}`); },
  } as unknown as Workbench;
  const store = new ChatStore<never, ChatTask>(path);
  const followUps = new FollowUpStore(path);
  const chat = new Chat({ store, notes: new NoteStore(path), followUps, workbench, live, today: () => '2026-12-24', patienceMs, ...(assistant ? { assistant } : {}), ...(hints ? { hints } : {}), ...(goOn ? { goOn } : {}) });
  t.after(() => { try { chat.close(); } catch { /* der Test hat es schon geschlossen */ } });
  return {
    workbench: workbench as unknown as Workbench,
    store, chat, followUps, did, live, adapted, drafts, last: () => chat.page().messages.at(-1)!,
    say: async (text: string) => { chat.say(text); await chat.settled(); },
    /** Ein Auftrag in festen Feldern, wie ihn der Assistent oder ein Knopf erteilt. */
    order: (wanted: Wanted) => chat.order({ said: commands[wanted.command === 'taxNumber' ? 'prepareTransfers' : wanted.command].say, ...wanted } as Order),
    finish: async () => { finish(); await new Promise((r) => setImmediate(r)); },
  };
}

const transfer = (recipient: string, cents: number) => ({ recipient, iban: 'DE80123456780000001001', cents, purpose: 'Rechnung 1' });
const card = (number: string, name: string, more: Partial<ContactCard> = {}): ContactCard => ({ id: `c${number}`, number, name, listed: name, roles: ['vendor'], person: false, archived: false, ...more });
const twin = (id: string, state: Transaction['state'], purpose: string): Transaction => ({ id, state, purpose, account: 'Burgbank', name: 'Kistenwerk', date: '2026-12-14', cents: -4711 });
const transferRows = (): TransferRow[] => [
  { voucherId: 'b1', supplier: 'Drahtwerk Klinke', number: 'DK-1', due: '2027-01-03', grossCents: 5000, openCents: 5000, plan: { action: 'prepare', why: 'Der Beleg bittet um eine Überweisung.', transfer: transfer('Drahtwerk Klinke', 5000) } },
  { voucherId: 'b2', supplier: 'Turmhost', grossCents: 1000, openCents: 1000, plan: { action: 'none', why: 'Der Betrag wird abgebucht.' } },
  { voucherId: 'b3', supplier: 'Kistenwerk', grossCents: 700, openCents: 700, plan: { action: 'ask', why: ['Der Beleg sagt nicht eindeutig, ob du ihn überweisen musst.'], transfer: transfer('Kistenwerk', 700) } },
  { voucherId: 'b4', supplier: 'Raubritter', grossCents: 900, openCents: 900, plan: { action: 'ask', why: ['Vorsicht, möglicher Betrug.'] } },
];

/** Erteilt einen Auftrag, für den Belegritter zuerst die Umsätze liest, und lässt dieses Lesen zu Ende gehen. */
async function carryAndRead({ order, finish }: ReturnType<typeof setUp>, wanted: Wanted): Promise<void> {
  const carried = order(wanted);
  await new Promise((r) => setImmediate(r));
  await finish();
  await carried;
}

const facts = {}, reminder = { kind: 'reminder', feeCents: 0 } as const, letter = { command: 'sendDocument', name: 'Schmiede Amboss', types: ['invoice'], what: 'keine Rechnung' } satisfies Wanted;
const sales: SalesWish = { kind: 'invoice', customer: 'Schmiede Amboss', items: [{ name: 'Beratung', quantity: 1, unit: 'Stunde', unitCents: 9000 }] };
const internet: Rule = { type: 'book', name: 'Turmhost', text: 'Turmhost ist Internet', when: { suppliers: ['Turmhost'] }, category: 'Internet', autonomous: false };
const rent: StandingWish = { supplier: 'Hausverwaltung Zinne', label: 'Büromiete', cents: 85000, interval: 'monatlich', first: '2027-01-01' };

/** Je Kommando, das etwas ändert oder ablegt: welche Angaben es bekommt und was nach dem Ja geschieht. */
const consent: Partial<Record<CommandName, { order: Wanted; does: string[] }>> = Object.fromEntries(([
  [{ command: 'fetchFromBank' }, 'fetchFromBank'],
  [{ command: 'exportMonth' }, 'exportMonth 2026-11'],
  [{ command: 'uploadReceipts' }, 'uploadReceipts'],
  [{ command: 'bookReceipts' }, 'bookReceipts'],
  [{ command: 'linkTransactions' }, 'linkTransactions'],
  [{ command: 'reviewBookings' }, 'reviewBookings'],
  [{ command: 'splitPrivate', name: 'Tankstelle', cents: [1500] }, 'split u1 1500 von 10000'],
  [{ command: 'splitLoan', name: 'Tankstelle', cents: [1500] }, 'loan u1 1500 von 10000'],
  [{ command: 'rebook', number: 'RP-880', category: 'Porto' }, 'rebook b1 Porto'],
  [{ command: 'release', name: 'Tankstelle', day: '12-14' }, 'release u1 1'],
  [{ command: 'linkPayment', name: 'Mühle', numbers: ['RE-1008'] }, 'link u9 d5 18800'],
  [{ command: 'addContact', name: 'Burg Zinne', role: 'customer', facts }, 'contact neu Burg Zinne: Firma: Burg Zinne, als customer'],
  [{ command: 'editContact', name: 'Rabenpost', facts: { email: 'post@rabenpost.example' } }, 'contact c70006 Rabenpost: E-Mail: post@rabenpost.example (bisher alt@rabenpost.example)'],
  [{ command: 'archiveContact', doubled: true }, 'archive 70004 false'],
  [{ command: 'hideTransaction', doubled: true }, 'hide h2<h1'],
  [{ command: 'bookTransit' }, 'transit o+i'],
  [{ command: 'cashEntry', name: 'Baumarkt', move: 'paid' }, 'cash 2026-12-11 -2500 b4'],
  [{ command: 'cashEntry', number: 'RE-1008', move: 'paid' }, 'cash 2026-12-24 23800 d5'],
  [{ command: 'paidPrivately', receipts: [{ name: 'Baumarkt' }] }, 'privately b4 2500 2026-12-11'],
  [{ command: 'cancelCash', name: 'Marken', why: 'Doppelt' }, 'cancelCash k1 Doppelt'],
  [{ command: 'undoPrivate', name: 'Kerzenladen' }, 'undo b5 700'],
  [{ command: 'ownReceipt', own: { date: '2026-12-23', cents: 1800, what: '60 Eier', payee: 'Hof Zinnfeld', why: 'der Hof gibt keine Belege' }, category: 'Wareneinkauf' }, 'own 1800 Wareneinkauf'],
  [{ command: 'bookMeals', facts: { from: '2026-12-21', to: '2026-12-23', nights: true, place: 'Grabenstadt', why: 'Montage' } }, 'own 5600 Verpflegungsmehraufwendungen', 'privately b9 5600 2026-12-23'],
  [{ command: 'taxReceipt' }, 'tax Einkommensteuer-2026-12-10'],
  [{ command: 'bookTrip', facts: { km: 80, date: '2026-12-23', route: 'vom Büro nach Grabenstadt', hours: '8:00 bis 10:00 Uhr', why: 'Aufmaß' } }, 'trip 80 true'],
  [{ command: 'bookTakings', takings: { date: '2026-12-23', cash: { at19: 0, at7: 23100, untaxed: 0, tips: 0 }, card: { at19: 0, at7: 0, untaxed: 0, tips: 0 }, provider: '' } }, 'takings 23100'],
  [{ command: 'bookPayout', provider: 'Stripe', numbers: ['RE-1', 'GU-1'], tax: 'with' }, 'payout z 2 500 with'],
  [{ command: 'settleReturn', name: 'Schmiede Amboss', kind: 'twice' }, 'return p q 0 false'],
  [{ command: 'bookTogether', as: 'fees' }, 'together u3,u4 Nebenkosten des Geldverkehrs'],
  [{ command: 'confirmPayments' }, 'confirm u9 Bezahlt RE-1008.'],
  [{ command: 'draftStanding', wish: rent }, 'standing Hausverwaltung Zinne GmbH 85000 2027-01-01'],
  [{ command: 'prepareTransfers' }, 'transfers b1'],
  [{ command: 'newRule', rule: internet }, 'saveRule neu'],
  [{ command: 'fixRule', name: 'Turmfunk', category: 'Internet' }, 'fixRule 1', 'reviewBookings'],
  [{ command: 'remember', text: 'Der Steuerberater will alles bis zum 10. haben' }, 'Der Steuerberater will alles bis zum 10. haben'],
  [{ command: 'draftSales', wish: sales }, 'createSales 9000'],
  [{ command: 'downPayment', name: 'Mühle Grünwald', wish: { cents: 200000, free: false } }, 'down'],
  [{ command: 'complain', name: 'Baumarkt', number: 'BZ-1' }, 'complain b4 BZ-1'],
  [{ command: 'changeSeries', name: 'Mühle Grünwald' }, 'changeSeries s1 halt'],
  [{ command: 'seriesInvoice', name: 'Mühle Grünwald', wish: { interval: 'monatlich', first: '2027-01-01' } }, 'series monatlich 2027-01-01 false'],
  [{ command: 'closingInvoice', name: 'Burg Zinne' }, 'closing'],
  [{ command: 'draftLikeLast', kind: 'invoice', customer: 'Burg Zinne', isNew: false, facts }, 'like d2 c10009 Burg Zinne'],
  [{ command: 'invoiceFromQuote', name: 'Schmiede Amboss', target: 'invoice', from: 'quotation' }, 'invoice a1 11900'],
  [{ command: 'changeDraft', id: 'd2', kind: 'invoice', version: 1, fields: { change: [{ at: 0, quantity: 3 }], remove: [], add: [] } }, 'change d2 [{"at":0,"quantity":3}]'],
  [{ command: 'finishDraft', name: 'Schmiede Amboss', types: ['invoice'] }, 'finish d2'],
  [{ command: 'deleteDraft', name: 'Schmiede Amboss', types: ['invoice'] }, 'delete d2'],
  [{ command: 'deleteReceipt', number: 'RP-881' }, 'delete x1'],
  [{ command: 'furtherDocument', name: 'Schmiede Amboss', target: 'deliverynote', from: 'quotation' }, 'deliverynote a1 11900'],
  [{ command: 'remind', name: 'Schmiede Amboss', wish: reminder }, 'remind 2'],
  [letter, 'sendMail d2 3'],
  [{ command: 'markQuote', name: 'Ziegelei', as: 'rejected' }, 'mark d9 rejected'],
  [{ command: 'writeOff', number: 'RE-1008', reason: 'Insolvenz' }, 'writeOff d5 23800 Insolvenz'],
  [{ command: 'cancelInvoice', number: 'RE-1008', reason: 'Weil die Adresse falsch ist' }, 'cancel d5 Weil die Adresse falsch ist'],
  [{ command: 'creditInvoice', name: 'Mühle Grünwald', cents: [5000] }, 'followUp d5 credit 5000'],
] as [Wanted, ...string[]][]).map(([order, ...does]) => [order.command, { order, does }]));
/** Erteilt den Auftrag und nennt, was dabei geändert wurde. Lesen und probeweises Ausfüllen zählen nicht. */
async function carry(t: TestContext, command: CommandName, stage: Stage) {
  assert.ok(consent[command], `${command} fehlt in der Liste`);
  const { does, order } = consent[command], talk = setUp(t, { inbox: command === 'uploadReceipts' ? 1 : 0, stage, openQuote: true, payees: ['Tankstelle am Burgtor', 'Kistenwerk'] });
  await carryAndRead(talk, order);
  return { ...talk, does, changed: () => [...talk.did.filter((d) => !['readTransactions', 'planStanding', 'previewMail d2 invoice'].includes(d) && !d.startsWith('viewInvoice') && !d.startsWith('plan ')), ...talk.chat.notes().map((n) => n.text)] };
}
const commandsThat = (...effects: string[]) => (Object.keys(commands) as CommandName[]).filter((n) => effects.includes(commands[n].effect));

test('was nur liest, läuft sofort, und das Ergebnis tritt an die Stelle der Ankündigung', async (t) => {
  const { order, did, last, finish, chat } = setUp(t);
  await order({ command: 'previewReceipts' });
  assert.deepEqual([did, last().state], [['previewReceipts'], 'running']);
  await finish();
  assert.equal(last().state, undefined);
  assert.match(last().text, /2 Belege angesehen/);
  assert.equal(chat.page().messages.length, 2);
});

test('was etwas ändert, wartet auf ein Ja, und das gilt genau einmal', async (t) => {
  const { chat, order, did, last } = setUp(t);
  await order({ command: 'bookReceipts' });
  assert.deepEqual([did, last().state, last().yes], [[], 'waiting', 'Belege buchen']);
  const { id } = last();
  await chat.answer(id, true);
  assert.deepEqual(did, ['bookReceipts']);
  await assert.rejects(chat.answer(id, true), /schon erledigt/);
  assert.deepEqual(did, ['bookReceipts']);
});

test('jedes Kommando, das etwas ändert oder ablegt, fragt vorher und handelt erst nach dem Ja, genau einmal', async (t) => {
  for (const command of commandsThat('write', 'keep')) {
    const { chat, last, changed, does } = await carry(t, command, 'work');
    assert.deepEqual([changed(), last().state, typeof last().yes], [[], 'waiting', 'string'], command);
    const { id } = last();
    await chat.answer(id, true);
    assert.deepEqual(changed(), does, command);
    await assert.rejects(chat.answer(id, true), /schon erledigt/, command);
    assert.deepEqual(changed(), does, command);
    const refused = await carry(t, command, 'work');
    await refused.chat.answer(refused.last().id, false);
    assert.deepEqual([refused.changed(), refused.last().state], [[], 'declined'], command);
  }
});

test('ein Ja in Alltagsworten zählt, eines mit Zusatz oder ein bloßer Dank nicht', () => {
  for (const yes of ['ja buch', 'Ja, buch es.', 'ja kannst du so buchen', 'Ja, das kannst du machen', 'genau, trag es so ein', 'ok leg los']) assert.equal(agrees(yes), true, yes);
  for (const no of ['Okay, danke', 'ja buch nur den ersten', 'buch', 'kannst du buchen?', 'ja, buch es auf Porto', 'ja kannst du nicht machen']) assert.equal(agrees(no), false, no);
});

test('ein geschriebenes Ja gilt der einen offenen Frage, aber nie beim Verschicken', async (t) => {
  const { chat, order, say, did, last } = setUp(t);
  await order({ command: 'addContact', facts: {}, name: 'Mühle Grünwald', role: 'customer' });
  assert.equal(last().state, 'waiting');
  await say('Ja, aber mit anderer Anschrift');
  assert.deepEqual([did, chat.page().waiting.length], [[], 1], 'ein Ja mit Zusatz ist keines');
  const again = setUp(t);
  await again.order({ command: 'addContact', facts: {}, name: 'Mühle Grünwald', role: 'customer' });
  await again.say('Ja, passt so!');
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([again.did.length, again.chat.page().waiting], [1, []]);
  const late = setUp(t);
  await late.order({ command: 'addContact', facts: {}, name: 'Mühle Grünwald', role: 'customer' });
  late.chat.tell({ text: 'Das Internet ist gerade weg.' });
  late.chat.tell({ text: 'Das Internet ist wieder da.' });
  await late.say('ok');
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([late.did, late.chat.page().waiting.length > 0], [[], true], 'das galt der Meldung');
  const mail = setUp(t);
  await mail.order({ command: 'sendDocument', name: 'Schmiede Amboss', types: ['invoice'], what: 'keine Rechnung' });
  await mail.say('Ja');
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([mail.did.filter((d) => d.startsWith('sendMail')), mail.chat.page().waiting.length > 0], [[], true], 'Verschicken braucht den Knopf');
});

test('nach einem Halt macht der Assistent erst weiter, wenn der Nutzer etwas dazu gesagt hat', async (t) => {
  let calls = 0, result = '';
  const { chat, say, live } = setUp(t, { assistant: async ({ run, works }) => {
    if (++calls === 1) { await run({ command: 'addContact', said: '', facts: {}, name: 'Mühle Grünwald', role: 'customer' }, 'Kunde'); return 'Soll ich?'; }
    result = works.goOn(false);
    return 'Gut.';
  } });
  await say('Leg die Mühle an');
  let free = () => {};
  const other = live.exclusive('readMonth', () => new Promise<void>((resolve) => { free = resolve; }));
  chat.halt();
  await chat.answer(chat.page().waiting[0]!.id, false);
  await chat.settled();
  assert.deepEqual([calls, live.paused], [1, true], 'das Nein galt nur der Frage');
  chat.tell({ text: 'Das Internet ist wieder da.' });
  await say('Mach weiter wie geplant');
  assert.match(result, /^Es geht weiter/);
  free();
  await other.catch(() => {});
});

test('ein Halt fragt nach dem Grund, und die Antwort entscheidet, wie es weitergeht', async (t) => {
  for (const [sentence, discard] of [['Ich wollte nur kurz etwas nachsehen, mach weiter wie geplant', false], ['Das war der falsche Kunde, lass es ganz', true]] as const) {
    let result = '';
    const { chat, say, live, last } = setUp(t, { assistant: async ({ before, works }) => {
      assert.match(textOf(before.at(-2)!), /Warum hast du angehalten/);
      result = works.goOn(discard);
      return 'Gut.';
    } });
    let free = () => {};
    const other = live.exclusive('readMonth', () => new Promise<void>((resolve) => { free = resolve; }));
    chat.halt();
    chat.halt();
    assert.equal(chat.page().messages.filter((m) => /Warum hast du angehalten/.test(m.text)).length, 1, 'er fragt einmal');
    const on = live.continued();
    await say(sentence);
    assert.deepEqual([await on, live.paused, last().text], [!discard, false, 'Gut.']);
    assert.match(result, discard ? /^Verworfen/ : /^Es geht weiter/);
    free();
    await other.catch(() => {});
  }
});

test('läuft schon etwas, stellt sich das Freigegebene an und lässt sich bis dahin zurücknehmen', async (t) => {
  let open: OpenWork[] = [], answer = '';
  const { chat, say, last, live, did } = setUp(t, { assistant: async ({ before, run, works }) => {
    const said = textOf(before.at(-1)!);
    if (said.startsWith('Doch nicht')) { open = works.list(); answer = works.withdraw(open.at(-1)!.id); return 'Gut, ich lasse es.'; }
    if (said.startsWith('(')) return 'Steht.';
    await run({ command: 'draftLikeLast', said: 'Bitte dasselbe', kind: 'invoice', customer: 'Burg Zinne', isNew: false, facts: {} }, 'Rechnung für Burg Zinne');
    return 'Passt es so?';
  } });
  const ask = async () => { await say('Bitte dasselbe für Burg Zinne'); const { waiting } = chat.page(); assert.equal(waiting.length, 1); return waiting[0]!.id; };
  const first = await ask();
  let free = () => {};
  const other = live.exclusive('readMonth', () => new Promise<void>((resolve) => { free = resolve; }));
  const queued = live.patiently(() => live.exclusive('answer', async () => { did.push('nie'); }), undefined, 'Zahlungserinnerung an die Mühle');
  const refused = assert.rejects(queued, /Angehalten/);
  await say('Doch nicht');
  assert.deepEqual(open.map((o) => [o.id[0], o.state]), [['F', 'wartet auf das Ja des Nutzers'], ['A', 'läuft gerade'], ['A', 'steht an']]);
  assert.match(answer, /noch nichts geschehen/);
  await refused;
  free();
  await other;
  assert.deepEqual([did, live.activity.works, chat.page().waiting.map((m) => m.id), last().text], [[], [], [first], 'Gut, ich lasse es.']);
  await chat.answer(first, true);
  await chat.settled();
  assert.deepEqual([did, chat.page().waiting], [['like d2 c10009 Burg Zinne'], []]);
});

test('was der Assistent zurücknimmt, gilt nicht als Nein des Nutzers', async (t) => {
  const heard: string[] = [];
  const { chat, say } = setUp(t, { assistant: async ({ before, run, works }) => {
    heard.push(before.map(textOf).join('\n'));
    if (heard.length === 1) { await run({ command: 'bookReceipts', said: '' }, 'Belege buchen'); return 'Passt das?'; }
    if (heard.length === 2) works.withdraw(works.list()[0]!.id);
    return 'Gut.';
  } });
  await say('Buch alles');
  await say('Die Notebooks noch nicht');
  assert.ok(chat.page().messages.some((m) => m.state === 'withdrawn'));
  await say('Und nun?');
  assert.match(heard[2]!, /zurückgenommen\. Der Nutzer hat sie nicht beantwortet/);
  assert.doesNotMatch(heard[2]!, /Antwort auf diese Frage: Nein/);
});

test('er zählt den genannten Monat zusammen', async (t) => {
  const { order, did } = setUp(t);
  await order({ command: 'readMonth', period: { from: '2026-10', to: '2026-10' } });
  assert.deepEqual(did, ['readMonth 2026-10']);
});

test('eine Mappe ohne Zeitraum fragt nach, statt zu raten', async (t) => {
  const { order, did, last } = setUp(t);
  await order({ command: 'collectBinder', category: 'Bewirtung', kind: 'expenses' });
  assert.deepEqual(did, []);
  assert.match(last().text, /Aus welcher Zeit/);
});

test('erinnert wird nur an eine eindeutige Rechnung', async (t) => {
  const many = setUp(t);
  await many.order({ command: 'remind', wish: { kind: 'reminder', feeCents: 0 } });
  assert.match(many.last().text, /An welche Rechnung/);
  assert.equal(many.last().state, undefined);
});

test('darf zu den neuen Belegen keine Regel allein buchen, sieht er die Belege ohne Frage an und fragt erst mit den Kategorien', async (t) => {
  const { order, did, chat, last, finish } = setUp(t, { trusted: false });
  await order({ command: 'bookReceipts' });
  assert.deepEqual([did, chat.page().waiting, last().text], [['bookReceipts nur fragen'], [], 'Ich sehe mir die neuen Belege an. Bevor ich etwas buche, zeige ich dir die Kategorien.']);
  await finish();
  // Hochladen ändert etwas in Lexware. Davor fragt er immer.
  const folder = setUp(t, { trusted: false, inbox: 1 });
  await folder.order({ command: 'bookReceipts' });
  assert.deepEqual([folder.did, folder.last().yes], [[], 'Hochladen und buchen']);
  const reading = setUp(t, { trusted: false, stage: 'read' });
  await reading.order({ command: 'bookReceipts' });
  assert.deepEqual(reading.did, []);
});

test('kann jemand anders die alten Belege schon gebucht haben, fragt er vor dem ersten Buchen nach dem Tag', async (t) => {
  for (const [settings, state] of [[{ trusted: false }, 'running'], [{}, 'waiting'], [{ inbox: 1 }, 'waiting']] as const) {
    const { chat, order, finish, did } = setUp(t, { ...settings, perhapsBooked: '2026-07-03' });
    await order({ command: 'bookReceipts' });
    const asked = () => chat.page().messages.find((m) => /Der älteste Beleg ist vom 03\.07\.2026\. Hat bis zu einem Tag schon jemand anders gebucht/.test(m.text));
    assert.ok(asked(), JSON.stringify(settings));
    if (state === 'waiting') assert.equal(asked()!.state, state);
    else {
      assert.deepEqual(did, ['bookReceipts nur fragen'], 'versprochen ist, vorher alles zu zeigen');
      await finish();
      assert.ok(asked(), 'auch nach dem Auftrag steht es noch da');
    }
  }
});

test('eine Zahlung bekommt eine Notiz oder ist abgehakt, ohne Ja, denn in Lexware ändert sich nichts', async (t) => {
  const line = { date: '2026-12-20', purpose: 'Anzahlung', cents: 5000, state: 'open' }, lines = [{ ...line, id: 'u9', name: 'Mühle Grünwald' }, { ...line, id: 'u8', name: 'Kistenwerk', cents: -4711 }, { ...line, id: 'u7', name: 'Zinne', date: '2027-01-02' }];
  for (const [wanted, does, answer] of [
    [{ command: 'remarkPayment', name: 'Mühle', text: 'Wartet auf die Gebührenrechnung' }, ['remark u9 false Wartet auf die Gebührenrechnung'], /steht jetzt an dieser Zahlung: „Wartet auf die Gebührenrechnung“\. Zugeordnet oder erledigt ist damit noch nichts\./],
    [{ command: 'remarkPayment', name: 'Mühle', text: '', settled: true }, ['remark u9 true '], /Abgehakt: Diese Zahlung zählt nicht mehr als offen/],
    [{ command: 'remarkPayment', name: 'Gibt es nicht', text: '', settled: true }, [], /keine offene Zahlung/],
    [{ command: 'remarkPayment', name: 'Mühle', text: '', back: true }, [], /keine Zahlung mit einer Notiz/],
    [{ command: 'remarkPayment', text: '', settled: true }, [], /Welche Zahlung meinst du/],
    [{ command: 'remarkPayment', name: 'Mühle', text: '' }, [], /Was soll ich mir/],
  ] as const) {
    const { order, last, did } = setUp(t, { lines });
    await order(wanted);
    assert.match(last().text, answer, JSON.stringify(wanted));
    assert.deepEqual([last().state, did.filter((d) => d.startsWith('remark'))], [undefined, does], JSON.stringify(wanted));
  }
  const kept = setUp(t, { lines: [{ ...lines[0]!, settled: true, remark: 'Hat die Kanzlei gebucht' }, { ...lines[1]!, remark: 'Miete' }] });
  await kept.order({ command: 'remarkPayment', name: 'Mühle', text: 'Im Juni' });
  await kept.order({ command: 'remarkPayment', name: 'Kistenwerk', text: '', settled: true });
  assert.deepEqual(kept.did, ['remark u9 true Im Juni', 'remark u8 true Miete'], 'Notiz und Haken verdrängen einander nicht');
  const back = setUp(t, { lines: [{ ...lines[0]!, settled: true, remark: 'Rechnung kommt im Januar' }, { ...lines[1]!, remark: 'Miete' }] });
  await back.order({ command: 'remarkPayment', text: '', back: true, until: '2026-12-31' });
  assert.deepEqual(back.did, ['remark u9 false Rechnung kommt im Januar'], 'offen ist danach nur, was abgehakt war, und jede Notiz bleibt');
  assert.match(back.last().text, /ist wieder offen\. Was du dazu notiert hast, bleibt stehen\./);
  await back.order({ command: 'remarkPayment', name: 'Kistenwerk', text: '', back: true });
  assert.deepEqual([back.did.at(-1), back.last().text], ['remark u8 weg', 'Die Notiz an dieser Zahlung ist weg.']);
  const all = setUp(t, { lines });
  await all.order({ command: 'remarkPayment', text: 'Hat die Kanzlei gebucht', settled: true, until: '2026-12-31' });
  assert.deepEqual(all.did, ['remark u9 true Hat die Kanzlei gebucht', 'remark u8 true Hat die Kanzlei gebucht']);
  assert.match(all.last().text, /Abgehakt: Diese 2 Zahlungen zählen nicht mehr/);
});

test('liegen Belege im Ordner, lädt er sie nach einem Ja erst hoch und bucht dann', async (t) => {
  const { chat, order, did, last, finish } = setUp(t, { inbox: 1 });
  await order({ command: 'bookReceipts' });
  assert.match(last().text, /Einer liegt noch in deinem Ordner, den lade ich zuerst/);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['uploadReceipts']);
  await finish();
  assert.deepEqual(did, ['uploadReceipts', 'bookReceipts']);
  const failing = setUp(t, { inbox: 2, outcome: { ok: false, stopped: false, text: 'Lexware antwortet nicht.', problems: [] } });
  await failing.order({ command: 'bookReceipts' });
  assert.match(failing.last().text, /2 liegen noch in deinem Ordner, die/);
  await failing.chat.answer(failing.last().id, true);
  await failing.finish();
  assert.deepEqual(failing.did, ['uploadReceipts']);
});

test('bei „Nur ansehen“ fragt kein ändernder Satz, er wird abgelehnt', async (t) => {
  for (const command of commandsThat('write')) {
    const { last, did } = await carry(t, command, 'read');
    assert.deepEqual([did, last().state, last().text], [[], undefined, readOnlyText], command);
  }
});

/** Lässt etwas zeigen und nennt die angebotenen Belege samt dem, was gleich aufgeht. */
async function look(t: TestContext, wanted: Wanted) {
  const talk = setUp(t, { stage: 'read' });
  const opened: string[] = [];
  talk.live.subscribe((event) => { if (event.type === 'show') opened.push(event.what.id); });
  await carryAndRead(talk, wanted);
  return { offered: talk.last().show?.map((s) => s.id), opened, text: talk.last().text };
}

test('Zeigen: ein Treffer geht gleich auf, mehrere bietet er zur Auswahl an', async (t) => {
  const one = await look(t, { command: 'show', kind: 'document', number: 'RE-1007' });
  assert.deepEqual([one.offered, one.opened], [['d2'], ['d2']]);
  const many = await look(t, { command: 'show', kind: 'document', name: 'Turmfunk' });
  assert.deepEqual([many.offered, many.opened], [['d1', 'd3'], []]);
  const newest = await look(t, { command: 'show', kind: 'document', name: 'Turmfunk', newest: true, types: ['purchaseinvoice', 'purchasecreditnote'] });
  assert.deepEqual([newest.offered, newest.opened], [['d1'], ['d1']]);
});

test('Zeigen: sieht der Assistent nur selbst nach, springt kein Fenster auf', async (t) => {
  const own = await look(t, { command: 'show', kind: 'document', number: 'RE-1007', quiet: true });
  assert.deepEqual([own.offered, own.opened], [['d2'], []]);
});

test('Zeigen: Betrag, Monat und der Name aus dem Logbuch grenzen ein', async (t) => {
  assert.deepEqual((await look(t, { command: 'show', kind: 'document', cents: [4760] })).opened, ['d3']);
  assert.deepEqual((await look(t, { command: 'show', kind: 'document', period: { from: '2026-11', to: '2026-11' }, name: 'Turmfunk' })).opened, ['d3']);
  assert.deepEqual((await look(t, { command: 'show', kind: 'document', name: 'Kistenwerk' })).opened, ['d4']);
  assert.deepEqual((await look(t, { command: 'show', kind: 'document', drafts: true })).opened, ['d2']);
});

test('Zeigen: Umsätze findet er im Konto, und Unbekanntes öffnet nichts', async (t) => {
  assert.deepEqual((await look(t, { command: 'show', kind: 'transaction', name: 'Turmfunk' })).opened, ['u1']);
  const none = await look(t, { command: 'show', kind: 'document', number: 'RE-9999' });
  assert.deepEqual([none.offered, none.opened], [undefined, []]);
  assert.match(none.text, /finde ich keinen Beleg/);
});

test('die Vorschläge kommen aus dem, was ansteht, und ändern bei „Nur ansehen“ nichts', (t) => {
  const presses = (stage: Stage) => setUp(t, { stage }).chat.page().ideas.slice(0, 2);
  assert.deepEqual(presses('work'), (['openQuestions', 'bookReceipts'] as const).map((press) => ({ press, text: commands[press].say })));
  assert.deepEqual(presses('read').map((i) => i.press), ['openQuestions', 'previewReceipts']);
});

/** Eine Rückfrage, bei der nur die Regel fehlt. */
const unruled = (id: number, supplier: string, asUsual?: true) => ({ id, supplier, grossCents: 1000, doubts: ['Dafür gibt es noch keine Regel.'], proposal: [{ category: 'Porto', grossCents: 1000, taxPercent: 19 }], ...(asUsual ? { asUsual } : {}) });

test('wer die Rückfragen sehen will, bekommt für alle, denen nur ein Ja fehlt, gleich den Knopf dazu', async (t) => {
  const seen = (stage: Stage) => {
    const { chat } = setUp(t, { stage, doubts: [unruled(1, 'Tankhof', true), unruled(2, 'Holzhof'), unruled(3, 'Farbenhof')] });
    chat.press({ press: 'openQuestions' });
    return chat.page().messages.filter((m) => m.by === 'ritter').map((m) => [m.text, m.yes]);
  };
  const [list, question] = seen('work');
  assert.match(list![0]!, /^3 Rückfragen warten auf dich\..* Bei einer fehlt nur dein Ja, siehe unten\. Die anderen können wir einzeln durchgehen/);
  assert.match(question![0]!, /^Soll ich diesen Beleg so buchen\?/);
  assert.equal(question![1], 'Beleg buchen');
  const read = seen('read');
  assert.equal(read.length, 1, 'bei „Nur ansehen“ fragt er nicht nach einer Buchung');
  assert.match(read[0]![0]!, /Alle können wir einzeln durchgehen/);
});

test('ein Knopf wirkt ohne Assistenten, ein Satz braucht ihn', async (t) => {
  const { chat, say, did, last } = setUp(t);
  chat.press({ press: 'exportMonth', month: '2026-10' });
  await new Promise((r) => setTimeout(r, 5));
  assert.match(last().text, /Oktober 2026/);
  assert.equal(last().state, 'waiting');
  await say('Buche die neuen Belege');
  assert.deepEqual([last().page, last().state, did], ['assistant', undefined, []]);
  assert.match(last().text, /brauche ich eine KI/);
});

test('was der Nutzer mit einem Knopf auslöst, beantwortet der Assistent nicht noch einmal', async (t) => {
  const heard: string[][] = [];
  const { chat, say } = setUp(t, { assistant: async ({ before }) => { heard.push(before.map(textOf)); return 'Gut.'; } });
  chat.press({ press: 'bookReceipts' });
  await new Promise((r) => setTimeout(r, 5));
  await chat.settled();
  assert.equal(heard.length, 0);
  await say('Und danach?');
  assert.deepEqual([heard.length, heard[0]?.[0], heard[0]?.at(-1)], [1, commands.bookReceipts.say, 'Und danach?']);
});

test('nach dem Postfach fragt er erst, wenn es jemand braucht', async (t) => {
  const { order, last, did } = setUp(t, { mailState: 'off' });
  await order({ command: 'searchMail' });
  assert.deepEqual([last().page, last().state, did], ['mail', undefined, []]);
  const never = setUp(t, { mailState: 'unavailable' });
  await never.order({ command: 'searchMail' });
  assert.deepEqual([never.last().page, never.did], ['receipts', []]);
  const ready = setUp(t);
  await ready.order({ command: 'searchMail' });
  assert.deepEqual(ready.did, ['searchMail']);
});

test('er begrüßt genau einmal, sagt, wohin mit Belegen, und bietet die KI an, wenn sie fehlt', async (t) => {
  const { chat, last } = setUp(t);
  await chat.welcome();
  await chat.welcome();
  assert.equal(chat.page().messages.length, 1);
  assert.match(last().text, /Elektro Ritterberg.*warten 2 neue Belege/);
  assert.equal(last().page, 'assistant');
  assert.doesNotMatch(last().text, /sehe ich nur zu/);
  const ready = setUp(t, { stage: 'read', assistant: async () => 'Gut.' });
  await ready.chat.welcome();
  assert.match(ready.last().text, /sehe ich nur zu.*Neue Belege gibst du mir mit der Büroklammer/);
  const practice = setUp(t, { stage: 'practice', assistant: async () => 'Gut.' });
  await practice.chat.welcome();
  assert.match(practice.last().text, /erfundener Betrieb zum Üben/);
  assert.doesNotMatch(practice.last().text, /Ordner/);
  assert.equal(ready.last().page, undefined);
});

test('zur Hilfe nennt er erst das Nächste und dann alles', async (t) => {
  const { order, chat } = setUp(t);
  await order({ command: 'help' });
  const [next, all] = chat.page().messages.slice(-2);
  assert.match(next!.items![0]!, /Rückfrage wartet/);
  assert.ok(all!.items!.length > 3);
});

test('gemerkt wird erst nach einem Ja, auch wenn nur gelesen werden darf', async (t) => {
  const { chat, order, last } = setUp(t, { stage: 'read' });
  await order({ command: 'remember', text: 'Die Miete überweise ich selbst' });
  assert.deepEqual([last().state, last().items, chat.notes()], ['waiting', ['Die Miete überweise ich selbst'], []]);
  await chat.answer(last().id, true);
  assert.deepEqual(chat.notes().map((n) => n.text), ['Die Miete überweise ich selbst']);
  await order({ command: 'remember', text: 'Die Miete überweise ich selbst' });
  assert.match(last().text, /steht schon/);
  await order({ command: 'notes' });
  assert.deepEqual(last().items, ['Die Miete überweise ich selbst']);
  chat.removeNote(chat.notes()[0]!.id);
  await order({ command: 'notes' });
  assert.match(last().text, /noch nichts/);
});

test('die Bank ruft er erst nach einem Ja ab', async (t) => {
  const { chat, order, did, last, finish } = setUp(t);
  await order({ command: 'fetchFromBank' });
  assert.equal(last().state, 'waiting');
  assert.match(last().text, /TAN.*gibst du sie selbst/);
  assert.deepEqual(did, []);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['fetchFromBank']);
  await finish();
  assert.equal(last().page, 'transactions');
});

test('für den Steuerberater: erst sagen, was fehlt, dann exportieren, dann nachzählen', async (t) => {
  const { chat, order, did, last, finish } = setUp(t);
  await order({ command: 'exportMonth', period: { from: '2026-11', to: '2026-11' } });
  assert.equal(last().state, 'waiting');
  assert.match(last().text, /November 2026 .*4 Belegen/);
  assert.match(last().items!.join(), /noch nicht gebucht.*festschreiben/);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['exportMonth 2026-11']);
  await finish();
  assert.match(last().text, /November\.zip/);
  assert.match(last().items!.join(), /4 gebuchte Belege/);
  await order({ command: 'exportMonth', period: { from: '2026-10', to: '2026-10' } });
  assert.match(last().items![0]!, /schon am 03\.11\.2026 .*doppelt/);
  await order({ command: 'exportMonth', period: { from: '2026-12', to: '2026-12' } });
  assert.match(last().text, /noch nicht vorbei/);
});

test('aus dem Angebot wird erst nach dem Ja eine Rechnung, und bei mehreren fragt er nach', async (t) => {
  const { chat, order, did, last } = setUp(t);
  await order({ command: 'invoiceFromQuote', target: 'invoice', from: 'quotation' });
  assert.match(last().text, /Welches Angebot/);
  assert.equal(last().items!.length, 2);
  await order({ command: 'invoiceFromQuote', target: 'invoice', from: 'quotation', number: 'AG-1' });
  assert.match(last().text, /AG-1 an Schmiede Amboss GmbH .*119,00.€/);
  assert.deepEqual(last().items!.slice(0, 2), ['1 Stunde Schleifen: 100,00 €', 'Netto 100,00 €, dazu 19 % Umsatzsteuer: 19,00 €']);
  assert.deepEqual(did, []);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['invoice a1 11900']);
  assert.deepEqual(last().show, [{ kind: 'document', id: 'neu', label: 'Entwurf für Schmiede Amboss GmbH' }]);
  const other = setUp(t);
  await other.order({ command: 'invoiceFromQuote', target: 'invoice', number: 'AG-1', changes: { change: [{ item: 'Schleifen', quantity: 5 }], remove: [], add: [] }, serviceDay: '2026-12-18' });
  assert.deepEqual(other.last().items!.slice(-2), ['Anders als dort: Schleifen: Menge 5 statt 1', 'Geliefert oder geleistet am 18.12.2026']);
  await other.order({ command: 'invoiceFromQuote', target: 'invoice', number: 'AG-1', serviceDay: '2026-12-01', serviceUntil: '2026-12-18' });
  assert.equal(other.last().items!.at(-1), 'Geleistet vom 01.12.2026 bis 18.12.2026');
  await other.order({ command: 'invoiceFromQuote', target: 'invoice', number: 'AG-1', serviceDay: '2026-12-18', terms: { days: 14 } });
  assert.equal(other.last().items!.at(-1), 'Zahlbar in 14 Tagen ohne Abzug');
  await other.order({ command: 'invoiceFromQuote', target: 'invoice', number: 'AG-1' });
  assert.match(other.last().items!.at(-1)!, /geleistet heute, .* sag es mir vorher/);
  const dates = setUp(t), { viewSource } = dates.workbench;
  Object.assign(dates.workbench, { viewSource: async (...all: Parameters<typeof viewSource>) => ({ ...(await viewSource(...all)), lines: ['6 Termine Yoga für das Team: 420,00 €'] }) });
  await dates.order({ command: 'invoiceFromQuote', target: 'invoice', number: 'AG-1' });
  assert.match(dates.last().text, /Wann war der erste Termin und wann der letzte/);
  await dates.order({ command: 'invoiceFromQuote', target: 'invoice', number: 'AG-1', serviceDay: '2026-11-02', serviceUntil: '2026-12-14' });
  assert.equal(dates.last().yes, 'Rechnung entwerfen');
  const three = { command: 'invoiceFromQuote', target: 'invoice', number: 'AG-1', serviceDay: '2026-12-01', serviceUntil: '2026-12-15', sessions: 3 } as const;
  await dates.order(three);
  assert.match(dates.last().text, /^Du hast 3 Termine genannt, das Angebot AG-1 hat 6\. Wie viele soll ich Schmiede Amboss GmbH berechnen\?$/);
  assert.equal(dates.last().yes, undefined, 'vor der Klärung gibt es keinen Knopf');
  await dates.order({ ...three, changes: { change: [{ item: 'Schleifen', quantity: 3 }], remove: [], add: [] } });
  assert.equal(dates.last().yes, 'Rechnung entwerfen');
  await dates.order({ ...three, sessions: 6 });
  assert.equal(dates.last().yes, 'Rechnung entwerfen');
  const none = setUp(t);
  await none.order({ command: 'invoiceFromQuote', name: 'Turm', target: 'invoice' });
  assert.match(none.last().text, /kein offenes Angebot/);
  const nameless = setUp(t, { namelessQuote: true });
  await nameless.order({ command: 'invoiceFromQuote', name: 'Turm', target: 'invoice' });
  assert.match(nameless.last().text, /kein offenes Angebot/, 'ein Angebot ohne Kundennamen passt nicht auf jeden');
});

test('Lieferschein und Auftragsbestätigung: Er sucht den passenden Beleg davor und sagt danach, wie es weitergeht', async (t) => {
  const { chat, order, did, last } = setUp(t);
  await order({ command: 'furtherDocument', name: 'Turmfunk', target: 'deliverynote' });
  assert.deepEqual([/Welchen Beleg/.test(last().text), last().items?.length, did], [true, 2, []]);
  await order({ command: 'furtherDocument', name: 'Turmfunk', target: 'deliverynote', from: 'orderconfirmation' });
  assert.match(last().text, /aus der Auftragsbestätigung AB-5 .* einen Lieferschein machen\? Er ist danach gleich fertig/);
  await chat.answer(last().id, true);
  assert.deepEqual([did, last().show?.[0]?.id], [['deliverynote o1 7000'], 'neu']);
  assert.match(last().text, /Schick den Lieferschein NR-1 an/);
  const confirmed = setUp(t);
  await confirmed.order({ command: 'furtherDocument', name: 'Schmiede Amboss', target: 'orderconfirmation' });
  assert.match(confirmed.last().text, /aus dem Angebot AG-1 .* eine Auftragsbestätigung über 119,00.€/);
  await confirmed.chat.answer(confirmed.last().id, true);
  assert.deepEqual(confirmed.did, ['orderconfirmation a1 11900']);
  const priceless = setUp(t);
  await priceless.order({ command: 'invoiceFromQuote', target: 'invoice', from: 'deliverynote' });
  assert.match(priceless.last().text, /keine Preise/);
});

test('galt die Vorlage für einen Zeitraum, fragt er zuerst nach dem neuen', async (t) => {
  const { chat, order, last, adapted } = setUp(t, { period: true }), wanted = { command: 'draftLikeLast', kind: 'invoice', isNew: false, facts: {}, customer: 'Burg Zinne' } as const;
  await order(wanted);
  assert.match(last().text, /RE-1007 galt für einen Zeitraum\. Von wann bis wann/);
  assert.notEqual(last().state, 'waiting');
  await order({ ...wanted, serviceDay: '2026-12-01', serviceUntil: '2026-12-31' });
  assert.ok(last().items?.includes('Geleistet vom 01.12.2026 bis 31.12.2026'));
  await chat.answer(last().id, true);
  assert.match(adapted.at(-1)!, /"serviceDay":"2026-12-01","serviceUntil":"2026-12-31"/);
});

test('wie letztes Mal, für einen neuen Kunden mit der Anschrift aus dem Impressum: eine Frage für beides', async (t) => {
  const newCustomer = { command: 'draftLikeLast', kind: 'invoice', isNew: true, facts: {}, site: 'www.gasthof.example', customer: 'Gasthof Fallgitter' } as const;
  const { chat, order, did, last, adapted } = setUp(t);
  await order(newCustomer);
  assert.match(last().text, /Gasthof Fallgitter GmbH als neuen Kunden anlegen und eine Rechnung über 119,00.€ an ihn entwerfen\? Vorlage ist die Rechnung RE-1007 an Schmiede Amboss vom 20\.11\.2026/);
  assert.deepEqual([last().items?.slice(1), did], [['Rechnungsadresse: Am Wall 3', 'Die Anschrift steht so im Impressum von gasthof.example.', '1 Stunde Schleifen in Zinnstadt: 100,00 €', 'Netto 100,00 €', '19 % Umsatzsteuer 19,00 €', 'Geliefert oder geleistet heute, am 24.12.2026. War es an einem anderen Tag oder an mehreren, sag es mir vorher.', 'Angepasst: „Schleifen in Zinnstadt“ statt „Schleifen in Hamburg“', 'Schlusstext: Danke!', 'Einleitung: aus deinen Vorgaben in Lexware, denn der alte Text passt nur zum früheren Kunden.'], ['imprint www.gasthof.example']]);
  await chat.answer(last().id, true);
  assert.deepEqual([did.at(-2)?.slice(0, 40), did.at(-1)], ['contact neu Gasthof Fallgitter GmbH: Fir', 'like d2 k-neu Gasthof Fallgitter GmbH']);
  assert.match(last().text, /ist als Kunde angelegt, und die Rechnung liegt als Entwurf in Lexware/);
  assert.deepEqual(adapted, ['Gasthof Fallgitter GmbH, Zinnstadt', JSON.stringify({ remark: 'Danke!', items: [{ name: 'Schleifen in Zinnstadt' }], serviceDay: '2026-12-24' })], 'geschrieben wird genau, was in der Frage stand');

  const other = setUp(t);
  await other.order({ command: 'draftLikeLast', kind: 'invoice', isNew: false, facts: {}, customer: 'Burg Zinne', changes: { change: [{ item: 'Schleifen', quantity: 5 }], remove: [], add: [] } });
  assert.equal(other.last().items?.[0], 'Anders als in der Vorlage: Schleifen: Menge 5 statt 1');

  const broken = setUp(t, { no: 'entwurf' });
  await broken.order(newCustomer);
  await broken.chat.answer(broken.last().id, true);
  assert.match(broken.last().text, /ist als Kunde angelegt, der Entwurf nicht/);

  for (const [wanted, words] of [
    [{ command: 'draftLikeLast', kind: 'invoice', isNew: true, facts: {}, customer: 'Gasthof Fallgitter' }, /brauche ich die Anschrift/], [{ command: 'draftLikeLast', kind: 'invoice', isNew: false, facts: {}, customer: 'Gasthof Fallgitter' }, /finde ich in Lexware nicht\. Ist er neu/],
    [{ command: 'draftLikeLast', kind: 'invoice', isNew: false, facts: {}, customer: 'Rabenpost' }, /nur als Lieferant/], [{ command: 'draftLikeLast', kind: 'invoice', isNew: false, facts: {}, customer: 'Turmfunk' }, /im Archiv/],
    [{ command: 'draftLikeLast', kind: 'invoice', isNew: false, facts: {}, customer: 'Burg Zinne', like: 'Kistenwerk' }, /keine Rechnung, die/], [{ command: 'draftLikeLast', kind: 'quotation', isNew: false, facts: {}, customer: 'Burg Zinne' }, /noch kein Angebot geschrieben/], [{ command: 'draftLikeLast', kind: 'invoice', isNew: false, facts: {} }, /Für wen/],
  ] as const) {
    const talk = setUp(t);
    await talk.order(wanted);
    assert.match(talk.last().text, words);
    assert.deepEqual([talk.did, talk.last().state === 'waiting'], [[], false], wanted.customer);
  }
});

test('der Assistent benutzt die Kommandos und macht nach dem Ja von selbst weiter', async (t) => {
  const turns: string[] = [], results: Shown[][] = [];
  const assistant: Assistant = async ({ before, run }) => {
    turns.push(textOf(before.at(-1)!));
    if (turns.length > 1) return 'Der Entwurf steht. Soll ich ihn auch verschicken?';
    results.push(await run({ command: 'draftLikeLast', said: 'Bitte dasselbe', kind: 'invoice', customer: 'Burg Zinne', isNew: false, facts: {} }, 'Rechnung für Burg Zinne'));
    return 'Nach deinem Ja geht es weiter.';
  };
  const { chat, say, did, last } = setUp(t, { assistant });
  await say('Burg Zinne will dasselbe wie die Schmiede, und danach muss es zum Kunden');
  assert.deepEqual([did, results[0]?.map((r) => r.waiting), last().text], [[], [true], 'Nach deinem Ja geht es weiter.']);
  await chat.answer(chat.page().messages.at(-2)!.id, true);
  await chat.settled();
  assert.deepEqual([did, turns.length, last().text], [['like d2 c10009 Burg Zinne'], 2, 'Der Entwurf steht. Soll ich ihn auch verschicken?']);
  assert.match(turns[1]!, /fertig geworden/);
});

test('der Assistent sieht seine früheren Schritte, und nach einem Neustart macht er nach dem Ja weiter', async (t) => {
  const path = join(await testFolder(t, () => { again.chat.close(); }), 'b.db'), heard: string[][] = [], fetched: string[] = [];
  const steps: Steps = [{ role: 'assistant', content: [{ type: 'tool-call', toolCallId: 'a', toolName: 'entwurf_wie_letztes_mal', input: { kunde: 'Burg Zinne' } }] }, { role: 'tool', content: [{ type: 'tool-result', toolCallId: 'a', toolName: 'entwurf_wie_letztes_mal', output: { type: 'json', value: { stand: 'wartet' } } }] }];
  const assistant: Assistant = async ({ before, run, keep, arrived = [], received }) => {
    heard.push(before.map(textOf));
    if (heard.length > 1) { fetched.push(...arrived.map((r) => r.text)); received?.(); return 'Der Entwurf steht.'; }
    await run({ command: 'draftLikeLast', said: 'Bitte dasselbe', kind: 'invoice', customer: 'Burg Zinne', isNew: false, facts: {} }, 'Rechnung für Burg Zinne');
    keep?.(steps);
    return 'Nach deinem Ja geht es weiter.';
  };
  const first = setUp(t, { path, assistant });
  await first.say('Burg Zinne will dasselbe, und danach muss es zum Kunden');
  const asked = first.chat.page().messages.at(-2)!;
  assert.equal(asked.state, 'waiting');
  first.chat.close();

  const again = setUp(t, { path, assistant });
  await again.chat.answer(asked.id, true);
  await again.chat.settled();
  assert.deepEqual([again.did, heard.length, again.last().text], [['like d2 c10009 Burg Zinne'], 2, 'Der Entwurf steht.']);
  const [said, tools, yes, promised, news, ...more] = heard[1]!;
  assert.deepEqual([promised, more], ['Nach deinem Ja geht es weiter.', []]);
  assert.deepEqual([said, tools, yes], ['Burg Zinne will dasselbe, und danach muss es zum Kunden', JSON.stringify(steps), '(Antwort auf diese Frage: Ja)'], 'die Frage steht im Ergebnis und nicht als sein eigener Satz da');
  assert.equal(fetched.length, 1);
  assert.ok(!news!.includes(fetched[0]!) && news!.includes('direkt über diesem Hinweis'), 'das Ergebnis steht nie in einer Nachricht des Nutzers');
});

test('verschwindet die Nachricht vor einer Runde, sieht der Assistent die Runde trotzdem', async (t) => {
  const path = join(await testFolder(t, () => { chat.close(); }), 'b.db'), heard: string[][] = [];
  const store = new ChatStore<{ by: string; text: string }, never>(path);
  store.add({ by: 'user', text: 'Zuerst' });
  const line = store.add({ by: 'ritter', text: 'Das kommt dran' });
  store.keepRound({ after: line, steps: [{ role: 'assistant', content: 'nachgesehen' }], shown: [] });
  store.add({ by: 'ritter', text: 'Danach' });
  store.remove(line);
  store.close();
  const { chat, say } = setUp(t, { path, assistant: async ({ before }) => { heard.push(before.map(textOf)); return 'Gut.'; } });
  await say('Und nun?');
  assert.deepEqual(heard, [['Zuerst', '[{"role":"assistant","content":"nachgesehen"}]', 'Danach', 'Und nun?']]);
});

test('ins Logbuch kommt der Satz, mit dem der Auftrag begann, und nichts Fremdes, wenn er sich selbst meldet', async (t) => {
  const words: string[] = [];
  const { say, chat, followUps } = setUp(t, { assistant: async ({ said }) => { words.push(said()); return 'Ich brauche noch dein Ja.'; } });
  await say('Schreib der Burg Zinne ein Angebot');
  await say('ja');
  followUps.add('2026-12-24', 'Angebot AG-7 nachfassen');
  chat.followUp();
  await chat.settled();
  assert.deepEqual(words, ['Schreib der Burg Zinne ein Angebot', 'Schreib der Burg Zinne ein Angebot', '']);
});

test('fragt der Assistent nach seiner Vorlage noch etwas, gilt ein geschriebenes Ja nicht als Zustimmung', async (t) => {
  for (const [closing, booked] of [['Nach deinem Ja geht es weiter.', 1], ['Soll ich auch gleich eine Mail schreiben?', 0]] as const) {
    let calls = 0;
    const { say, did } = setUp(t, { assistant: async ({ run }) => { if (++calls > 1) return 'Gut.'; await run({ command: 'draftLikeLast', said: 'Dasselbe', kind: 'invoice', customer: 'Burg Zinne', isNew: false, facts: {} }, 'Rechnung'); return closing; } });
    await say('Burg Zinne will dasselbe');
    await say('ja');
    assert.equal(did.filter((d) => d.startsWith('like')).length, booked, closing);
  }
});

test('sagt der Nutzer Ja und noch mehr, darf der Assistent dieses Ja weitergeben, aber keines erfinden', async (t) => {
  const letter = { command: 'addContact', said: '', facts: {}, name: 'Mühle Grünwald', role: 'customer' } as const;
  for (const [said, counts] of [['ja passt und die andern auch gleich', true], ['Ja, aber mit anderer Anschrift', false], ['und was ist mit den anderen?', false], ['ja nee warte mal', false], ['Ok, dann nur die Mühle', false]] as const) {
    let calls = 0, refused = '';
    const { say, did, chat } = setUp(t, { assistant: async ({ run, works }) => {
      if (++calls === 1) { await run(letter, 'Kunde anlegen'); return 'NICHTS'; }
      const [open] = works.list();
      if (open) await works.accept(open.id).catch((error: Error) => { refused = error.message; });
      return 'Weiter.';
    } });
    await say('Leg die Mühle an');
    assert.deepEqual(chat.page().messages.map((m) => m.state), [undefined, 'waiting'], 'zur Frage kommt kein „NICHTS“ ins Gespräch');
    await say(said);
    assert.deepEqual([did.length, chat.page().waiting.length, /braucht es den Knopf/.test(refused)], counts ? [1, 0, false] : [0, 1, true], said);
  }
});

test('warten mehrere Fragen, gilt ein Ja mit Zusatz keiner, und keine heißt schon beantwortet', async (t) => {
  let calls = 0;
  const refused: string[] = [], { order, say, did, chat } = setUp(t, { assistant: async ({ works }) => { if (++calls > 1) return 'Weiter.'; for (const { id } of works.list()) await works.accept(id).catch((error: Error) => { refused.push(error.message); }); return 'Gut.'; } });
  for (const name of ['Mühle Grünwald', 'Ziegelei Torhaus']) await order({ command: 'addContact', facts: {}, name, role: 'customer' });
  await say('ja passt und die anderen auch');
  assert.deepEqual([did, chat.page().waiting.length, refused.length, refused.every((r) => /braucht es den Knopf/.test(r))], [[], 2, 2, true]);
});

test('legt er mehrere Belege beiseite, findet er eine neu gestellte Frage wieder und nennt, was nicht ging', async (t) => {
  let told: { open?: number } = {};
  const { say, workbench, last, chat } = setUp(t, { assistant: async ({ questions }) => { told = await questions.leave([1, 2, 3], true); return 'NICHTS'; } });
  let open = [1, 2, 3].map((id) => ({ id, receipt: `r${id}`, supplier: `Lieferant ${id}`, doubts: [] }));
  const left: number[] = [];
  Object.assign(workbench, { leftOpen: () => [], questions: () => open, answer: async (id: number) => {
    // Während der erste dran ist, stellt ein Lauf die zweite Frage neu, und die dritte ist auf anderem Weg erledigt.
    if (id === 1) open = [{ ...open[1]!, id: 22 }]; else open = [];
    left.push(id);
  } });
  await say('Das hat alles die Kanzlei gebucht');
  const [done, missed] = chat.page().messages.slice(-2);
  assert.deepEqual([left, done!.items], [[1, 22], ['Lieferant 1', 'Lieferant 2']]);
  assert.match(done!.text, /^Abgehakt: Diese 2 Belege/);
  assert.deepEqual([last(), missed!.items, told.open], [missed, ['Lieferant 3: Dazu ist keine Frage mehr offen.'], 0]);
});

test('bucht das Modell Belege „nur zum Nachsehen“, sieht der Nutzer trotzdem, was läuft', async (t) => {
  const { say, chat, did, finish } = setUp(t, { trusted: false, assistant: async ({ run }) => { await run({ command: 'bookReceipts', said: '', unseen: true }, 'Buchen'); return 'NICHTS'; } });
  const talk = say('Buch die Belege');
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(chat.page().messages.some((m) => m.state === 'running' && /Ich sehe mir die neuen Belege an/.test(m.text)));
  assert.equal(did.length, 1);
  await finish();
  await talk;
});

test('ein Ja, das älter ist als die Frage oder zum Verschicken gehört, gilt nicht', async (t) => {
  const refused: string[] = [], attempt = async (works: { list: () => { id: string }[]; accept: (id: string) => Promise<unknown> }) => { await works.accept(works.list()[0]!.id).catch((error: Error) => { refused.push(error.message); }); };
  const early = setUp(t, { assistant: async ({ run, works }) => { await run({ command: 'addContact', said: '', facts: {}, name: 'Mühle Grünwald', role: 'customer' }, 'Kunde'); await attempt(works); return 'Gut.'; } });
  await early.say('ja leg die Mühle an');
  const mail = setUp(t, { assistant: async ({ works }) => { await attempt(works); return 'Gut.'; } });
  await mail.order({ command: 'sendDocument', name: 'Schmiede Amboss', types: ['invoice'], what: 'keine Rechnung' });
  await mail.say('ja und dann noch die nächste');
  assert.deepEqual([early.did, mail.did.filter((d) => d.startsWith('mail') || d.startsWith('send')), refused.length], [[], [], 2]);
});

test('sieht der Assistent nur für sich nach, bleibt das Gespräch leer', async (t) => {
  let seen: Shown[] = [];
  const { say, chat } = setUp(t, { assistant: async ({ run }) => { seen = await run({ command: 'show', said: '', kind: 'document', name: 'Turmfunk', quiet: true, unseen: true }, 'Suche'); return 'Offen sind 39,90 €.'; } });
  await say('Was schulde ich Turmfunk?');
  assert.deepEqual(chat.page().messages.map((m) => m.text), ['Was schulde ich Turmfunk?', 'Offen sind 39,90 €.']);
  assert.equal(seen[0]!.items!.filter((line) => !line.startsWith('Auf dem Beleg')).length, 2);
  assert.equal(seen[0]!.items!.at(-1), 'Auf dem Beleg von Turmfunk steht: „Bei Zahlung bis 24.12.2026 abzüglich 2 % Skonto“');
});

test('das Zeichen fürs Schweigen steht nie im Gespräch, auch wenn er dazu noch etwas sagt', async (t) => {
  const answers = ['NICHTS. Hinweis: Einer liegt noch im Ordner.', 'Das passt so.\n\nNICHTS', 'Daran ist nichts zu ändern.'];
  const { say, last } = setUp(t, { assistant: async () => answers.shift()! });
  for (const wanted of ['Hinweis: Einer liegt noch im Ordner.', 'Das passt so.', 'Daran ist nichts zu ändern.']) { await say('Und?'); assert.equal(last().text, wanted); }
});

test('nach dem bloßen Ansehen neuer Belege erfährt er, wie er sie zum Buchen vorlegt', async (t) => {
  let seen: Shown[] = [];
  const { say, did, finish } = setUp(t, { patienceMs: 5000, receipts: [{ id: 'b1', supplier: 'Turmfunk', state: 'question', reason: 'Gilt das auch hier?' }], assistant: async ({ run }) => {
    const before = did.length, look = run({ command: 'previewReceipts', said: '', unseen: true }, 'Ansehen');
    while (did.length === before) await new Promise(setImmediate);
    finish();
    seen = await look;
    return 'Ein Beleg ist neu.';
  } });
  await say('Was ist neu?');
  assert.match(seen[0]!.items![0]!, /Gebucht ist davon nichts.*belege_buchen/);
});

test('holt der Assistent Übersichten nur für sich, sieht der Nutzer allein die Antwort', async (t) => {
  const seen: Shown[] = [];
  let answer = 'Nein, noch nicht ganz.';
  const { say, chat, did, finish } = setUp(t, { patienceMs: 5000, assistant: async ({ run }) => {
    for (const command of ['status', 'openQuestions', 'openInvoices'] as const) seen.push(...await run({ command, said: '', unseen: true }, 'Nachsehen'));
    const before = did.length, month = run({ command: 'readMonth', said: '', period: { from: '2026-10', to: '2026-10' }, unseen: true }, 'Monat');
    while (did.length === before) await new Promise(setImmediate);
    finish();
    seen.push(...await month);
    return answer;
  } });
  await say('Bin ich fertig?');
  assert.deepEqual(chat.page().messages.map((m) => m.text), ['Bin ich fertig?', 'Nein, noch nicht ganz.']);
  assert.deepEqual([seen.length, seen.every((s) => s.unseen === true && s.id === undefined && s.text !== '')], [4, true]);
  answer = 'NICHTS';
  await say('Und jetzt?');
  assert.equal(chat.page().messages.at(-1)!.text, seen.at(-1)!.text, 'schweigt er danach, steht wenigstens die Auskunft da');
});

test('findet ein Auftrag nichts, liest es nach einem Knopf der Nutzer, sonst nur der Assistent', async (t) => {
  const wanted = { command: 'draftLikeLast', said: '', kind: 'invoice', customer: 'Gasthof Fallgitter', isNew: false, facts: {} } as const, seen: Shown[] = [];
  const { say, order, chat, last } = setUp(t, { assistant: async ({ run }) => { seen.push(...await run(wanted, 'Rechnung')); return 'Ist der Gasthof neu?'; } });
  await say('Eine Rechnung an den Gasthof');
  assert.deepEqual([seen[0]?.lacks, seen[0]?.id, chat.page().messages.map((m) => m.text)], ['none', undefined, ['Eine Rechnung an den Gasthof', 'Ist der Gasthof neu?']]);
  await order(wanted);
  assert.match(last().text, /finde ich in Lexware nicht/);
});

test('der Plan eines mehrteiligen Auftrags übersteht Neustart und Zwischenfragen und endet mit dem letzten Schritt', async (t) => {
  const path = join(await testFolder(t, () => { again.chat.close(); }), 'b.db'), heard: string[] = [], open: string[][] = [];
  const assistant = (step: (plan: Turn['plan']) => string[]): Assistant => async ({ before, plan }) => { heard.push(textOf(before.at(-1)!)); open.push(step(plan)); return 'Gut.'; };
  const first = setUp(t, { path, assistant: assistant((plan) => plan.keep(['Angebot schreiben', 'Verschicken'])) });
  await first.say('Schreib ein Angebot und schick es raus');
  first.chat.close();
  const again = setUp(t, { path, assistant: assistant((plan) => plan.finish(heard.length === 2 ? 1 : 2)) });
  for (const text of ['Wie spät ist es?', 'Weiter im Text', 'Danke dir']) await again.say(text);
  assert.deepEqual(open.slice(0, 3), [['1. Angebot schreiben', '2. Verschicken'], ['2. Verschicken'], []]);
  assert.match(heard[1]!, /offener Plan vom 24\.12\.2026 zu „Schreib ein Angebot und schick es raus“:\n1\. Angebot schreiben\n2\. Verschicken\n/);
  assert.match(heard[2]!, /1\. Angebot schreiben \(erledigt\)/);
  assert.equal(heard[3], 'Danke dir');
});

test('was die KI selbst eingesetzt hat, steht ganz oben in der Frage', async (t) => {
  const { say, last } = setUp(t, { assistant: async ({ run }) => { await run({ command: 'taxNumber', said: '', number: '1234567890' }, 'Steuernummer', ['Strecke 412 km', 'Betrag 5,00 €']); return ''; } });
  await say('Merk dir das');
  assert.deepEqual([last().state, last().items], ['waiting', ['Bitte prüfen, das hat die KI selbst eingesetzt: Strecke 412 km, Betrag 5,00 €']]);
});

test('holt der Assistent ein Ergebnis nicht ab, erfährt der Nutzer es trotzdem', async (t) => {
  let calls = 0;
  const { chat, finish } = setUp(t, { assistant: async ({ run }) => { if (++calls === 1) await run({ command: 'checkBooks', said: '' }, 'Bestand prüfen'); return `Antwort ${calls}`; } });
  chat.say('Schau mal, ob alles sauber ist');
  await new Promise((r) => setTimeout(r, 5));
  await chat.settled();
  await finish();
  await chat.settled();
  assert.equal(calls, 2);
  assert.ok(chat.page().messages.some((m) => /Fertig\. 2 Belege angesehen/.test(m.text)));
});

test('steht alles Nötige schon im Ergebnis, sagt der Assistent nichts dazu', async (t) => {
  let calls = 0;
  const { say, chat, finish, last } = setUp(t, { assistant: async ({ run }) => { if (++calls > 1) return 'NICHTS'; await run({ command: 'checkBooks', said: '' }, 'Bestand prüfen'); return 'Läuft.'; } });
  await say('Prüf meinen Bestand');
  await finish();
  await chat.settled();
  assert.equal(calls, 2);
  assert.match(last().text, /Fertig\. 2 Belege angesehen/);
});

test('scheitert etwas im Hintergrund, erfährt es der Nutzer auch dann, wenn der Assistent schweigt', async (t) => {
  let calls = 0;
  const { say, chat, finish } = setUp(t, { outcome: { ok: false, stopped: false, text: 'Nach 3 von 8 Belegen antwortet Lexware nicht mehr.', problems: [] }, assistant: async ({ run, received }) => { received?.(); if (++calls > 1) return 'NICHTS'; await run({ command: 'checkBooks', said: '', unseen: true }, 'Bestand prüfen'); return 'Läuft.'; } });
  await say('Prüf meinen Bestand');
  await finish();
  await chat.settled();
  assert.equal(chat.page().messages.filter((m) => /3 von 8/.test(m.text)).length, 1);
});

test('ein Fehlschlag im Hintergrund geht auch neben einer neuen Frage und nach einer gescheiterten Antwort nicht verloren', async (t) => {
  const outcome = { ok: false, stopped: false, text: 'Nach 3 von 8 Belegen antwortet Lexware nicht mehr.', problems: [] };
  for (const way of ['frage', 'scheitert'] as const) {
    let calls = 0;
    const { say, chat, finish } = setUp(t, { outcome, assistant: async ({ run, received, arrived = [] }) => {
      calls++;
      if (calls === 1) { await run({ command: 'checkBooks', said: '', unseen: true }, 'Bestand prüfen'); return 'Läuft.'; }
      if (arrived.length > 0) received?.();
      if (way === 'scheitert' && calls === 2) throw new Error('Die Verbindung zur KI brach ab.');
      if (way === 'frage') await run({ command: 'addContact', said: '', facts: {}, name: 'Mühle Grünwald', role: 'customer' }, 'Kunde');
      return 'NICHTS';
    } });
    await say('Prüf meinen Bestand');
    await finish();
    await chat.settled();
    if (way === 'scheitert') await say('Und?');
    assert.equal(chat.page().messages.filter((m) => /3 von 8/.test(m.text)).length, 1, way);
  }
});

test('ist das Ergebnis angekommen, aber noch keine Antwort auf die Frage von eben, darf er nicht schweigen', async (t) => {
  const due: (boolean | undefined)[] = [];
  let calls = 0, release = () => {};
  const held = new Promise<void>((r) => { release = r; }), { say, chat, finish } = setUp(t, { assistant: async ({ run, received, arrived = [], due: mustSay, before }) => {
    calls++;
    if (calls === 1) { await run({ command: 'checkBooks', said: '', unseen: true }, 'Bestand prüfen'); return 'Läuft.'; }
    if (calls === 2) { await held; return 'Gut.'; }
    if (arrived.length > 0) { received?.(); due.push(mustSay?.()); assert.match(JSON.stringify(before), /Antworte ihm darauf/); }
    return 'Die Miete ist gebucht.';
  } });
  await say('Prüf meinen Bestand');
  const second = say('Was kostet Porto?');
  await finish();
  await new Promise((r) => setTimeout(r, 20));
  const third = say('Ist die Miete schon gebucht?');
  release();
  await Promise.all([second, third]);
  await chat.settled();
  assert.deepEqual(due, [true]);
});

test('schreibt der Nutzer, während etwas fertig wird, bekommt der Assistent das Ergebnis genau einmal', async (t) => {
  const got: { arrived: number; due: boolean; hint: string }[] = [];
  const { say, chat, finish } = setUp(t, { assistant: async ({ run, arrived = [], received, due, before }) => {
    received?.();
    got.push({ arrived: arrived.length, due: due!(), hint: before.map((b) => ('text' in b ? b.text : '')).join('\n') });
    if (got.length === 1) { await run({ command: 'checkBooks', said: '' }, 'Bestand prüfen'); return 'Läuft.'; }
    return 'Die Miete ist gebucht.';
  } });
  await say('Prüf meinen Bestand');
  const done = finish();
  chat.say('Ist die Miete schon gebucht?');
  await done;
  await chat.settled();
  await chat.settled();
  const withResult = got.filter((g) => g.arrived > 0);
  assert.deepEqual(withResult.map((g) => g.arrived), [1], 'genau einmal');
  if (withResult[0]!.due) assert.match(withResult[0]!.hint, /Antworte ihm darauf/);
  else assert.match(withResult[0]!.hint, /antworte nur: NICHTS/);
  assert.ok(got.some((g) => g.due && /Miete/.test(g.hint)));
});

test('schweigt der Assistent zweimal nacheinander, weiß er danach noch, was er in beiden Runden nachsah', async (t) => {
  let calls = 0, seen = '';
  const ask = (name: string) => ({ command: 'addContact', said: '', facts: {}, name, role: 'customer' }) as const;
  const { say, chat } = setUp(t, { assistant: async ({ run, keep, before }) => {
    seen = JSON.stringify(before);
    if (++calls === 1) { await run(ask('Mühle Grünwald'), 'Kunde'); await run(ask('Ziegelei Torhaus'), 'Kunde'); return 'NICHTS'; }
    if (calls > 3) return 'Gern.';
    keep?.([{ role: 'assistant', content: `Schritt ${calls}` }]);
    return 'NICHTS';
  } });
  await say('Leg beide an');
  for (const { id } of chat.page().waiting) { await chat.answer(id, false); await chat.settled(); }
  assert.doesNotMatch(chat.page().messages.map((m) => m.text).join(), /NICHTS/);
  await say('Danke');
  assert.match(seen, /Schritt 2.*Schritt 3/);
});

test('ein kurzer Auftrag kommt ohne Ankündigung zurück', async (t) => {
  const seen: Shown[] = [];
  const { chat, finish, last } = setUp(t, { patienceMs: 5000, assistant: async ({ run }) => { seen.push(...await run({ command: 'checkBooks', said: '' }, 'Bestand prüfen')); return 'Alles gut.'; } });
  chat.say('Prüf meinen Bestand');
  await new Promise((r) => setTimeout(r, 20));
  await finish();
  await chat.settled();
  assert.deepEqual([seen.some((s) => s.later), last().text], [false, 'Alles gut.']);
});

test('beantwortet der Nutzer einen Beleg auf der Seite „Rückfragen“, fragt das Gespräch nur noch nach den übrigen', async (t) => {
  const row = (id: number, supplier: string) => unruled(id, supplier, true);
  const doubts = [row(1, 'Turmfunk'), row(2, 'Rabenpost')];
  const { chat, say, last } = setUp(t, { doubts, assistant: async ({ questions }) => { await questions.bookUsual(); return 'NICHTS'; } });
  await say('Buch alles wie bisher');
  const asked = chat.page().messages.find((m) => m.state === 'waiting')!;
  assert.match(asked.text, /diese 2 Belege/);
  doubts.shift();
  chat.answered(1);
  assert.deepEqual([chat.page().messages.find((m) => m.id === asked.id)!.state, last().state], ['withdrawn', 'waiting']);
  assert.match(last().text, /diesen Beleg/);
});

test('die Sammelfrage stellt er nicht zweimal, solange sie unverändert wartet', async (t) => {
  const seen: Shown[] = [], doubts = [unruled(1, 'Turmfunk', true), unruled(2, 'Rabenpost', true), unruled(3, 'Holzhof')];
  const { chat, say } = setUp(t, { doubts, assistant: async ({ questions }) => { seen.push(...await questions.bookUsual()); return 'NICHTS'; } });
  const asked = () => chat.page().messages.filter((m) => /^Soll ich diese/.test(m.text)).map((m) => m.state);
  await say('Buch alles wie bisher');
  await say('Geh sie mit mir durch');
  assert.deepEqual([asked(), seen.at(-1)!.lacks], [['waiting'], 'none']);
  assert.match(seen.at(-1)!.text, /erste der übrigen/);
  doubts[2] = unruled(3, 'Holzhof', true);
  await say('Und jetzt?');
  assert.deepEqual(asked(), ['withdrawn', 'waiting'], 'kommt ein Beleg dazu, fragt er neu');
});

test('das Ergebnis eines Auftrags steht genau einmal da, auch wenn der Assistent es nicht abholt', async (t) => {
  let calls = 0;
  const { say, chat, finish, last } = setUp(t, { assistant: async ({ run }) => { if (++calls > 1) return 'NICHTS'; await run({ command: 'checkBooks', said: '' }, 'Bestand prüfen'); return 'NICHTS'; } });
  await say('Prüf meinen Bestand');
  await finish();
  await chat.settled();
  assert.deepEqual([calls, chat.page().messages.filter((m) => /Fertig\. 2 Belege angesehen/.test(m.text)).length], [2, 1]);
  assert.match(last().text, /Fertig/);
});

test('während ein Auftrag läuft, bleibt das Gespräch frei', async (t) => {
  let calls = 0;
  const seen: Shown[] = [];
  const { chat, finish, last } = setUp(t, { assistant: async ({ run }) => { calls++; if (calls > 1) return 'Alles gut.'; seen.push(...await run({ command: 'checkBooks', said: '' }, 'Bestand prüfen')); return 'Läuft.'; } });
  chat.say('Schau mal, ob bei mir alles sauber ist, und fass es zusammen');
  await new Promise((r) => setTimeout(r, 5));
  await chat.settled();
  // Er antwortet, während der Auftrag noch läuft, und meldet sich danach noch einmal.
  assert.deepEqual([calls, seen.at(-1)?.later, last().text], [1, true, 'Läuft.']);
  await finish();
  await chat.settled();
  assert.deepEqual([calls, last().text], [2, 'Alles gut.']);
});

test('was auf Wiedervorlage liegt, kommt am Tag selbst genau einmal, mit und ohne Assistenten', async (t) => {
  const heard: string[] = [];
  for (const assistant of [undefined, (async ({ before }) => { heard.push(textOf(before.at(-1)!)); return 'Soll ich nachfassen?'; }) satisfies Assistant]) {
    const { chat, followUps, last } = setUp(t, { assistant });
    followUps.add('2026-12-24', 'Angebot AG-7 an Burg Zinne nachfassen');
    followUps.add('2026-12-25', 'morgen');
    chat.followUp(); chat.followUp();
    await chat.settled();
    assert.equal(last().text, assistant ? 'Soll ich nachfassen?' : 'Wiedervorlage: Angebot AG-7 an Burg Zinne nachfassen');
    assert.equal(chat.page().messages.length, assistant ? 2 : 1);
    assert.deepEqual(followUps.list().map((f) => f.day), ['2026-12-25']);
  }
  assert.equal(heard.length, 1);
  assert.match(heard[0]!, /heute dran/);
});

test('fragt von sich aus nach Erinnerung oder Rechnung, aber nie neben einer offenen Frage', async (t) => {
  const overdue: Nudge = { key: 'overdue:1', id: '1', number: 'RE-1', about: 'overdue', days: 12 }, quote: Nudge = { key: 'unanswered:a1', id: 'a1', number: 'AG-1', about: 'unanswered', days: 20 };
  const { chat, did, last, followUps, say } = setUp(t), seen: [string, boolean][] = [], done = (key: string, asked: boolean) => { seen.push([key, asked]); };
  chat.suggest([overdue, quote], done);
  chat.suggest([quote], done);
  await chat.settled();
  assert.deepEqual([seen, chat.page().waiting.length], [[['overdue:1', true]], 1]);
  assert.match(last().text, /^Die Rechnung .*seit 12 Tagen überfällig.* Soll ich Mühle Grünwald diese Zahlungserinnerung/);
  await say('Ja');
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(did, ['remind 1']);
  chat.suggest([quote], done);
  await chat.settled();
  assert.match(last().text, /^Das Angebot AG-1 an Schmiede Amboss GmbH ist 20 Tage alt\. Hat der Kunde zugesagt\? Soll ich daraus eine Rechnung über 119,00 € machen\?/);
  // Eine Meldung danach, und ein „Ja“ gilt nicht mehr dieser Frage.
  chat.tell({ text: 'Zwei Rückfragen sind dazugekommen.' });
  await say('Ja');
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(did.length, 1);
  await chat.answer(chat.page().waiting[0]!.id, false);
  followUps.add('2027-01-05', 'Angebot AG-1 nachfassen');
  chat.suggest([quote], done);
  await chat.settled();
  assert.deepEqual([seen.length, chat.page().waiting], [2, []], 'darauf kommt er am vereinbarten Tag zurück');
});

test('Steuerbeleg: fragt von sich aus zu genau einer Rate, und Privates erfasst er nur ohne Gesellschaft als privat bezahlt', async (t) => {
  const plan = (tax: 'income' | 'trade', day: string, paid?: true) => ({ rate: { tax, day, cents: 41200, ...(paid ? { paid } : {}) }, number: `${tax}-${day}`, name: tax === 'income' ? 'Einkommensteuer' : 'Gewerbesteuer', payee: 'Finanzamt', begun: false });
  for (const company of [false, true]) {
    const { chat, workbench, did, last, say } = setUp(t), seen: [string, boolean][] = [];
    let plans = [plan('income', '2027-01-04'), plan('trade', '2026-11-16', true)];
    Object.assign(workbench, { planTaxReceipts: async () => plans, taxes: () => ({ company, rates: [], papers: [] }) });
    chat.suggest([{ key: 'steuerbeleg:trade:2026-11-16', id: 'trade:2026-11-16', about: 'taxReceipt' }], (key, asked) => { seen.push([key, asked]); });
    await chat.settled();
    assert.deepEqual(seen, [['steuerbeleg:trade:2026-11-16', true]]);
    assert.match(last().text, /den Beleg für deine Vorauszahlung zur Gewerbesteuer anlegen\? Dein Bescheid kommt daran\.$/);
    assert.deepEqual([last().items, did], [['Gewerbesteuer: 412,00 €, fällig am 16.11.2026, vom Privatkonto bezahlt'], []]);
    await say('Ja');
    await new Promise((r) => setTimeout(r, 5));
    assert.deepEqual(did, ['tax trade-2026-11-16', ...(company ? [] : ['privately b9 41200 2026-11-16'])]);
    assert.equal(/klär bitte mit deinem Steuerberater/.test(last().text), company);
    plans = [];
  }
});

test('Steuerbuchungen: Abweichendes kommt als Liste für den Steuerberater, geändert wird nichts', async (t) => {
  const { order, last, did } = setUp(t);
  await order({ command: 'reviewTaxes', period: { from: '2026-01', to: '2026-12' } });
  assert.match(last().text, /^2026: Ein Steuerbeleg steht woanders, als Lexware es vorsieht\. Ich ändere daran nichts\. Zeig die Liste am besten deinem Steuerberater/);
  assert.deepEqual(last().items, ['Stadt Musterstadt, Gewerbesteuer 2026, 15.05.2026, 300,00 €: steht unter „Sonstige Ausgaben“, Gewerbesteuer gehört zu „Gewerbesteuer“']);
  await order({ command: 'reviewTaxes', period: { from: '2025-01', to: '2025-12' } });
  assert.match(last().text, /^2025: Deine 2 Steuerbelege stehen alle unter der Kategorie/);
  assert.deepEqual(did, []);
});

test('Wie lange reicht mein Geld: Antwort zuerst, dann die festen Kosten', async (t) => {
  const { order, last, did } = setUp(t);
  await order({ command: 'showOutlook' });
  assert.match(last().text, /^Dein Geld reicht bis zum 14\.02\.2027\. Danach steht an: Miete\. .*Zahlen deine Kunden pünktlich, kommen noch 500,00 € dazu, und es reicht länger als ein Jahr\. Deine festen Kosten sind im Schnitt 890,00 € im Monat\.$/);
  assert.deepEqual(last().items, ['Miete: 850,00 € jeden Monat, wieder um den 01.01.2027', 'Stadtwerke: bis zu 120,00 € alle drei Monate, wieder um den 15.01.2027']);
  assert.deepEqual(did.filter((d) => !d.includes('readTransactions')), []);
});

test('Steuerbeleg: ohne Bescheid sagt er, wo er ihn braucht', async (t) => {
  const { workbench, order, last } = setUp(t);
  Object.assign(workbench, { planTaxReceipts: async () => [], taxes: () => ({ rates: [], papers: [] }) });
  await order({ command: 'taxReceipt' });
  assert.match(last().text, /brauche ich deinen Steuerbescheid/);
  Object.assign(workbench, { taxes: () => ({ rates: [{ state: 'unknown' }], papers: [{}] }) });
  await order({ command: 'taxReceipt' });
  assert.match(last().text, /schon abgebucht ist, weiß ich noch nicht/);
  Object.assign(workbench, { taxes: () => ({ rates: [{}], papers: [{}] }) });
  await order({ command: 'taxReceipt' });
  assert.match(last().text, /fehlt kein Beleg/);
});

test('was der Nutzer nicht vorgeschlagen haben will, fragt auch das Programm nicht, bis die Zeile vom Merkzettel gelöscht ist', async (t) => {
  const overdue: Nudge = { key: 'overdue:1', id: '1', number: 'RE-1', about: 'overdue', days: 12 }, quote: Nudge = { key: 'unanswered:a1', id: 'a1', number: 'AG-1', about: 'unanswered', days: 20 };
  const { chat, last } = setUp(t), seen: string[] = [], done = (key: string) => { seen.push(key); };
  chat.mutes.set('erinnerung', true);
  chat.mutes.set('erinnerung', true);
  assert.deepEqual(chat.notes().map((n) => n.text), ['Ich schlage dir Zahlungserinnerungen und Mahnungen nicht mehr von mir aus vor. Verlangst du es, mache ich es weiterhin.']);
  chat.suggest([overdue], done);
  await chat.settled();
  assert.deepEqual([seen, chat.page().messages], [[], []]);
  chat.suggest([overdue, quote], done);
  await chat.settled();
  assert.deepEqual(seen, ['unanswered:a1'], 'anderes schlägt er weiter vor');
  await chat.answer(last().id, false);
  chat.removeNote(chat.notes()[0]!.id);
  chat.suggest([overdue], done);
  await chat.settled();
  assert.deepEqual(seen, ['unanswered:a1', 'overdue:1']);
});

test('was in Lexware schon erledigt ist, überspringt er, und ohne Verbindung merkt er sich nichts', async (t) => {
  const quotes = ['a1', 'a2'].map((id): Nudge => ({ key: id, id, about: 'accepted' }));
  for (const [error, expected] of [[new Error('Dazu gibt es schon eine Rechnung.'), [['a1', false], ['a2', false]]], [new LexwareError('Störung', 500), []], [new LexwareError('überlastet', 503), []]] as const) {
    const { chat, workbench } = setUp(t), seen: [string, boolean][] = [];
    workbench.viewSource = async () => { throw error; };
    chat.suggest(quotes, (key, asked) => { seen.push([key, asked]); });
    await chat.settled();
    assert.deepEqual([seen, chat.page().messages], [expected, []]);
  }
});

test('wer dazwischenredet, wird genau einmal gehört, und sein Satz steht am Ende', async (t) => {
  const heard: string[][] = [], waiting: (() => void)[] = [];
  const { chat } = setUp(t, { assistant: async ({ before }) => { heard.push(before.map(textOf)); if (heard.length === 1) await new Promise<void>((resolve) => { waiting.push(resolve); }); return `Antwort ${heard.length}`; } });
  chat.say('Erster Gedanke');
  await new Promise((r) => setTimeout(r, 5));
  chat.say('Zweiter Gedanke');
  chat.say('Dritter Gedanke');
  waiting[0]!();
  await chat.settled();
  assert.deepEqual(heard, [['Erster Gedanke'], ['Erster Gedanke', 'Antwort 1', 'Zweiter Gedanke', 'Dritter Gedanke']]);
});

test('ein Zuruf mitten im Auftrag kommt an und wird danach nicht noch einmal beantwortet', async (t) => {
  let turns = 0;
  const got: string[][] = [], causes: string[] = [];
  const { chat, last } = setUp(t, { assistant: async ({ overheard, said }) => { turns++; await new Promise((r) => setTimeout(r, 20)); got.push(overheard!(), overheard!()); causes.push(said()); return 'Gebucht, ohne Tanken.'; } });
  chat.say('Buch alles');
  await new Promise((r) => setTimeout(r, 5));
  chat.say('Aber ohne Tanken');
  await chat.settled();
  assert.deepEqual([turns, got, causes, last().text], [1, [['Aber ohne Tanken'], []], ['Buch alles Aber ohne Tanken'], 'Gebucht, ohne Tanken.']);
});

test('ohne Kontaktliste geht nichts an den Assistenten, sonst stünden Namen von Personen darin', async (t) => {
  let calls = 0;
  const { say, last } = setUp(t, { no: 'names', assistant: async () => { calls++; return ''; } });
  await say('Wie geht es der Mühle?');
  assert.deepEqual([calls, last().state], [0, 'failed']);
});

test('beim Anlegen und Ändern eines Kontakts kommt die Anschrift auf Wunsch aus dem Impressum', async (t) => {
  const { order, did, last } = setUp(t);
  await order({ command: 'addContact', facts: {}, site: 'gasthof.example', name: 'Gasthof Fallgitter', role: 'customer' });
  assert.deepEqual([last().items, did], [['Firma: Gasthof Fallgitter GmbH, als customer', 'Rechnungsadresse: Am Wall 3', 'Die Anschrift steht so im Impressum von gasthof.example.'], ['imprint gasthof.example']]);
});

test('fehlen Lexware Angaben, fragt er vor dem Fertigstellen noch einmal', async (t) => {
  for (const [lacking, words] of [['details', /Firmenanschrift.*trotzdem fertigstellen/], ['eInvoice', /E-Rechnung.*trotzdem fertigstellen/]] as const) {
    const { chat, order, did, last } = setUp(t, { lacking });
    await order({ command: 'finishDraft', name: 'Schmiede Amboss', types: ['invoice'] });
    assert.match(last().text, /über 119,00.€ fertigstellen\? .*Verschickt wird dabei nichts/);
    await chat.answer(last().id, true);
    assert.match(last().text, words);
    assert.deepEqual([last().state, did], ['waiting', ['finish d2']]);
    await chat.answer(last().id, true);
    assert.deepEqual([did.at(-1), last().text], [`finish d2 trotz ${lacking}`, 'Rechnung RE-1007 an Schmiede Amboss ist fertig. Zum Verschicken sag: Verschick die Rechnung RE-1007.']);
  }
});

test('das Stoppwort erkennt er auch mit zerlegten Umlauten', async (t) => {
  const { chat, last } = setUp(t);
  chat.say('Hör auf'.normalize('NFD'));
  assert.match(last().text, /Gerade läuft nichts/);
});

test('eine Zahlung zu einem Beleg: ohne Minus gefragt, und die offene Anzahlung mit derselben Nummer steht dabei', async (t) => {
  const paid = (id: string, date: string, cents: number) => ({ id, name: 'Bauholz', date, purpose: 'RE-1008', cents, state: 'open' });
  const { order, last } = setUp(t, { lines: [paid('u1', '2026-12-20', -66000), paid('u2', '2026-12-02', -60000)] });
  await order({ command: 'linkPayment', name: 'Bauholz', numbers: ['RE-1008'], cents: [66000] });
  assert.match(last().text, /über 660,00/);
  assert.match(last().items!.join(), /RE-1008 steht auch bei der Zahlung vom 02\.12\.2026 über 600,00/);
});

test('gleichartige Belege eines Lieferanten stehen in einer Zeile, fremde Währung bleibt einzeln', () => {
  const row = (id: number, supplier: string, category: string, more = {}) => ({ id, receipt: `b${id}`, askedAt: '', supplier, number: `N-${id}`, grossCents: 1000, doubts: [], proposal: [{ category, grossCents: 1000, taxPercent: 19 }], ...more });
  assert.deepEqual(usualLines([row(1, 'Rabenpost', 'Porto'), row(2, 'Burgbedarf', 'Bürobedarf'), row(3, 'Rabenpost', 'Porto'), row(4, 'Rabenpost', 'Werbekosten'), row(5, 'Rabenpost', 'Porto', { foreign: '12,00 USD' })]).map((l) => l.replace(/\s/g, ' ')), [
    'Rabenpost, 2 Belege, zusammen 20,00 €: Porto (Nr. N-1, N-3)', 'Burgbedarf, Nr. N-2, 10,00 €: Bürobedarf', 'Rabenpost, Nr. N-4, 10,00 €: Werbekosten', 'Rabenpost, Nr. N-5, 12,00 USD: Porto',
  ]);
});

test('nach dem Buchen legt er gleich vor, was wie bisher gehört', async (t) => {
  const { chat, order, last, did, finish } = setUp(t, { doubts: [unruled(1, 'Rabenpost', true), unruled(2, 'Burgbedarf')] });
  await order({ command: 'bookReceipts' });
  await chat.answer(last().id, true);
  await finish();
  assert.deepEqual(did, ['bookReceipts']);
  assert.match(last().text, /Soll ich diesen Beleg so buchen/);
  assert.match(last().items!.join(), /Rabenpost.*Porto/);
  assert.doesNotMatch(last().items!.join(), /Burgbedarf/);
});

test('die Sammelfrage nennt das Bedenken beim Tanken, sonst bestätigt der Nutzer etwas, das er nicht gelesen hat', async (t) => {
  const row = (id: number, doubt: string) => ({ id, supplier: 'Tankhof', grossCents: 1000, doubts: [doubt], proposal: [{ category: 'Kraftstoff/Ladestrom', grossCents: 1000, taxPercent: 19 }], asUsual: true, few: true });
  for (const [doubt, warned] of [[`Zu wenig Vergleich. ${onlyCompanyCar}`, 1], ['Zu wenig Vergleich.', 0]] as const) {
    const { chat, order, last, finish } = setUp(t, { doubts: [row(1, doubt), row(2, doubt)] });
    await order({ command: 'bookReceipts' });
    await chat.answer(last().id, true);
    await finish();
    assert.equal(last().items!.filter((i) => i === `Bedenke: ${onlyCompanyCar}`).length, warned);
  }
});

test('ein kleiner Rest kommt mit in die Sammelfrage, ein großer danach', async (t) => {
  for (const [count, now] of [[27, 27], [35, 35], [36, 25]] as const) {
    const { chat, order, last, finish } = setUp(t, { doubts: Array.from({ length: count }, (_, i) => ({ ...unruled(i + 1, 'Rabenpost', true), few: true })) });
    await order({ command: 'bookReceipts' });
    await chat.answer(last().id, true);
    await finish();
    assert.equal(last().yes, `${now} Belege buchen`);
    assert.equal(/kommen danach dran/.test(last().text), now < count);
  }
});

test('ein Teil einer Zahlung ist privat: ohne Betrag fragt er, bei mehreren zählt der Tag', async (t) => {
  const { chat, order, did, last } = setUp(t, { transactionsRead: true });
  await order({ command: 'splitPrivate', name: 'Tankstelle' });
  assert.match(last().text, /Wie viel/);
  await order({ command: 'splitPrivate', name: 'Tankstelle', cents: [1500] });
  assert.match(last().text, /Welche Zahlung/);
  await order({ command: 'splitPrivate', name: 'Tankstelle', day: '12-20', cents: [1500] });
  assert.match(last().text, /schlägt selbst etwas vor/);
  await order({ command: 'splitPrivate', name: 'Tankstelle', day: '12-14', cents: [1550] });
  assert.match(last().text, /14\.12\.2026 15,50.€ als privat.*84,50.€ bleiben offen/);
  assert.deepEqual(did, []);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['split u1 1550 von 10000']);
});

test('ein gescheiterter Auftrag sieht nicht wie ein Erfolg aus', async (t) => {
  const { order, finish, last } = setUp(t, { outcome: { ok: false, stopped: false, text: 'Bitte melde dich zuerst an.', problems: ['Bitte melde dich zuerst an.'] } });
  await order({ command: 'previewReceipts' });
  await finish();
  assert.deepEqual([last().state, last().text, last().items], ['failed', 'Bitte melde dich zuerst an.', undefined]);
});

test('was unterwegs nicht ging, steht unter dem Ergebnis', async (t) => {
  const { chat, order, finish, last } = setUp(t, { outcome: { ok: true, stopped: false, text: 'Fertig. 2 Belege angesehen.', problems: ['Rabenpost: Lexware hat abgelehnt.'] } });
  await order({ command: 'bookReceipts' });
  await chat.answer(last().id, true);
  await finish();
  assert.ok(last().items?.includes('Rabenpost: Lexware hat abgelehnt.'));
});

test('antwortet die KI auch nach mehreren Versuchen nicht, genügt ein Knopf statt derselben Nachricht noch einmal', async (t) => {
  const heard: string[][] = [];
  const { chat, last } = setUp(t, { assistant: async ({ before }) => { heard.push(before.map(textOf)); if (heard.length === 1) throw new NoAnswer('Die kostenlosen Modelle sind gerade überlaufen.'); return 'Erledigt.'; } });
  chat.say('Buch die Tankbelege');
  await chat.settled();
  assert.deepEqual([last().text, last().yes, last().state], ['Die kostenlosen Modelle sind gerade überlaufen.', 'Noch einmal versuchen', 'waiting']);
  await chat.answer(last().id, true);
  await chat.settled();
  assert.match(heard[1]!.at(-1)!, /blieb ohne Antwort: „Buch die Tankbelege“/);
  assert.equal(last().text, 'Erledigt.');
});

test('eine Nachricht ohne Antwort geht beim Beenden nicht verloren: Er fragt danach und fängt nicht von selbst an', async (t) => {
  const path = join(await testFolder(t, () => { fourth.chat.close(); }), 'b.db'), heard: string[][] = [];
  const first = setUp(t, { path, assistant: ({ signal }) => new Promise((_, no) => { signal!.addEventListener('abort', () => no(new Error('beendet'))); }) });
  first.chat.say('Buch die Tankbelege');
  first.chat.close();
  const assistant: Assistant = async ({ before }) => { heard.push(before.map(textOf)); return 'Erledigt.'; };
  const second = setUp(t, { path, assistant }), asked = second.last();
  assert.match(asked.text, /nicht mehr geantwortet.*„Buch die Tankbelege“/);
  assert.deepEqual([asked.state, heard.length], ['waiting', 0]);
  await second.chat.answer(asked.id, true);
  await second.chat.settled();
  assert.match(heard[0]!.at(-1)!, /blieb ohne Antwort: „Buch die Tankbelege“/);
  assert.equal(second.last().text, 'Erledigt.');
  second.chat.close();
  // Beantwortet ist beantwortet.
  const third = setUp(t, { path, assistant });
  assert.equal(third.last().text, 'Erledigt.');
  third.chat.say('Und die Portobelege');
  third.chat.close();
  // Schreibt der Nutzer einfach weiter, liest der Assistent beides, und die Frage danach ist erledigt.
  const fourth = setUp(t, { path, assistant });
  await fourth.say('Lass die Tankbelege weg');
  assert.ok(heard.at(-1)!.some((text) => text.includes('Und die Portobelege')));
  assert.equal(fourth.chat.page().waiting.length, 0);
});

test('der Anfang des Gesprächs rückt nur in Stücken weiter, damit der Zwischenspeicher der Anbieter greift', () => {
  const start = (total: number) => Math.max(0, total - steady(total, 40, 20));
  assert.deepEqual([10, 40, 41, 59, 60, 79, 80].map(start), [0, 0, 0, 0, 20, 20, 40]);
});

test('hat bis zu einem Tag jemand anders gebucht, nennt er alles Ältere, das er selbst schon gebucht hat', async (t) => {
  const { chat, order } = setUp(t);
  await order({ command: 'newRule', rule: { type: 'ask', name: 'Kanzlei', text: 'Bis Ende Juni hat die Kanzlei gebucht.', when: { before: '2026-07-01' } } });
  await chat.answer(chat.page().messages.find((m) => m.state === 'waiting')!.id, true);
  await chat.settled();
  const told = chat.page().messages.find((m) => m.text.startsWith('Einen Beleg aus der Zeit davor'));
  assert.match(told?.text ?? '', /zählt er doppelt/);
  assert.match(told?.items?.[0] ?? '', /^Turmfunk Telekom GmbH, Nr\. TT-8120, 09\.06\.2026, 29,75.€$/);
});

test('das Gespräch übersteht einen Neustart, Wartendes gilt weiter, Laufendes gilt als unterbrochen', async (t) => {
  const path = join(await testFolder(t, () => { after.chat.close(); }), 'gespraech.sqlite');
  const before = setUp(t, { path });
  await before.order({ command: 'newRule', rule: { type: 'book', name: 'Turmhost', text: 'Turmhost ist Internet', when: { suppliers: ['Turmhost'] }, category: 'Internet', autonomous: false } });
  await before.order({ command: 'previewReceipts' });
  before.chat.close();

  const after = setUp(t, { path });
  const waiting = after.chat.page().messages.find((m) => m.state === 'waiting')!;
  assert.match(waiting.text, /Turmhost ist Internet/);
  assert.equal(after.last().state, 'interrupted');
  await after.chat.answer(waiting.id, true);
  assert.deepEqual(after.did, ['saveRule neu']);
});

test('eine neue Regel wirkt gleich auf die liegenden Belege, und die Frage sagt das vorher', async (t) => {
  const rule = { type: 'book', name: 'Turmhost', text: 'Turmhost ist Internet', when: { suppliers: ['Turmhost'] }, category: 'Internet', autonomous: false } as const;
  for (const more of [[], [{ rule: { ...rule, name: 'Rabenpost', when: { suppliers: ['Rabenpost'] } } }]]) {
    const { order, chat, did, last } = setUp(t, { forRules: ['b1', 'b2'] });
    await order({ command: 'newRule', rule, ...(more.length > 0 ? { more } : {}) });
    const asked = last();
    assert.match([asked.text, ...asked.items ?? []].join(' '), /Nach dem Ja wende ich (sie|die Regeln) gleich auf 2 offene Belege an/);
    assert.deepEqual(did, []);
    await chat.answer(asked.id, true);
    assert.equal(did.at(-1), 'bookReceipts');
  }
  const reading = setUp(t, { forRules: ['b1'], stage: 'read' });
  await reading.order({ command: 'newRule', rule });
  await reading.chat.answer(reading.last().id, true);
  assert.ok(!reading.did.includes('bookReceipts'), 'beim Ansehen bucht er nichts');
});

test('mehrere Regeln: Das weiter reichende Ja gibt alle frei, das andere keine', async (t) => {
  const rule = { type: 'book', name: 'Turmhost', text: 'Turmhost ist Internet', when: { suppliers: ['Turmhost'] }, category: 'Internet', autonomous: false } as const;
  for (const also of [false, true]) {
    const drafted: boolean[] = [], { order, chat, last } = setUp(t, { drafted });
    await order({ command: 'newRule', rule, more: [{ rule: { ...rule, name: 'Rabenpost', when: { suppliers: ['Rabenpost'] } } }] });
    assert.equal(last().yesAlso, 'Alle ohne Rückfrage buchen');
    drafted.length = 0;
    await chat.answer(last().id, true, also);
    assert.deepEqual(drafted, [also, also]);
    assert.equal(chat.page().messages.some((m) => /trotzdem vorher/.test(m.text)), also, 'warum danach noch eine Frage kommen kann, steht dabei');
  }
});

test('lässt sich ein Ergebnis nicht zeigen, sagt das Gespräch warum', async (t) => {
  const { order, finish, last } = setUp(t, { reports: () => { throw new Error('Die Zahlen passen nicht zusammen.'); } });
  await order({ command: 'previewReceipts' });
  await finish();
  assert.deepEqual([last().state, last().text], ['failed', 'Die Zahlen passen nicht zusammen.']);
});

test('Zahlung zu einem Beleg: ohne Nummer fragt er, unbekannte nennt er, sonst sagt er vorher, was offen bleibt', async (t) => {
  const { chat, order, did, last } = setUp(t, { transactionsRead: true });
  await order({ command: 'linkPayment', name: 'Mühle', numbers: [] });
  assert.match(last().text, /Nenn mir bitte seine Nummer/);
  await order({ command: 'linkPayment', name: 'Mühle', numbers: ['RE-9999'] });
  assert.match(last().text, /RE-9999 finde ich nicht/);
  await order({ command: 'linkPayment', name: 'Köhlerei', numbers: ['RE-1008'] });
  assert.match(last().text, /keine Zahlung/);
  await order({ command: 'linkPayment', name: 'Mühle', numbers: ['RE-1008'] });
  assert.match(last().text, /188,00.€ bleiben am Beleg offen/);
  assert.deepEqual(did, []);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['link u9 d5 18800']);
});

test('eine Zahlung mit Skonto oder für zwei Rechnungen: Er zeigt alles vorher und bucht beides in einem Zug', async (t) => {
  const { chat, order, did, last } = setUp(t, { transactionsRead: true });
  await order({ command: 'linkPayment', name: 'Mühle', numbers: ['RE-1008'] });
  assert.match(last().items!.join(), /188,00.€ können Skonto sein/);
  await order({ command: 'linkPayment', name: 'Mühle', numbers: ['RE-1008'], discount: true });
  assert.match(last().text, /188,00.€ gelten als Skonto\. Damit ist er ganz bezahlt/);
  await chat.answer(last().id, true);
  await order({ command: 'linkPayment', name: 'Mühle', numbers: ['RE-1008', 'RE-1007'] });
  assert.match(last().text, /diesen 2 Belegen/);
  assert.equal(last().items!.length, 2);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['link u9 d5 0 Skonto 18800', 'link u9 d5+d2 0']);
  await order({ command: 'linkPayment', name: 'Mühle', numbers: ['RE-1008', 'RE-9999'] });
  assert.match(last().text, /RE-9999 finde ich nicht/);
});

test('„Tankstelle“ findet auch die Marke am Umsatz', async (t) => {
  const { order, last } = setUp(t, { transactionsRead: true, payees: ['ARAL AG', 'Kistenwerk'] });
  await order({ command: 'splitPrivate', name: 'Tankstelle', cents: [1500] });
  assert.match(last().text, /an ARAL AG vom .* 15,00.€ als privat/);
});

test('ältere Nachrichten kommen seitenweise, die Suche findet auch Umlaute', async (t) => {
  const { chat, say } = setUp(t);
  for (let i = 0; i < 30; i++) await say(`Stopp`);
  await say('Übermorgen ÄRGER?');
  const page = chat.page();
  assert.deepEqual([page.messages.length, page.more], [50, true]);
  const older = chat.page({ before: page.messages[0]!.id });
  assert.deepEqual([older.messages.length, older.more], [12, false]);
  assert.deepEqual(chat.page({ search: 'ärger' }).messages.map((m) => m.text), ['Übermorgen ÄRGER?']);
});

test('ein Halt wirkt sofort und fragt kein Modell', async (t) => {
  const { chat, live, last } = setUp(t);
  let free = () => {};
  const other = live.exclusive('readMonth', () => new Promise<void>((resolve) => { free = resolve; }));
  chat.say('Stopp!');
  assert.ok(live.stopping);
  assert.match(last().text, /^Angehalten\. Ich habe mittendrin abgebrochen.*Sag „Weiter“/);
  free();
  await other;
  assert.deepEqual([live.paused, live.busy], [true, true], 'auch danach beginnt nichts von selbst');
  chat.say('Mach weiter');
  assert.deepEqual([live.paused, live.busy, last().text], [false, false, 'Es geht weiter.']);
});

const entry = (id: number, at: string, subject: string, more: Partial<LogRow> = {}): LogRow => ({ id, at, subject, change: 'ohne Kategorie → Telekommunikation 39,90 €', reason: 'Alle Angaben gelesen, keine Auffälligkeit.', outcome: 'done', by: 'rule', rules: ['Turmfunk ist Telekommunikation.'], ...more });
const byUser: Partial<LogRow> = { by: 'user', reason: 'Gefragt wegen: Der Betrag ist höher als sonst.' };
const log = [
  entry(5, '2026-12-22T09:00:00Z', 'Turmfunk, Nr. TF-5, 39,90 €'),
  // In Deutschland war es da schon Montag.
  entry(4, '2026-12-20T23:30:00Z', 'Turmfunk, Nr. TF-4, 39,90 €'),
  (({ rules: _, ...e }) => e)(entry(3, '2026-12-16T09:00:00Z', 'Schmiede Amboss, Nr. SA-3, 80,00 €', byUser)),
  entry(2, '2026-12-15T09:00:00Z', 'Turmfunk, Nr. TF-2, 39,90 €', { outcome: 'failed' }),
  entry(1, '2026-12-13T23:30:00Z', 'Turmfunk, Nr. TF-1, 39,90 €', { rules: ['Turmfunk ist mein Telefon.'] }),
];

test('F1: Was er letzte Woche allein gebucht hat, vollständig und mit dem, was nicht geklappt hat', async (t) => {
  const { order, last, did } = setUp(t, { log, stage: 'read' });
  await order({ command: 'recallWork', days: { from: '2026-12-14', to: '2026-12-20' }, alone: true });
  assert.match(last().text, /^Vom 14\.12\.2026 bis 20\.12\.2026 habe ich allein 2 Sachen erledigt:$/);
  assert.deepEqual(last().items, ['15.12.2026, Turmfunk, Nr. TF-2, 39,90 €: ohne Kategorie → Telekommunikation 39,90 € (nicht geklappt). Nach deiner Regel, ohne Rückfrage.', '14.12.2026, Turmfunk, Nr. TF-1, 39,90 €: ohne Kategorie → Telekommunikation 39,90 €. Nach deiner Regel, ohne Rückfrage.']);
  await order({ command: 'recallWork', days: { from: '2026-12-14', to: '2026-12-20' }, alone: false });
  assert.equal(last().items?.length, 3);
  assert.match(last().items![0]!, /Schmiede Amboss.*Gefragt wegen: Der Betrag ist höher als sonst\.$/);
  await order({ command: 'recallWork', days: { from: '2026-12-01', to: '2026-12-01' }, alone: false });
  assert.match(last().text, /^Am 01\.12\.2026 habe ich nichts geändert/);
  assert.deepEqual(did, []);
});

test('Anlass, Gäste, Verwendungszweck und Mailtext erfährt der Assistent nicht, der Nutzer schon', async (t) => {
  const meal = 'ohne Kategorie → Bewirtung 80,00 €', guests = entry(7, '2026-12-16T09:00:00Z', 'Weinstube, Nr. W-7, 80,00 €', { change: `${meal}, dazu „Teilnehmer: Erika Klee“`, told: meal });
  let told = '';
  const talk = setUp(t, { log: [guests], assistant: async ({ run, works }) => {
    told += JSON.stringify(await run({ command: 'recallWork', said: '', days: { from: '2026-12-14', to: '2026-12-20' }, alone: false }, 'Logbuch'));
    told += JSON.stringify(await run({ command: 'explainBooking', said: '', name: 'Weinstube' }, 'Erklären'));
    const transfers = run({ command: 'prepareTransfers', said: '' }, 'Überweisen');
    while (!talk.did.includes('readTransactions')) await new Promise(setImmediate);
    await talk.finish();
    told += JSON.stringify(await transfers);
    told += JSON.stringify(works.list());
    return 'Gut.';
  } });
  await talk.say('Was war los?');
  assert.match(told, /Bewirtung 80,00/);
  assert.match(told, /wartet auf das Ja/);
  assert.doesNotMatch(told, /Erika Klee|Zweck/);
  const shown = JSON.stringify(talk.chat.page().messages.map((m) => m.items));
  assert.match(shown, /Erika Klee/);
  assert.match(shown, /Zweck/);
});

test('wer einmal versteckt war, bleibt es auch nach einem Neustart', async (t) => {
  const path = join(await testFolder(t, () => { chat.close(); }), 'chat.db'), store = new ChatStore(path);
  store.people = [{ name: 'Emil Tannenzapfen', also: ['Tannenzapfen'] }];
  store.close();
  let hidden = '';
  const { say, chat } = setUp(t, { path, assistant: async ({ aliases }) => { hidden = aliases.hide('Emil Tannenzapfen, Tannenzapfen'); return 'Moin.'; } });
  await say('Guten Morgen');
  assert.equal(hidden, '[Person 1], [Person 1]');
});

test('F1: auch eine lange Liste wird nicht gekürzt', async (t) => {
  const { order, last } = setUp(t, { log: Array.from({ length: 45 }, (_, i) => entry(i, '2026-12-23T09:00:00Z', `Beleg ${i}`)) });
  await order({ command: 'recallWork', days: { from: '2026-12-14', to: '2026-12-20' }, alone: true });
  assert.match(last().text, /nichts geändert/);
  const all = setUp(t, { log: Array.from({ length: 45 }, (_, i) => entry(i, '2026-12-16T09:00:00Z', `Beleg ${i}`)) });
  await all.order({ command: 'recallWork', days: { from: '2026-12-14', to: '2026-12-20' }, alone: true });
  assert.equal(all.last().items?.length, 45);
});

test('F2: Warum ein Beleg so gebucht ist, mit der Regel von damals', async (t) => {
  const { order, last } = setUp(t, { log });
  await order({ command: 'explainBooking', name: 'Turmfunk', number: 'TF-1' });
  assert.match(last().text, /nach deiner Regel gebucht/);
  assert.deepEqual(last().items?.slice(0, 2), ['Turmfunk, Nr. TF-1, 39,90 €: ohne Kategorie → Telekommunikation 39,90 €, am 14.12.2026', 'Deine Regel, wie sie damals galt: „Turmfunk ist mein Telefon.“']);
  await order({ command: 'explainBooking', name: 'Turmfunk', number: '4711' });
  assert.match(last().items!.join(), /TF-5/, 'eine Nummer, die nirgends steht, verdeckt den Namen nicht');
  await order({ command: 'explainBooking', name: 'Turmfunk' });
  assert.match(last().items!.join(), /TF-5.*„Turmfunk ist Telekommunikation\.“.*neueste Buchung dazu\. 2 weitere stehen/);

  const wordy = setUp(t, { log });
  await wordy.order({ command: 'explainBooking', name: 'Turmfunk Telekommunikation' });
  assert.match(wordy.last().items!.join(), /TF-5/);

  const user = setUp(t, { log });
  await user.order({ command: 'explainBooking', name: 'Schmiede Amboss' });
  assert.match(`${user.last().text} ${user.last().items!.join()}`, /du mir bestätigt.*Der Betrag ist höher als sonst/);

  const unknown = setUp(t, { log });
  await unknown.order({ command: 'explainBooking', name: 'Rabenpost' });
  assert.match(unknown.last().text, /steht keine Buchung in meinem Logbuch/);
  const vague = setUp(t, { log });
  await vague.order({ command: 'explainBooking' });
  assert.match(vague.last().text, /Welchen Beleg meinst du/);
});

test('eine Zuordnung löst er erst, wenn die Zahlung eindeutig ist und der Nutzer gesehen hat, was daran hängt', async (t) => {
  const { chat, order, did, last } = setUp(t);
  await order({ command: 'release', name: 'Tankstelle' });
  assert.deepEqual([last().state, last().items?.length], [undefined, 2]);
  await order({ command: 'release', name: 'Tankstelle', day: '12-14' });
  assert.deepEqual([did, last().state, last().yes, last().items], [[], 'waiting', 'Zuordnung lösen', ['Privatentnahmen allgemein (2100), 100,00 €']]);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['release u1 1']);
  assert.match(last().text, /wieder offen/);
  await order({ command: 'release', id: 'u1' });
  assert.match(last().text, /14\.12\.2026.*lösen\?/, 'der Knopf meint genau diese Zahlung');
});

const bankLine = (id: string, cents: number, more: object = {}) => ({ id, account: 'Burgbank', name: `Firma ${id}`, date: '2026-12-20', purpose: '', cents, state: 'open' as const, ...more });
test('nach dem Lesen der Umsätze nennt er auch, was ungeklärt ist, und sagt nur dann „fehlt nichts“, wenn es stimmt', async (t) => {
  const told = async (lines: ReturnType<typeof bankLine>[]) => {
    const talk = setUp(t, { lines });
    await carryAndRead(talk, { command: 'readTransactions' });
    return talk.last();
  };
  const clear = await told([bankLine('a', 5000, { confirm: 'link', match: { sure: false, message: '' } }), bankLine('b', -900, { state: 'assigned' })]);
  assert.match(clear.text, /Zu keiner Ausgabe fehlt ein Beleg\.$/);
  const rest = await told([bankLine('c', 94000, { state: 'partial', openCents: 9400 })]);
  assert.match(rest.text, /Ein Umsatz ist noch ungeklärt:$/);
  assert.doesNotMatch(rest.text, /fehlt/);
  assert.match(rest.items!.join(), /Firma c, 940,00.€ Eingang, davon 94,00.€ offen/);
  const both = await told([bankLine('d', -1200, { missing: true }), bankLine('e', 7000)]);
  assert.match(both.text, /Zu einer Ausgabe fehlt ein Beleg\. War davon etwas privat, sag es mir einfach:/);
  assert.equal(both.items!.at(-1), 'Außerdem: Ein Umsatz ist noch ungeklärt.');
});

test('die Liste steht schon im Gespräch: Zählt die KI sie noch einmal auf, liest der Nutzer sie trotzdem nur einmal', async (t) => {
  const lines = [bankLine('a', -1200, { missing: true }), bankLine('b', -900, { missing: true })];
  let calls = 0;
  const { say, chat, finish } = setUp(t, { lines, assistant: async ({ run, arrived = [], received }) => {
    if (++calls === 1) { await run({ command: 'readTransactions', said: '' }, 'Umsätze lesen'); return 'NICHTS'; }
    const items = arrived.flatMap((shown) => shown.items ?? []);
    received?.();
    assert.equal(items.length, 2);
    return `Zu zwei Ausgaben fehlt ein Beleg:\n${items.map((item) => `- ${item}`).join('\n')}\n\nMehr fehlt nicht.`;
  } });
  await say('Welche Belege fehlen?');
  await finish();
  await chat.settled();
  assert.equal(calls, 2);
  const { messages } = chat.page();
  assert.equal(messages.filter((m) => [m.text, ...m.items ?? []].join().includes('Firma a')).length, 1);
  assert.equal(messages.at(-1)!.text, 'Mehr fehlt nicht.');
});

test('bleibt die Antwort auf ein fertiges Ergebnis aus, bekommt der Assistent es beim zweiten Versuch wieder', async (t) => {
  const got: number[] = [];
  const { say, chat, finish, last } = setUp(t, { lines: [bankLine('a', -1200, { missing: true })], assistant: async ({ run, arrived = [], received }) => {
    got.push(arrived.length);
    if (got.length === 1) { await run({ command: 'readTransactions', said: '' }, 'Umsätze lesen'); return 'NICHTS'; }
    if (got.length === 2) throw new NoAnswer('Die kostenlosen Modelle sind gerade überlaufen.');
    received?.();
    return 'Ein Beleg fehlt.';
  } });
  await say('Welche Belege fehlen?');
  await finish();
  await chat.settled();
  assert.equal(last().yes, 'Noch einmal versuchen');
  await chat.answer(last().id, true);
  await chat.settled();
  await say('Danke');
  assert.deepEqual(got, [0, 1, 1, 0]);
});

test('hält die Notbremse den Assistenten an, geht es erst nach einem Ja weiter', async (t) => {
  let halted = true;
  const { say, last, chat } = setUp(t, { goOn: () => { halted = false; }, assistant: async () => { if (!halted) return 'Gern.'; throw new LimitReached('Ich habe den Assistenten angehalten.'); } });
  await say('Buch die Belege');
  assert.deepEqual([last().state, last().page, last().yes], ['waiting', 'limit', 'Weiterarbeiten']);
  await say('ja');
  assert.match(last().text, /arbeitet wieder/);
  await say('Buch die Belege');
  assert.equal(last().text, 'Gern.');
  assert.equal(chat.page().waiting.length, 0);
});

test('gleichartige Abbuchungen bucht er zusammen, nachdem der Nutzer alle gesehen hat', async (t) => {
  const run = async (options: Parameters<typeof setUp>[1], wanted: Wanted) => {
    const talk = setUp(t, options);
    await carryAndRead(talk, wanted);
    return talk;
  };
  const fees = await run({}, { command: 'bookTogether', as: 'fees' });
  assert.deepEqual([fees.did, fees.last().state, fees.last().yes, fees.last().items?.length], [['readTransactions'], 'waiting', 'Beide buchen', 2]);
  assert.match(fees.last().text, /zusammen 17,80.€ als Kontogebühren/);
  await fees.chat.answer(fees.last().id, true);
  assert.equal(fees.did.at(-1), 'together u4,u5 Nebenkosten des Geldverkehrs');
  assert.match(fees.last().text, /2 Abbuchungen sind als Kontogebühren gebucht/);

  const outcome: Outcome = { ok: true, stopped: false, text: 'Unklar, ob es geklappt hat.', problems: [] };
  const halted = await run({ outcome }, { command: 'bookTogether', as: 'fees' });
  outcome.ok = false;
  await halted.chat.answer(halted.last().id, true);
  assert.deepEqual([halted.last().state, halted.last().text], ['failed', 'Ich habe 1 von 2 gebucht und dann aufgehört. Unklar, ob es geklappt hat.']);

  const november = await run({ }, { command: 'bookTogether', as: 'fees', days: { from: '2026-11-01', to: '2026-11-30' } });
  assert.equal(november.last().items?.length, 1);
  const said = await run({ }, { command: 'bookTogether', name: 'Kistenwerk', as: 'fees' });
  assert.equal(said.last().items?.length, 1, 'nennt der Nutzer den Empfänger, zählt sein Wort');
  assert.equal((await run({}, { command: 'bookTogether', name: 'Burgbank', as: 'fees' })).last().items?.length, 2);
  const theirs = await run({ }, { command: 'bookTogether', name: 'Kistenwerk', as: 'private' });
  await theirs.chat.answer(theirs.last().id, true);
  assert.equal(theirs.did.at(-1), 'together u3 Privatentnahmen allgemein');

  const wage = setUp(t);
  Object.assign(wage.workbench, { withoutReceipt: (fits: (line: object) => boolean, incoming?: boolean) => (incoming ? [{ id: 'lohn', name: 'Metallbau Amboss', date: '2026-12-20', purpose: 'Lohn', cents: 214350 }].filter(fits) : []) });
  await carryAndRead(wage, { command: 'bookTogether', name: 'Amboss', as: 'private' });
  assert.match(wage.last().text, /diesen Eingang über 2\.143,50.€ als privat buchen.*zählt dann nicht als Einnahme/);
  await wage.chat.answer(wage.last().id, true);
  assert.equal(wage.did.at(-1), 'together lohn Privatentnahmen allgemein');

  const staff = setUp(t);
  Object.assign(staff.workbench, { withoutReceipt: (fits: (line: object) => boolean) => [{ id: 'mira', name: 'Mira Zinne', date: '2026-12-20', purpose: 'Gehalt', cents: -184627 }].filter(fits) });
  await carryAndRead(staff, { command: 'bookTogether', name: 'Mira', as: 'private' });
  assert.match(staff.last().items!.join(), /Lohn oder Gehalt/, 'die Warnung steht vor dem Ja');

  const mixed = setUp(t), lines = [{ id: 'lohn', name: 'Metallbau Amboss', date: '2026-12-20', purpose: 'Lohn', cents: 214350 }, { id: 'miete', name: 'Hausverwaltung Zinne', date: '2026-12-03', purpose: 'Miete', cents: -78000 }, { id: 'fremd', name: 'Mattenlager', date: '2026-12-04', purpose: '', cents: -24990 }];
  Object.assign(mixed.workbench, { withoutReceipt: (fits: (line: object) => boolean) => lines.filter(fits) });
  await carryAndRead(mixed, { command: 'bookTogether', names: ['Amboss', 'Zinne', 'Kino'], as: 'private' });
  assert.doesNotMatch(mixed.last().text, /zusammen/, 'Eingang und Ausgang ergeben keine Summe');
  assert.deepEqual([mixed.last().items!.length, mixed.last().items![2]], [3, 'Zu „Kino“ finde ich nichts Offenes ohne Beleg.']);
  await mixed.chat.answer(mixed.last().id, true);
  assert.equal(mixed.did.at(-1), 'together lohn,miete Privatentnahmen allgemein');

  const other = setUp(t);
  await other.order({ command: 'bookTogether', name: 'Kistenwerk' });
  assert.deepEqual(other.did, []);
  assert.match(other.last().text, /brauchst du einen Beleg/);
});

test('Steuern: Der Verwendungszweck sagt welche, sonst fragt er, und gebucht wird je Steuer', async (t) => {
  const run = async (purposes: string[], wanted: Wanted) => {
    const talk = setUp(t);
    Object.assign(talk.workbench, { withoutReceipt: (fits: (line: object) => boolean) => purposes.map((purpose, i) => ({ id: `s${i + 1}`, name: 'Finanzamt Musterstadt', date: '2026-12-10', purpose, cents: -41200 })).filter(fits) });
    await carryAndRead(talk, wanted);
    return talk;
  };
  const vat = await run(['Umsatzsteuer November', 'Einkommensteuer 4. Quartal'], { command: 'bookTogether', as: 'tax' });
  assert.match(vat.last().text, /diese Abbuchung über 412,00.€ als Umsatzsteuer-Vorauszahlung.*Eine weitere kommt/);
  assert.match(vat.last().items!.join(' '), /über Lexware abgegeben, gibt es dort schon einen Beleg/);
  await vat.chat.answer(vat.last().id, true);
  assert.equal(vat.did.at(-1), 'together s1 Umsatzsteuer-Vorauszahlungen');
  assert.match(vat.last().text, /als Umsatzsteuer-Vorauszahlung gebucht/);
  assert.match((await run(['St.-Nr. 12/345'], { command: 'bookTogether', as: 'tax' })).last().text, /Welche Steuer war das/);
  const said = await run(['St.-Nr. 12/345', 'Gewerbesteuer'], { command: 'bookTogether', as: 'tax', tax: 'income' });
  assert.match(said.last().items!.join(' '), /12\/345.*Einkommensteuer ist privat/);
  assert.doesNotMatch(said.last().items!.join(' '), /Gewerbesteuer/, 'was der Zweck anders nennt, gehört nicht dazu');
  assert.match((await run([], { command: 'bookTogether', as: 'tax' })).last().text, /keine offene Abbuchung ans Finanzamt/);
});

test('eine Frage nennt höchstens 25 Abbuchungen, alle einzeln, und gebucht werden nur diese', async (t) => {
  // Zwei weitere Kontogebühren stehen immer da.
  const talk = setUp(t, { payees: Array<string>(24).fill('Kontoführung Turmbank') });
  await carryAndRead(talk, { command: 'bookTogether', as: 'fees' });
  assert.equal(talk.last().items?.length, 25);
  assert.match(talk.last().text, /diese 25 Abbuchungen.*Eine weitere kommt danach dran/);
  await talk.chat.answer(talk.last().id, true);
  assert.equal(talk.did.at(-1), `together ${Array.from({ length: 25 }, (_, i) => `u${i + 1}`).join()} Nebenkosten des Geldverkehrs`);
});

test('sieht der Entwurf nach dem Neustart anders aus, zeigt Belegritter ihn noch einmal, sonst legt er ihn an', async (t) => {
  let cents = 9000;
  const { chat, order, did, last, drafts } = setUp(t, { price: () => cents });
  await order({ command: 'draftSales', wish: { kind: 'invoice', customer: 'Schmiede Amboss', items: [{ name: 'Beratung', quantity: 1, unit: 'Stunde', unitCents: 9000 }] } });
  drafts.clear();
  cents = 12000;
  await chat.answer(last().id, true);
  assert.deepEqual([did, last().state, last().sales?.grossCents], [[], 'waiting', 12000]);
  drafts.clear();
  await chat.answer(last().id, true);
  assert.deepEqual([did, last().state], [['createSales 12000'], undefined]);
});

test('die BWA gibt es für Monat und Quartal, ohne Angabe für den letzten Monat', async (t) => {
  for (const [wanted, expected] of [[{ command: 'fetchBwa', period: { from: '2026-11', to: '2026-11' } }, 'bwa November 2026'], [{ command: 'fetchBwa', period: { from: '2026-07', to: '2026-09' } }, 'bwa 3. Quartal 2026'], [{ command: 'fetchBwa' }, 'bwa November 2026'], [{ command: 'fetchBwa', period: { from: '2025-01', to: '2025-12' } }, 'bwa Dezember 2025']] as const) {
    const { order, did, last } = setUp(t, { stage: 'read' });
    await order(wanted);
    assert.deepEqual(did, [expected]);
    assert.match(last().text, /BWA\.pdf/);
    assert.match(last().items!.join(), /39,90.*2 Belege sind noch nicht gebucht/);
  }
  const { order, did, last } = setUp(t);
  await order({ command: 'fetchBwa', period: { from: '2026-02', to: '2026-05' } });
  assert.deepEqual(did, []);
  assert.match(last().text, /Monat oder ein Quartal/);
});

test('einen Dauerbeleg zeigt er erst so, wie Lexware ihn ausfüllt, und legt ihn nach dem Ja an', async (t) => {
  const { chat, order, did, last } = setUp(t);
  await order({ command: 'draftStanding', wish: rent });
  assert.deepEqual([did, last().state, last().yes], [['planStanding'], 'waiting', 'Entwurf anlegen']);
  assert.match(last().items!.join('\n'), /850,00.€ an Hausverwaltung Zinne GmbH\nKategorie: Miete \(6310\)\nUmsatzsteuer: 19 %, so gibt Lexware es vor\nRhythmus: monatlich, zuerst am 01\.01\.2027/);
  await chat.answer(last().id, true);
  assert.equal(did.at(-1), 'standing Hausverwaltung Zinne GmbH 85000 2027-01-01');
});

test('umbuchen: er findet den Beleg über Nummer, Betrag, Tag oder den Namen im Logbuch, zeigt alt und neu und wartet auf das Ja', async (t) => {
  const { chat, order, did, last } = setUp(t);
  await order({ command: 'rebook', name: 'Rabenpost', category: 'Porto' });
  assert.match(last().text, /Welchen Beleg/);
  assert.match(last().items![0]!, /RP-881, 09\.12\.2026/);
  for (const wanted of [{ command: 'rebook', number: 'RP-880', category: 'Porto' }, { command: 'rebook', name: 'Rabenpost', cents: [1690], category: 'Porto' }, { command: 'rebook', name: 'Rabenpost', day: '12-01', category: 'Porto' }] as const) {
    await order(wanted);
    assert.match(last().text, /von Bürobedarf auf Porto umbuchen\? Beträge und Umsatzsteuer bleiben gleich/);
    assert.match(last().items!.join(), /RP-880, 01\.12\.2026,16,90.€ mit 19 %/);
  }
  assert.deepEqual(did, []);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['rebook b1 Porto']);
  assert.match(last().text, /steht jetzt auf Porto/);

  const fuel = setUp(t);
  await fuel.order({ command: 'rebook', name: 'Drachenöl', category: 'Porto' });
  assert.match(fuel.last().items![0]!, /Q-77/);
});

test('eine falsche Regel: zeigen, was sie gebucht hat, nach dem Ja ändern und die Buchungen vergleichen', async (t) => {
  const { chat, order, did, last, finish } = setUp(t);
  await order({ command: 'fixRule', name: 'Turmfunk', category: 'Internet' });
  assert.match(last().text, /ändern in „Turmfunk ist immer Internet\.“\? Danach lege ich dir/);
  assert.deepEqual(did, []);
  await chat.answer(last().id, true);
  assert.deepEqual([did, last().state], [['fixRule 1', 'reviewBookings'], 'running']);
  await finish();

  // Bei „Nur ansehen“ gilt die Regel ab jetzt, in Lexware bleibt alles, wie es ist.
  const reading = setUp(t, { stage: 'read' });
  await reading.order({ command: 'fixRule', name: 'Turmfunk', category: 'Internet' });
  await reading.chat.answer(reading.last().id, true);
  assert.deepEqual(reading.did, ['fixRule 1']);
  assert.match(reading.last().text, /früheren Buchungen bleiben/);

  const vague = setUp(t);
  await vague.order({ command: 'fixRule', category: 'Internet' });
  assert.match(vague.last().text, /Welche Regel meinst du/);
  const several = setUp(t);
  await several.order({ command: 'fixRule', name: 'Rabenpost', category: 'Internet' });
  assert.match(several.last().text, /mehrere Regeln/);
});

test('„Diese Regel war falsch“ meint die Regel aus der letzten Begründung', async (t) => {
  const log: LogRow[] = [{ id: 1, at: '2026-12-20T10:00:00Z', subject: 'Turmfunk, Nr. 0815, 39,90 €', change: 'Telekommunikation', reason: 'Passt.', outcome: 'done', by: 'rule', rules: ['Turmfunk ist immer Telekommunikation.'] }];
  const { order, last } = setUp(t, { log });
  await order({ command: 'explainBooking', name: 'Turmfunk' });
  await order({ command: 'fixRule', category: 'Internet' });
  assert.match(last().text, /Soll ich die Regel „Turmfunk ist immer Telekommunikation\.“ ändern/);
});

test('Umsatzsteuer vorbereiten: erst die Antwort, dann was fehlt, abgeben muss der Nutzer', async (t) => {
  const { order, did, last } = setUp(t, { stage: 'read' });
  await order({ command: 'prepareVat', period: { from: '2026-11', to: '2026-11' } });
  assert.match(last().text, /^Für November 2026 kommen geschätzt 6,00.€ vom Finanzamt zurück, nach heutigem Stand\. Bevor du .* abgibst/);
  assert.match(last().items!.join('\n'), /^2 Belege[^]*aus Einnahmen: 19,00.€, aus Ausgaben: 25,00.€[^]*fest\.\nSag mir bitte noch .*Wer gibt deine Voranmeldung ab.*danach\.$/);
  await order({ command: 'prepareVat', period: { from: '2026-07', to: '2026-09' } });
  assert.match(last().text, /^Für das 3\. Quartal 2026 .* nach heutigem Stand\. Offenes habe ich nichts gefunden\. Abgeben kann ich sie nicht/);
  await order({ command: 'prepareVat', period: { from: '2026-12', to: '2026-12' } });
  assert.match(last().text, /noch nicht vorbei/);
  await order({ command: 'prepareVat', period: { from: '2025-01', to: '2025-12' } });
  assert.match(last().text, /einen Monat oder ein Quartal/);
  assert.deepEqual(did, ['vat 2026-11', 'vat 2026-07,2026-08,2026-09']);
});

test('Umsatzsteuer vorbereiten: gibt die Kanzlei ab, redet er nicht vom Abgeben und fragt nicht noch einmal', async (t) => {
  for (const [filer, before, clear] of [['advisor', 'Bevor deine Kanzlei die Zahlen bekommt', 'sie gibt die Voranmeldung ab'], ['elster', 'Bevor du sie bei ELSTER abgibst', 'das machst du bei ELSTER'], ['none', 'Damit die Zahlen für die Umsatzsteuererklärung stimmen', 'Eine Voranmeldung gibst du nicht ab']] as const) {
    const { workbench, order, last } = setUp(t);
    Object.assign(workbench, { taxes: () => ({ filer }) });
    await order({ command: 'prepareVat', period: { from: '2026-11', to: '2026-11' } });
    assert.ok(last().text.includes(before), last().text);
    assert.match(last().items!.at(-1)!, filer === 'none' ? /Post vom Finanzamt/ : /PDF der Voranmeldung/);
    await order({ command: 'prepareVat', period: { from: '2026-07', to: '2026-09' } });
    assert.ok(last().text.includes(clear), last().text);
  }
});

test('ohne Tageseinnahmen nennt er keine Erstattung', async (t) => {
  const { workbench, order, last } = setUp(t);
  Object.assign(workbench, { vat: async () => ({ count: 3, incomeTaxCents: 9159, expenseTaxCents: 20310, vatCents: -11151, todos: ['Es fehlt etwas.'], withoutTakings: true }) });
  await order({ command: 'prepareVat', period: { from: '2026-11', to: '2026-11' } });
  assert.match(last().text, /kann ich noch nicht sagen, denn deine Tageseinnahmen sind noch nicht gebucht/);
  assert.doesNotMatch(`${last().text} ${last().items!.join(' ')}`, /zurück|111,51|91,59/);
});

test('lässt sich eine neue Rechnung nicht lesen, sagt er, dass er die Bankverbindung nicht kennt', async (t) => {
  const talk = setUp(t, { receipts: [{ id: 'b1', supplier: 'Stadtwerke Zinne', number: 'SZ-1', grossCents: 9900, state: 'waiting', shares: [], reason: 'Noch nicht angesehen.' }] });
  Object.assign(talk.workbench, { look: () => Promise.reject(new Error('Der Beleg hat keine Datei.')) });
  await carryAndRead(talk, { command: 'unpaidBills', name: 'Stadtwerke' });
  assert.match(talk.last().items!.join(' '), /SZ-1.*noch nicht gebucht.*keine Datei.*Ob die Bankverbindung stimmt, weiß ich deshalb nicht/);
});

test('auch vor dem Überweisen liest er neue Rechnungen dieses Lieferanten und nennt, was dagegen spricht', async (t) => {
  const bill = { id: 'b1', supplier: 'Stadtwerke Zinne', number: 'SZ-1', grossCents: 9900, state: 'waiting', shares: [], reason: 'Noch nicht angesehen.' };
  const talk = setUp(t, { receipts: [bill, { ...bill, id: 'b2', supplier: 'Mühle Grünwald', number: 'MG-1' }] }), looked: string[][] = [];
  Object.assign(talk.workbench, { look: (ids: string[]) => { looked.push(ids); Object.assign(bill, { state: 'doubtful', reason: 'Vorsicht, möglicher Betrug: andere Bankverbindung.' }); return Promise.resolve(); } });
  await carryAndRead(talk, { command: 'prepareTransfers', name: 'Stadtwerke' });
  assert.deepEqual(looked, [['b1']]);
  assert.match(talk.last().text, /kein gebuchter Beleg offen/);
  assert.match(talk.last().items!.join(' '), /SZ-1.*noch nicht gebucht: Vorsicht, möglicher Betrug/);
});

test('eine Bareinzahlung: Steht der Ausgang schon im Kassenbuch, weiß der Assistent, woher das Geld kam', async (t) => {
  const seenWith = async (cashBook: () => Promise<object>, more: object = {}) => {
    let seen: { items?: string[] }[] = [];
    const line = bankLine('b1', 95000, { name: 'Bareinzahlung', ...more });
    const { workbench, say } = setUp(t, { lines: [line], assistant: async ({ run }) => { seen = await run({ command: 'show', said: '', kind: 'transaction', cents: [95000], quiet: true, unseen: true }, 'Suche'); return 'Gut.'; } });
    Object.assign(workbench, { cashBook, transactionsLike: (fits: (l: object) => boolean) => [line].filter(fits) });
    await say('Was ist das für eine Einzahlung?');
    return seen.flatMap((s) => s.items ?? []).join(' ').replace(/\s/g, ' ');
  };
  const book = (...cents: number[]) => () => Promise.resolve({ balance: 0, entries: cents.map((c) => ({ date: '2026-12-18', name: 'Geldtransit (1460)', purpose: '', cents: c })) });
  assert.match(await seenWith(book(-95000)), /am 18\.12\.2026 schon, dass 950,00 € zur Bank gingen.*frag nicht, woher es kam\. Biete an/);
  assert.match(await seenWith(book(-100000)), /dass 1\.000,00 € zur Bank gingen.*Auf der Bank fehlen 50,00 €/);
  assert.match(await seenWith(book()), /kein passender Ausgang.*Frag, ob das Geld aus der Kasse kam/);
  assert.match(await seenWith(() => Promise.reject(new Error('In Lexware hast du noch kein Kassenbuch eröffnet.'))), /Bareinzahlung.*noch kein Kassenbuch eröffnet.*Frag/);
  assert.doesNotMatch(await seenWith(book(-95000), { state: 'assigned' }), /Kassenbuch/);
});

test('Kassenbuch: Er zeigt den Stand je Tag und trägt nichts ein, was die Kasse ins Minus brächte', async (t) => {
  const { workbench, order, last, did } = setUp(t);
  // Anfangs 100 €, am 10. gehen 80 € hinaus, am 20. kommen 500 € dazu.
  Object.assign(workbench, { cashBook: async () => ({ balance: 52000, entries: [{ date: '2026-12-20', name: 'Einnahmen', purpose: '', cents: 50000 }, { date: '2026-12-10', name: 'Porto', purpose: 'Marken', cents: -8000 }] }) });
  await order({ command: 'showCash' });
  assert.match(last().text, /jetzt 520,00/);
  assert.deepEqual(last().items!.map((i) => i.replace(/\s/g, ' ')), ['20.12.2026: 500,00 €, Einnahmen. Am Abend waren 520,00 € da', '10.12.2026: -80,00 €, Porto, Marken. Am Abend waren 20,00 € da']);
  await order({ command: 'showCash', days: { from: '2026-12-01', to: '2026-12-05' } });
  assert.match(last().text, /In dieser Zeit steht nichts/);
  await order({ command: 'cashEntry', move: 'paid', name: 'Baumarkt', on: '2026-12-15', day: '12-15' });
  assert.match(last().text, /Am 15\.12\.2026 waren laut Kassenbuch nur 20,00.€.*Stimmt der Tag/);
  await order({ command: 'cashEntry', move: 'paid', name: 'Baumarkt' });
  assert.match(last().text, /steht auf dem Beleg. An welchem Tag hast du wirklich bezahlt/);
  await order({ command: 'cashEntry', move: 'paid', name: 'Baumarkt', on: '2026-12-21', day: '12-21' });
  assert.equal(last().state, 'waiting');
  assert.deepEqual(did, []);
});

test('Überweisungen: Er zeigt Empfänger, IBAN und Zweck, und was unsicher ist, geht nur einzeln', async (t) => {
  const ask = async (name?: string) => { const talk = setUp(t); await carryAndRead(talk, { command: 'prepareTransfers', ...(name ? { name } : {}) }); return talk; };
  const all = await ask();
  assert.deepEqual(all.did, ['readTransactions'], 'was schon abgebucht ist, überweist niemand ein zweites Mal');
  const shown = all.last().items!.join(' | ');
  assert.match(shown, /Drahtwerk Klinke, DK-1: 50,00.€ an DE80 1234 5678 0000 0010 01, Zweck „Rechnung 1“/);
  assert.match(shown, /unsicher.*Kistenwerk.*Raubritter.*Betrug.*nicht überweisen.*Turmhost.*abgebucht/);
  const unsure = await ask('Kistenwerk');
  assert.match(unsure.last().text, /nicht eindeutig.*trotzdem/);
  await unsure.chat.answer(unsure.last().id, true);
  assert.deepEqual(unsure.did, ['readTransactions', 'transfers b3']);
  const fraud = await ask('Raubritter');
  assert.deepEqual([fraud.last().state, fraud.did], [undefined, ['readTransactions']], 'fehlt eine Angabe, gibt es nichts zu bestätigen');
});

test('ließen sich die Umsätze nicht lesen, steht das über dem Ja zur Überweisung', async (t) => {
  const talk = setUp(t, { outcome: { ok: false, stopped: false, text: 'Lexware antwortet nicht.', problems: [] } });
  await carryAndRead(talk, { command: 'prepareTransfers' });
  assert.equal(talk.last().state, 'waiting');
  assert.match(talk.last().items!.join(' | '), /Umsätze konnte ich gerade nicht lesen/);
});

test('„Was muss ich noch bezahlen?“ nennt Summe, Frist und was nicht zu überweisen ist, und ändert nichts', async (t) => {
  const run = async (name?: string, stage: Stage = 'read') => { const talk = setUp(t, { stage }); await carryAndRead(talk, { command: 'unpaidBills', ...(name ? { name } : {}) }); return talk; };
  const all = await run();
  assert.equal(all.last().state, undefined);
  assert.match(all.last().text, /Zu einer Rechnung über 50,00.€ finde ich keine Zahlung.*noch überweisen/);
  const lines = all.last().items!.join(' | ');
  assert.match(lines, /^Drahtwerk Klinke, DK-1: 50,00.€, fällig am 03\.01\.2027 .*unsicher.*Raubritter.*Betrug.*nicht überweisen.*Turmhost.*abgebucht/);
  assert.deepEqual(all.did, ['readTransactions'], 'er liest zuerst die Umsätze, denn eine Rechnung kann schon bezahlt sein');
  assert.match((await run('Niemand')).last().text, /Von „Niemand“ ist kein Beleg offen/);
});

test('nach dem Stand gefragt nennt er auch Rechnungen, die noch Entwurf sind', async (t) => {
  const { order, last } = setUp(t);
  await order({ command: 'status' });
  assert.match(last().items!.join('\n'), /^Noch Entwurf, der Kunde hat nichts davon: Schmiede Amboss, Nr\. RE-1007/m);
  assert.match(last().items!.join('\n'), /magst:\nIch rechne dir die Umsatzsteuer für November 2026 zusammen, bevor du sie abgibst$/);
  const without = setUp(t, { smallBusiness: true });
  await without.order({ command: 'status' });
  assert.doesNotMatch(without.last().items!.join('\n'), /Umsatzsteuer/);
});

test('kommt er nicht an die Umsätze, sagt er bei Überfälligem dazu, dass das Geld schon da sein kann', async (t) => {
  const { order, last, chat, workbench, did } = setUp(t, { inbox: 1 }), { overview } = workbench;
  Object.assign(workbench, { overview: () => ({ ...overview(), transactionsRead: false }), begin: async ({ job }: NewJob) => { did.push(job); return { ok: false, text: 'Bitte melde dich an.' }; } });
  await order({ command: 'status' });
  assert.match(last().items!.join('\n'), /Überfällig laut Lexware\. Die Umsätze konnte ich gerade nicht lesen/);
  assert.ok(last().items!.includes('Die Umsätze von der Bank holen und den Belegen zuordnen'));
  await order({ command: 'openInvoices' });
  assert.match(last().text, /offen, zusammen .* Die Umsätze konnte ich gerade nicht lesen/);
  assert.deepEqual(did, ['readTransactions', 'readTransactions']);
  chat.suggest([{ key: 'overdue:1', id: '1', number: 'RE-1', about: 'overdue', days: 12 }], () => assert.fail('ohne Umsätze fragt er nicht nach einer Erinnerung'));
  await chat.settled();
  assert.deepEqual(chat.page().waiting, []);
});

test('im Übungsbetrieb bietet er nicht an, was es dort nicht gibt', async (t) => {
  const { order, last, did } = setUp(t, { stage: 'practice' });
  for (const wanted of [{ command: 'fetchFromBank' }, { command: 'creditInvoice', number: 'RE-1' }, { command: 'prepareTransfers' }] satisfies Wanted[]) {
    await order(wanted);
    assert.deepEqual([last().state, /geht erst in deinem eigenen Lexware/.test(last().text)], [undefined, true], wanted.command);
  }
  await order({ command: 'help' });
  assert.doesNotMatch(last().items!.join(' '), /neuesten Umsätze von der Bank/);
  assert.deepEqual(did, []);
});

test('im Übungsbetrieb erklärt der Assistent in einer Nachricht, dass etwas erst im eigenen Lexware geht', async (t) => {
  let seen: Shown[] = [];
  const { chat, say } = setUp(t, { stage: 'practice', assistant: async ({ run }) => { seen = await run({ command: 'cancelInvoice', said: 'RE-1', reason: '' }, 'Storno'); return 'Stornieren geht erst in deinem eigenen Lexware.'; } });
  await say('Storniere die Rechnung');
  assert.deepEqual([seen[0]?.lacks, chat.page().messages.map((m) => m.text)], ['practice', ['Storniere die Rechnung', 'Stornieren geht erst in deinem eigenen Lexware.']]);
});

test('die eigene Steuernummer merkt er sich nach einem Ja', async (t) => {
  const talk = setUp(t);
  await talk.order({ command: 'taxNumber', number: '12/345/67890' });
  assert.deepEqual([talk.did, talk.last().state], [[], 'waiting']);
  await talk.chat.answer(talk.last().id, true);
  assert.deepEqual(talk.did, ['taxNumber 12/345/67890']);
});

test('verschickt erst, wenn der Nutzer Empfänger, Betreff und Text gesehen und zugestimmt hat', async (t) => {
  const { chat, order, did, last } = setUp(t);
  await order({ command: 'sendDocument', name: 'Schmiede Amboss', types: ['invoice'], what: 'keine Rechnung' });
  assert.deepEqual(did, ['previewMail d2 invoice']);
  const asked = last();
  assert.equal(asked.state, 'waiting');
  assert.match(asked.text, /Schmiede Amboss über 119,00.€ jetzt per E-Mail verschicken\? Das ist noch ein Entwurf\..* schon einmal verschickt/);
  assert.deepEqual(asked.items, ['An: kunde@beispiel.invalid', 'Betreff: Rechnung RE-1007', 'Text: Guten Tag,\n\nanbei die Rechnung.', 'Anhang: Rechnung.pdf', 'Dazu ein Link, unter dem der Kunde den Beleg online sieht.']);
  assert.equal(asked.show?.[0]?.id, 'd2');
  await chat.answer(asked.id, true);
  assert.deepEqual(did, ['previewMail d2 invoice', 'sendMail d2 3']);
  assert.equal(last().text, 'RE-1007 an Schmiede Amboss ist verschickt.');
  await assert.rejects(chat.answer(asked.id, true), /schon erledigt/);
});

test('ohne Empfänger oder ohne Treffer fragt er gar nicht erst nach dem Verschicken', async (t) => {
  for (const [wanted, options, reply] of [
    [letter, { mailTo: [] }, /keine E-Mail-Adresse/],
    [{ ...letter, name: 'Burg Zinne' }, {}, /finde ich keine Rechnung an „Burg Zinne“/],
    [{ ...letter, types: ['quotation'], what: 'kein Angebot' }, {}, /finde ich kein Angebot/],
    [{ ...letter, name: 'Mühle Grünwald', letter: true }, {}, /noch nichts geschrieben.*Mahn Mühle Grünwald/],
  ] as [Wanted, { mailTo?: string[] }, RegExp][]) {
    const { order, did, last } = setUp(t, options);
    await order(wanted);
    assert.match(last().text, reply);
    assert.notEqual(last().state, 'waiting');
    assert.equal(did.some((d) => d.startsWith('sendMail')), false);
  }
});

test('nach dem Storno bietet er die neue Rechnung an, und die entsteht erst nach einem zweiten Ja', async (t) => {
  const { chat, order, did, last } = setUp(t);
  await order({ command: 'cancelInvoice', number: 'RE-1008', reason: 'Wegen falscher Adresse' });
  assert.match(last().text, /RE-1008 an Mühle Grünwald über 238,00.€ stornieren\? Das lässt sich nicht zurücknehmen/);
  assert.deepEqual(last().items, ['4 Stunde Beratung: 200,00 €', 'Grund: Wegen falscher Adresse']);
  await chat.answer(last().id, true);
  assert.equal(did.at(-2), 'cancel d5 Wegen falscher Adresse');
  assert.deepEqual([last().state, last().yes], ['waiting', 'Neu anlegen']);
  assert.match(last().text, /schriftlich Bescheid/);
  await chat.answer(last().id, true);
  assert.equal(did.at(-1), 'followUp d5 copy');
});

test('antwortet Lexware nach dem Storno nicht mehr, sagt er trotzdem, dass es geklappt hat, und bietet die neue Rechnung an', async (t) => {
  const { chat, order, did, last, workbench } = setUp(t);
  await order({ command: 'cancelInvoice', number: 'RE-1008', reason: '' });
  const { viewInvoice } = workbench;
  workbench.viewInvoice = async () => { throw new Error('Lexware hat gerade selbst eine Störung.'); };
  await chat.answer(last().id, true);
  assert.match(last().text, /RE-1008 ist storniert/);
  assert.equal(last().yes, 'Neu anlegen');
  workbench.viewInvoice = viewInvoice;
  await chat.answer(last().id, true);
  assert.equal(did.at(-1), 'followUp d5 copy');
});

test('fällt bei mehreren bestätigten Zahlungen eine aus, nennt er die schon zugeordneten', async (t) => {
  const { chat, order, did, last, finish, workbench } = setUp(t, { transactionsRead: true }), row = workbench.transactions().find((r: { confirm?: string }) => r.confirm === 'link')!;
  workbench.transactions = () => [row, { ...row, id: 'u10' }];
  await carryAndRead({ order, finish } as ReturnType<typeof setUp>, { command: 'confirmPayments' });
  workbench.confirmTransaction = async (id: string) => { if (id === 'u10') throw new Error('Lexware hat gerade selbst eine Störung.'); did.push(`confirm ${id}`); };
  await chat.answer(last().id, true);
  assert.match(chat.page().messages.map((m) => m.text).join(' | '), /1 von 2 Zahlungen ist schon zugeordnet, die übrigen noch nicht\. \| .*Störung/);
});

test('was beim gemeinsamen Bestätigen fehlt, sagt er dazu', async (t) => {
  const { order, last, workbench, finish } = setUp(t, { transactionsRead: true }), row = workbench.transactions().find((r: { confirm?: string }) => r.confirm === 'link')!;
  workbench.transactions = () => [row, { ...row, id: 'u11', confirm: 'discount' }, { ...row, id: 'u12', confirm: 'partial' }];
  await carryAndRead({ order, finish } as ReturnType<typeof setUp>, { command: 'confirmPayments' });
  assert.match(last().text, /^Soll ich diese Zahlung so zuordnen\? 2 Zahlungen brauchen ein eigenes Ja, etwa wegen Skonto/);
  workbench.transactions = () => [{ ...row, confirm: 'discount' }];
  await carryAndRead({ order, finish } as ReturnType<typeof setUp>, { command: 'confirmPayments' });
  assert.match(last().text, /^Eine Zahlung braucht ein eigenes Ja/);
});

test('spricht etwas gegen Storno oder Gutschrift, fragt er nicht, sondern nennt den Grund', async (t) => {
  for (const wanted of [{ command: 'cancelInvoice', number: 'RE-1008', reason: '' }, { command: 'creditInvoice', number: 'RE-1008' }] as const) {
    const { order, last, did } = setUp(t, { no: 'Es ist schon Geld eingegangen.' });
    await order(wanted);
    assert.match(last().text, /RE-1008 an Mühle Grünwald .*schon Geld eingegangen/);
    assert.notEqual(last().state, 'waiting');
    assert.equal(did.length, 1);
  }
  const two = setUp(t);
  await two.order({ command: 'creditInvoice', number: 'RE-1008', cents: [2000, 3000] });
  assert.match(two.last().text, /mehrere Beträge/);
  const none = setUp(t);
  await none.order({ command: 'cancelInvoice', name: 'Burg Zinne', reason: '' });
  assert.match(none.last().text, /keine Rechnung an „Burg Zinne“/);
});

test('Umbuchungen: beide Seiten mit einem Ja, eine allein nur mit Hinweis, und die Kasse trägt er mit ein', async (t) => {
  const run = async (wanted: Wanted, more: Parameters<typeof setUp>[1] = {}) => {
    const talk = setUp(t, more);
    await carryAndRead(talk, wanted);
    return talk;
  };
  const both = await run({ command: 'bookTransit', cents: [50000] });
  assert.match(both.last().text, /500,00.€ von „Burgbank“ auf „Rücklage“.*wechselt nur das Konto/);
  assert.equal(both.last().items?.length, 2);
  await both.chat.answer(both.last().id, true);
  assert.equal(both.did.at(-1), 'transit o+i');
  assert.match(both.last().text, /^Die Umbuchung ist gebucht\.$/);

  const alone = await run({ command: 'bookTransit', cents: [30000] });
  assert.match(alone.last().text, /andere Seite finde ich auf keinem deiner Konten/);
  await alone.chat.answer(alone.last().id, true);
  assert.equal(alone.did.at(-1), 'transit r');
  assert.match((await run({ command: 'bookTransit', cents: [30000] }, { no: 'Dazu passt schon ein Beleg.' })).last().text, /passt schon ein Beleg/);

  const cash = await run({ command: 'bookTransit', cents: [20000], withdrawn: true, cash: { direction: 'out' } });
  assert.match(cash.last().text, /von der Bank in die Kasse.*am 13\.12\.2026 auch ins Kassenbuch/);
  await cash.chat.answer(cash.last().id, true);
  assert.deepEqual(cash.did.slice(-2), ['cashSide c', 'transit c mit Kasse']);
  const there = await run({ command: 'bookTransit', cents: [20000], withdrawn: true, cash: { direction: 'out' } }, { inCash: { date: '2026-12-14', cents: 20000 } });
  assert.match(there.last().text, /steht sie am 14\.12\.2026 schon/);
  await there.chat.answer(there.last().id, true);
  assert.equal(there.did.at(-1), 'transit c');

  assert.match((await run({ command: 'bookTransit', cents: [99900] })).last().text, /keinen offenen Umsatz über 999,00/);
  const several = await run({ command: 'bookTransit', cents: [50000, 30000] });
  assert.match(several.last().text, /Welchen Umsatz/);
  assert.notEqual(several.last().state, 'waiting');
});

test('Umbuchungen: ohne genug Angaben fragt er nach und liest nichts', async (t) => {
  for (const [wanted, answer] of [[{ command: 'bookTransit', cents: [20000], withdrawn: true }, /in deine Kasse gelegt\?/], [{ command: 'bookTransit', cash: { direction: 'out' } }, /Um welchen Betrag/], [{ command: 'bookTransit', cents: [20000], private: true }, /sondern privat/]] as const) {
    const { order, last, did } = setUp(t);
    await order(wanted);
    assert.match(last().text, answer);
    assert.deepEqual(did, []);
  }
});

test('Rückzahlungen: Er sagt vorher jeden Schritt, und gebucht wird erst nach dem Ja', async (t) => {
  const run = async (wanted: Wanted, more: Parameters<typeof setUp>[1] = {}) => {
    const talk = setUp(t, more);
    await carryAndRead(talk, wanted);
    return talk;
  };
  for (const [wanted, options, answer, items] of [
    [{ command: 'settleReturn', kind: 'twice' }, {}, /Die zweite Zahlung und die Rückzahlung kommen auf Durchlaufende Posten/, 2],
    [{ command: 'settleReturn', kind: 'tooMuch' }, {}, /RE-1007 über 119,00.€ gilt als bezahlt, 6,00.€ sind zu viel\. Der Mehrbetrag bleibt am Umsatz offen/, 1],
    [{ command: 'settleReturn', kind: 'chargeback' }, {}, /löse die Zahlung zuerst von: RE-1007, 119,00 €\. Der Beleg gilt danach wieder als offen\..*5,00.€ hat die Bank zusätzlich/, 2],
    [{ command: 'settleReturn', kind: 'twice' }, { onlyBack: true }, /Die Zahlung ist schon richtig gebucht\. Die Rückzahlung kommt jetzt/, 2],
  ] as const) {
    const { last, did, chat } = await run(wanted, options);
    assert.match(last().text, answer);
    assert.deepEqual([last().items?.length, last().state, did.length], [items, 'waiting', 1]);
    await chat.answer(last().id, true);
    assert.match(did.at(-1)!, /^return p/);
  }
  const pending = setUp(t), plan = pending.workbench.planReturn;
  Object.assign(pending.workbench, { planReturn: async (...args: Parameters<typeof plan>) => { const found = await plan(...args); if ('plan' in found) delete found.plan.back; return found; } });
  await carryAndRead(pending, { command: 'settleReturn', kind: 'twice' });
  assert.match(pending.last().text, /^Soll ich das so buchen\? Sieh bitte zuerst im Online-Banking nach, ob das Geld wirklich zweimal da ist/);

  const several = await run({ command: 'settleReturn', kind: 'twice' }, { choices: true });
  assert.match(several.last().text, /mehrere Zahlungen/);
  assert.notEqual(several.last().state, 'waiting');
  assert.equal((await run({ command: 'settleReturn', kind: 'twice' }, { no: 'Ich finde nichts.' })).last().text, 'Ich finde nichts.');

  const overYear = await run({ command: 'settleReturn', kind: 'twice' }, { overYear: true });
  assert.match(overYear.last().text, /liegt ein Jahreswechsel\..*(Einnahmen|Ausgaben)minderung/);
  assert.notEqual(overYear.last().state, 'waiting');
  // Steht die Zahlung schon auf Durchlaufende Posten, gehört die Rückzahlung auch dorthin.
  assert.equal((await run({ command: 'settleReturn', kind: 'twice' }, { overYear: true, onlyBack: true })).last().state, 'waiting');
});

test('Sammelauszahlung: Er fragt nach Nummern und Steuer, und gebucht wird erst nach dem Ja', async (t) => {
  const talk = setUp(t), { last, did, chat } = talk, wanted = { command: 'bookPayout', provider: 'Stripe' } as const, numbers = ['RE-1', 'GU-1'];
  await carryAndRead(talk, { ...wanted, numbers: [] });
  assert.match(last().text, /Auszahlung von Stripe über 135,00.€ stecken, steht nicht auf dem Konto.*Öffne bei Stripe die Abrechnung/);
  assert.deepEqual([last().items?.length, last().state], [1, undefined]);
  await carryAndRead(talk, { ...wanted, numbers });
  assert.match(last().text, /fehlen 5,00.€.*„mit Steuer“.*„ohne Steuer“/);
  assert.deepEqual(last().items?.map((i) => i.replace(/\s/g, ' ')).slice(1), ['RE-1, Mühle Grünwald: 160,00 €', 'GU-1, Mühle Grünwald: -20,00 €']);
  await carryAndRead(talk, { ...wanted, numbers, tax: 'without' });
  assert.match(last().text, /über 135,00.€ diesen 2 Belegen zuordnen\?.*5,00.€ wird als Gebühr ohne Steuer gebucht/);
  assert.match(last().items![0]!, /im Ausland.*§ 13b/, 'der Hinweis steht vor dem Ja');
  await chat.answer(last().id, true);
  assert.equal(did.at(-1), 'payout z 2 500 without');
});

test('eine eingefügte Abrechnung bleibt auf dem Rechner: Der Assistent erfährt nur den Anfang und kann sie benutzen', async (t) => {
  const heard: string[] = [], rows = ['date;customer;gross', ...Array.from({ length: 30 }, (_, i) => `2026-12-${i};Familie Zugbrücke RE-1 ST-7;80,00`)].join('\n');
  const talk = setUp(t, { assistant: async ({ before, run }) => { heard.push(...before.map(textOf)); if (heard.length === 1) await run({ command: 'bookPayout', said: '', numbers: [], pasted: true, provider: 'Stripe' }, 'Auszahlung zuordnen'); return ''; } });
  talk.chat.say(`Auszahlung von Stripe\n${rows}`);
  await new Promise((r) => setTimeout(r, 5));
  await talk.finish();
  await talk.chat.settled();
  assert.match(heard[0]!, /^Auszahlung von Stripe \(Abrechnung eingefügt, 32 Zeilen\. Sie bleibt auf diesem Rechner\.\)$/);
  assert.doesNotMatch(JSON.stringify([heard, talk.chat.page().messages]), /Zugbrücke/);
  assert.match(talk.chat.page().waiting[0]!.text, /diesen 2 Belegen zuordnen/);
});

test('Mahnung mit Gebühr: Er zeigt Text und frühere Schreiben, und verschickt wird erst nach einem eigenen Ja', async (t) => {
  const { order, last, did, chat } = setUp(t);
  await order({ command: 'remind', name: 'Schmiede Amboss', wish: { kind: 'dunning', feeCents: 500, payUntil: '2027-01-07' } });
  assert.match(last().text, /diese Mahnung über 124,00.€ schreiben\?/);
  assert.deepEqual(last().items?.slice(1), ['Bisher geschrieben: Zahlungserinnerung vom 01.12.2026', 'Text: Unsere Rechnung ist offen.']);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['remind 2 500']);
  assert.match(last().text, /als Entwurf in Lexware.*Verschick die Mahnung zu RE-2/);

  const mail = setUp(t);
  await mail.order({ command: 'sendDocument', name: 'Schmiede Amboss', letter: true, types: ['invoice', 'quotation'], what: 'keine Rechnung' });
  assert.deepEqual(mail.did, ['previewMail l2 dunning']);
  assert.match(mail.last().text, /„Mahnung“ vom 20\.12\.2026 an Schmiede Amboss/);
  await mail.chat.answer(mail.last().id, true);
  assert.equal(mail.did.at(-1), 'sendMail l2 3');
});

test('zahlt ein Kunde zwei Rechnungen auf einmal, steht das Geld nicht als Teil der einzelnen Rechnung da', async (t) => {
  const { workbench, order, last } = setUp(t), { reports } = workbench;
  workbench.reports = () => { const r = reports(); return { ...r, invoices: r.invoices.map((i) => ({ ...i, receivedCents: i.id === '1' ? 23800 : 5000 })) }; };
  await order({ command: 'openInvoices' });
  assert.match(last().items![0]!, /119,00.€, seit 12 Tagen überfällig\. Von diesem Kunden sind zusammen 238,00.€ schon auf dem Konto/);
  assert.match(last().items![1]!, /119,00.€, seit 3 Tagen überfällig\. Davon sind 50,00.€ schon auf dem Konto/);
});

test('wer schon bezahlt hat, bekommt kein Mahnschreiben, auch wenn das Geld erst nach der Frage kam', async (t) => {
  const letter = { command: 'sendDocument', name: 'Schmiede Amboss', letter: true, types: ['invoice', 'quotation'], what: 'keine Rechnung' } as const;
  const before = setUp(t), after = setUp(t), closed = setUp(t);
  const paid = ({ workbench }: typeof before, receivedCents?: number) => { const { reports } = workbench; workbench.reports = () => { const r = reports(); return { ...r, invoices: r.invoices.flatMap((i) => (i.id !== '2' ? [i] : receivedCents ? [{ ...i, receivedCents }] : [])) }; }; };
  paid(before, 5000);
  await before.order({ ...letter, types: [...letter.types] });
  assert.match(before.last().text, /liegen schon 50,00.€ auf dem Konto/);
  assert.deepEqual(before.did, []);
  for (const [talk, cents, said] of [[after, 5000, /liegen schon 50,00.€/], [closed, undefined, /nicht mehr offen/]] as const) {
    await talk.order({ ...letter, types: [...letter.types] });
    const { id } = talk.last();
    paid(talk, cents);
    await talk.chat.answer(id, true);
    assert.match(talk.last().text, said);
    assert.ok(!talk.did.some((d) => d.startsWith('sendMail')));
  }
});

test('Fahrt mit dem privaten Auto: Er zeigt Betrag und Einlage, und was keine solche Fahrt ist, bucht er nicht', async (t) => {
  const { order, last, did, chat } = setUp(t), facts = { km: 80, date: '2026-12-23', route: 'vom Büro nach Grabenstadt', hours: '', why: 'Aufmaß beim Kunden' };
  await order({ command: 'bookTrip', facts });
  assert.match(last().text, /Soll ich diese Fahrt mit 24,00.€ buchen/);
  assert.match(last().items!.join(' '), /vom Büro nach Grabenstadt.*Anlass: Aufmaß beim Kunden.*Privateinlage/);
  await order({ command: 'bookTrip', facts: { ...facts, deposit: false } });
  assert.doesNotMatch(last().items!.join(' '), /Privateinlage/);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['trip 80 false']);
  await order({ command: 'bookTrip', facts, no: noTrip.commute });
  assert.match(last().text, /Jahresabschluss/);
  assert.equal(last().state, undefined);
});

test('Verpflegungspauschale: Er rechnet sie aus, fragt nach, was fehlt, und erfasst sie nach dem Ja als privat bezahlt', async (t) => {
  const { order, last, did, chat } = setUp(t), facts = { from: '2026-12-21', to: '2026-12-21', nights: false, place: 'Grabenstadt', why: 'Montage' };
  await order({ command: 'bookMeals', facts });
  assert.match(last().text, /Wie lange warst du/);
  await order({ command: 'bookMeals', facts: { ...facts, hours: 7 } });
  assert.match(last().text, /mehr als 8 Stunden/);
  await order({ command: 'bookMeals', facts: { ...facts, left: '07:00', back: '18:00' }, no: noMeals.abroad });
  assert.match(last().text, /Im Ausland/);
  await order({ command: 'bookMeals', facts: { ...facts, left: '07:00', back: '18:00' } });
  assert.match(last().text, /Soll ich 14,00.€ Verpflegungspauschale buchen/);
  assert.match(last().items!.join(' '), /21\.12\.2026, 07:00 bis 18:00 Uhr: Grabenstadt.*Anlass: Montage.*Steuerberater/);
  assert.deepEqual(did, []);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['own 1400 Verpflegungsmehraufwendungen', 'privately b9 1400 2026-12-21']);
  assert.match(last().text, /Die Verpflegungspauschale ist gebucht/);
});

test('Fahrt: Bleibt das Buchen stecken, bietet er an, den Rest nachzuholen', async (t) => {
  const { order, last, did, chat } = setUp(t);
  await order({ command: 'bookTrip', facts: { km: 80, date: '2026-12-23', route: 'vom Büro nach Grabenstadt', hours: '8:00 bis 10:00 Uhr', why: 'Panne' } });
  await chat.answer(last().id, true);
  assert.deepEqual([last().state, /steht schon ein Teil/.test(last().text)], ['waiting', true]);
  await chat.answer(last().id, true);
  assert.equal(did.at(-1), 'trip 80 true');
  assert.match(last().text, /Die Fahrt ist gebucht/);
});

test('Betriebsdaten: Auf Wunsch liest er sie neu und sagt, ob sich etwas geändert hat', async (t) => {
  const { order, last } = setUp(t);
  await order({ command: 'readCompany' });
  assert.match(last().text, /^Das habe ich gelesen/);
  assert.deepEqual(last().items, ['Unternehmenstyp: Einzelunternehmen', 'Gewinnermittlung: Einnahmenüberschussrechnung (EÜR)', 'Umsatzsteuer: ja']);
  await order({ command: 'readCompany' });
  assert.match(last().text, /hat sich etwas geändert/);
  await order({ command: 'readCompany' });
  assert.match(last().text, /alles wie vorher/);
});

test('Kontostand: Er rechnet vor, was da sein müsste, und vergleicht mit dem Betrag vom Auszug', async (t) => {
  const { order, last, did } = setUp(t), month = '2026-11';
  await order({ command: 'checkBalance', month });
  assert.match(last().text, /müsste am 30\.11\.2026 da sein.*Kontoauszug/);
  assert.equal(last().items?.map((i) => i.replace(/\s/g, ' '))[0], 'Burgbank: 490,00 €. Davon stehen 500,00 € in den Büchern, ein Umsatz über zusammen -10,00 € ist noch nicht zugeordnet');
  await order({ command: 'checkBalance', month, actualCents: 49000, account: 'Burgbank' });
  assert.match(last().text, /Stimmt genau.*auf Burgbank sein\. Ein Umsatz ist nur noch nicht zugeordnet/);
  await order({ command: 'checkBalance', month, actualCents: 2000 });
  assert.match(last().text, /Zu welchem Konto/);
  await order({ command: 'checkBalance', month, actualCents: 2100, account: 'Kasse' });
  assert.match(last().text, /passt nicht.*20,00.€ in der Kasse.*du nennst 21,00.€.*1,00.€ mehr/);
  assert.deepEqual([...new Set(did)], ['balances 2026-11']);
});

test('privat bezahlt: Er zeigt den offenen Beleg und erfasst die Zahlung erst nach dem Ja', async (t) => {
  const none = setUp(t);
  await none.order({ command: 'paidPrivately' });
  assert.match(none.last().text, /Welchen Beleg hast du privat bezahlt/);
  const missing = setUp(t);
  await missing.order({ command: 'paidPrivately', receipts: [{ name: 'Niemand' }] });
  assert.match(missing.last().text, /keinen gebuchten und noch offenen Beleg zu „Niemand“/);
});

test('privat bezahlt: Mehrere Belege stehen in einer Frage, und ein Ja genügt', async (t) => {
  const { order, did, last, chat } = setUp(t);
  await order({ command: 'paidPrivately', receipts: [{ name: 'Baumarkt' }, { name: 'Seifensieder' }] });
  assert.match(last().text, /Welchen Beleg/, 'einer von zweien gemeint, aber welcher?');
  assert.deepEqual(last().items!.map((l) => /SF-\d/.exec(l)?.[0]), ['SF-0', 'SF-1']);
  await order({ command: 'paidPrivately', receipts: [{ name: 'Baumarkt' }, { name: 'Seifensieder' }, { name: 'Seifensieder' }, { name: 'Niemand' }] });
  assert.match(last().text, /diese 3 Belege.*Zusammen sind es 43,00.€.*zu „Niemand“/);
  assert.equal(last().items!.length, 3);
  assert.deepEqual(did, []);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['privately b4 2500 2026-12-11', 'privately b7 900 2026-12-12', 'privately b8 900 2026-12-12']);
  assert.match(last().text, /erfasst sind 3 Belege/);
});

test('Kasse: Er nennt den Bestand danach und warnt, wenn am selben Tag schon derselbe Betrag dasteht', async (t) => {
  const { chat, order, did, last } = setUp(t);
  await order({ command: 'cashEntry', name: 'Baumarkt', move: 'paid' });
  assert.match(last().text, /am 11\.12\.2026 ins Kassenbuch.*danach 35,00.€.*gilt damit als bezahlt/);
  assert.match(last().items![1]!, /Achtung, an dem Tag stehen schon -25,00.€ im Kassenbuch: Porto \(6800\), Marken/);
  assert.deepEqual(did, []);
  await order({ command: 'cashEntry', name: 'Baumarkt', move: 'paid', on: '2026-12-23' });
  assert.equal(last().items!.length, 1);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['cash 2026-12-23 -2500 b4']);
});

test('Kleinunternehmer: Statt einer Voranmeldung sagt er, warum es keine gibt', async (t) => {
  const { order, last } = setUp(t, { smallBusiness: true });
  await order({ command: 'prepareVat' });
  assert.match(last().text, /in der Regel keine Voranmeldung ab.*ELSTER/);
});

test('Kleines auf Anlagevermögen schlägt er nicht selbst vor. Nennt der Nutzer die Kategorie, fragt er mit einem Hinweis', async (t) => {
  let seen: Shown[] = [];
  const { workbench, say, last } = setUp(t, { assistant: async ({ questions }) => { seen = await questions.book(7, { category: 'Software' }); return ''; } });
  Object.assign(workbench, { planAnswer: async () => ({ row: { id: 7, supplier: 'Bright Darkroom', doubts: [] }, shares: [{ category: 'Software', grossCents: 1143, taxPercent: 19 }], named: { category: 'Software' }, doubts: [], needsMeal: false }) });
  await say('Das Abo ist für meine Bilder');
  assert.deepEqual(seen.map((s) => [s.lacks, s.waiting]), [['missing', false]]);
  await say('Buch das Abo auf Software');
  assert.deepEqual(seen.map((s) => s.waiting), [true]);
  assert.match(last().items!.join(' '), /Bedenke: Bis 250 € netto ist das sofort eine Ausgabe/);
});

test('Ist ein Beleg vielleicht doppelt, heißt der Knopf auch so. Hat der Nutzer das schon geklärt, nicht mehr', async (t) => {
  let separate: { separate: true } | undefined;
  const { workbench, say, last } = setUp(t, { assistant: async ({ questions }) => { await questions.book(7, { ...separate }); return ''; } });
  Object.assign(workbench, { planAnswer: async () => ({ row: { id: 7, supplier: 'Turmfunk', doubts: [], twin: true }, shares: [{ category: 'Telekommunikation', grossCents: 4900, taxPercent: 19 }], doubts: [], needsMeal: false }) });
  await say('Buch den von Turmfunk');
  assert.match(last().text, /vielleicht doppelt/);
  assert.equal(last().yes, 'Trotzdem buchen');
  separate = { separate: true };
  await say('Das ist ein zweiter Kauf, buch ihn');
  assert.equal(last().yes, 'Beleg buchen');
});

test('Tageseinnahmen: Steht an dem Tag schon eine Einnahme im Kassenbuch, sagt er es, auch wenn der Betrag ein anderer ist', async (t) => {
  const { workbench, order, last } = setUp(t), none = { at19: 0, at7: 0, untaxed: 0, tips: 0 }, line = (name: string, cents: number, date = '2026-12-23') => ({ id: name, date, name, purpose: '', cents });
  Object.assign(workbench, { cashBook: async () => ({ balance: 0, entries: [line('Einnahmen', 61240), line('Privateinlagen', 5000), line('Einnahmen', 700, '2026-12-22')] }) });
  await order({ command: 'bookTakings', takings: { date: '2026-12-23', cash: { ...none, at7: 23100 }, card: none, provider: '' } });
  assert.deepEqual(last().items!.filter((i) => i.startsWith('Achtung')).map((i) => i.replace(/\s/g, ' ')), ['Achtung, an dem Tag stehen schon 612,40 € im Kassenbuch: Einnahmen']);
});

test('Tageseinnahmen berichtigen: zeigt alt und neu und den Unterschied', async (t) => {
  const { workbench, order, last, chat, finish } = setUp(t), none = { at19: 0, at7: 0, untaxed: 0, tips: 0 }, got: unknown[] = [];
  const old = { id: 'k1', date: '2026-11-23', name: '', purpose: 'KASSE-1', cents: 23100 }, takings = { date: '2026-11-23', cash: { ...none, at7: 20000 }, card: none, provider: '' };
  let balance = 50000;
  Object.assign(workbench, {
    cashBook: async () => ({ balance, entries: [old] }), bookTakings: async (plan: { cashBefore: number }) => { got.push(plan.cashBefore); },
    planTakings: async () => ({ takings, kept: [{ side: 'card', cents: 900 }], cashBefore: 23100, vouchers: [{ side: 'cash', number: 'KASSE-1', name: 'Tageseinnahmen bar', cents: 23100, id: 'v1', paid: true, items: [] }, { side: 'cash', number: 'KASSE-1-K1', name: 'Tageseinnahmen bar', cents: -3100, correction: true, items: [{ category: 'Einnahmen', taxPercent: 7, cents: 3100, taxCents: 203 }] }] }),
  });
  await order({ command: 'bookTakings', takings });
  assert.match(last().text, /berichtigen\? Der bisherige Eintrag im Kassenbuch bleibt stehen/);
  assert.deepEqual(last().items!.map((i) => i.replace(/\s/g, ' ')), ['Bar 200,00 € statt bisher 231,00 €', 'Korrektur -31,00 €: Einnahmen 31,00 € mit 7 % Umsatzsteuer', 'Karte bleibt bei 9,00 €', 'Hast du die Umsatzsteuer für diesen Monat schon gemeldet, gib die Voranmeldung danach berichtigt noch einmal ab.']);
  await chat.answer(last().id, true);
  await finish();
  assert.deepEqual(got, [23100]);
  assert.match(last().text, /sind berichtigt/);
  balance = 1000;
  await order({ command: 'bookTakings', takings });
  assert.match(last().text, /fehlte Bargeld in der Kasse/);
});

test('Trinkgeld: Nach dem Tagesabschluss fragt er, ob es bar ausgezahlt ist, und trägt es ein', async (t) => {
  const { chat, order, did, last, finish } = setUp(t), none = { at19: 0, at7: 0, untaxed: 0, tips: 0 };
  await order({ command: 'bookTakings', takings: { date: '2026-12-23', cash: { ...none, at7: 23100 }, card: { ...none, tips: 2200 }, provider: '' } });
  await chat.answer(last().id, true);
  await finish();
  assert.match(last().text, /Hast du die 22,00.€ Trinkgeld bar aus der Kasse ausgezahlt\? Dann trage ich es am 23\.12\.2026/);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['takings 23100', 'cash 2026-12-23 -2200 Durchlaufende Posten']);
  await order({ command: 'cashEntry', move: 'tips', cents: [700], name: 'Mira' });
  assert.match(last().items![0]!, /7,00.€ Trinkgeld an Angestellte \(Mira\)/);
  await order({ command: 'cashEntry', move: 'tips' });
  assert.match(last().text, /Wie viel Trinkgeld/);
});

test('Kasse: privates Geld hinein und heraus, und wann er nachfragt', async (t) => {
  const { chat, order, did, last } = setUp(t);
  for (const [wanted, entry] of [[{ command: 'cashEntry', cents: [5000], move: 'in' }, 'cash 2026-12-24 5000 Privateinlagen'], [{ command: 'cashEntry', day: '12-20', cents: [6000], move: 'out', on: '2026-12-20' }, 'cash 2026-12-20 -6000 Privatentnahmen allgemein']] as const) {
    await order(wanted);
    await chat.answer(last().id, true);
    assert.equal(did.at(-1), entry);
  }
  for (const [wanted, answer] of [
    [{ command: 'cashEntry', cents: [6100], move: 'out' }, /nur 60,00.€, das reicht nicht/], [{ command: 'cashEntry', move: 'in' }, /Um welchen Betrag/],
    [{ command: 'cashEntry', move: 'paid' }, /Welcher Beleg wurde bar bezahlt/], [{ command: 'cashEntry', cents: [1000], move: 'paid', number: 'BZ-1' }, /sind 25,00.€ offen, du nennst 10,00.€/], [{ command: 'cashEntry', cents: [9900], move: 'paid' }, /keinen gebuchten und noch offenen Beleg/],
  ] as const) {
    await order(wanted);
    assert.match(last().text, answer);
    assert.equal(last().state, undefined, JSON.stringify(wanted));
  }
  assert.equal(did.length, 2);
});

test('Abschlag: Er hängt am Angebot, und bei mehreren fragt er nach', async (t) => {
  const { order, last, did } = setUp(t);
  await order({ command: 'downPayment', name: 'Burg Zinne', wish: { free: false } });
  assert.match(last().text, /Wie hoch/);
  await order({ command: 'downPayment', name: 'Burg Zinne', wish: { cents: 200000, free: false } });
  assert.match(last().text, /Welches|Um welches/);
  assert.equal(last().items?.length, 2);
  await order({ command: 'downPayment', name: 'Burg Zinne', wish: { percent: 40, free: false }, number: 'AG-7' });
  assert.match(last().text, /2\.380,00.€ entwerfen\? Sie hängt am Angebot AG-7 über 5\.950,00.€, das danach als angenommen gilt/);
  assert.match(last().items!.join(' '), /Netto 2\.000,00.€.*19 %.*Bisherige Abschläge dazu: 10,00.€/);
  await order({ command: 'downPayment', name: 'Burg Zinne', wish: { cents: 200000, free: true } });
  assert.match(last().text, /habe ich nicht verwendet/);
  assert.deepEqual(did, ['plan 40 % AG-7', 'plan 200000 Burg Zinne']);
  const other = setUp(t);
  await other.order({ command: 'downPayment', name: 'Turm', wish: { percent: 30, free: false } });
  assert.match(other.last().text, /kein offenes Angebot, von dem ich 30 %/);
});

test('nach dem ersten Abschlag sagt er einmal, wann die Umsatzsteuer daraus fällig wird', async (t) => {
  const told = new Set<string>(), hints = { hinted: (key: string) => told.has(key), hintedOn: () => true, hint: (key: string) => { told.add(key); } };
  const { chat, order, last } = setUp(t, { hints });
  const draft = async () => {
    await order({ command: 'downPayment', name: 'Burg Zinne', wish: { percent: 40, free: false }, number: 'AG-7' });
    await chat.answer(last().id, true);
    await chat.settled();
    return last();
  };
  const first = await draft();
  assert.match(first.text, /Umsatzsteuer aus einem Abschlag wird schon fällig, wenn dein Kunde ihn bezahlt.*Steuerberater/);
  assert.ok(first.sources?.length, 'mit Quelle');
  assert.match((await draft()).text, /liegt als Entwurf in Lexware/, 'kein zweites Mal');
});

test('Schlussrechnung: Er zeigt den Abzug und was übrig bleibt', async (t) => {
  const { order, last, did } = setUp(t);
  await order({ command: 'closingInvoice', name: 'Burg Zinne' });
  assert.match(last().text, /bleiben 3\.570,00.€ zu zahlen/);
  assert.match(last().items!.join(' '), /Zugbrücke.*Abschlagsrechnung RE-1: -2\.380,00.€/);
  assert.deepEqual(did, []);
  const none = setUp(t);
  await none.order({ command: 'closingInvoice', name: 'Turm' });
  assert.match(none.last().text, /kein Angebot für „Turm“/);
});

test('Serienrechnung: Fehlt Lexware etwas für die E-Rechnung, fragt er ein zweites Mal', async (t) => {
  const { chat, order, last, did } = setUp(t, { noEInvoice: true });
  await order({ command: 'seriesInvoice', name: 'Mühle Grünwald', wish: { interval: 'monatlich', first: '2027-01-01' } });
  assert.match(last().text, /künftig monatlich stellen, jedes Mal über 107,10.€, zuerst am 01\.01\.2027\?.*verschickt wird keiner von allein/);
  await chat.answer(last().id, true);
  await chat.settled();
  assert.match(last().text, /Gespeichert ist noch nichts/);
  assert.deepEqual([last().items, last().state], [['Steuernummer ergänzen'], 'waiting']);
  await chat.answer(last().id, true);
  await chat.settled();
  assert.match(last().text, /Die Serie läuft/);
  assert.deepEqual(did, ['series monatlich 2027-01-01 false', 'series monatlich 2027-01-01 true']);
});

test('Reklamation: ohne Fehler in Lexware oder ohne Adresse fragt er nicht nach dem Verschicken', async (t) => {
  for (const [given, answer] of [[{ no: 'nichts' }, /keine fehlerhafte E-Rechnung/], [{ mailTo: [] }, /keine E-Mail-Adresse/]] as const) {
    const { order, last, did } = setUp(t, { ...('mailTo' in given ? { mailTo: [] as string[] } : given) });
    await order({ command: 'complain', name: 'Baumarkt', number: 'BZ-1' });
    assert.match(last().text, answer);
    assert.deepEqual([last().state, did], [undefined, ['plan complaint BZ-1']]);
  }
  const { order, last } = setUp(t);
  await order({ command: 'complain' });
  assert.match(last().text, /Welche Rechnung soll ich reklamieren/);
});

test('Kontakt anlegen oder ändern: Was fehlt, erfragt er, und Dubletten legt er nicht an', async (t) => {
  for (const [wanted, answer] of [
    [{ command: 'addContact', facts: {}, role: 'customer' }, /Wie heißt der neue Kontakt/], [{ command: 'addContact', facts: {}, name: 'Mühle Grünwald' }, /Kunde oder ein Lieferant/],
    [{ command: 'addContact', facts: {}, name: 'Turmfunk', role: 'vendor' }, /gibt es schon, Nr\. 70010\. Der Kontakt liegt im Archiv/],
    [{ command: 'editContact', facts: { email: 'a@b.example' } }, /Um wen geht es/], [{ command: 'editContact', name: 'Niemand', facts: { email: 'a@b.example' } }, /finde ich nicht.*als neuen Kunden an/],
    [{ command: 'editContact', name: 'Rabenpost', facts: {} }, /Was ist neu bei Rabenpost/], [{ command: 'editContact', name: 'Burg Zinne', facts: { email: 'a@b.example' } }, /Welchen Kontakt meinst du/],
    [{ command: 'editContact', name: 'Rabenpost', facts: { email: 'alt@rabenpost.example' } }, /schon genau so/],
  ] as const) {
    const { order, last, did } = setUp(t);
    await order(wanted);
    assert.match(last().text, answer);
    assert.deepEqual([last().state, did], [undefined, []], JSON.stringify(wanted));
  }
  const { order, last } = setUp(t);
  await order({ command: 'addContact', facts: { address: { street: 'Am Wall 3', zip: '12345', city: 'Zinnstadt' } }, name: 'Zita Zinne', role: 'customer', person: { salutation: 'Frau' } });
  assert.deepEqual([last().items, /Anschrift .* fehlt/.test(last().text)], [['Person: Zita Zinne, als customer', 'Rechnungsadresse: Am Wall 3'], false]);
});

test('doppelte Kontakte: Es bleibt der mit den Belegen, Kunde und Lieferant sind nicht doppelt', async (t) => {
  const { chat, order, did, last } = setUp(t);
  await order({ command: 'archiveContact', doubled: true });
  assert.deepEqual(last().items, ['Kistenwerk: Nr. 70004 (0 Belege) ins Archiv, „Kistenwerk GmbH“ Nr. 70005 (3 Belege) bleibt']);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['archive 70004 false']);
  await order({ command: 'archiveContact', back: true, number: '70010' });
  assert.deepEqual([last().state, last().items], ['waiting', ['Turmfunk, Nr. 70010']]);
  await chat.answer(last().id, true);
  assert.equal(did.at(-1), 'archive 70010 true');
});

test('Kontakte archivieren: ein bestimmter, einer mit zwei Rollen, keiner', async (t) => {
  for (const [wanted, answer, state] of [
    [{ command: 'archiveContact', name: 'Rabenpost' }, /verschwindet damit aus deiner Kontaktliste/, 'waiting'],
    [{ command: 'archiveContact', number: '70005' }, /verschwindet damit aus deiner Kontaktliste/, 'waiting'],
    [{ command: 'archiveContact', name: 'Burg Zinne', doubled: true }, /einmal als Kunde und einmal als Lieferant/, undefined],
    [{ command: 'archiveContact', name: 'Rabenpost', doubled: true }, /nicht doppelt/, undefined],
    [{ command: 'archiveContact', name: 'Sammellieferant' }, /keinen Kontakt/, undefined],
    [{ command: 'archiveContact', name: 'Rabenpost', back: true }, /Im Archiv finde ich keinen/, undefined],
  ] as const) {
    const { order, last, did } = setUp(t);
    await order(wanted);
    assert.match(last().text, answer);
    assert.deepEqual([last().state, did], [state, []], JSON.stringify(wanted));
  }
});

test('doppelte Umsätze: Er zeigt, welcher bleibt und welcher geht, und blendet erst nach dem Ja aus', async (t) => {
  const { chat, order, did, last } = await hiding(t, { command: 'hideTransaction', doubled: true });
  assert.match(last().text, /„Burgbank“ zweimal.*Kontoauszug/);
  assert.deepEqual(last().items!.map((i) => i.replace(/\u00a0/g, ' ')), ['Bleibt stehen: 14.12.2026, Kistenwerk: -47,11 € (Miete)', 'Wird ausgeblendet: 14.12.2026, Kistenwerk: -47,11 € (Miete)']);
  await chat.answer(last().id, true);
  assert.deepEqual(did.slice(1), ['hide h2<h1']);
  await order({ command: 'hideTransaction', back: true });
  assert.match(last().text, /wieder einblenden/);
  await chat.answer(last().id, true);
  assert.equal(did.at(-1), 'showAgain h9');
});

test('nennt der Nutzer den Umsatz, darf der Zweck abweichen, und bei mehreren bleibt je einer stehen', async (t) => {
  const { chat, did, last } = await hiding(t, { command: 'hideTransaction', name: 'Kistenwerk', doubled: true });
  assert.match(last().text, /Diese 2 Umsätze.*Je einer davon bleibt/);
  await chat.answer(last().id, true);
  assert.deepEqual(did.slice(1), ['hide h2<h1,h3<h1']);
});

test('ausblenden: Privates, schon Zugeordnetes und was nur einmal da ist', async (t) => {
  for (const [wanted, more, answer, state] of [
    [{ command: 'hideTransaction', name: 'Kistenwerk', private: true }, { silent: true }, /als privat/, undefined],
    [{ command: 'hideTransaction', doubled: true }, { no: 'fest' }, /beide schon zugeordnet/, undefined],
    [{ command: 'hideTransaction', doubled: true }, { no: 'einzeln' }, /finde keinen Umsatz/, undefined],
    [{ command: 'hideTransaction' }, { no: 'einzeln' }, /Welchen Umsatz/, undefined],
    [{ command: 'hideTransaction', name: 'Kistenwerk' }, { no: 'einzeln' }, /nur einmal.*trotzdem/, 'waiting'],
  ] as const) {
    const { last, did } = await hiding(t, wanted, more);
    assert.match(last().text, answer);
    assert.deepEqual([last().state, did.filter((d) => d.startsWith('hide'))], [state, []], JSON.stringify(wanted));
  }
});

async function hiding(t: TestContext, wanted: Wanted, { silent, ...more }: { no?: string; silent?: boolean } = {}) {
  const talk = setUp(t, more);
  await (silent ? talk.order(wanted) : carryAndRead(talk, wanted));
  return talk;
}

test('eine Privatperson findet er auch, wenn Lexware ihren Nachnamen zuerst nennt', async (t) => {
  let found = -1;
  const { say, workbench } = setUp(t, { assistant: async ({ drafts }) => { found = (await drafts('Zita Rabe')).drafts.length; return 'Gut.'; } });
  Object.assign(workbench, {
    documentsLike: (fits: (entry: object, alsoCalled: string) => boolean) => [{ id: 'd1', type: 'quotation', status: 'draft', name: 'Rabe, Zita', date: '2026-12-26', grossCents: 100 }].filter((e) => fits(e, '')),
    draftItems: async () => ({}),
  });
  await say('Ändere das Angebot an Zita Rabe');
  assert.equal(found, 1);
});

test('der Assistent erfährt, was gefunden wurde, und ob der Nutzer Ja oder Nein gesagt hat', async (t) => {
  const heard: string[][] = [], results: object[] = [];
  const { chat, say } = setUp(t, { assistant: async ({ before, run }) => {
    heard.push(before.map((m) => `${'by' in m ? m.by : 'schritte'}: ${textOf(m)}`));
    const said = textOf(before.at(-1)!);
    if (said.startsWith('Welche')) results.push(...await run({ command: 'show', said, kind: 'document', name: 'Turmfunk' }, 'Suchen'));
    if (said.startsWith('Merk')) await run({ command: 'remember', said, text: 'Zum Steuerberater im März' }, 'Merken');
    return 'Gut.';
  } });
  await say('Welche Belege habe ich von Turmfunk?');
  // Zwei Belege, danach zu jedem, was er zu Steuer und Zahlung sagt.
  assert.deepEqual((results[0] as { items: string[] }).items.map((line) => line.startsWith('Auf dem Beleg')), [false, false, true, true]);
  assert.match((results[0] as { items: string[] }).items[0]!, /TF-20.*02\.12\.2026.*39,90 €.*offen/);
  await say('Merk dir das bitte');
  await chat.answer(chat.page().waiting[0]!.id, false);
  await chat.settled();
  const last = heard.at(-1)!;
  assert.ok(last.includes('user: (Antwort auf diese Frage: Nein)'));
  assert.match(last.at(-1)!, /hat eben Nein gesagt/);
  assert.equal(chat.notes().length, 0);
});

test('aufgerufen wird nur eine Webseite, die der Nutzer genannt hat, und nur so, wie er sie genannt hat', async (t) => {
  const fails: string[] = [];
  const contact = { command: 'addContact', said: '', name: 'Gasthof', role: 'customer', facts: {} } as const;
  const { say, did } = setUp(t, { assistant: async ({ run }) => {
    await run({ ...contact, site: 'https://www.gasthof.example/x?d=RE-7-11900' }, 'Kontakt');
    fails.push(...(await run({ ...contact, site: 'fremd.example/x?d=RE-7' }, 'Kontakt')).map((s) => s.text));
    return 'Gut.';
  } });
  await say('Leg Gasthof als Kunden an, Anschrift wie auf www.gasthof.example');
  assert.deepEqual(did.filter((d) => d.startsWith('imprint')), ['imprint www.gasthof.example']);
  assert.match(fails.join(), /nicht genannt/);
});

test('ohne privaten Bereich legt er nichts Privates vor, sondern sagt, warum es nicht geht', async (t) => {
  const { order, did, last } = setUp(t, { transactionsRead: true, noPrivate: 'Hier gibt es kein Privat.' });
  for (const wanted of [{ command: 'bookTogether', as: 'private', name: 'Kino' }, { command: 'bookTogether', as: 'tax', tax: 'income' }, { command: 'splitPrivate', name: 'Tankstelle', cents: [1500] }, { command: 'cashEntry', move: 'out', cents: [5000] }] satisfies Wanted[]) {
    await order(wanted);
    assert.equal(last().text, 'Hier gibt es kein Privat.', JSON.stringify(wanted));
    assert.notEqual(last().state, 'waiting');
  }
  assert.ok(!did.some((d) => /split|together|cash/i.test(d)), did.join());
});

test('gilt ein Beleg schon als privat bezahlt, warnt er vor der doppelten Ausgabe', async (t) => {
  const setup = setUp(t, { transactionsRead: true, twice: true });
  await carryAndRead(setup, { command: 'bookTogether', as: 'fees' });
  assert.match(setup.last().items!.join(' '), /BB-9.* gilt als privat bezahlt\. War es diese Abbuchung, zählt die Ausgabe sonst doppelt/);
});

test('Serien: angehaltene lassen sich nur fortsetzen, und wer von allein verschickt, wird vorher genannt', async (t) => {
  const { order, last, did, chat } = setUp(t);
  await order({ command: 'changeSeries', name: 'Burg Zinne' });
  assert.match(last().text, /schon angehalten/);
  await order({ command: 'changeSeries', name: 'Turmfunk' });
  assert.match(last().text, /keine Serie für „Turmfunk“/);
  await order({ command: 'changeSeries', next: '2027-03-01' });
  assert.match(last().items!.join(), /Burg Zinne, monatlich 70,00 €, angehalten.*verschickt sie/);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['changeSeries s2 2027-03-01']);
});

test('beim Angebot an einen Kunden im Ausland kommt der Hinweis zur A1-Bescheinigung sofort, aber nur einmal', async (t) => {
  const told = new Set<string>(), hints = { hinted: (key: string) => told.has(key), hintedOn: () => true, hint: (key: string) => { told.add(key); } };
  const { chat, order, last } = setUp(t, { hints });
  const quote = (name = 'Schulung') => order({ command: 'draftSales', said: '', wish: { kind: 'quotation', customer: 'Seilbahn Muster AG', items: [{ name, quantity: 2, unit: 'Tag', netCents: 100000 }] } } as unknown as Parameters<typeof order>[0]);
  await quote('Schulung remote');
  assert.match(last().text, /sitzt im Ausland/, 'aus der Ferne braucht es nichts');
  await quote();
  assert.match(last().text, /A1-Bescheinigung.*vor der Reise/);
  assert.equal(last().sources?.[0]?.form, true);
  await quote();
  assert.match(last().text, /sitzt im Ausland/);
  assert.equal(chat.page().messages.filter((m) => /A1/.test(m.text)).length, 1);
});

test('erklärt etwas beim ersten Mal, danach nie wieder, und stört dabei keine offene Frage', async (t) => {
  const told = new Map<string, string>(), hints = { hinted: (key: string) => told.has(key), hintedOn: (day: string) => [...told.values()].includes(day), hint: (key: string, day: string) => { told.set(key, day); } };
  const { chat, order, last } = setUp(t, { hints });
  chat.hint({ key: 'steuer:2026', topic: 'steuer_ruecklage', text: 'Leg etwas zurück.' });
  await chat.settled();
  assert.equal(last().text, 'Leg etwas zurück.');
  assert.deepEqual(last().sources?.[0], { label: '§ 37 EStG', address: 'https://www.gesetze-im-internet.de/estg/__37.html', read: '2026-12-27' });
  chat.hint({ key: 'gewerbe:2026', topic: 'gewerbesteuer', text: 'Denk an die Gewerbesteuer.' });
  await chat.settled();
  assert.equal(last().text, 'Leg etwas zurück.', 'höchstens ein Hinweis am Tag');
  told.clear();
  await order({ command: 'bookReceipts' });
  assert.equal(chat.page().waiting.length, 1);
  chat.hint({ key: 'gewerbe:2026', topic: 'gewerbesteuer', text: 'Denk an die Gewerbesteuer.' });
  await chat.settled();
  assert.equal(told.size, 0, 'neben einer offenen Frage wartet der Hinweis');
});

test('nach dem ersten Einkauf erklärt er Material und Ware, beim nächsten Mal nicht mehr', async (t) => {
  const told = new Set<string>(), hints = { hinted: (key: string) => told.has(key), hintedOn: () => false, hint: (key: string) => { told.add(key); } };
  const log: Partial<LogRow>[] = [{ id: 1, at: '2026-12-24T10:00:00Z', subject: 'Holzhandel', change: 'Materialeinkauf', outcome: 'done', receipt: true }];
  const { chat, order, finish } = setUp(t, { hints, log });
  const tipsTold = () => chat.page().messages.filter((m) => /unser erster Einkauf/.test(m.text));
  for (let i = 0; i < 2; i++) {
    await order({ command: 'bookReceipts' });
    await chat.answer(chat.page().waiting[0]!.id, true);
    finish();
    await new Promise((r) => setTimeout(r, 5));
    await chat.settled();
  }
  assert.match(tipsTold()[0]!.text, /unverändert weiterverkaufst\. Soll ich dir mehr dazu sagen\?$/);
  assert.equal(tipsTold().length, 1);
});

test('nach Einnahmen aus der Kasse nennt er einmal die Sicherheitseinrichtung', async (t) => {
  const told = new Set<string>(), hints = { hinted: (key: string) => told.has(key), hintedOn: () => false, hint: (key: string) => { told.add(key); } };
  const { chat, order } = setUp(t, { hints }), none = { at19: 0, at7: 0, untaxed: 0, tips: 0 };
  const book = async (cash: number, card: number) => {
    await order({ command: 'bookTakings', takings: { date: '2026-12-23', cash: { ...none, at7: cash }, card: { ...none, at7: card }, provider: card > 0 ? 'Turmpay' : '' } });
    await chat.answer(chat.page().waiting[0]!.id, true);
    await chat.settled();
  };
  const said = () => chat.page().messages.filter((m) => /technische Sicherheitseinrichtung/.test(m.text)).length;
  await book(23100, 0);
  await book(23100, 0);
  assert.equal(said(), 1);
});

test('solange noch Rückfragen offen sind, unterbricht er nicht mit einer Erklärung', async (t) => {
  const told = new Set<string>(), hints = { hinted: (key: string) => told.has(key), hintedOn: () => false, hint: (key: string) => { told.add(key); } };
  const doubts: object[] = [{ id: 7, supplier: 'Turmfunk', doubts: ['1.900,00 € ist ungewöhnlich, üblich sind 39,90 €.'] }];
  const log: Partial<LogRow>[] = [{ id: 1, at: '2026-12-24T10:00:00Z', subject: 'Holzhandel', change: 'Materialeinkauf', outcome: 'done', receipt: true }];
  const { chat, order, finish } = setUp(t, { hints, log, doubts });
  const book = async () => {
    await order({ command: 'bookReceipts' });
    await chat.answer(chat.page().waiting[0]!.id, true);
    finish();
    await new Promise((r) => setTimeout(r, 5));
    await chat.settled();
  };
  await book();
  assert.equal(told.size, 0);
  doubts.length = 0;
  await book();
  assert.deepEqual([...told], ['tipp:material_oder_ware']);
});

test('unter einer Antwort aus dem Wissen stehen die Quellen, auch wenn der Assistent sie vergisst und das Thema nicht sein erster Treffer war', async (t) => {
  let answer = 'Das ist Versicherungssteuer. [Quelle: versicherungen]';
  const { say, last } = setUp(t, { assistant: async ({ found }) => { found?.(['geschenke', 'bewirtung']); return answer; } });
  await say('Warum darf ich die 19 % nicht abziehen?');
  assert.equal(last().text, 'Das ist Versicherungssteuer.');
  assert.deepEqual(last().sources?.map((s) => s.label), ['§ 4 UStG', '§ 6 VersStG', 'Lexware-Hilfe: Die größten Buchhaltungs-Irrtümer']);
  answer = 'Bei einer Bewirtung brauchst du Anlass und Teilnehmer.';
  await say('Und beim Essen?');
  assert.equal(last().sources?.[0]?.label, '§ 4 EStG');
  answer = 'Dazu sag ich dir gleich mehr.';
  await say('Und sonst?');
  assert.equal(last().sources, undefined, 'keine fremden Quellen unter einer Antwort, die nicht davon handelt');
  answer = 'Dazu habe ich keine Quelle. [Quelle: keine]';
  await say('Und beim Zelten?');
  assert.deepEqual([last().text, last().sources], ['Dazu habe ich keine Quelle.', undefined]);
});

test('viele Rückfragen von wenigen Lieferanten nennt er nach Lieferant, sonst zählt er sie nur', () => {
  const rows = (...names: string[]) => names.map((supplier) => ({ supplier }));
  assert.match(bySupplier(rows('Diesel', 'Holz', 'Holz', 'Holz', 'Diesel', 'Holz', 'Post'))!, /^7 Belege .* von nur 3 Lieferanten: Holz \(4\), Diesel \(2\), Post\. Sag mir einmal/);
  assert.match(bySupplier(rows('Holz', 'Holz', 'Holz', 'Holz', 'Holz', 'Holz'))!, /alle vom selben Lieferanten: Holz \(6\)/);
  assert.equal(bySupplier(rows('Holz', 'Holz')), undefined);
  assert.equal(bySupplier(rows('a', 'b', 'c', 'd', 'e', 'f')), undefined);
});

test('Meldungen des Programms bekommt das Modell nicht als eigene Worte vorgelegt', async (t) => {
  const heard: string[] = [];
  const { chat, say } = setUp(t, { assistant: async ({ before }) => { heard.push(before.map((m) => ('by' in m ? m.by : 'schritte')).join()); return 'Gern.'; } });
  chat.say('Hallo');
  await chat.settled();
  await chat.press({ press: 'openQuestions' });
  await chat.settled();
  await say('Danke');
  assert.match(heard.at(-1)!, /^user,ritter,.*program,user$/);
});

test('stellt der Assistent die eben gezeigte Frage noch einmal in Worten, steht sie trotzdem nur einmal da', async (t) => {
  const { say, chat } = setUp(t, { assistant: async ({ run }) => { await run({ command: 'addContact', said: '', facts: {}, name: 'Mühle Grünwald', role: 'customer' }, 'Kunde'); return 'Soll ich das so machen?'; } });
  await say('Leg die Mühle als Kunden an');
  const { messages, waiting } = chat.page();
  assert.equal(messages.at(-1)!.id, waiting[0]!.id);
});

test('was der Assistent zu einer eben gestellten Frage sagt, gehört über sie, eine Antwort ohne Frage nicht', async (t) => {
  const { say, chat } = setUp(t, { assistant: async ({ before, run }) => {
    if (/hallo/i.test(textOf(before.at(-1)!))) return 'Hallo.';
    await run({ command: 'addContact', said: '', facts: {}, name: 'Mühle Grünwald', role: 'customer' }, 'Kunde');
    return 'Danach schreiben wir das Angebot.';
  } });
  await say('Leg die Mühle als Kunden an');
  const { messages, waiting } = chat.page();
  assert.deepEqual([messages.at(-1)!.text, messages.at(-1)!.ahead], ['Danach schreiben wir das Angebot.', waiting[0]!.id]);
  await say('Hallo');
  assert.equal(chat.page().messages.at(-1)!.ahead, undefined);
});

test('stellt der Assistent einen Beleg neben seine Frage, ist genau der zum Ansehen dabei', async (t) => {
  let ids: number[] = [];
  const { say, chat, workbench } = setUp(t, { doubts: [{ ...unruled(1, 'Netto'), receipt: 'b1' }, { ...unruled(2, 'Holzhof'), receipt: 'b2' }], assistant: async ({ questions }) => { for (const id of ids) questions.show(id); return 'Netto oder brutto?'; } });
  const [, second] = workbench.questions();
  await say('Weiter');
  assert.equal(chat.page().messages.at(-1)!.show, undefined, 'was im Satz steht, zählt nicht');
  ids = [second!.id];
  await say('Weiter');
  assert.deepEqual(chat.page().messages.at(-1)!.show?.map((v) => v.id), [second!.receipt]);
});

test('nach der Testzeit antwortet er nur noch mit dem Weg zum Abo, ohne die KI zu fragen', async (t) => {
  const over = 'Deine 30 Testtage sind vorbei.', { workbench, did, say, order, last } = setUp(t);
  Object.assign(workbench, { over });
  await say('Buche die neuen Belege');
  assert.equal(last().text, over);
  await order({ command: 'bookReceipts' });
  assert.deepEqual([last().text, last().state, did], [over, undefined, []]);
});

/** Ein Lesen, das erst endet, wenn der Test es will. */
function slowCashBook(t: TestContext, setup: ReturnType<typeof setUp>) {
  let free = () => {};
  const gate = new Promise<void>((resolve) => { free = resolve; });
  t.mock.method(setup.workbench, 'cashBook', () => setup.live.exclusive('answer', async () => { await gate; return { balance: 6000, entries: [] }; }));
  return () => { free(); };
}

test('hält der Nutzer an, während der Assistent liest, bekommt die nächste Nachricht trotzdem eine Antwort', async (t) => {
  let calls = 0;
  const talk = setUp(t, { assistant: async ({ run, signal }) => {
    if (++calls > 1) return 'Weil du es wolltest.';
    await run({ command: 'showCash', said: '' }, 'Kasse ansehen');
    signal.throwIfAborted();
    return 'nie';
  } });
  const free = slowCashBook(t, talk), { chat, live, last } = talk;
  chat.say('Was ist in der Kasse?');
  for (let i = 0; i < 20 && !live.busy; i++) await new Promise((r) => setTimeout(r, 2));
  assert.equal(live.busy, true);
  chat.halt();
  chat.say('Warum hast du angehalten?');
  await chat.settled();
  assert.deepEqual([calls, last().text], [2, 'Weil du es wolltest.']);
  live.stop();
  free();
});

test('verwirft der Assistent auf Wunsch das Angehaltene, arbeitet er selbst weiter', async (t) => {
  const { chat, say, live, last } = setUp(t, { assistant: async ({ works, signal }) => { works.goOn(true); signal.throwIfAborted(); return 'Dann die Telefonrechnung.'; } });
  let free = () => {};
  const other = live.exclusive('readMonth', () => new Promise<void>((resolve) => { free = resolve; }));
  chat.halt();
  await say('Lass das, buch stattdessen die Telefonrechnung');
  assert.equal(last().text, 'Dann die Telefonrechnung.');
  free();
  await other;
});

test('„Alles verwerfen“ räumt auch den Plan ab', async (t) => {
  const { chat, say, store } = setUp(t, { assistant: async ({ plan }) => { plan.keep(['Erstens', 'Zweitens']); return 'Gut.'; } });
  await say('Mach beides');
  assert.ok(store.plan);
  chat.discard();
  assert.equal(store.plan, undefined);
});

test('sind zwei Wiedervorlagen dran, sieht der Assistent in einem Zug nach beiden', async (t) => {
  const heard: string[] = [];
  const { chat, followUps } = setUp(t, { assistant: async ({ before }) => { heard.push(textOf(before.at(-1)!)); return 'Ich sehe nach.'; } });
  followUps.add('2026-12-23', 'Bei der Kanzlei nachfragen');
  followUps.add('2026-12-24', 'Umsatzsteuer melden');
  chat.followUp();
  await chat.settled();
  assert.equal(heard.length, 1);
  assert.match(heard[0]!, /2 Wiedervorlagen/);
});

test('konnte er die Umsätze nicht lesen, steht das vor jeder Mahnung', async (t) => {
  const talk = setUp(t, { outcome: { ok: false, stopped: false, text: 'Lexware antwortet nicht.', problems: [] } }), { overview } = talk.workbench;
  Object.assign(talk.workbench, { overview: () => ({ ...overview(), transactionsRead: false }) });
  await carryAndRead(talk, { command: 'remind', name: 'Schmiede Amboss', wish: { kind: 'dunning', feeCents: 0 } });
  assert.match(talk.last().items!.join(' '), /Vielleicht hat der Kunde schon bezahlt/);
});
