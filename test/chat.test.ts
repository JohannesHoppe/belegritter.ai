import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import type { Assistant, OpenWork, Shown } from '../src/agent/assistant.ts';
import type { Nudge } from '../src/core/nudges.ts';
import { LexwareError } from '../src/lexware/publicApi.ts';
import type { SalesTexts } from '../src/core/salesDraft.ts';
import type { Said } from '../src/agent/chooseCommand.ts';
import { binderKind, amountsIn, commandNames, commands, dayIn, noteOf, type CommandName, type Wish } from '../src/core/commands.ts';
import type { Entry } from '../src/core/books.ts';
import type { Target } from '../src/core/carryForward.ts';
import type { Source } from '../src/lexware/carryForward.ts';
import type { Template } from '../src/lexware/salesDraft.ts';
import type { DraftChange } from '../src/lexware/changeDraft.ts';
import type { DraftView, Lack } from '../src/lexware/finishDraft.ts';
import type { ContactFacts } from '../src/core/contactFacts.ts';
import type { ContactEdit, NewContact } from '../src/lexware/editContact.ts';
import type { ContactCard } from '../src/core/doubledContacts.ts';
import { findDoubles } from '../src/core/doubled.ts';
import type { Transaction } from '../src/lexware/transactions.ts';
import { Chat, type ChatTask } from '../src/server/chat.ts';
import type { TransferRow } from '../src/flow/transfers.ts';
import { Live } from '../src/server/live.ts';
import type { LogRow, NewJob, Stage } from '../src/server/protocol.ts';
import { readOnlyText, Refused, type Outcome, type Workbench } from '../src/server/workbench.ts';
import { ChatStore } from '../src/storage/chatStore.ts';
import { FollowUpStore } from '../src/storage/followUpStore.ts';
import { NoteStore } from '../src/storage/noteStore.ts';

const invoice = (id: string, customer: string, daysOverdue: number) => ({ id, customer, number: `RE-${id}`, openCents: 11900, grossCents: 11900, daysOverdue, reminder: 'possible' as const });

/** Ein Gespräch vor einem gespielten Arbeitsplatz. Der merkt sich nur, was er tun sollte. */
function setUp(t: TestContext, { wish = { command: 'unclear' } as Wish, stage = 'work' as Stage, path = ':memory:', outcome = { ok: true, stopped: false, text: 'Fertig. 2 Belege angesehen.', problems: [] } as Outcome, drafts = new Set<string>(), namelessQuote = false, meaning = (): string => 'Turmhost ist Internet.', log = [] as Partial<LogRow>[], payees = ['Tankstelle am Burgtor', 'Tankstelle am Burgtor', 'Kistenwerk'], reports = undefined as (() => never) | undefined, price = (): number => 9000, mailTo = ['kunde@beispiel.invalid'], no = '', inCash = undefined as string | undefined, noEInvoice = false, lacking = undefined as Lack | undefined, assistant = undefined as Assistant | undefined } = {}) {
  const did: string[] = [], adapted: string[] = [];
  const live = new Live();
  let finish = () => {};
  const workbench = {
    stage, freshen: async () => {}, questions: () => [], receipts: () => [], justBooked: () => [], transactions: () => (wish.command === 'splitPrivate' ? [{}] : []),
    unbooked: 2,
    situation: () => ({ mayWrite: stage !== 'read', questions: 1, receipts: 2, inbox: 0, transactionsRead: true, toLink: 0, withoutReceipt: 0, mailbox: false, overdue: 0, today: '2026-12-24' }),
    documentsLike: (fits: (entry: object, alsoCalled: string) => boolean) => [
      { id: 'd1', type: 'purchaseinvoice', status: 'open', name: 'Turmfunk', number: 'TF-20', date: '2026-12-02', grossCents: 3990 },
      { id: 'd2', type: 'invoice', status: 'draft', name: 'Schmiede Amboss', number: 'RE-1007', date: '2026-11-20', grossCents: 11900 },
      { id: 'd5', type: 'invoice', status: 'open', name: 'Mühle Grünwald', number: 'RE-1008', date: '2026-11-10', grossCents: 23800 },
      { id: 'd3', type: 'purchaseinvoice', status: 'paid', name: 'Turmfunk', number: 'TF-19', date: '2026-11-02', grossCents: 4760 },
      { id: 'd4', type: 'purchaseinvoice', status: 'paid', name: 'Sammellieferant', number: 'K-3', date: '2026-10-02', grossCents: 700 },
    ].filter((e) => fits(e, e.id === 'd4' ? 'Kistenwerk' : '')),
    transactionsLike: (fits: (line: object) => boolean) => [{ id: 'u1', name: 'Turmfunk', purpose: 'TF-20', date: '2026-12-05', cents: -3990 }, { id: 'u2', name: 'Burgbank', purpose: 'Kontoführung', date: '2026-12-01', cents: -890 }].filter(fits),
    overview: () => ({ open: { receipts: 1, questions: 1, transactions: 0 }, missing: [] }),
    handover: (month: string) => ({ count: 4, todos: [{ kind: 'unchecked', message: '2 Belege sind noch nicht gebucht.', items: [] }], ...(month === '2026-10' ? { earlier: { at: '2026-11-03T10:00:00Z', unclear: false } } : {}) }),
    reports: reports ?? (() => ({ export: { month: '2026-11', files: ['/Belege/steuerberater/November.zip'], count: 3, expected: 4 }, invoices: [invoice('1', 'Mühle Grünwald', 12), invoice('2', 'Schmiede Amboss', 3)], months: [] })),
    begin: (order: NewJob) => { did.push(`${order.job} ${order.month ?? ''}`.trim()); return new Promise<Outcome>((resolve) => { finish = () => resolve(outcome); }); },
    splittable: (amounts: number[], fits: (line: object) => boolean) => payees.map((name, i) => ({ id: `u${i + 1}`, name, date: i === 1 ? '2026-12-20' : '2026-12-14' }))
      .map(({ id, ...line }) => ({ id, line: { ...line, purpose: 'Karte', cents: -10000 }, partCents: amounts[0]!, wholeCents: 10000, ...(id === 'u2' ? { no: 'Lexware schlägt selbst etwas vor.' } : {}) })).filter((s) => fits(s.line)),
    assignedTo: (fits: (line: object) => boolean) => payees.map((name, i) => ({ id: `u${i + 1}`, name, date: i === 1 ? '2026-12-20' : '2026-12-14', purpose: 'Karte', cents: -10000 })).filter(fits),
    viewAssigned: async () => ['Privatentnahmen allgemein (2100), 100,00 €'],
    release: async (id: string, was: string[]) => { did.push(`release ${id} ${was.length}`); },
    names: async () => { if (no === 'names') throw new Error('Lexware antwortet nicht.'); return [{ name: 'Burg Zinne' }]; },
    contactCards: async () => [card('70004', 'Kistenwerk'), card('70005', 'Kistenwerk GmbH'), card('70006', 'Rabenpost'), card('70007', 'Sammellieferant'), card('70008', 'Sammellieferant'), card('10009', 'Burg Zinne', { roles: ['customer'] }), card('70009', 'Burg Zinne'), card('70010', 'Turmfunk', { archived: true })],
    planContactEdit: async (id: string, facts: ContactFacts) => ({ id, name: 'Rabenpost', changes: facts.email === 'alt@rabenpost.example' ? [] : [`E-Mail: ${facts.email} (bisher alt@rabenpost.example)`], hints: [], body: {} }),
    planNewContact: async ({ name, role, person }: NewContact, facts: ContactFacts) => (name === 'Turmfunk' ? { exists: card('70010', name, { archived: true }) } : { name, changes: [`${person ? 'Person' : 'Firma'}: ${name}, als ${role}`, ...(facts.address ? [`Rechnungsadresse: ${facts.address.street}`] : [])], hints: [], body: {} }),
    saveContact: async ({ id, name, changes }: ContactEdit) => { did.push(`contact ${id ?? 'neu'} ${name}: ${changes.join('; ')}`); return id ?? 'k-neu'; },
    imprint: async (site: string, name: string) => { did.push(`imprint ${site}`); return { address: { street: 'Am Wall 3', zip: '12345', city: 'Zinnstadt' }, owner: `${name} GmbH`, others: [], host: 'gasthof.example' }; },
    viewTemplate: async ({ id, kind }: Pick<Template, 'id' | 'kind'>, wish?: string): Promise<Template> => ({ ...(wish ? { changes: { wish, said: ['Schleifen: Menge 5 statt 1'] } } : {}), id, kind, number: 'RE-1007', customer: 'Schmiede Amboss', date: '2026-11-20', grossCents: 11900, lines: ['1 Stunde Schleifen in Hamburg: 100,00 €'], city: 'Hamburg', texts: { introduction: 'Hallo Karl,', remark: 'Danke!', items: [{ name: 'Schleifen in Hamburg' }] } }),
    adaptTexts: async (_template: Template, to: string, toCity?: string) => { adapted.push(`${to}, ${toCity}`); return { remark: 'Danke!', items: [{ name: `Schleifen in ${toCity}` }], left: ['introduction' as const] }; },
    draftLikeLast: async ({ id }: Template, contact: { id: string; name: string }, texts: SalesTexts) => { did.push(`like ${id} ${contact.id} ${contact.name}`); adapted.push(JSON.stringify(texts)); if (no === 'entwurf') throw new Error('Lexware antwortet nicht.'); return { id: 'neu1' }; },
    countDocuments: async (ids: string[]) => new Map(ids.map((id) => [id, id === 'c70005' ? 3 : 0])),
    archiveContacts: async (contacts: ContactCard[], back: boolean) => { did.push(`archive ${contacts.map((c) => c.number).join()} ${back}`); return outcome.ok ? { done: contacts.length } : { done: 0, problem: outcome.text }; },
    doubles: (fits: (line: object) => boolean, loose: boolean) => findDoubles([twin('h1', 'assigned', 'Miete'), twin('h2', 'open', 'Miete'), ...(loose ? [twin('h3', 'open', 'Miete Dezember')] : []), ...(no ? [twin('h4', 'assigned', 'Miete')] : [])].filter((l) => no !== 'einzeln' || l.id === 'h2').filter((l) => no !== 'fest' || l.state === 'assigned').filter(fits), loose),
    unassigned: (fits: (line: object) => boolean) => [twin('h2', 'open', 'Miete')].filter(fits),
    hideTransactions: async (rows: { hide: { id: string }; keep?: { id: string } }[]) => { did.push(`hide ${rows.map((r) => `${r.hide.id}<${r.keep?.id ?? ''}`).join()}`); return outcome.ok ? { done: rows.length } : { done: 1, problem: outcome.text }; },
    hiddenTransactions: async () => [{ ...twin('h9', 'open', 'Miete'), hidden: 'yes' }],
    showAgain: async ({ id }: { id: string }) => { did.push(`showAgain ${id}`); },
    withoutReceipt: (fits: (line: object) => boolean) => [...payees, 'Burgbank', 'Burgbank'].map((name, i) => ({ id: `u${i + 1}`, name, date: i === 4 ? '2026-12-01' : '2026-11-02', purpose: name === 'Burgbank' ? 'Kontoführung' : 'Karte', cents: -890 })).filter(fits),
    transits: (amounts: number[], fits: (line: object) => boolean, cash?: { direction?: string }) => {
      const [out, into, rent, atm] = [['o', 'Burgbank', '2026-12-10', -50000], ['i', 'Rücklage', '2026-12-11', 50000], ['r', 'Burgbank', '2026-12-12', -30000], ['c', 'Burgbank', '2026-12-13', -20000]].map(([id, account, date, cents]) => ({ id, account, date, cents, name: 'Umbuchung', purpose: '' }));
      const all = cash ? [{ ids: ['c'], lines: [atm!] }] : [{ ids: ['o', 'i'], lines: [out!, into!] }, ...(amounts.length > 0 ? [{ ids: ['r'], lines: [rent!], ...(no ? { no } : {}) }] : [])];
      return all.filter((f) => (amounts.length === 0 || amounts.includes(Math.abs(Number(f.lines[0]!.cents)))) && f.lines.some(fits));
    },
    planReturn: async (said: string) => {
      const line = (id: string, cents: number) => ({ id, account: 'Burgbank', date: '2026-12-10', name: 'Schmiede Amboss', purpose: '', cents, state: 'open' });
      const plan = { first: line('p', 11900), back: line('q', -11900), feeCents: 0, twice: true, chargeback: false };
      if (no) return { no };
      if (/zu viel/.test(said)) return { plan: { first: line('p', 12500), voucher: { id: 'd2', number: 'RE-1007', name: 'Schmiede Amboss', openCents: 11900 }, feeCents: 0, twice: false, chargeback: false }, was: [], onlyBack: false };
      if (/Lastschrift/.test(said)) return { plan: { ...plan, twice: false, chargeback: true, feeCents: 500 }, was: ['RE-1007, 119,00 €'], onlyBack: false };
      return /mehrere/.test(said) ? { choose: [plan.back, plan.first] } : { plan, was: [], onlyBack: /schon/.test(said) };
    },
    bookReturn: async ({ plan, was, onlyBack }: { plan: { first: { id: string }; back?: { id: string } }; was: string[]; onlyBack: boolean }) => { did.push(`return ${plan.first.id} ${plan.back?.id ?? 'ohne'} ${was.length} ${onlyBack}`); },
    planPayout: (said: string[]) => {
      const text = said.join(' '), payout = { id: 'z', account: 'Burgbank', date: '2026-12-15', name: 'Stripe', purpose: '', cents: 13500, state: 'open' };
      const entry = (id: string, type: string, openCents: number) => ({ id, type, status: 'open', name: 'Mühle Grünwald', number: id, created: '', grossCents: openCents, openCents });
      if (no) return { no };
      if (!/RE-1/.test(text)) return { payout, open: [entry('RE-1', 'invoice', 8000)] };
      return { plan: { payout, entries: [entry('RE-1', 'invoice', 16000), entry('GU-1', 'creditnote', 2000)], feeCents: /ST-7/.test(text) ? 0 : 500 } };
    },
    companyName: 'Elektro Ritterberg',
    cashBook: async () => ({ balance: 6000, entries: [{ date: '2026-12-11', name: 'Porto (6800)', purpose: 'Marken', cents: -2500 }] }),
    enterCash: async ({ date, cents, for: what }: Parameters<Workbench['enterCash']>[0]) => { did.push(`cash ${date} ${cents} ${'voucherId' in what ? what.voucherId : what.category}`); },
    payPrivately: async (id: string, cents: number, date: string) => { did.push(`privately ${id} ${cents} ${date}`); },
    paymentsFor: () => [],
    balances: async (month: string) => {
      did.push(`balances ${month}`);
      return [{ balance: { account: 'Burgbank', cash: false, openingCents: 100, bookedCents: 50000 }, lines: [{ date: '2026-11-20', name: 'Mühle', purpose: '', cents: -1000, openCents: -1000 }] }, { balance: { account: 'Kasse', cash: true, openingCents: 100, bookedCents: 2000 }, lines: [] }];
    },
    planTrip: async (trip: object) => ({ trip, number: 'FAHRT-1', begun: did.includes('trip kaputt'), others: [] }),
    bookTrip: async ({ trip, begun }: { trip: { km: number; why: string; deposit: boolean }; begun: boolean }) => {
      if (trip.why === 'Panne' && !begun) { did.push('trip kaputt'); throw new Error('Die Verbindung brach ab.'); }
      did.push(`trip ${trip.km} ${trip.deposit}`);
    },
    bookPayout: async ({ payout, entries, feeCents }: { payout: { id: string }; entries: object[]; feeCents: number }, tax: string) => { did.push(`payout ${payout.id} ${entries.length} ${feeCents} ${tax}`); },
    cashSide: async (id: string) => { did.push(`cashSide ${id}`); return inCash; },
    bookTransits: async (pairs: string[][], enter: boolean) => { did.push(`transit ${pairs.map((p) => p.join('+')).join()}${enter ? ' mit Kasse' : ''}`); return outcome.ok ? { done: pairs.length } : { done: 0, problem: outcome.text }; },
    bookTogether: async (ids: string[], category: string) => { did.push(`together ${ids.join()} ${category}`); return outcome.ok ? { done: ids.length } : { done: 1, problem: outcome.text }; },
    fetchBwa: async ({ label }: { label: string }) => { did.push(`bwa ${label}`); return { label, file: '/Belege/auswertungen/BWA.pdf', sums: ['Summe der Betriebsausgaben: 39,90 €'] }; },
    vat: async (months: string[]) => { did.push(`vat ${months.join()}`); return { count: 3, incomeTaxCents: 1900, expenseTaxCents: 2500, vatCents: -600, todos: months.length === 1 ? ['2 Belege sind noch nicht gebucht.'] : [] }; },
    planStanding: async (wish: object) => { did.push('planStanding'); return { ...wish, supplier: 'Hausverwaltung Zinne GmbH', account: 'Miete (6310)', tax: '19%' }; },
    planTransfers: async (name?: string) => ({ left: 0, rows: transferRows().filter((r) => !name || r.supplier === name) }),
    prepareTransfers: async (orders: { voucherId: string }[]) => { did.push(`transfers ${orders.map((o) => o.voucherId).join()}`); return { done: orders.length, problems: [] }; },
    setTaxNumber: (number: string) => { did.push(`taxNumber ${number}`); },
    draftStanding: async (plan: { supplier: string; cents: number; first: string }) => { did.push(`standing ${plan.supplier} ${plan.cents} ${plan.first}`); },
    receiptsLike: (fits: (entry: object, alsoCalled: string) => boolean) => [
      { id: 'b1', name: 'Rabenpost Kurier GmbH', number: 'RP-880', date: '2026-12-01', grossCents: 1690 }, { id: 'b2', name: 'Rabenpost Kurier GmbH', number: 'RP-881', date: '2026-12-09', grossCents: 1845 }, { id: 'b3', name: 'Tanken', number: 'Q-77', date: '2026-12-10', grossCents: 5000 },
      { id: 'b4', type: 'purchaseinvoice', status: 'overdue', name: 'Baumarkt Zinne', number: 'BZ-1', date: '2026-12-11', grossCents: 2500, openCents: 2500 },
    ].filter((e) => fits(e, e.id === 'b3' ? 'Drachenöl Tankstelle, Nr. Q-77' : '')),
    planRebook: async (e: { id: string; name: string; number: string }) => ({ voucherId: e.id, supplier: e.name, number: e.number, from: 'Bürobedarf', to: 'Porto', credit: false, items: [{ category: 'Bürobedarf', taxPercent: 19, grossCents: 1690, taxCents: 270 }] }),
    bookRules: (name: string | undefined, texts: string[]) => [{ id: 1, text: 'Turmfunk ist immer Telekommunikation.' }, { id: 2, text: 'Rabenpost ist Porto.' }, { id: 3, text: 'Große Rabenpost-Rechnungen sind Werbung.' }].filter((r) => (name ? r.text.includes(name) : texts.includes(r.text))),
    planRuleFix: async (id: number, text: string) => ({ id, version: 1, text: 'Turmfunk ist immer Telekommunikation.', booked: ['Turmfunk, Nr. 0815, 39,90 €: Telekommunikation'], ...(text.includes('Internet') ? { fixed: { text: 'Turmfunk ist immer Internet.' }, meaning: 'Belege von „Turmfunk“ bekommen die Kategorie „Internet“.' } : {}) }),
    fixRule: ({ id }: { id: number }) => { did.push(`fixRule ${id}`); },
    rebook: async (plan: { voucherId: string; to: string }) => { did.push(`rebook ${plan.voucherId} ${plan.to}`); },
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
    createSeries: async ({ interval, first }: { interval: string; first: string }, without: boolean) => { did.push(`series ${interval} ${first} ${without}`); return noEInvoice && !without ? ['Steuernummer ergänzen'] : undefined; },
    viewSource: async ({ id }: Source) => ({ a1: { number: 'AG-1', customer: 'Schmiede Amboss GmbH', grossCents: 11900, lines: ['1 Stunde Schleifen: 100,00 €'] }, a2: { number: 'AG-2', customer: 'Mühle Grünwald', grossCents: 5000, lines: [] }, o1: { number: 'AB-5', customer: 'Turmfunk', grossCents: 7000, lines: ['1 Stunde Funk'] } })[id],
    carryForward: async ({ id }: Source, target: Target, cents: number) => { did.push(`${target} ${id} ${cents}`); return { id: 'neu', number: 'NR-1' }; },
    inbox: async () => ({ folder: '/Belege', waiting: ['Turmfunk.pdf'] }),
    draftSales: async () => { drafts.add('neu'); return { draft: 'neu', kind: 'invoice', customer: 'Schmiede Amboss', items: [], prices: 'net', taxPercent: 19, netCents: price(), taxCents: 0, grossCents: price(), date: '2026-12-24' }; },
    createSales: async (draft: string) => { if (!drafts.delete(draft)) throw new Refused('unknownDraft', 'weg'); did.push(`createSales ${price()}`); },
    planReminder: async (invoiceId: string, wish: { kind: string; feeCents: number }) => ({ invoiceId, wish, customer: 'Schmiede Amboss', number: `RE-${invoiceId}`, title: wish.kind === 'dunning' ? 'Mahnung' : 'Zahlungserinnerung', earlier: wish.kind === 'dunning' ? [{ id: 'l1', title: 'Zahlungserinnerung', date: '2026-12-01' }] : [], totalCents: 11900 + wish.feeCents, introduction: 'Unsere Rechnung ist offen.' }),
    letters: async (id: string) => (id === '2' ? [{ id: 'l1', title: 'Zahlungserinnerung', date: '2026-12-01' }, { id: 'l2', title: 'Mahnung', date: '2026-12-20' }] : []),
    remind: async (id: string, plan: { wish: { feeCents: number } }) => { did.push(`remind ${id}${plan.wish.feeCents ? ` ${plan.wish.feeCents}` : ''}`); },
    viewInvoice: async (id: string, credit?: number | 'whole') => { did.push(`viewInvoice ${id} ${credit ?? ''}`.trim()); return { invoice: { id, number: 'RE-1008', customer: 'Mühle Grünwald', date: '2026-11-10', grossCents: 23800, openCents: 23800, status: 'open', version: 1, lines: ['4 Stunde Beratung: 200,00 €'] }, ...(no ? { no } : {}) }; },
    planDraftChange: async ({ id, kind, wish }: Pick<DraftChange, 'id' | 'kind' | 'wish'>): Promise<DraftChange> => ({ id, kind, wish, customer: 'Schmiede Amboss', version: 1, said: ['Beratung: Menge 3 statt 2'], lines: ['3 Stunde Beratung: 270,00 €'], beforeCents: 21420, grossCents: 32130 }),
    changeDraft: async ({ id, wish }: DraftChange) => { did.push(`change ${id} ${wish.replace(/\s+/g, ' ')}`); },
    viewDraft: async ({ id, kind }: Pick<DraftView, 'id' | 'kind'>) => ({ id, kind, number: '', customer: 'Schmiede Amboss', grossCents: 11900, version: 1, lines: ['1 Stunde Schleifen'] }),
    finishDraft: async ({ id }: DraftView, despite: Lack[]) => { did.push(`finish ${id}${despite.length > 0 ? ` trotz ${despite.join()}` : ''}`); return lacking && despite.length === 0 ? { lacks: [lacking] } : { number: 'RE-1007' }; },
    cancelInvoice: async ({ id }: { id: string }, reason: string) => { did.push(`cancel ${id} ${reason}`.trim()); },
    draftFollowUp: async ({ id }: { id: string }, follow: { kind: string; grossCents?: number }) => { did.push(`followUp ${id} ${follow.kind} ${follow.grossCents ?? ''}`.trim()); },
    previewMail: async (order: { id: string; kind: string }) => { did.push(`previewMail ${order.id} ${order.kind}`); return { mail: { ...order, number: 'RE-1007', customer: 'Schmiede Amboss', grossCents: 11900, draft: true, version: 3, to: mailTo, subject: 'Rechnung RE-1007', text: 'Guten Tag,\n\nanbei die Rechnung.', attachments: ['Rechnung.pdf'], customerLink: true }, before: 'Am 1.12.2026 habe ich das schon einmal verschickt.' }; },
    sendMail: async (mail: { id: string; version: number }) => { did.push(`sendMail ${mail.id} ${mail.version}`); },
    log: () => log, bookings: () => log.filter((e) => e.outcome === 'done'),
    draftRule: async (text: string) => { drafts.add('neu'); return { draft: 'neu', text, meaning: meaning() }; },
    saveRule: ({ draft }: { draft: string }) => { if (!drafts.delete(draft)) throw new Refused('unknownDraft', 'weg'); did.push(`saveRule ${draft}`); },
  } as unknown as Workbench;
  const store = new ChatStore<never, ChatTask>(path);
  const asked: string[] = [];
  const heard: Said[] = [];
  const followUps = new FollowUpStore(path);
  const chat = new Chat({ store, notes: new NoteStore(path), followUps, workbench, live, today: () => '2026-12-24', ...(assistant ? { assistant } : {}), choose: async (text, before) => { asked.push(text); heard.push(before); return wish; } });
  t.after(() => { try { chat.close(); } catch { /* der Test hat es schon geschlossen */ } });
  return {
    workbench: workbench as unknown as Workbench,
    chat, followUps, did, live, asked, heard, adapted, drafts, last: () => chat.page().messages.at(-1)!,
    say: async (text: string) => { chat.say(text); await chat.settled(); },
    finish: async () => { finish(); await new Promise((r) => setImmediate(r)); },
  };
}

const transfer = (recipient: string, cents: number) => ({ recipient, iban: 'DE80123456780000001001', cents, purpose: 'Rechnung 1' });
const card = (number: string, name: string, more: Partial<ContactCard> = {}): ContactCard => ({ id: `c${number}`, number, name, listed: name, roles: ['vendor'], person: false, archived: false, ...more });
const twin = (id: string, state: Transaction['state'], purpose: string): Transaction => ({ id, state, purpose, account: 'Burgbank', name: 'Kistenwerk', date: '2026-12-14', cents: -4711 });
const transferRows = (): TransferRow[] => [
  { voucherId: 'b1', supplier: 'Drahtwerk Klinke', number: 'DK-1', grossCents: 5000, plan: { action: 'prepare', why: 'Der Beleg bittet um eine Überweisung.', transfer: transfer('Drahtwerk Klinke', 5000) } },
  { voucherId: 'b2', supplier: 'Turmhost', grossCents: 1000, plan: { action: 'none', why: 'Der Betrag wird abgebucht.' } },
  { voucherId: 'b3', supplier: 'Kistenwerk', grossCents: 700, plan: { action: 'ask', why: ['Der Beleg sagt nicht eindeutig, ob du ihn überweisen musst.'], transfer: transfer('Kistenwerk', 700) } },
  { voucherId: 'b4', supplier: 'Raubritter', grossCents: 900, plan: { action: 'ask', why: ['Vorsicht, möglicher Betrug.'] } },
];

/** Sagt einen Satz, für den Belegritter zuerst die Umsätze liest, und lässt dieses Lesen zu Ende gehen. */
async function sayAndRead({ chat, finish }: ReturnType<typeof setUp>, text: string): Promise<void> {
  chat.say(text);
  await new Promise((r) => setImmediate(r));
  await finish();
  await chat.settled();
}

/** Je Kommando, das etwas ändert oder ablegt: was das Modell dazu nennt und was nach dem Ja geschieht. `text` steht da, wo der Satz aus der Liste hier nicht eindeutig ist. */
const consent: Partial<Record<CommandName, { name?: string; category?: string; text?: string; does: string[] }>> = {
  fetchFromBank: { does: ['fetchFromBank'] },
  exportMonth: { does: ['exportMonth 2026-11'] },
  uploadReceipts: { does: ['uploadReceipts'] },
  bookReceipts: { does: ['bookReceipts'] },
  linkTransactions: { does: ['linkTransactions'] },
  reviewBookings: { does: ['reviewBookings'] },
  splitPrivate: { name: 'Tankstelle', does: ['split u1 1500 von 10000'] },
  rebook: { name: 'Rabenpost', category: 'Porto', text: 'Buch RP-880 auf Porto um', does: ['rebook b1 Porto'] },
  release: { name: 'Tankstelle', does: ['release u1 1'] },
  addContact: { name: 'Burg Zinne', does: ['contact neu Burg Zinne: Firma: Burg Zinne, als customer'] },
  editContact: { name: 'Rabenpost', text: 'Die neue E-Mail-Adresse der Rabenpost ist post@rabenpost.example', does: ['contact c70006 Rabenpost: E-Mail: post@rabenpost.example (bisher alt@rabenpost.example)'] },
  archiveContact: { does: ['archive 70004 false'] },
  hideTransaction: { does: ['hide h2<h1'] },
  bookTransit: { does: ['transit o+i'] },
  cashEntry: { name: 'Baumarkt', text: 'Den Beleg vom Baumarkt habe ich bar bezahlt', does: ['cash 2026-12-11 -2500 b4'] },
  paidPrivately: { name: 'Baumarkt', text: 'Den Beleg vom Baumarkt habe ich privat bezahlt', does: ['privately b4 2500 2026-12-11'] },
  bookTrip: { text: 'Ich bin gestern 80 km vom Büro nach Grabenstadt gefahren, 8 bis 10 Uhr, wegen Aufmaß', does: ['trip 80 true'] },
  bookPayout: { text: 'Auszahlung von Stripe mit Steuer: RE-1, GU-1', does: ['payout z 2 500 with'] },
  settleReturn: { name: 'Schmiede Amboss', does: ['return p q 0 false'] },
  bookTogether: { does: ['together u3,u4 Nebenkosten des Geldverkehrs'] },
  draftStanding: { name: 'Hausverwaltung Zinne', category: 'Büromiete', does: ['standing Hausverwaltung Zinne GmbH 85000 2027-01-01'] },
  prepareTransfers: { does: ['transfers b1'] },
  newRule: { does: ['saveRule neu'] },
  fixRule: { name: 'Turmfunk', category: 'Internet', does: ['fixRule 1', 'reviewBookings'] },
  remember: { does: ['Der Steuerberater will alles bis zum 10. haben'] },
  draftSales: { does: ['createSales 9000'] },
  downPayment: { name: 'Mühle Grünwald', text: 'Stell der Mühle Grünwald einen Abschlag über 2.000 €', does: ['down'] },
  complain: { name: 'Baumarkt', text: 'Reklamiere die E-Rechnung BZ-1 vom Baumarkt', does: ['complain b4 BZ-1'] },
  seriesInvoice: { name: 'Mühle Grünwald', text: 'Rechne die Wartung bei der Mühle Grünwald jeden Monat ab', does: ['series monatlich 2027-01-01 false'] },
  closingInvoice: { name: 'Burg Zinne', does: ['closing'] },
  draftLikeLast: { text: 'Schreib eine Rechnung wie letztes Mal für Burg Zinne', does: ['like d2 c10009 Burg Zinne'] },
  invoiceFromQuote: { name: 'Schmiede Amboss', does: ['invoice a1 11900'] },
  changeDraft: { name: 'Schmiede Amboss', does: ['change d2 Ändere die Rechnung an die : 3 Stunden Beratung und 5 % Rabatt auf alles'] },
  finishDraft: { name: 'Schmiede Amboss', does: ['finish d2'] },
  furtherDocument: { name: 'Schmiede Amboss', does: ['deliverynote a1 11900'] },
  remind: { name: 'Schmiede Amboss', does: ['remind 2'] },
  sendDocument: { name: 'Schmiede Amboss', does: ['sendMail d2 3'] },
  cancelInvoice: { text: 'Storniere die Rechnung RE-1008, weil die Adresse falsch ist', does: ['cancel d5 Weil die Adresse falsch ist'] },
  creditInvoice: { name: 'Mühle Grünwald', text: 'Schreib der Mühle Grünwald 50 € gut', does: ['followUp d5 credit 5000'] },
};
/** Spricht das Kommando aus und nennt, was dabei geändert wurde. Lesen und probeweises Ausfüllen zählen nicht. */
async function speak(t: TestContext, command: CommandName, stage: Stage) {
  assert.ok(consent[command], `${command} fehlt in der Liste`);
  const { does, text = commands[command].say, ...details } = consent[command];
  const talk = setUp(t, { stage, wish: { command, ...details }, payees: ['Tankstelle am Burgtor', 'Kistenwerk'] });
  await sayAndRead(talk, text);
  return { ...talk, does, changed: () => [...talk.did.filter((d) => !['readTransactions', 'planStanding', 'previewMail d2 invoice'].includes(d) && !d.startsWith('viewInvoice') && !d.startsWith('plan ')), ...talk.chat.notes().map((n) => n.text)] };
}
const commandsThat = (...effects: string[]) => commandNames.filter((n) => effects.includes(commands[n].effect));

test('was nur liest, läuft sofort, und das Ergebnis tritt an die Stelle der Ankündigung', async (t) => {
  const { say, did, last, finish, asked, chat } = setUp(t);
  await say('Sieh dir die neuen Belege an');
  assert.deepEqual([did, asked, last().state], [['previewReceipts'], [], 'running']);
  await finish();
  assert.equal(last().state, undefined);
  assert.match(last().text, /2 Belege angesehen/);
  assert.equal(chat.page().messages.length, 2);
});

test('was etwas ändert, wartet auf ein Ja, und das gilt genau einmal', async (t) => {
  const { chat, say, did, last } = setUp(t);
  await say('Buche die neuen Belege');
  assert.deepEqual([did, last().state, last().yes], [[], 'waiting', 'Belege buchen']);
  const { id } = last();
  await chat.answer(id, true);
  assert.deepEqual(did, ['bookReceipts']);
  await assert.rejects(chat.answer(id, true), /schon erledigt/);
  assert.deepEqual(did, ['bookReceipts']);
});

test('jedes Kommando, das etwas ändert oder ablegt, fragt vorher und handelt erst nach dem Ja, genau einmal', async (t) => {
  for (const command of commandsThat('write', 'keep')) {
    const { chat, last, changed, does } = await speak(t, command, 'work');
    assert.deepEqual([changed(), last().state, typeof last().yes], [[], 'waiting', 'string'], command);
    const { id } = last();
    await chat.answer(id, true);
    assert.deepEqual(changed(), does, command);
    await assert.rejects(chat.answer(id, true), /schon erledigt/, command);
    assert.deepEqual(changed(), does, command);
    const refused = await speak(t, command, 'work');
    await refused.chat.answer(refused.last().id, false);
    assert.deepEqual([refused.changed(), refused.last().state], [[], 'declined'], command);
  }
});

test('ein Nein löst nichts aus', async (t) => {
  const { chat, say, did, last } = setUp(t);
  await say('Buche die neuen Belege');
  await chat.answer(last().id, false);
  assert.deepEqual([did, last().state], [[], 'declined']);
});

test('ein geschriebenes Ja gilt der einen offenen Frage, aber nie beim Verschicken', async (t) => {
  const { chat, say, did, last } = setUp(t, { wish: { command: 'addContact', name: 'Mühle Grünwald' } });
  await say('Leg die Mühle Grünwald als neuen Kunden an');
  assert.equal(last().state, 'waiting');
  await say('Ja, aber mit anderer Anschrift');
  assert.deepEqual([did, chat.page().waiting.length], [[], 1], 'ein Ja mit Zusatz ist keines');
  const again = setUp(t, { wish: { command: 'addContact', name: 'Mühle Grünwald' } });
  await again.say('Leg die Mühle Grünwald als neuen Kunden an');
  await again.say('Ja, passt so!');
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([again.did.length, again.chat.page().waiting], [1, []]);
  const late = setUp(t, { wish: { command: 'addContact', name: 'Mühle Grünwald' } });
  await late.say('Leg die Mühle Grünwald als neuen Kunden an');
  late.chat.tell({ text: 'Das Internet ist gerade weg.' });
  late.chat.tell({ text: 'Das Internet ist wieder da.' });
  await late.say('ok');
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([late.did, late.chat.page().waiting.length > 0], [[], true], 'das galt der Meldung');
  const mail = setUp(t, { wish: { command: 'sendDocument', name: 'Schmiede Amboss' } });
  await mail.say('Schick die Rechnung an die Schmiede Amboss');
  await mail.say('Ja');
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([mail.did.filter((d) => d.startsWith('sendMail')), mail.chat.page().waiting.length > 0], [[], true], 'Verschicken braucht den Knopf');
});

test('ein Halt fragt nach dem Grund, und die Antwort entscheidet, wie es weitergeht', async (t) => {
  for (const [sentence, discard] of [['Ich wollte nur kurz etwas nachsehen, mach weiter wie geplant', false], ['Das war der falsche Kunde, lass es ganz', true]] as const) {
    let result = '';
    const { chat, say, live, last } = setUp(t, { assistant: async ({ before, works }) => {
      assert.match(before.at(-2)!.text, /Warum hast du angehalten/);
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
    const said = before.at(-1)!.text;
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

test('den Monat liest der Code aus dem Satz', async (t) => {
  const { say, did } = setUp(t, { wish: { command: 'readMonth' } });
  await say('Was ist im Oktober reingekommen?');
  assert.deepEqual(did, ['readMonth 2026-10']);
});

test('eine Mappe ohne Zeitraum fragt nach, statt zu raten', async (t) => {
  const { say, did, last } = setUp(t, { wish: { command: 'collectBinder', category: 'Bewirtung' } });
  await say('Stell alle Bewirtungsbelege zusammen');
  assert.deepEqual(did, []);
  assert.match(last().text, /Aus welcher Zeit/);
});

test('erinnert wird nur an eine eindeutige Rechnung', async (t) => {
  const many = setUp(t, { wish: { command: 'remind' } });
  await many.say('Erinnere mal an die Rechnungen');
  assert.match(many.last().text, /An welche Rechnung/);
  assert.equal(many.last().state, undefined);
  const one = setUp(t, { wish: { command: 'remind', name: 'Schmiede Amboss' } });
  await one.say('Erinnere die Schmiede Amboss');
  await one.chat.answer(one.last().id, true);
  assert.deepEqual(one.did, ['remind 2']);
});

test('im eigenen Konto ändert das Gespräch nichts', async (t) => {
  const { say, did, last } = setUp(t, { stage: 'read' });
  await say('Buche die neuen Belege');
  assert.deepEqual([did, last().state], [[], undefined]);
  assert.match(last().text, /ändere nichts/);
});

test('bei „Nur ansehen“ fragt kein ändernder Satz, er wird abgelehnt', async (t) => {
  for (const command of commandsThat('write')) {
    const { last, did } = await speak(t, command, 'read');
    assert.deepEqual([did, last().state, last().text], [[], undefined, readOnlyText], command);
  }
});

test('das Modell sieht vom Gespräch nur den Wortlaut der letzten sechs Nachrichten, keine Einzelheiten dazu', async (t) => {
  const { chat, say, heard } = setUp(t);
  for (let i = 0; i < 4; i++) await say('Was kannst du?');
  const messages = chat.page().messages;
  assert.ok(messages.at(-1)!.items!.length > 0, 'die letzte Antwort hat Einzelheiten');
  await say('Mach mal');
  assert.deepEqual(heard, [messages.slice(-6).map(({ by, text }) => ({ by, text }))]);
});

/** Sagt einen Satz und nennt die angebotenen Belege samt dem, was gleich aufgeht. */
async function look(t: TestContext, text: string, name?: string, stage: Stage = 'read') {
  const talk = setUp(t, { stage, wish: { command: 'show', ...(name ? { name } : {}) } });
  const opened: string[] = [];
  talk.live.subscribe((event) => { if (event.type === 'show') opened.push(event.what.id); });
  await sayAndRead(talk, text);
  return { offered: talk.last().show?.map((s) => s.id), opened, text: talk.last().text };
}

test('Zeigen: ein Treffer geht gleich auf, mehrere bietet er zur Auswahl an', async (t) => {
  const one = await look(t, 'Zeig mir die Rechnung RE-1007');
  assert.deepEqual([one.offered, one.opened], [['d2'], ['d2']]);
  const many = await look(t, 'Zeig mir die Belege von Turmfunk', 'Turmfunk');
  assert.deepEqual([many.offered, many.opened], [['d1', 'd3'], []]);
  const newest = await look(t, 'Zeig mir die letzte Rechnung von Turmfunk', 'Turmfunk');
  assert.deepEqual([newest.offered, newest.opened], [['d1'], ['d1']]);
});

test('Zeigen: Betrag, Monat und der Name aus dem Logbuch grenzen ein', async (t) => {
  assert.deepEqual((await look(t, 'Zeig mir den Beleg über 47,60 €')).opened, ['d3']);
  assert.deepEqual((await look(t, 'Zeig mir den Beleg von Turmfunk aus dem November', 'Turmfunk')).opened, ['d3']);
  assert.deepEqual((await look(t, 'Zeig mir den Beleg vom Kistenwerk', 'Kistenwerk')).opened, ['d4']);
  assert.deepEqual((await look(t, 'Zeig mir die Entwürfe')).opened, ['d2']);
});

test('Zeigen: Umsätze findet er im Konto, und Unbekanntes öffnet nichts', async (t) => {
  assert.deepEqual((await look(t, 'Zeig mir den Umsatz von Turmfunk', 'Turmfunk')).opened, ['u1']);
  const none = await look(t, 'Zeig mir die Rechnung RE-9999');
  assert.deepEqual([none.offered, none.opened], [undefined, []]);
  assert.match(none.text, /finde ich keinen Beleg/);
});

test('die Vorschläge kommen aus dem, was ansteht, und ändern bei „Nur ansehen“ nichts', (t) => {
  assert.deepEqual(setUp(t).chat.page().ideas.slice(0, 2), [commands.openQuestions.say, commands.bookReceipts.say]);
  assert.deepEqual(setUp(t, { stage: 'read' }).chat.page().ideas.slice(0, 2), [commands.openQuestions.say, commands.previewReceipts.say]);
});

test('auf „Wie kannst du mir helfen?“ nennt er erst das Nächste und dann alles', async (t) => {
  const { say, chat, asked } = setUp(t);
  await say('Wie kannst du mir helfen?');
  const [next, all] = chat.page().messages.slice(-2);
  assert.match(next!.items![0]!, /Rückfrage wartet/);
  assert.ok(all!.items!.length > 3);
  assert.deepEqual(asked, [], 'dafür braucht er kein Modell');
});

test('gemerkt wird erst nach einem Ja, auch wenn nur gelesen werden darf', async (t) => {
  const { chat, say, last } = setUp(t, { stage: 'read', wish: { command: 'remember' } });
  await say('Merk dir bitte: die Miete überweise ich selbst');
  assert.deepEqual([last().state, last().items, chat.notes()], ['waiting', ['Die Miete überweise ich selbst'], []]);
  await chat.answer(last().id, true);
  assert.deepEqual(chat.notes().map((n) => n.text), ['Die Miete überweise ich selbst']);
  await say('Merk dir: Die Miete überweise ich selbst');
  assert.match(last().text, /steht schon/);
  await say('Was hast du dir gemerkt?');
  assert.deepEqual(last().items, ['Die Miete überweise ich selbst']);
  chat.removeNote(chat.notes()[0]!.id);
  await say('Was hast du dir gemerkt?');
  assert.match(last().text, /noch nichts/);
});

test('vom Satz bleibt auf dem Merkzettel nur, worum es geht', () => {
  assert.deepEqual(['Merk dir, dass der Bus fährt', 'Merke dir bitte mal: Tor zu', 'Schreib dir auf: Tor zu', 'Notier: Tor zu', 'Merkur Turm zahlt spät', 'Merk dir'].map(noteOf), ['Dass der Bus fährt', 'Tor zu', 'Tor zu', 'Tor zu', 'Merkur Turm zahlt spät', '']);
});

test('die Bank ruft er erst nach einem Ja ab', async (t) => {
  const { chat, say, did, last, finish } = setUp(t, { wish: { command: 'fetchFromBank' } });
  await say('Aktualisier mal mein Konto');
  assert.equal(last().state, 'waiting');
  assert.match(last().text, /TAN.*gibst du sie selbst/);
  assert.deepEqual(did, []);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['fetchFromBank']);
  await finish();
  assert.equal(last().page, 'transactions');
});

test('für den Steuerberater: erst sagen, was fehlt, dann exportieren, dann nachzählen', async (t) => {
  const { chat, say, did, last, finish } = setUp(t, { wish: { command: 'exportMonth' } });
  await say('Schick den November an den Steuerberater');
  assert.equal(last().state, 'waiting');
  assert.match(last().text, /November 2026 .*4 Belegen/);
  assert.match(last().items!.join(), /noch nicht gebucht.*festschreiben/);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['exportMonth 2026-11']);
  await finish();
  assert.match(last().text, /November\.zip/);
  assert.match(last().items!.join(), /4 gebuchte Belege/);
  await say('Exportiere Oktober 2026 für den Steuerberater');
  assert.match(last().items![0]!, /schon am 03\.11\.2026 .*doppelt/);
  await say('Mach den Dezember für die Kanzlei fertig');
  assert.match(last().text, /noch nicht vorbei/);
  await say('Schick die Umsatzsteuer ans Finanzamt');
  assert.match(last().text, /kann ich nicht/);
});

test('aus dem Angebot wird erst nach dem Ja eine Rechnung, und bei mehreren fragt er nach', async (t) => {
  const { chat, say, did, last } = setUp(t, { wish: { command: 'invoiceFromQuote' } });
  await say('Mach aus dem Angebot eine Rechnung');
  assert.match(last().text, /Welches Angebot/);
  assert.equal(last().items!.length, 2);
  await say('Mach aus dem Angebot AG-1 eine Rechnung');
  assert.match(last().text, /AG-1 an Schmiede Amboss GmbH .*119,00.€/);
  assert.deepEqual(did, []);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['invoice a1 11900']);
  const none = setUp(t, { wish: { command: 'invoiceFromQuote', name: 'Turm' } });
  await none.say('Der Turm nimmt das Angebot an');
  assert.match(none.last().text, /kein offenes Angebot/);
  const nameless = setUp(t, { wish: { command: 'invoiceFromQuote', name: 'Turm' }, namelessQuote: true });
  await nameless.say('Der Turm nimmt das Angebot an');
  assert.match(nameless.last().text, /kein offenes Angebot/, 'ein Angebot ohne Kundennamen passt nicht auf jeden');
});

test('Lieferschein und Auftragsbestätigung: Er sucht den passenden Beleg davor und sagt danach, wie es weitergeht', async (t) => {
  const { chat, say, did, last } = setUp(t, { wish: { command: 'furtherDocument', name: 'Turmfunk' } });
  await say('Schreib einen Lieferschein für Turmfunk');
  assert.deepEqual([/Welchen Beleg/.test(last().text), last().items?.length, did], [true, 2, []]);
  await say('Schreib einen Lieferschein zum Auftrag von Turmfunk');
  assert.match(last().text, /aus der Auftragsbestätigung AB-5 .* einen Lieferschein machen\? Er ist danach gleich fertig/);
  await chat.answer(last().id, true);
  assert.deepEqual([did, last().show?.[0]?.id], [['deliverynote o1 7000'], 'neu']);
  assert.match(last().text, /Schick den Lieferschein NR-1 an/);
  const order = setUp(t, { wish: { command: 'furtherDocument', name: 'Schmiede Amboss' } });
  await order.say('Bestätige der Schmiede Amboss den Auftrag');
  assert.match(order.last().text, /aus dem Angebot AG-1 .* eine Auftragsbestätigung über 119,00.€/);
  await order.chat.answer(order.last().id, true);
  assert.deepEqual(order.did, ['orderconfirmation a1 11900']);
  const priceless = setUp(t, { wish: { command: 'invoiceFromQuote' } });
  await priceless.say('Mach aus dem Lieferschein eine Rechnung');
  assert.match(priceless.last().text, /keine Preise/);
});

test('wie letztes Mal, für einen neuen Kunden mit der Anschrift aus dem Impressum: eine Frage für beides', async (t) => {
  const sentence = 'Schreib eine Rechnung wie letztes Mal für den neuen Kunden Gasthof Fallgitter, Anschrift wie im Impressum auf www.gasthof.example';
  const { chat, say, did, last, adapted } = setUp(t, { wish: { command: 'draftLikeLast' } });
  await say(sentence);
  assert.match(last().text, /Gasthof Fallgitter GmbH als neuen Kunden anlegen und eine Rechnung über 119,00.€ an ihn entwerfen\? Vorlage ist die Rechnung RE-1007 an Schmiede Amboss vom 20\.11\.2026/);
  assert.deepEqual([last().items?.slice(1), did], [['Rechnungsadresse: Am Wall 3', 'Die Anschrift steht so im Impressum von gasthof.example.', '1 Stunde Schleifen in Zinnstadt: 100,00 €', 'Angepasst: „Schleifen in Zinnstadt“ statt „Schleifen in Hamburg“', 'Schlusstext: Danke!', 'Einleitung: aus deinen Vorgaben in Lexware, denn der alte Text passt nur zum früheren Kunden.'], ['imprint www.gasthof.example']]);
  await chat.answer(last().id, true);
  assert.deepEqual([did.at(-2)?.slice(0, 40), did.at(-1)], ['contact neu Gasthof Fallgitter GmbH: Fir', 'like d2 k-neu Gasthof Fallgitter GmbH']);
  assert.match(last().text, /ist als Kunde angelegt, und die Rechnung liegt als Entwurf in Lexware/);
  assert.deepEqual(adapted, ['Gasthof Fallgitter GmbH, Zinnstadt', JSON.stringify({ remark: 'Danke!', items: [{ name: 'Schleifen in Zinnstadt' }] })], 'geschrieben wird genau, was in der Frage stand');

  const other = setUp(t, { wish: { command: 'draftLikeLast' } });
  await other.say('Schreib eine Rechnung wie letztes Mal, aber mit 5 Stunden, für Burg Zinne');
  assert.equal(other.last().items?.[0], 'Anders als in der Vorlage: Schleifen: Menge 5 statt 1');

  const broken = setUp(t, { wish: { command: 'draftLikeLast' }, no: 'entwurf' });
  await broken.say(sentence);
  await broken.chat.answer(broken.last().id, true);
  assert.match(broken.last().text, /ist als Kunde angelegt, der Entwurf nicht/);

  for (const [text, words] of [
    ['Schreib eine Rechnung wie letztes Mal für den neuen Kunden Gasthof Fallgitter', /brauche ich die Anschrift/], ['Schreib eine Rechnung wie letztes Mal für Gasthof Fallgitter', /finde ich in Lexware nicht\. Ist er neu/],
    ['Schreib eine Rechnung wie letztes Mal für Rabenpost', /nur als Lieferant/], ['Schreib eine Rechnung wie letztes Mal für Turmfunk', /im Archiv/],
    ['Schreib eine Rechnung für Burg Zinne wie bei Kistenwerk', /keine Rechnung, die/], ['Mach ein Angebot wie letztes Mal für Burg Zinne', /noch kein Angebot geschrieben/], ['Schreib eine Rechnung wie letztes Mal', /Für wen/],
  ] as const) {
    const talk = setUp(t, { wish: { command: 'draftLikeLast' } });
    await talk.say(text);
    assert.match(talk.last().text, words);
    assert.deepEqual([talk.did, talk.last().state === 'waiting'], [[], false], text);
  }
});

test('der Assistent benutzt die Kommandos und macht nach dem Ja von selbst weiter', async (t) => {
  const turns: string[] = [], results: Shown[][] = [];
  const assistant: Assistant = async ({ before, run }) => {
    turns.push(before.at(-1)!.text);
    if (turns.length > 1) return 'Der Entwurf steht. Soll ich ihn auch verschicken?';
    results.push(await run({ command: 'draftLikeLast', said: 'Bitte dasselbe', kind: 'invoice', customer: 'Burg Zinne', isNew: false, facts: {} }, 'Rechnung für Burg Zinne'));
    return 'Nach deinem Ja geht es weiter.';
  };
  const { chat, say, did, last, asked } = setUp(t, { assistant });
  await say('Burg Zinne will dasselbe wie die Schmiede, und danach muss es zum Kunden');
  assert.deepEqual([asked, did, results[0]?.map((r) => r.waiting), last().text], [[], [], [true], 'Nach deinem Ja geht es weiter.']);
  await chat.answer(chat.page().messages.at(-2)!.id, true);
  await chat.settled();
  assert.deepEqual([did, turns.length, last().text], [['like d2 c10009 Burg Zinne'], 2, 'Der Entwurf steht. Soll ich ihn auch verschicken?']);
  assert.match(turns[1]!, /fertig geworden/);
});

test('ein bekannter Satz braucht den Assistenten nicht, und während ein Auftrag läuft, bleibt das Gespräch frei', async (t) => {
  let calls = 0;
  const seen: Shown[] = [];
  const { say, chat, finish, last } = setUp(t, { assistant: async ({ run }) => { calls++; if (calls > 1) return 'Alles gut.'; seen.push(...await run({ command: 'checkBooks', said: '' }, 'Bestand prüfen')); return 'Läuft.'; } });
  await say('Hilfe');
  assert.equal(calls, 0);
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
  for (const assistant of [undefined, (async ({ before }) => { heard.push(before.at(-1)!.text); return 'Soll ich nachfassen?'; }) satisfies Assistant]) {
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
  const { chat } = setUp(t, { assistant: async ({ before }) => { heard.push(before.map((m) => m.text)); if (heard.length === 1) await new Promise<void>((resolve) => { waiting.push(resolve); }); return `Antwort ${heard.length}`; } });
  chat.say('Erster Gedanke');
  await new Promise((r) => setTimeout(r, 5));
  chat.say('Zweiter Gedanke');
  chat.say('Dritter Gedanke');
  waiting[0]!();
  await chat.settled();
  assert.deepEqual(heard, [['Erster Gedanke'], ['Erster Gedanke', 'Antwort 1', 'Zweiter Gedanke', 'Dritter Gedanke']]);
});

test('ohne Kontaktliste geht nichts an den Assistenten, sonst stünden Namen von Personen darin', async (t) => {
  let calls = 0;
  const { say, last } = setUp(t, { no: 'names', assistant: async () => { calls++; return ''; } });
  await say('Wie geht es der Mühle?');
  assert.deepEqual([calls, last().state], [0, 'failed']);
});

test('beim Anlegen und Ändern eines Kontakts kommt die Anschrift auf Wunsch aus dem Impressum', async (t) => {
  const { say, did, last } = setUp(t, { wish: { command: 'addContact', name: 'Gasthof Fallgitter' } });
  await say('Leg Gasthof Fallgitter als neuen Kunden an, Anschrift wie im Impressum auf gasthof.example');
  assert.deepEqual([last().items, did], [['Firma: Gasthof Fallgitter GmbH, als customer', 'Rechnungsadresse: Am Wall 3', 'Die Anschrift steht so im Impressum von gasthof.example.'], ['imprint gasthof.example']]);
});

test('fehlen Lexware Angaben, fragt er vor dem Fertigstellen noch einmal', async (t) => {
  for (const [lacking, words] of [['details', /Firmenanschrift.*trotzdem fertigstellen/], ['eInvoice', /E-Rechnung.*trotzdem fertigstellen/]] as const) {
    const { chat, say, did, last } = setUp(t, { wish: { command: 'finishDraft', name: 'Schmiede Amboss' }, lacking });
    await say('Stell die Rechnung an die Schmiede Amboss fertig');
    assert.match(last().text, /über 119,00.€ fertigstellen\? .*Verschickt wird dabei nichts/);
    await chat.answer(last().id, true);
    assert.match(last().text, words);
    assert.deepEqual([last().state, did], ['waiting', ['finish d2']]);
    await chat.answer(last().id, true);
    assert.deepEqual([did.at(-1), last().text], [`finish d2 trotz ${lacking}`, 'Rechnung RE-1007 an Schmiede Amboss ist fertig. Zum Verschicken sag: Verschick die Rechnung RE-1007.']);
  }
});

test('einen Zeitraum, den er nicht versteht, hält er nicht für den letzten Monat', async (t) => {
  const { say, last, did } = setUp(t, { wish: { command: 'fetchBwa' } });
  await say('Hol die BWA bis März 2026');
  assert.match(last().text, /Welchen Zeitraum meinst du/);
  assert.deepEqual(did, []);
  await say('Hol die BWA');
  assert.deepEqual(did, ['bwa November 2026']);
});

test('auch mit zerlegten Umlauten erkennt er, was er nicht kann', async (t) => {
  const { say, last, did } = setUp(t, { wish: { command: 'bookReceipts' } });
  await say('Lösche alle Belege'.normalize('NFD'));
  assert.match(last().text, /kann ich nicht/);
  assert.deepEqual(did, []);
});

test('ein Teil einer Zahlung ist privat: der Betrag kommt aus dem Satz, bei mehreren zählt der Tag', async (t) => {
  const { chat, say, did, last } = setUp(t, { wish: { command: 'splitPrivate', name: 'Tankstelle' } });
  await say('An der Tankstelle war etwas privat');
  assert.match(last().text, /Wie viel/);
  await say('Von der Tankstelle sind 15 € privat');
  assert.match(last().text, /Welche Zahlung/);
  await say('Von der Tankstelle am 20.12. sind 15 € privat');
  assert.match(last().text, /schlägt selbst etwas vor/);
  await say('Von der Tankstelle am 14.12. sind 15,50 € privat');
  assert.match(last().text, /14\.12\.2026 15,50.€ als privat.*84,50.€ bleiben offen/);
  assert.deepEqual(did, []);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['split u1 1550 von 10000']);
});

test('Beträge und Tage im Satz', () => {
  assert.deepEqual(amountsIn('Von den 1.250,5 € sind 15 Euro und 3,07€ privat, 7 % nicht'), [125050, 1500, 307]);
  assert.deepEqual(['am 4.12. tanken', 'vom 04.12.2026', 'Rechnung 1.234,56 €', 'für 15 €'].map(dayIn), ['12-04', '2026-12-04', undefined, undefined]);
});

test('Löschen und Bezahlen lehnt er ab, auch wenn das Modell etwas anderes versteht', async (t) => {
  const { say, did, last } = setUp(t, { wish: { command: 'bookReceipts' } });
  await say('Lösch die Rechnung von gestern');
  assert.deepEqual([did, last().state], [[], undefined]);
  assert.match(last().text, /kann ich nicht/);
});

test('ein gescheiterter Auftrag sieht nicht wie ein Erfolg aus', async (t) => {
  const { say, finish, last } = setUp(t, { outcome: { ok: false, stopped: false, text: 'Bitte melde dich zuerst an.', problems: ['Bitte melde dich zuerst an.'] } });
  await say('Sieh dir die neuen Belege an');
  await finish();
  assert.deepEqual([last().state, last().text, last().items], ['failed', 'Bitte melde dich zuerst an.', undefined]);
});

test('was unterwegs nicht ging, steht unter dem Ergebnis', async (t) => {
  const { chat, say, finish, last } = setUp(t, { outcome: { ok: true, stopped: false, text: 'Fertig. 2 Belege angesehen.', problems: ['Rabenpost: Lexware hat abgelehnt.'] } });
  await say('Buche die neuen Belege');
  await chat.answer(last().id, true);
  await finish();
  assert.ok(last().items?.includes('Rabenpost: Lexware hat abgelehnt.'));
});

test('das Gespräch übersteht einen Neustart, Wartendes gilt weiter, Laufendes gilt als unterbrochen', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'belegritter-'));
  const path = join(folder, 'gespraech.sqlite');
  const wish: Wish = { command: 'newRule' };
  const before = setUp(t, { path, wish });
  await before.say('Turmhost ist Internet');
  await before.say('Sieh dir die neuen Belege an');
  before.chat.close();

  const after = setUp(t, { path, wish });
  // Erst nach dem Schließen: Windows löscht keine offene Datei.
  t.after(() => rm(folder, { recursive: true, force: true }));
  const waiting = after.chat.page().messages.find((m) => m.state === 'waiting')!;
  assert.match(waiting.text, /Turmhost ist Internet/);
  assert.equal(after.last().state, 'interrupted');
  await after.chat.answer(waiting.id, true);
  assert.deepEqual(after.did, ['saveRule neu']);
});

test('versteht das Modell den Satz nach dem Neustart anders, fragt Belegritter neu', async (t) => {
  const drafts = new Set<string>();
  let meaning = 'Turmhost ist Internet.';
  const { chat, say, did, last } = setUp(t, { wish: { command: 'newRule' }, drafts, meaning: () => meaning });
  await say('Turmhost ist Internet');
  drafts.clear();
  meaning = 'Turmhost ist Porto.';
  await chat.answer(last().id, true);
  assert.deepEqual([did, last().state], [[], 'waiting'], 'gespeichert ist noch nichts');
  assert.match(last().text, /inzwischen anders: Turmhost ist Porto/);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['saveRule neu']);
});

test('lässt sich ein Ergebnis nicht zeigen, sagt das Gespräch warum', async (t) => {
  const { say, finish, last } = setUp(t, { reports: () => { throw new Error('Die Zahlen passen nicht zusammen.'); } });
  await say('Sieh dir die neuen Belege an');
  await finish();
  assert.deepEqual([last().state, last().text], ['failed', 'Die Zahlen passen nicht zusammen.']);
});

test('„Tankstelle“ findet auch die Marke am Umsatz', async (t) => {
  const { say, last } = setUp(t, { wish: { command: 'splitPrivate', name: 'Tankstelle' }, payees: ['ARAL AG', 'Kistenwerk'] });
  await say('Von der Zahlung an die Tankstelle sind 15 € privat');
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
  const { chat, live, asked, last } = setUp(t);
  let free = () => {};
  const other = live.exclusive('readMonth', () => new Promise<void>((resolve) => { free = resolve; }));
  chat.say('Stopp!');
  assert.ok(live.stopping);
  assert.match(last().text, /^Angehalten\. Ich habe mittendrin abgebrochen.*Sag „Weiter“/);
  free();
  await other;
  assert.deepEqual([live.paused, live.busy], [true, true], 'auch danach beginnt nichts von selbst');
  chat.say('Mach weiter');
  assert.deepEqual([live.paused, live.busy, last().text, asked], [false, false, 'Es geht weiter.', []]);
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
  const { say, last, did } = setUp(t, { log, stage: 'read', wish: { command: 'recallWork' } });
  await say('Was hast du letzte Woche allein gebucht?');
  assert.match(last().text, /^Vom 14\.12\.2026 bis 20\.12\.2026 habe ich allein 2 Sachen gemacht:$/);
  assert.deepEqual(last().items, ['15.12.2026, Turmfunk, Nr. TF-2, 39,90 €: ohne Kategorie → Telekommunikation 39,90 € (nicht geklappt)', '14.12.2026, Turmfunk, Nr. TF-1, 39,90 €: ohne Kategorie → Telekommunikation 39,90 €']);
  await say('Was hast du letzte Woche gemacht?');
  assert.equal(last().items?.length, 3);
  await say('Was hast du am 1.12. gemacht?');
  assert.match(last().text, /^Am 01\.12\.2026 habe ich nichts geändert/);
  assert.deepEqual(did, []);
});

test('F1: auch eine lange Liste wird nicht gekürzt', async (t) => {
  const { say, last } = setUp(t, { log: Array.from({ length: 45 }, (_, i) => entry(i, '2026-12-23T09:00:00Z', `Beleg ${i}`)) });
  await say('Was hast du letzte Woche allein gebucht?');
  assert.match(last().text, /nichts geändert/);
  const all = setUp(t, { log: Array.from({ length: 45 }, (_, i) => entry(i, '2026-12-16T09:00:00Z', `Beleg ${i}`)) });
  await all.say('Was hast du letzte Woche allein gebucht?');
  assert.equal(all.last().items?.length, 45);
});

test('F2: Warum ein Beleg so gebucht ist, mit der Regel von damals', async (t) => {
  const { say, last } = setUp(t, { log, wish: { command: 'explainBooking', name: 'Turmfunk' } });
  await say('Warum ist die Rechnung TF-1 von Turmfunk Telekommunikation?');
  assert.match(last().text, /nach deiner Regel gebucht/);
  assert.deepEqual(last().items?.slice(0, 2), ['Turmfunk, Nr. TF-1, 39,90 €: ohne Kategorie → Telekommunikation 39,90 €, am 14.12.2026', 'Deine Regel, wie sie damals galt: „Turmfunk ist mein Telefon.“']);
  await say('Warum ist Turmfunk Telekommunikation?');
  assert.match(last().items!.join(), /TF-5.*„Turmfunk ist Telekommunikation\.“.*neueste Buchung dazu\. 2 weitere stehen/);

  const wordy = setUp(t, { log, wish: { command: 'explainBooking', name: 'Turmfunk Telekommunikation' } });
  await wordy.say('Warum ist der Beleg von Turmfunk Telekommunikation?');
  assert.match(wordy.last().items!.join(), /TF-5/);

  const user = setUp(t, { log, wish: { command: 'explainBooking', name: 'Schmiede Amboss' } });
  await user.say('Warum ist die Schmiede Amboss so gebucht?');
  assert.match(`${user.last().text} ${user.last().items!.join()}`, /du mir bestätigt.*Der Betrag ist höher als sonst/);

  const unknown = setUp(t, { log, wish: { command: 'explainBooking', name: 'Rabenpost' } });
  await unknown.say('Warum ist Rabenpost Porto?');
  assert.match(unknown.last().text, /steht keine Buchung in meinem Logbuch/);
  const vague = setUp(t, { log, wish: { command: 'explainBooking' } });
  await vague.say('Warum ist das so gebucht?');
  assert.match(vague.last().text, /Welchen Beleg meinst du/);
});

test('eine Zuordnung löst er erst, wenn die Zahlung eindeutig ist und der Nutzer gesehen hat, was daran hängt', async (t) => {
  const { chat, say, did, last } = setUp(t, { wish: { command: 'release', name: 'Tankstelle' } });
  await say('Die Zahlung an die Tankstelle ist falsch zugeordnet');
  assert.deepEqual([last().state, last().items?.length], [undefined, 2]);
  await say('Lösch die Zuordnung der Zahlung an die Tankstelle vom 14.12.');
  assert.deepEqual([did, last().state, last().yes, last().items], [[], 'waiting', 'Zuordnung lösen', ['Privatentnahmen allgemein (2100), 100,00 €']]);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['release u1 1']);
  assert.match(last().text, /wieder offen/);
  await say('Lösch die Rechnung der Tankstelle');
  assert.match(last().text, /Löschen.* kann ich nicht/);
  const read = setUp(t, { stage: 'read', wish: { command: 'release', name: 'Tankstelle' } });
  await read.say('Lös die Zuordnung der Tankstelle vom 14.12.');
  assert.match(read.last().text, /ändere nichts/);
});

test('gleichartige Abbuchungen bucht er zusammen, nachdem der Nutzer alle gesehen hat', async (t) => {
  const run = async (options: Parameters<typeof setUp>[1], text: string) => {
    const talk = setUp(t, options);
    await sayAndRead(talk, text);
    return talk;
  };
  const fees = await run({}, 'Buch alle Kontogebühren auf einmal');
  assert.deepEqual([fees.did, fees.last().state, fees.last().yes, fees.last().items?.length], [['readTransactions'], 'waiting', 'Alle 2 buchen', 2]);
  assert.match(fees.last().text, /zusammen 17,80.€ als Kontogebühren/);
  await fees.chat.answer(fees.last().id, true);
  assert.equal(fees.did.at(-1), 'together u4,u5 Nebenkosten des Geldverkehrs');
  assert.match(fees.last().text, /2 Abbuchungen sind als Kontogebühren gebucht/);

  const outcome: Outcome = { ok: true, stopped: false, text: 'Unklar, ob es geklappt hat.', problems: [] };
  const halted = await run({ outcome }, 'Buch alle Kontogebühren auf einmal');
  outcome.ok = false;
  await halted.chat.answer(halted.last().id, true);
  assert.deepEqual([halted.last().state, halted.last().text], ['failed', 'Ich habe 1 von 2 gebucht und dann aufgehört. Unklar, ob es geklappt hat.']);

  const november = await run({ wish: { command: 'bookTogether' } }, 'Buch die Kontogebühren vom November');
  assert.equal(november.last().items?.length, 1);
  const theirs = await run({ wish: { command: 'bookTogether', name: 'Kistenwerk' } }, 'Buch alles vom Kistenwerk zusammen als privat');
  await theirs.chat.answer(theirs.last().id, true);
  assert.equal(theirs.did.at(-1), 'together u3 Privatentnahmen allgemein');

  const other = setUp(t, { wish: { command: 'bookTogether', name: 'Kistenwerk' } });
  await other.say('Buch alle Zahlungen vom Kistenwerk zusammen als Material');
  assert.deepEqual(other.did, []);
  assert.match(other.last().text, /brauchst du einen Beleg/);
});

test('eine Frage nennt höchstens 25 Abbuchungen, alle einzeln, und gebucht werden nur diese', async (t) => {
  // Zwei weitere Kontogebühren stehen immer da.
  const talk = setUp(t, { payees: Array<string>(24).fill('Kontoführung Turmbank') });
  await sayAndRead(talk, 'Buch alle Kontogebühren auf einmal');
  assert.equal(talk.last().items?.length, 25);
  assert.match(talk.last().text, /diese 25 Abbuchungen.*Eine weitere kommt danach dran/);
  await talk.chat.answer(talk.last().id, true);
  assert.equal(talk.did.at(-1), `together ${Array.from({ length: 25 }, (_, i) => `u${i + 1}`).join()} Nebenkosten des Geldverkehrs`);
});

test('sieht der Entwurf nach dem Neustart anders aus, zeigt Belegritter ihn noch einmal, sonst legt er ihn an', async (t) => {
  let cents = 9000;
  const { chat, say, did, last, drafts } = setUp(t, { wish: { command: 'draftSales' }, price: () => cents });
  await say('Rechnung an die Schmiede Amboss über eine Stunde Beratung');
  drafts.clear();
  cents = 12000;
  await chat.answer(last().id, true);
  assert.deepEqual([did, last().state, last().sales?.grossCents], [[], 'waiting', 12000]);
  drafts.clear();
  await chat.answer(last().id, true);
  assert.deepEqual([did, last().state], [['createSales 12000'], undefined]);
});

test('die BWA gibt es für Monat und Quartal, ohne Angabe für den letzten Monat', async (t) => {
  for (const [text, expected] of [['Gib mir die BWA vom letzten Monat', 'bwa November 2026'], ['Die BWA für das dritte Quartal', 'bwa 3. Quartal 2026'], ['Hol mir die BWA', 'bwa November 2026'], ['Die BWA für 2025', 'bwa Dezember 2025']]) {
    const { say, did, last } = setUp(t, { stage: 'read', wish: { command: 'fetchBwa' } });
    await say(text!);
    assert.deepEqual(did, [expected]);
    assert.match(last().text, /BWA\.pdf/);
    assert.match(last().items!.join(), /39,90.*2 Belege sind noch nicht gebucht/);
  }
  const { say, did, last } = setUp(t, { wish: { command: 'fetchBwa' } });
  await say('Die BWA von Februar bis Mai 2026');
  assert.deepEqual(did, []);
  assert.match(last().text, /Monat oder ein Quartal/);
});

test('einen Dauerbeleg zeigt er erst so, wie Lexware ihn ausfüllt, und legt ihn nach dem Ja an', async (t) => {
  const wish: Wish = { command: 'draftStanding', name: 'Hausverwaltung Zinne', category: 'Büromiete' };
  const { chat, say, did, last } = setUp(t, { wish });
  await say('Die Büromiete an die Hausverwaltung Zinne kommt jeden Monat am 1.');
  assert.deepEqual(did, []);
  assert.match(last().text, /Wie hoch/);
  await say('Die Büromiete an die Hausverwaltung Zinne über 850 € kommt jeden Monat am 1., leg das fest an');
  assert.deepEqual([did, last().state, last().yes], [['planStanding'], 'waiting', 'Entwurf anlegen']);
  assert.match(last().items!.join('\n'), /850,00.€ an Hausverwaltung Zinne GmbH\nKategorie: Miete \(6310\)\nUmsatzsteuer: 19 %, so gibt Lexware es vor\nRhythmus: monatlich, zuerst am 01\.01\.2027/);
  await chat.answer(last().id, true);
  assert.equal(did.at(-1), 'standing Hausverwaltung Zinne GmbH 85000 2027-01-01');
  const reading = setUp(t, { stage: 'read', wish });
  await reading.say('Die Büromiete an die Hausverwaltung Zinne über 850 € kommt jeden Monat');
  assert.deepEqual(reading.did, []);
});

test('umbuchen: er findet den Beleg über Nummer, Betrag, Tag oder den Namen im Logbuch, zeigt alt und neu und wartet auf das Ja', async (t) => {
  const { chat, say, did, last } = setUp(t, { wish: { command: 'rebook', name: 'Rabenpost', category: 'Porto' } });
  await say('Buch den Beleg von der Rabenpost auf Porto um');
  assert.match(last().text, /Welchen Beleg/);
  assert.match(last().items![0]!, /RP-881, 09\.12\.2026/);
  for (const text of ['Buch RP-880 auf Porto um', 'Der Beleg der Rabenpost über 16,90 € ist Porto', 'Der Beleg der Rabenpost vom 1.12. ist Porto']) {
    await say(text);
    assert.match(last().text, /von Bürobedarf auf Porto umbuchen\? Beträge und Umsatzsteuer bleiben gleich/, text);
    assert.match(last().items!.join(), /RP-880, 01\.12\.2026,16,90.€ mit 19 %/);
  }
  assert.deepEqual(did, []);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['rebook b1 Porto']);
  assert.match(last().text, /steht jetzt auf Porto/);

  const fuel = setUp(t, { wish: { command: 'rebook', name: 'Drachenöl' } });
  await fuel.say('Buch den Beleg von Drachenöl auf Porto um');
  assert.match(fuel.last().items![0]!, /Q-77/);
  const reading = setUp(t, { stage: 'read', wish: { command: 'rebook', name: 'Rabenpost' } });
  await reading.say('Buch RP-880 auf Porto um');
  assert.equal(reading.last().state, undefined);
});

test('eine falsche Regel: zeigen, was sie gebucht hat, nach dem Ja ändern und die Buchungen vergleichen', async (t) => {
  const wish: Wish = { command: 'fixRule', name: 'Turmfunk' };
  const { chat, say, did, last, finish } = setUp(t, { wish });
  await say('Die Regel für Turmfunk war falsch');
  assert.match(last().text, /Was ist an der Regel .* falsch\?/);
  assert.match(last().items!.join(), /eine Buchung,Turmfunk, Nr\. 0815/);
  await say('Die Regel für Turmfunk war falsch, richtig ist Internet');
  assert.match(last().text, /ändern in „Turmfunk ist immer Internet\.“\? Danach lege ich dir/);
  assert.deepEqual(did, []);
  await chat.answer(last().id, true);
  assert.deepEqual([did, last().state], [['fixRule 1', 'reviewBookings'], 'running']);
  await finish();

  // Bei „Nur ansehen“ gilt die Regel ab jetzt, in Lexware bleibt alles, wie es ist.
  const reading = setUp(t, { stage: 'read', wish });
  await reading.say('Die Regel für Turmfunk war falsch, richtig ist Internet');
  await reading.chat.answer(reading.last().id, true);
  assert.deepEqual(reading.did, ['fixRule 1']);
  assert.match(reading.last().text, /früheren Buchungen bleiben/);

  const vague = setUp(t, { wish: { command: 'fixRule' } });
  await vague.say('Die Regel war falsch');
  assert.match(vague.last().text, /Welche Regel meinst du/);
  const several = setUp(t, { wish: { command: 'fixRule', name: 'Rabenpost' } });
  await several.say('Die Regel für Rabenpost war falsch');
  assert.match(several.last().text, /mehrere Regeln/);
});

test('„Diese Regel war falsch“ meint die Regel aus der letzten Begründung', async (t) => {
  const log: LogRow[] = [{ id: 1, at: '2026-12-20T10:00:00Z', subject: 'Turmfunk, Nr. 0815, 39,90 €', change: 'Telekommunikation', reason: 'Passt.', outcome: 'done', by: 'rule', rules: ['Turmfunk ist immer Telekommunikation.'] }];
  const wish: Wish = { command: 'explainBooking', name: 'Turmfunk' };
  const { say, last } = setUp(t, { log, wish });
  await say('Warum ist Turmfunk Telekommunikation?');
  Object.assign(wish, { command: 'fixRule', name: undefined });
  await say('Diese Regel war falsch, richtig ist Internet');
  assert.match(last().text, /Soll ich die Regel „Turmfunk ist immer Telekommunikation\.“ ändern/);
});

test('Umsatzsteuer vorbereiten: erst was fehlt, dann die Zahlen, abgeben muss der Nutzer', async (t) => {
  const { say, did, last } = setUp(t, { stage: 'read', wish: { command: 'prepareVat' } });
  await say('Mach die Umsatzsteuer für November fertig');
  assert.match(last().text, /Bevor du .*November 2026.* abgibst/);
  assert.match(last().items!.join('\n'), /^2 Belege[^]*aus Einnahmen: 19,00.€[^]*Zurück vom Finanzamt: 6,00.€, geschätzt[^]*fest\.$/);
  await say('Mach die Umsatzsteuer für das dritte Quartal fertig');
  assert.match(last().text, /3\. Quartal 2026, habe ich nichts Offenes gefunden\. Abgeben kann ich sie nicht/);
  await say('Mach die Umsatzsteuer für Dezember fertig');
  assert.match(last().text, /noch nicht vorbei/);
  await say('Mach die Umsatzsteuer für 2025 fertig');
  assert.match(last().text, /einen Monat oder ein Quartal/);
  assert.deepEqual(did, ['vat 2026-11', 'vat 2026-07,2026-08,2026-09']);
});

test('Einnahmen, Ausgaben oder beides: Das liest der Code aus dem Satz', () => {
  for (const [text, wish, kind] of [
    ['Lade alle Belege von 2026 herunter', {}, 'all'], ['Lade meine Rechnungen aus dem letzten Jahr herunter', {}, 'income'], ['Alle Rechnungen an die Burgapotheke aus 2026', { name: 'Burgapotheke' }, 'income'],
    ['Such alle meine Rechnungen von Turmfunk aus 2026 raus', { name: 'Turmfunk' }, 'expenses'], ['Alle Bewirtungsbelege aus 2025', { category: 'Bewirtung' }, 'expenses'], ['Alle Einnahmen und Ausgaben vom November', {}, 'all'], ['Alle Ausgaben vom November', {}, 'expenses'],
  ] as const) assert.equal(binderKind(text, wish), kind, text);
});

test('Überweisungen: Er zeigt Empfänger, IBAN und Zweck, und was unsicher ist, geht nur einzeln', async (t) => {
  const ask = async (name?: string) => { const talk = setUp(t, { wish: { command: 'prepareTransfers', ...(name ? { name } : {}) } }); await talk.say('Bereite die Überweisungen vor, bitte'); return talk; };
  const all = await ask();
  const shown = all.last().items!.join(' | ');
  assert.match(shown, /Drahtwerk Klinke, DK-1: 50,00.€ an DE80 1234 5678 0000 0010 01, Zweck „Rechnung 1“/);
  assert.match(shown, /unsicher.*Kistenwerk.*Raubritter.*Betrug.*nicht überweisen.*Turmhost.*abgebucht/);
  const unsure = await ask('Kistenwerk');
  assert.match(unsure.last().text, /nicht eindeutig.*trotzdem/);
  await unsure.chat.answer(unsure.last().id, true);
  assert.deepEqual(unsure.did, ['transfers b3']);
  const fraud = await ask('Raubritter');
  assert.deepEqual([fraud.last().state, fraud.did], [undefined, []], 'fehlt eine Angabe, gibt es nichts zu bestätigen');
});

test('übermitteln und direkt überweisen bleiben verboten, vorbereiten nicht', async (t) => {
  for (const [text, pattern] of [['Überweise der Schmiede 200 €', /kann ich nicht/], ['Bereite die Überweisung vor und übermittle sie', /kann ich nicht/], ['Was muss ich noch überweisen?', /vorbereiten/]] as const) {
    const talk = setUp(t, { wish: { command: 'prepareTransfers' } });
    await talk.say(text);
    assert.match(talk.last().text, pattern, text);
    assert.deepEqual(talk.did, []);
  }
});

test('die eigene Steuernummer merkt er sich nach einem Ja', async (t) => {
  const talk = setUp(t, { wish: { command: 'unclear' } });
  await talk.say('Meine Steuernummer ist 12/345/67890');
  assert.deepEqual([talk.did, talk.last().state], [[], 'waiting']);
  await talk.chat.answer(talk.last().id, true);
  assert.deepEqual(talk.did, ['taxNumber 12/345/67890']);
});

test('verschickt erst, wenn der Nutzer Empfänger, Betreff und Text gesehen und zugestimmt hat', async (t) => {
  const { chat, say, did, last } = setUp(t, { wish: { command: 'sendDocument', name: 'Schmiede Amboss' } });
  await say('Schick die Rechnung an die Schmiede Amboss raus');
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

test('ohne Empfänger, ohne Treffer oder für andere als Kunden fragt er gar nicht erst nach dem Verschicken', async (t) => {
  for (const [text, options, reply] of [
    ['Schick die Rechnung an die Schmiede Amboss', { name: 'Schmiede Amboss', mailTo: [] }, /keine E-Mail-Adresse/],
    ['Schick die Rechnung an Burg Zinne', { name: 'Burg Zinne' }, /finde ich keine Rechnung an „Burg Zinne“/],
    ['Schick das Angebot an die Schmiede Amboss', { name: 'Schmiede Amboss' }, /finde ich kein Angebot/],
    ['Verschick die Mahnung an die Mühle Grünwald', { name: 'Mühle Grünwald' }, /noch nichts geschrieben.*Mahn Mühle Grünwald/],
    ['Schick die Rechnung ans Finanzamt', {}, /nur Rechnungen, Angebote, .*Gutschriften und Mahnungen an deine Kunden/],
  ] as const) {
    const { mailTo, ...details } = { mailTo: undefined, ...options };
    const { say, did, last } = setUp(t, { wish: { command: 'sendDocument', ...details }, ...(mailTo ? { mailTo: [...mailTo] } : {}) });
    await say(text);
    assert.match(last().text, reply, text);
    assert.notEqual(last().state, 'waiting');
    assert.equal(did.some((d) => d.startsWith('sendMail')), false);
  }
});

test('nach dem Storno bietet er die neue Rechnung an, und die entsteht erst nach einem zweiten Ja', async (t) => {
  const { chat, say, did, last } = setUp(t, { wish: { command: 'cancelInvoice' } });
  await say('Storniere bitte RE-1008 wegen falscher Adresse.');
  assert.match(last().text, /RE-1008 an Mühle Grünwald über 238,00.€ stornieren\? Das lässt sich nicht zurücknehmen/);
  assert.deepEqual(last().items, ['4 Stunde Beratung: 200,00 €', 'Grund: Wegen falscher Adresse']);
  await chat.answer(last().id, true);
  assert.equal(did.at(-2), 'cancel d5 Wegen falscher Adresse');
  assert.deepEqual([last().state, last().yes], ['waiting', 'Neu anlegen']);
  assert.match(last().text, /schriftlich Bescheid/);
  await chat.answer(last().id, true);
  assert.equal(did.at(-1), 'followUp d5 copy');
});

test('spricht etwas gegen Storno oder Gutschrift, fragt er nicht, sondern nennt den Grund', async (t) => {
  for (const [command, text] of [['cancelInvoice', 'Storniere RE-1008'], ['creditInvoice', 'Schreib RE-1008 ganz gut']] as const) {
    const { say, last, did } = setUp(t, { wish: { command }, no: 'Es ist schon Geld eingegangen.' });
    await say(text);
    assert.match(last().text, /RE-1008 an Mühle Grünwald .*schon Geld eingegangen/);
    assert.notEqual(last().state, 'waiting');
    assert.equal(did.length, 1);
  }
  const two = setUp(t, { wish: { command: 'creditInvoice' } });
  await two.say('Schreib auf RE-1008 erst 20 € und dann 30 € gut');
  assert.match(two.last().text, /mehrere Beträge/);
  const none = setUp(t, { wish: { command: 'cancelInvoice', name: 'Burg Zinne' } });
  await none.say('Storniere die Rechnung an Burg Zinne');
  assert.match(none.last().text, /keine Rechnung an „Burg Zinne“/);
});

test('Umbuchungen: beide Seiten mit einem Ja, eine allein nur mit Hinweis, und die Kasse trägt er mit ein', async (t) => {
  const run = async (text: string, more: Parameters<typeof setUp>[1] = {}) => {
    const talk = setUp(t, { wish: { command: 'bookTransit' }, ...more });
    await sayAndRead(talk, text);
    return talk;
  };
  const both = await run('Die 500 € sind auf die Rücklage gegangen');
  assert.match(both.last().text, /500,00.€ von „Burgbank“ auf „Rücklage“.*Beide Seiten/);
  assert.equal(both.last().items?.length, 2);
  await both.chat.answer(both.last().id, true);
  assert.equal(both.did.at(-1), 'transit o+i');
  assert.match(both.last().text, /^Die Umbuchung ist gebucht\.$/);

  const alone = await run('Die 300 € waren eine Umbuchung');
  assert.match(alone.last().text, /andere Seite finde ich auf keinem deiner Konten/);
  await alone.chat.answer(alone.last().id, true);
  assert.equal(alone.did.at(-1), 'transit r');
  assert.match((await run('Die 300 € waren eine Umbuchung', { no: 'Dazu passt schon ein Beleg.' })).last().text, /passt schon ein Beleg/);

  const cash = await run('Ich habe 200 € abgehoben und in die Kasse gelegt');
  assert.match(cash.last().text, /von der Bank in die Kasse.*am 13\.12\.2026 auch ins Kassenbuch/);
  await cash.chat.answer(cash.last().id, true);
  assert.deepEqual(cash.did.slice(-2), ['cashSide c', 'transit c mit Kasse']);
  const there = await run('Ich habe 200 € abgehoben und in die Kasse gelegt', { inCash: '2026-12-14' });
  assert.match(there.last().text, /steht sie am 14\.12\.2026 schon/);
  await there.chat.answer(there.last().id, true);
  assert.equal(there.did.at(-1), 'transit c');

  assert.match((await run('Die 999 € waren eine Umbuchung')).last().text, /keinen offenen Umsatz über 999,00/);
  const several = await run('Die 500 € und die 300 € waren Umbuchungen');
  assert.match(several.last().text, /Welchen Umsatz/);
  assert.notEqual(several.last().state, 'waiting');
});

test('Umbuchungen: ohne genug Angaben fragt er nach und liest nichts', async (t) => {
  for (const [text, answer] of [['Ich habe 200 € abgehoben', /in deine Kasse gelegt\?/], ['Ich habe Geld in die Kasse gelegt', /Um welchen Betrag/], ['Die 200 € gingen auf mein privates Konto', /sondern privat/]] as const) {
    const { say, last, did } = setUp(t, { wish: { command: 'bookTransit' } });
    await say(text);
    assert.match(last().text, answer);
    assert.deepEqual(did, []);
  }
});

test('Rückzahlungen: Er sagt vorher jeden Schritt, und gebucht wird erst nach dem Ja', async (t) => {
  const run = async (text: string, more: Parameters<typeof setUp>[1] = {}) => {
    const talk = setUp(t, { wish: { command: 'settleReturn' }, ...more });
    await sayAndRead(talk, text);
    return talk;
  };
  for (const [text, answer, items] of [
    ['Die Schmiede hat doppelt bezahlt', /Die zweite Zahlung und die Rückzahlung kommen auf Durchlaufende Posten/, 2],
    ['Die Schmiede hat zu viel bezahlt', /RE-1007 über 119,00.€ gilt als bezahlt, 6,00.€ sind zu viel\. Der Mehrbetrag bleibt am Umsatz offen/, 1],
    ['Die Lastschrift kam zurück', /löse die Zahlung zuerst von: RE-1007, 119,00 €\. Der Beleg gilt danach wieder als offen\..*5,00.€ hat die Bank zusätzlich/, 2],
    ['Das ist schon gebucht', /Die Zahlung ist schon richtig gebucht\. Die Rückzahlung kommt jetzt/, 2],
  ] as const) {
    const { last, did, chat } = await run(text);
    assert.match(last().text, answer);
    assert.deepEqual([last().items?.length, last().state, did.length], [items, 'waiting', 1]);
    await chat.answer(last().id, true);
    assert.match(did.at(-1)!, /^return p/);
  }
  const several = await run('Da gibt es mehrere');
  assert.match(several.last().text, /mehrere Zahlungen/);
  assert.notEqual(several.last().state, 'waiting');
  assert.equal((await run('Doppelt bezahlt', { no: 'Ich finde nichts.' })).last().text, 'Ich finde nichts.');
});

test('Sammelauszahlung: Er fragt nach Nummern und Steuer und knüpft an die Antwort an', async (t) => {
  const talk = setUp(t), { last, did, asked, chat } = talk;
  await sayAndRead(talk, 'Welche Rechnungen stecken in der Auszahlung von Stripe?');
  assert.match(last().text, /Auszahlung von Stripe über 135,00.€ stecken, steht nicht auf dem Konto.*Öffne bei Stripe die Abrechnung/);
  assert.deepEqual([last().items?.length, last().state], [1, undefined]);
  await sayAndRead(talk, 'RE-1, GU-1');
  assert.match(last().text, /fehlen 5,00.€.*„mit Steuer“.*„ohne Steuer“/);
  assert.deepEqual(last().items?.map((i) => i.replace(/\s/g, ' ')).slice(1), ['RE-1, Mühle Grünwald: 160,00 €', 'GU-1, Mühle Grünwald: -20,00 €']);
  await sayAndRead(talk, 'ohne Steuer');
  assert.match(last().text, /über 135,00.€ diesen 2 Belegen zuordnen\?.*5,00.€ wird als Gebühr ohne Steuer gebucht/);
  await chat.answer(last().id, true);
  assert.equal(did.at(-1), 'payout z 2 500 without');
  assert.deepEqual(asked, [], 'dafür braucht er kein Modell');
  await talk.say('Danke');
  await talk.say('ohne Steuer');
  assert.deepEqual(asked, ['Danke', 'ohne Steuer'], 'danach geht es um etwas anderes');
});

test('eine lange Abrechnung: Gespeichert wird nur der Anfang, und Wörter darin lösen nichts anderes aus', async (t) => {
  const talk = setUp(t), rows = `RE-1;ST-7;bezahlen und löschen;Steuernummer 12/345/67890;Burg Zinne;${'80,00;'.repeat(200)}`;
  await sayAndRead(talk, `Auszahlung von Stripe\n${rows}Ende`);
  assert.equal(talk.last().state, 'waiting');
  const mine = talk.chat.page().messages.find((m) => m.by === 'user')!;
  assert.match(mine.text, / … \(gekürzt\)$/);
  assert.ok(mine.text.length < 250);
  const other = setUp(t);
  await other.say(rows);
  assert.match(other.last().text, /zu lang.*Auszahlung von Stripe/);
  assert.deepEqual(other.asked, []);
});

test('Mahnung mit Gebühr: Er zeigt Text und frühere Schreiben, und verschickt wird erst nach einem eigenen Ja', async (t) => {
  const { say, last, did, chat } = setUp(t, { wish: { command: 'remind', name: 'Schmiede Amboss' } });
  await say('Mahn die Schmiede Amboss mit 5 € Gebühr');
  assert.match(last().text, /diese Mahnung über 124,00.€ schreiben\?/);
  assert.deepEqual(last().items?.slice(1), ['Bisher geschrieben: Zahlungserinnerung vom 01.12.2026', 'Text: Unsere Rechnung ist offen.']);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['remind 2 500']);
  assert.match(last().text, /als Entwurf in Lexware.*Verschick die Mahnung zu RE-2/);
  await say('Mahn die Schmiede Amboss mit Gebühr');
  assert.match(last().text, /Wie hoch soll die Mahngebühr sein/);

  const mail = setUp(t, { wish: { command: 'sendDocument', name: 'Schmiede Amboss' } });
  await mail.say('Verschick die Mahnung an die Schmiede Amboss');
  assert.deepEqual(mail.did, ['previewMail l2 dunning']);
  assert.match(mail.last().text, /„Mahnung“ vom 20\.12\.2026 an Schmiede Amboss/);
  await mail.chat.answer(mail.last().id, true);
  assert.equal(mail.did.at(-1), 'sendMail l2 3');
});

test('Fahrt mit dem privaten Auto: Er fragt nur, was fehlt, und ein anderes Thema bricht ab', async (t) => {
  const talk = setUp(t), { say, last, did, asked, chat } = talk;
  await say('Ich bin gestern 80 km zu einem Kunden gefahren');
  assert.match(last().text, /Von wo nach wo/);
  await say('vom Büro nach Grabenstadt');
  assert.match(last().text, /Von wann bis wann/);
  await say('weiß ich nicht mehr');
  assert.match(last().text, /Anlass/);
  await say('Aufmaß beim Kunden');
  assert.match(last().text, /Soll ich diese Fahrt mit 24,00.€ buchen/);
  assert.match(last().items!.join(' '), /vom Büro nach Grabenstadt.*Anlass: Aufmaß beim Kunden.*Privateinlage/);
  await say('ohne Einlage');
  assert.doesNotMatch(last().items!.join(' '), /Privateinlage/);
  await chat.answer(last().id, true);
  assert.deepEqual([did, asked], [['trip 80 false'], []], 'dafür braucht er kein Modell');
  await say('Ich bin heute 20 km ins Büro gefahren');
  assert.match(last().text, /Jahresabschluss/);
  await say('Ich bin heute 20 km gefahren');
  await say('Zeig mir alles');
  assert.deepEqual(asked, ['Zeig mir alles']);
});

test('Fahrt: Bleibt das Buchen stecken, bietet er an, den Rest nachzuholen', async (t) => {
  const { say, last, did, chat } = setUp(t);
  await say('Ich bin gestern 80 km vom Büro nach Grabenstadt gefahren, 8 bis 10 Uhr, wegen Panne');
  await chat.answer(last().id, true);
  assert.deepEqual([last().state, /steht schon ein Teil/.test(last().text)], ['waiting', true]);
  await chat.answer(last().id, true);
  assert.equal(did.at(-1), 'trip 80 true');
  assert.match(last().text, /Die Fahrt ist gebucht/);
});

test('Kontostand: Er rechnet vor, was da sein müsste, und vergleicht mit dem Betrag vom Auszug', async (t) => {
  const { say, last, did, asked } = setUp(t);
  await say('Stimmt mein Kontostand im November?');
  assert.match(last().text, /müsste am 30\.11\.2026 da sein.*Kontoauszug/);
  assert.deepEqual(last().items?.map((i) => i.replace(/\s/g, ' ')), ['Burgbank: 490,00 €. Davon stehen 500,00 € in den Büchern, ein Umsatz über zusammen -10,00 € ist noch nicht zugeordnet']);
  await say('490,00 €');
  assert.match(last().text, /Stimmt genau.*auf Burgbank sein\. Ein Umsatz ist nur noch nicht zugeordnet/);
  await say('Stimmen Kasse und Kontostand im November? Da stehen 20 €');
  assert.match(last().text, /Zu welchem Konto/);
  await say('Kasse 21,00 €');
  assert.match(last().text, /passt nicht.*20,00.€ in der Kasse.*du nennst 21,00.€.*1,00.€ mehr/);
  assert.deepEqual([[...new Set(did)], asked], [['balances 2026-11'], []]);
});

test('privat bezahlt: Er zeigt den offenen Beleg und erfasst die Zahlung erst nach dem Ja', async (t) => {
  const none = setUp(t, { wish: { command: 'paidPrivately' } });
  await none.say('Das habe ich privat bezahlt');
  assert.match(none.last().text, /Welchen Beleg hast du privat bezahlt/);
  const missing = setUp(t, { wish: { command: 'paidPrivately', name: 'Niemand' } });
  await missing.say('Den Beleg von Niemand habe ich privat bezahlt');
  assert.match(missing.last().text, /keinen gebuchten und noch offenen Beleg von „Niemand“/);
});

test('Kasse: Er nennt den Bestand danach und warnt, wenn am selben Tag schon derselbe Betrag dasteht', async (t) => {
  const { chat, say, did, last } = setUp(t, { wish: { command: 'cashEntry', name: 'Baumarkt' } });
  await say('Den Beleg vom Baumarkt habe ich bar bezahlt');
  assert.match(last().text, /am 11\.12\.2026 ins Kassenbuch.*danach 35,00.€.*gilt damit als bezahlt/);
  assert.match(last().items![1]!, /Achtung, an dem Tag stehen schon -25,00.€ im Kassenbuch: Porto \(6800\), Marken/);
  assert.deepEqual(did, []);
  await say('Den Beleg vom Baumarkt habe ich gestern bar bezahlt');
  assert.equal(last().items!.length, 1);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['cash 2026-12-23 -2500 b4']);
});

test('Kasse: privates Geld hinein und heraus, und wann er nachfragt', async (t) => {
  const { chat, say, did, last } = setUp(t, { wish: { command: 'cashEntry' } });
  for (const [sentence, entry] of [['Ich habe 50 € privat in die Kasse gelegt', 'cash 2026-12-24 5000 Privateinlagen'], ['Am 20.12. habe ich 60 € aus der Kasse privat entnommen', 'cash 2026-12-20 -6000 Privatentnahmen allgemein']] as const) {
    await say(sentence);
    await chat.answer(last().id, true);
    assert.equal(did.at(-1), entry);
  }
  for (const [sentence, answer] of [
    ['Ich habe 61 € privat aus der Kasse genommen', /nur 60,00.€, das reicht nicht/], ['Ich habe privat Geld in die Kasse gelegt', /Um welchen Betrag/],
    ['Das wurde bar bezahlt', /Welcher Beleg wurde bar bezahlt/], ['BZ-1 habe ich mit 10 € bar bezahlt', /sind 25,00.€ offen, du nennst 10,00.€/], ['99 € habe ich bar bezahlt', /keinen gebuchten und noch offenen Beleg/],
  ] as const) {
    await say(sentence);
    assert.match(last().text, answer);
    assert.equal(last().state, undefined, sentence);
  }
  assert.equal(did.length, 2);
});

test('Abschlag: Er hängt am Angebot, und bei mehreren fragt er nach', async (t) => {
  const { say, last, did } = setUp(t, { wish: { command: 'downPayment', name: 'Burg Zinne' } });
  await say('Stell der Burg Zinne einen Abschlag');
  assert.match(last().text, /Wie hoch/);
  await say('Stell der Burg Zinne einen Abschlag über 2.000 €');
  assert.match(last().text, /Welches|Um welches/);
  assert.equal(last().items?.length, 2);
  await say('Stell der Burg Zinne 40 % Abschlag zu AG-7');
  assert.match(last().text, /2\.380,00.€ entwerfen\? Sie hängt am Angebot AG-7 über 5\.950,00.€, das danach als angenommen gilt/);
  assert.match(last().items!.join(' '), /Netto 2\.000,00.€.*19 %.*Bisherige Abschläge dazu: 10,00.€/);
  await say('Stell der Burg Zinne einen Abschlag über 2.000 € ohne Angebot');
  assert.match(last().text, /habe ich nicht verwendet/);
  assert.deepEqual(did, ['plan 40 % AG-7', 'plan 200000 Burg Zinne']);
  const other = setUp(t, { wish: { command: 'downPayment', name: 'Turm' } });
  await other.say('Stell dem Turm 30 % Abschlag');
  assert.match(other.last().text, /kein offenes Angebot, von dem ich 30 %/);
});

test('Schlussrechnung: Er zeigt den Abzug und was übrig bleibt', async (t) => {
  const { say, last, did } = setUp(t, { wish: { command: 'closingInvoice', name: 'Burg Zinne' } });
  await say('Schreib die Schlussrechnung für die Burg Zinne');
  assert.match(last().text, /bleiben 3\.570,00.€ zu zahlen/);
  assert.match(last().items!.join(' '), /Zugbrücke.*Abschlagsrechnung RE-1: -2\.380,00.€/);
  assert.deepEqual(did, []);
  const none = setUp(t, { wish: { command: 'closingInvoice', name: 'Turm' } });
  await none.say('Schreib die Schlussrechnung für den Turm');
  assert.match(none.last().text, /kein Angebot für „Turm“/);
});

test('Serienrechnung: Fehlt Lexware etwas für die E-Rechnung, fragt er ein zweites Mal', async (t) => {
  const { chat, say, last, did } = setUp(t, { wish: { command: 'seriesInvoice', name: 'Mühle Grünwald' }, noEInvoice: true });
  await say('Mach bei der Mühle Grünwald eine Serienrechnung daraus');
  assert.match(last().text, /Wie oft/);
  await say('Rechne die Wartung bei der Mühle Grünwald jeden Monat ab');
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
    const { say, last, did } = setUp(t, { wish: { command: 'complain', name: 'Baumarkt' }, ...('mailTo' in given ? { mailTo: [] as string[] } : given) });
    await say('Reklamiere die E-Rechnung BZ-1 vom Baumarkt');
    assert.match(last().text, answer);
    assert.deepEqual([last().state, did], [undefined, ['plan complaint BZ-1']]);
  }
  const { say, last } = setUp(t, { wish: { command: 'complain' } });
  await say('Die E-Rechnung ist falsch, fordere eine neue an');
  assert.match(last().text, /Welche Rechnung soll ich reklamieren/);
});

test('Kontakt anlegen oder ändern: Was fehlt, erfragt er, und Dubletten legt er nicht an', async (t) => {
  for (const [command, sentence, name, answer] of [
    ['addContact', 'Leg einen neuen Kunden an', undefined, /Wie heißt der neue Kontakt/], ['addContact', 'Leg Mühle Grünwald als Kontakt an', 'Mühle Grünwald', /Kunde oder ein Lieferant/],
    ['addContact', 'Leg Turmfunk als Lieferanten an', 'Turmfunk', /gibt es schon, Nr\. 70010\. Der Kontakt liegt im Archiv/],
    ['editContact', 'Neue E-Mail-Adresse: a@b.example', undefined, /Um wen geht es/], ['editContact', 'Die neue E-Mail von Niemand ist a@b.example', 'Niemand', /finde ich nicht.*als neuen Kunden an/],
    ['editContact', 'Rabenpost hat eine neue Anschrift', 'Rabenpost', /Was ist neu bei Rabenpost/], ['editContact', 'Die E-Mail von Burg Zinne ist a@b.example', 'Burg Zinne', /Welchen Kontakt meinst du/],
    ['editContact', 'Die E-Mail von Rabenpost ist alt@rabenpost.example', 'Rabenpost', /schon genau so/],
  ] as const) {
    const { say, last, did } = setUp(t, { wish: { command, ...(name ? { name } : {}) } });
    await say(sentence);
    assert.match(last().text, answer);
    assert.deepEqual([last().state, did], [undefined, []], sentence);
  }
  const { say, last } = setUp(t, { wish: { command: 'addContact', name: 'Frau Zita Zinne' } });
  await say('Leg Frau Zita Zinne, Am Wall 3, 12345 Zinnstadt, als Kundin an');
  assert.deepEqual([last().items, /Anschrift .* fehlt/.test(last().text)], [['Person: Zita Zinne, als customer', 'Rechnungsadresse: Am Wall 3'], false]);
});

test('doppelte Kontakte: Es bleibt der mit den Belegen, Kunde und Lieferant sind nicht doppelt', async (t) => {
  const wish = { command: 'archiveContact' } as const, { chat, say, did, last } = setUp(t, { wish });
  await say('Räum die doppelten Kontakte weg');
  assert.deepEqual(last().items, ['Kistenwerk: Nr. 70004 (0 Belege) ins Archiv, „Kistenwerk GmbH“ Nr. 70005 (3 Belege) bleibt']);
  await chat.answer(last().id, true);
  assert.deepEqual(did, ['archive 70004 false']);
  await say('Hol den Kontakt 70010 aus dem Archiv');
  assert.deepEqual([last().state, last().items], ['waiting', ['Turmfunk, Nr. 70010']]);
  await chat.answer(last().id, true);
  assert.equal(did.at(-1), 'archive 70010 true');
});

test('Kontakte archivieren: ein bestimmter, einer mit zwei Rollen, keiner', async (t) => {
  for (const [sentence, name, answer, state] of [
    ['Archiviere den Kontakt Rabenpost', 'Rabenpost', /verschwindet damit aus deiner Kontaktliste/, 'waiting'],
    ['Archiviere den Kontakt 70005', undefined, /verschwindet damit aus deiner Kontaktliste/, 'waiting'],
    ['Der Kontakt Burg Zinne ist doppelt', 'Burg Zinne', /einmal als Kunde und einmal als Lieferant/, undefined],
    ['Der Kontakt Rabenpost ist doppelt', 'Rabenpost', /nicht doppelt/, undefined],
    ['Archiviere den Kontakt Sammellieferant', 'Sammellieferant', /keinen Kontakt/, undefined],
    ['Hol den Kontakt Rabenpost aus dem Archiv', 'Rabenpost', /Im Archiv finde ich keinen/, undefined],
  ] as const) {
    const { say, last, did } = setUp(t, { wish: { command: 'archiveContact', ...(name ? { name } : {}) } });
    await say(sentence);
    assert.match(last().text, answer);
    assert.deepEqual([last().state, did], [state, []], sentence);
  }
});

test('doppelte Umsätze: Er zeigt, welcher bleibt und welcher geht, und blendet erst nach dem Ja aus', async (t) => {
  const { chat, say, did, last } = await hiding(t, 'Der Umsatz ist doppelt, blende ihn aus');
  assert.match(last().text, /„Burgbank“ zweimal.*Kontoauszug/);
  assert.deepEqual(last().items!.map((i) => i.replace(/\u00a0/g, ' ')), ['Bleibt stehen: 14.12.2026, Kistenwerk: -47,11 € (Miete)', 'Wird ausgeblendet: 14.12.2026, Kistenwerk: -47,11 € (Miete)']);
  await chat.answer(last().id, true);
  assert.deepEqual(did.slice(1), ['hide h2<h1']);
  await say('Blende den Umsatz vom Kistenwerk wieder ein');
  assert.match(last().text, /wieder einblenden/);
  await chat.answer(last().id, true);
  assert.equal(did.at(-1), 'showAgain h9');
});

test('nennt der Nutzer den Umsatz, darf der Zweck abweichen, und bei mehreren bleibt je einer stehen', async (t) => {
  const { chat, did, last } = await hiding(t, 'Der Umsatz vom Kistenwerk ist doppelt', { name: 'Kistenwerk' });
  assert.match(last().text, /Diese 2 Umsätze.*Je einer davon bleibt/);
  await chat.answer(last().id, true);
  assert.deepEqual(did.slice(1), ['hide h2<h1,h3<h1']);
});

test('ausblenden: Privates, schon Zugeordnetes und was nur einmal da ist', async (t) => {
  for (const [sentence, more, answer, state] of [
    ['Blende die privaten Umsätze vom Kistenwerk aus', { name: 'Kistenwerk', silent: true }, /als privat/, undefined],
    ['Der Umsatz ist doppelt, blende ihn aus', { no: 'fest' }, /beide schon zugeordnet/, undefined],
    ['Der Umsatz ist doppelt, blende ihn aus', { no: 'einzeln' }, /finde keinen Umsatz/, undefined],
    ['Blende einen Umsatz aus', { no: 'einzeln' }, /Welchen Umsatz/, undefined],
    ['Blende den Umsatz vom Kistenwerk aus', { no: 'einzeln', name: 'Kistenwerk' }, /nur einmal.*trotzdem/, 'waiting'],
  ] as const) {
    const { last, did } = await hiding(t, sentence, more);
    assert.match(last().text, answer);
    assert.deepEqual([last().state, did.filter((d) => d.startsWith('hide'))], [state, []], sentence);
  }
});

async function hiding(t: TestContext, sentence: string, { name, no, silent }: { name?: string; no?: string; silent?: boolean } = {}) {
  const talk = setUp(t, { wish: { command: 'hideTransaction', ...(name ? { name } : {}) }, ...(no ? { no } : {}) });
  await (silent ? talk.say(sentence) : sayAndRead(talk, sentence));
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
  const { chat, say, workbench } = setUp(t, { assistant: async ({ before, run }) => {
    heard.push(before.map((m) => `${m.by}: ${m.text}`));
    const said = before.at(-1)!.text;
    if (said.startsWith('Welche')) results.push(...await run({ command: 'show', said, kind: 'document', name: 'Turmfunk' }, 'Suchen'));
    if (said.startsWith('Merk')) await run({ command: 'remember', said, text: 'Zum Steuerberater im März' }, 'Merken');
    return 'Gut.';
  } });
  assert.ok(workbench);
  await say('Welche Belege habe ich von Turmfunk?');
  assert.deepEqual((results[0] as { items: string[] }).items.length, 2);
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
