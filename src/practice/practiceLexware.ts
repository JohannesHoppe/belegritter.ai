import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { readText } from '../core/readText.ts';
import { LexwareError, type PublicApi } from '../lexware/publicApi.ts';
import { german } from '../core/day.ts';
import { euro, owesTax } from '../core/decide.ts';
import { isPrivate } from '../core/rules.ts';
import { byRate, gross, lines, type Paper } from './paper.ts';
import { textPdf } from '../documents/textPdf.ts';
import { outgoCategories } from './categories.ts';
import { depositCategory, tripCategory } from '../core/trip.ts';
import { smallCategory, tipsCategory } from '../core/takings.ts';
import { itemCents, salesTotals, taxShares, type SalesTax } from '../core/salesDraft.ts';
import type { Arrival, Business, PracticeLine, Told } from './business.ts';
import { electrician } from './story.ts';

interface Item { amount: number; taxAmount: number; taxRatePercent: number; categoryId: string }
interface Voucher { [key: string]: unknown; type: string; voucherStatus: string; voucherNumber?: string; voucherDate: string; totalGrossAmount: number; voucherItems: Item[]; contactName: string; files: string[]; version: number }
interface Stored { id: string; created: string; voucher: Voucher }
interface SalesBody { address: { contactId: string }; totalPrice: { totalDiscountPercentage?: number; totalDiscountAbsolute?: number }; taxConditions: { taxType: SalesTax['type'] }; lineItems: { name: string; quantity: number; unitName: string; discountPercentage?: number; unitPrice: { netAmount?: number; grossAmount?: number; taxRatePercentage: SalesTax['percent'] } }[] }
interface Invoice { id: string; number: string; customer: string; grossCents: number; date: string; due: string; paid: boolean; letters?: { id: string; title: string; voucherDate: string }[] }
export interface Line { id: string; account: string; date: string; name: string; purpose: string; cents: number; assigned: boolean; /** Nach einer Aufteilung: was noch offen ist. */ openCents?: number; /** Was daran hängt: Nummern von Belegen, sonst Teile auf eine Kategorie. */ linked: { number?: string; category?: string; cents: number; /** Der Beleg war damit erst zum Teil bezahlt. */ part?: true }[] }

export interface CashRow { id: string; date: string; category: string; note: string; cents: number }

const missing = () => new LexwareError('Das gibt es im Übungsbetrieb nicht.', 404);

/** Die Kennung des Kontos im Übungsbetrieb. */
export const practiceId = 'uebung';

/** Ein nachgebautes Lexware im Arbeitsspeicher. Es kennt nur, was Belegritter benutzt, und verhält sich dabei wie das echte. Nichts davon geht ins Netz. */
export class PracticeLexware implements Pick<PublicApi, 'get' | 'put' | 'post' | 'download' | 'upload' | 'attach'> {
  readonly #vouchers: Stored[] = [];
  readonly #files = new Map<string, Uint8Array>();
  readonly #invoices: Invoice[];
  readonly #drafts = new Map<string, { type: 'invoice' | 'quotation'; customer: string; grossCents: number; content: object }>();
  readonly #quote: { id: string; date: string; invoice?: string };
  readonly #today: string;
  readonly #read: (file: Uint8Array) => Promise<string>;
  readonly #pauseMs: number;
  readonly #lines: Line[] = [];
  readonly #opened: number;
  readonly #now: () => number;
  #later: Arrival[];
  readonly business: Business;
  readonly #cash: CashRow[] = [];
  #entered = 0;

  /** Belege, die der Nutzer als privat bezahlt erfasst hat. */
  readonly #privately = new Map<string, string>();

  constructor({ business = electrician, today, read, pauseMs = 120, more = [], now = Date.now }: { business?: Business; /** Uhr für das, was erst später eintrifft. */ now?: () => number; more?: PracticeLine[]; today: string; /** Liest hochgeladene Belege, wie es Lexware mit seiner Texterkennung tut. */ read: (file: Uint8Array) => Promise<string>; /** Ein wenig Zeit je Schritt, damit man zusehen kann. */ pauseMs?: number }) {
    this.#today = today;
    this.#read = read;
    this.#pauseMs = pauseMs;
    this.business = business;
    this.#now = now;
    this.#opened = now();
    this.#later = [...business.later ?? []];
    for (const { paper, category } of business.booked) this.#add(this.paper(paper), 'paid', category);
    for (const { paper, category } of business.unpaid) this.#add(this.paper(paper), 'open', category);
    for (const paper of business.waiting) this.#add(this.paper(paper), 'unchecked');
    this.#invoices = business.invoices.map(({ daysAgo, dueDaysAgo, ...rest }) => ({ ...rest, date: this.day(daysAgo), due: this.day(dueDaysAgo), paid: false }));
    this.#quote = { id: 'angebot-1', date: this.day(business.quote.daysAgo) };
    for (const { daysAgo, ...entry } of business.cash?.entries ?? []) this.#cash.push({ ...entry, id: `kasse-${this.#cash.length + 1}`, date: this.day(daysAgo) });
    this.#lines.push(...[...business.transactions, ...more].map((l) => this.#line(l)));
  }

  #count = 0;
  #line({ daysAgo, ...rest }: PracticeLine): Line { return { account: 'Übungskonto Musterbank', ...rest, id: `umsatz-${++this.#count}`, date: this.day(daysAgo), assigned: false, linked: [] }; }

  /** Lässt eintreffen, was inzwischen fällig ist. */
  #arrive(): void {
    const minutes = (this.#now() - this.#opened) / 60_000, due = this.#later.filter((a) => a.afterMinutes <= minutes);
    if (!due.length) return;
    this.#later = this.#later.filter((a) => !due.includes(a));
    for (const { papers = [], transactions = [] } of due) {
      for (const paper of papers) this.#add(this.paper(paper), 'unchecked');
      // Neue Umsätze stehen oben, wie in Lexware.
      this.#lines.unshift(...transactions.map((l) => this.#line(l)));
    }
  }

  get lines(): readonly Line[] { this.#arrive(); return this.#lines; }

  day(daysAgo: number): string { return new Date(Date.parse(`${this.#today}T12:00:00Z`) - daysAgo * 86_400_000).toISOString().slice(0, 10); }
  paper({ daysAgo, ...rest }: Told): Paper { return { ...rest, date: this.day(daysAgo) }; }

  /** Der Text jedes schon gebuchten Belegs, als hätte Belegritter ihn damals selbst gelesen. */
  known(): { voucherId: string; file: string; text: string }[] {
    const papers = [...this.business.booked, ...this.business.unpaid].map((b) => b.paper);
    return papers.map((p, i) => ({ voucherId: this.#vouchers[i]!.id, file: this.#vouchers[i]!.voucher.files[0]!, text: lines(this.paper(p), this.business).join('\n') }));
  }

  #add(paper: Paper, status: string, category?: string): void {
    const total = gross(paper);
    this.#store({
      type: 'purchaseinvoice', voucherStatus: status, voucherNumber: paper.number, voucherDate: paper.date, contactName: paper.supplier, totalGrossAmount: total / 100,
      voucherItems: category ? byRate(paper).map(({ rate, taxCents, grossCents }) => ({ amount: grossCents / 100, taxAmount: taxCents / 100, taxRatePercent: owesTax(category) ? 19 : rate, categoryId: category })) : [],
    }, textPdf(lines(paper, this.business)), paper.date);
  }

  #store(values: Pick<Voucher, 'type' | 'voucherStatus' | 'voucherNumber' | 'voucherDate' | 'contactName' | 'totalGrossAmount' | 'voucherItems'>, file: Uint8Array, created: string): { id: string; voucherId: string } {
    const id = randomUUID(), voucherId = randomUUID();
    this.#files.set(id, file);
    this.#vouchers.push({ id: voucherId, created, voucher: { ...values, taxType: 'gross', totalTaxAmount: values.voucherItems.reduce((s, i) => s + i.taxAmount, 0), useCollectiveContact: true, files: [id], version: 1 } });
    return { id, voucherId };
  }

  #voucher(id: string): Stored {
    const found = this.#vouchers.find((v) => v.id === id);
    if (!found) throw missing();
    return found;
  }

  /** Was von einem Beleg schon bezahlt ist, solange er noch offen ist. */
  readonly #partPaid = new Map<string, number>();
  #open(number: string, grossCents: number): number { return grossCents - (this.#partPaid.get(number) ?? 0); }

  /** Belege, die auf eine Zahlung in dieser Richtung warten. */
  payable(cents: number): { number: string; name: string; cents: number; /** Mindert eine Auszahlung, etwa die Provision eines Lieferdienstes. */ minus?: true }[] {
    const bills = this.#vouchers.filter(({ voucher }) => voucher.voucherStatus === 'open').map(({ voucher: v }) => ({ number: v.voucherNumber ?? '', name: v.contactName, sold: v.type === 'salesinvoice', cents: this.#open(v.voucherNumber ?? '', Math.round(v.totalGrossAmount * 100)) }));
    return cents < 0
      ? bills.filter((b) => !b.sold)
      : [...this.#invoices.filter((i) => !i.paid).map((i) => ({ number: i.number, name: i.customer, cents: this.#open(i.number, i.grossCents) })), ...bills.map((b) => (b.sold ? b : { ...b, minus: true as const }))];
  }

  /** Was der Knopf „Zuordnen“ auf der nachgebauten Seite tut. */
  assign(lineId: string, numbers: string[], partCents?: number, category?: string, /** Der Mehrbetrag ist die Mahngebühr, es bleibt also nichts offen. */ whole = false, /** Teilabgleich: Der eine Beleg bleibt mit dem Rest offen. */ lack = false): void {
    const line = this.#lines.find((l) => l.id === lineId);
    if (!line) throw missing();
    const chosen = this.payable(line.cents).filter((p) => numbers.includes(p.number)), [only] = chosen;
    if (lack && only) {
      const cents = Math.abs(line.openCents ?? line.cents);
      this.#partPaid.set(only.number, (this.#partPaid.get(only.number) ?? 0) + cents);
      line.linked.push({ number: only.number, cents, part: true });
      line.assigned = true;
      return void delete line.openCents;
    }
    const left = (line.openCents ?? line.cents) + (partCents ?? 0);
    line.linked.push(...(partCents === undefined ? chosen.map(({ number, cents, minus }) => ({ number, cents: minus ? -cents : cents })) : [{ cents: Math.abs(partCents), ...(category ? { category } : {}) }]));
    const over = partCents === undefined && !whole ? Math.max(0, Math.abs(line.openCents ?? line.cents) - chosen.reduce((sum, p) => sum + (p.minus ? -p.cents : p.cents), 0)) : 0;
    line.assigned = partCents === undefined ? over === 0 : left === 0;
    if (!line.assigned) line.openCents = over > 0 ? Math.sign(line.cents) * over : left;
    for (const { number, minus } of chosen) this.#pay(number, minus ? -1 : line.cents);
  }

  /** Das Kassenbuch, das Neueste zuerst. Fehlt es, ist noch keines eröffnet. */
  get cashBook(): { rows: CashRow[]; balance: number } | undefined {
    const { cash } = this.business;
    return cash && { rows: this.#cash.toSorted((a, b) => b.date.localeCompare(a.date)), balance: this.#cash.reduce((sum, r) => sum + r.cents, cash.openingCents) };
  }

  /** Was der Knopf „Einnahme erfassen“ oder „Ausgabe erfassen“ tut. Mit einer Nummer ist der Beleg danach bezahlt. */
  enterCash({ date, cents, number, category = '', note = '' }: { date: string; cents: number; number?: string; category?: string; note?: string }): void {
    if (number !== undefined) this.#pay(number, cents);
    this.#cash.push({ id: `kasse-neu-${++this.#entered}`, date, cents, category, note: number ?? note });
  }

  /** Was „Stornieren“ im Menü eines Eintrags dort tut. */
  cancelCash(id: string): void {
    const at = this.#cash.findIndex((r) => r.id === id), [row] = at < 0 ? [] : this.#cash.splice(at, 1);
    const stored = row?.category === '' && this.#vouchers.find(({ voucher }) => ['paid', 'paidoff'].includes(voucher.voucherStatus) && voucher.voucherNumber === row.note);
    if (stored) stored.voucher.voucherStatus = 'open';
    const invoice = row?.category === '' && this.#invoices.find((i) => i.number === row.note);
    if (invoice) invoice.paid = false;
  }

  #pay(number: string, cents: number): void {
    const stored = this.#vouchers.find(({ voucher }) => voucher.voucherStatus === 'open' && voucher.voucherNumber === number && (voucher.type === 'salesinvoice') === cents > 0);
    if (stored) stored.voucher.voucherStatus = stored.voucher.type.endsWith('creditnote') ? 'paidoff' : 'paid';
    const invoice = cents > 0 ? this.#invoices.find((i) => i.number === number) : undefined;
    if (invoice) invoice.paid = true;
  }

  /** Was der Knopf „Zuordnungen auflösen“ auf der nachgebauten Seite tut. */
  release(lineId: string): void {
    const line = this.#lines.find((l) => l.id === lineId);
    if (!line) throw missing();
    for (const { number, cents, part } of line.linked) {
      if (number && part) { this.#partPaid.set(number, (this.#partPaid.get(number) ?? 0) - cents); continue; }
      const stored = this.#vouchers.find(({ voucher }) => ['paid', 'paidoff'].includes(voucher.voucherStatus) && voucher.voucherNumber === number && (voucher.type === 'salesinvoice') === (line.cents > 0 && cents > 0));
      if (number && stored) stored.voucher.voucherStatus = 'open';
      const invoice = line.cents > 0 ? this.#invoices.find((i) => i.number === number) : undefined;
      if (invoice) invoice.paid = false;
    }
    line.assigned = false;
    line.linked = [];
    delete line.openCents;
  }

  async get<T>(path: string): Promise<T> {
    await sleep(this.#pauseMs);
    this.#arrive();
    if (path.startsWith('/contacts?customer=true')) return { content: [...new Set([...this.#invoices.map((i) => i.customer), this.business.quote.customer])].map((name) => ({ id: name, archived: false, company: { name }, addresses: { billing: [{ countryCode: 'DE' }] } })), last: true } as T;
    const number = /^\/vouchers\?voucherNumber=(.+)$/.exec(path)?.[1];
    if (number) return structuredClone({ content: this.#vouchers.filter(({ voucher }) => voucher.voucherNumber === decodeURIComponent(number)).map(({ id, voucher }) => ({ id, ...voucher })) }) as T;
    const [, area, id = ''] = path.split('?')[0]!.split('/');
    // Wer die Antwort verändert, darf den Bestand nicht treffen.
    return structuredClone(this.#answer(area ?? '', id)) as T;
  }

  #answer(area: string, id: string): unknown {
    switch (area) {
      case 'profile': return { companyName: this.business.company, organizationId: practiceId, ...(this.business.smallBusiness ? { smallBusiness: true } : {}), ...(this.#untaxed ? { taxType: 'vatfree' } : {}) };
      case 'posting-categories': return [...outgoCategories.map((name) => ({ id: name, name, type: 'outgo' })), { id: 'Einnahmen', name: 'Einnahmen', type: 'income' }, { id: depositCategory, name: depositCategory, type: 'income' }, { id: tipsCategory, name: tipsCategory, type: 'income' }, { id: smallCategory, name: smallCategory, type: 'income' }];
      case 'contacts': return { content: this.business.contacts.map((name) => ({ id: name, archived: false, company: { name }, addresses: { billing: [{ countryCode: 'DE' }] } })), last: true };
      case 'voucherlist': return { content: this.#list(), last: true };
      case 'vouchers': return { id, ...this.#voucher(id).voucher };
      case 'payments': {
        const invoice = this.#invoices.find((i) => i.id === id);
        if (invoice) return { openAmount: invoice.paid ? 0 : this.#open(invoice.number, invoice.grossCents) / 100 };
        const { voucher } = this.#voucher(id);
        return { paymentItems: this.#privately.has(id) ? [{ paymentItemType: 'manualPayment', postingDate: `${this.#privately.get(id)}T00:00:00.000+01:00`, amount: this.#open(voucher.voucherNumber ?? '', Math.round(voucher.totalGrossAmount * 100)) / 100 }] : [], openAmount: voucher.voucherStatus === 'open' ? this.#open(voucher.voucherNumber ?? '', Math.round(voucher.totalGrossAmount * 100)) / 100 : 0 };
      }
      case 'dunnings': {
        const letter = this.#invoices.flatMap((i) => i.letters ?? []).find((l) => l.id === id);
        if (!letter) throw missing();
        return letter;
      }
      case 'quotations': return id === this.#quote.id ? this.#openQuote() : this.#draft(id);
      case 'invoices': {
        if (this.#drafts.has(id)) return this.#draft(id);
        const invoice = this.#invoices.find((i) => i.id === id);
        if (!invoice) throw missing();
        return {
          voucherStatus: invoice.paid ? 'paid' : 'open', voucherNumber: invoice.number, voucherDate: invoice.date, dueDate: invoice.due, language: 'de', address: { name: invoice.customer }, taxConditions: this.#taxConditions,
          lineItems: [{ type: 'custom', name: 'Leistung', quantity: 1, unitName: 'pauschal', unitPrice: { currency: 'EUR', netAmount: Math.round(invoice.grossCents / (1 + this.#salesTax / 100)) / 100, taxRatePercentage: this.#salesTax } }],
          totalPrice: { currency: 'EUR', totalGrossAmount: invoice.grossCents / 100, totalTaxAmount: (invoice.grossCents - Math.round(invoice.grossCents / (1 + this.#salesTax / 100))) / 100 },
          relatedVouchers: (invoice.letters ?? []).map(({ id }, i) => ({ id, voucherNumber: `${invoice.number}_${i + 1}`, voucherType: 'dun' })),
        };
      }
      default: throw missing();
    }
  }

  get #untaxed(): string | undefined { return this.business.taxFree ?? (this.business.smallBusiness ? 'Ohne Umsatzsteuer, denn der Betrieb ist Kleinunternehmer nach § 19 UStG.' : undefined); }
  get #salesTax(): number { return this.#untaxed ? 0 : this.business.salesTax ?? 19; }
  /** Wie das echte Lexware setzt es den Hinweis auf die fehlende Umsatzsteuer selbst ein. */
  get #taxConditions(): { taxType: SalesTax['type']; taxTypeNote?: string } { return this.#untaxed ? { taxType: 'vatfree', taxTypeNote: this.#untaxed } : { taxType: 'net' }; }
  #quoteCents(): number { return salesTotals(this.business.quote.items, { type: this.#taxConditions.taxType, percent: this.#salesTax as SalesTax['percent'] }).grossCents; }

  #draft(id: string): object {
    const draft = this.#drafts.get(id);
    if (!draft) throw missing();
    return { ...draft.content, voucherStatus: 'draft' };
  }

  #openQuote(): object {
    const { invoice } = this.#quote;
    const { number, customer, items } = this.business.quote;
    return {
      voucherStatus: invoice ? 'accepted' : 'open', voucherNumber: number, language: 'de', address: { contactId: customer, name: customer }, taxConditions: this.#taxConditions,
      lineItems: items.map(({ name, quantity, unit, unitCents }) => ({ type: 'custom', name, quantity, unitName: unit, unitPrice: { currency: 'EUR', netAmount: unitCents / 100, taxRatePercentage: this.#salesTax }, lineItemAmount: itemCents({ name, quantity, unit, unitCents }) / 100 })),
      totalPrice: { currency: 'EUR', totalGrossAmount: this.#quoteCents() / 100 }, relatedVouchers: invoice ? [{ id: invoice, voucherType: 'invoice' }] : [],
    };
  }

  #list(): object[] {
    return [
      { id: this.#quote.id, voucherType: 'quotation', voucherStatus: this.#quote.invoice ? 'accepted' : 'open', voucherNumber: this.business.quote.number, voucherDate: this.#quote.date, createdDate: this.#quote.date, contactName: this.business.quote.customer, totalAmount: this.#quoteCents() / 100, openAmount: null, archived: false },
      ...[...this.#drafts].map(([id, d]) => ({ id, voucherType: d.type, voucherStatus: 'draft', voucherDate: this.#today, createdDate: this.#today, contactName: d.customer, totalAmount: d.grossCents / 100, openAmount: null, archived: false })),
      ...this.#vouchers.map(({ id, created, voucher: v }) => ({
        id, voucherType: v.type, voucherStatus: v.voucherStatus, voucherNumber: v.voucherNumber, voucherDate: v.voucherDate, createdDate: created, contactName: v.contactName, totalAmount: v.totalGrossAmount,
        openAmount: v.voucherStatus === 'open' ? this.#open(v.voucherNumber ?? '', Math.round(v.totalGrossAmount * 100)) / 100 : 0, archived: false,
      })),
      ...this.#invoices.map((i) => ({
        id: i.id, voucherType: 'invoice', voucherStatus: i.paid ? 'paid' : i.due < this.#today ? 'overdue' : 'open', voucherNumber: i.number, voucherDate: i.date, createdDate: i.date, dueDate: i.due, contactName: i.customer,
        totalAmount: i.grossCents / 100, openAmount: i.paid ? 0 : this.#open(i.number, i.grossCents) / 100, archived: false,
      })),
    ];
  }

  async put<T>(path: string, body: unknown): Promise<T> {
    await sleep(this.#pauseMs);
    const stored = this.#voucher(path.split('/')[2] ?? '');
    const next = structuredClone(body) as Voucher;
    if (next.version !== stored.voucher.version) throw new LexwareError('Der Beleg wurde inzwischen geändert.', 409);
    if (next.voucherItems.some((i) => i.taxRatePercent > 0 && isPrivate(i.categoryId))) throw new LexwareError('Lexware nimmt das so nicht an (Fehler 406). Abgelehnt wegen taxRatePercent (invalid_taxrate_19).', 406);
    if (next.voucherItems.some((i) => owesTax(i.categoryId) && (i.taxRatePercent !== 19 || i.taxAmount !== 0))) throw new LexwareError('Lexware nimmt das so nicht an (Fehler 406). Abgelehnt wegen taxRatePercent (invalid_taxrate_0).', 406);
    stored.voucher = { ...next, version: next.version + 1 };
    return { id: stored.id } as T;
  }

  async post<T>(path: string, body?: unknown): Promise<T> {
    await sleep(this.#pauseMs);
    if (path === '/vouchers') {
      const id = randomUUID();
      const values = body as Voucher;
      this.#vouchers.push({ id, created: new Date().toISOString(), voucher: { ...values, voucherDate: values.voucherDate.slice(0, 10), files: [], version: 1 } });
      return { id } as T;
    }
    const fromQuote = path === `/invoices?precedingSalesVoucherId=${this.#quote.id}`;
    if (path === '/invoices' || path === '/quotations' || fromQuote) {
      const { address, lineItems, taxConditions: { taxType }, totalPrice: { totalDiscountPercentage: percent, totalDiscountAbsolute = 0 } } = body as SalesBody;
      const items = lineItems.map(({ name, quantity, unitName, unitPrice: p, discountPercentage = 0 }) => ({ name, quantity, unit: unitName, unitCents: Math.round((p.netAmount ?? p.grossAmount ?? 0) * 100), discountPercent: discountPercentage, taxPercent: p.taxRatePercentage }));
      const id = randomUUID(), tax = { type: taxType, percent: lineItems[0]?.unitPrice.taxRatePercentage ?? 0 }, discount = percent ? { percent } : { cents: Math.round(totalDiscountAbsolute * 100) };
      const { netCents, taxCents, grossCents } = salesTotals(items, tax, discount);
      this.#drafts.set(id, {
        type: path === '/quotations' ? 'quotation' : 'invoice', customer: address.contactId, grossCents,
        content: {
          ...(body as object), ...(taxType === 'vatfree' ? { taxConditions: this.#taxConditions } : {}), address: { contactId: address.contactId, name: address.contactId }, taxAmounts: taxShares(items, tax, discount).map((t) => ({ taxRatePercentage: t.percent, taxAmount: t.cents / 100 })),
          totalPrice: { ...(body as SalesBody).totalPrice, currency: 'EUR', totalNetAmount: netCents / 100, totalTaxAmount: taxCents / 100, totalGrossAmount: grossCents / 100 },
        },
      });
      if (fromQuote) this.#quote.invoice = id;
      return { id } as T;
    }
    const invoice = this.#invoices.find((i) => path === `/dunnings?precedingSalesVoucherId=${i.id}`);
    if (!invoice) throw missing();
    const { title, voucherDate } = body as { title: string; voucherDate: string }, letter = { id: randomUUID(), title, voucherDate };
    invoice.letters = [...(invoice.letters ?? []), letter];
    return { id: letter.id } as T;
  }

  async download(fileId: string, resource?: string): Promise<Uint8Array> {
    await sleep(this.#pauseMs);
    const invoice = resource === 'invoices' ? this.#invoices.find((i) => i.id === fileId) : undefined;
    if (invoice) return textPdf([this.business.company, `Rechnung ${invoice.number} vom ${german(invoice.date)}`, `An ${invoice.customer}`, `Gesamtbetrag ${euro(invoice.grossCents)}`]);
    if (resource === 'quotations' && fileId === this.#quote.id) return textPdf([this.business.company, `Angebot ${this.business.quote.number} vom ${german(this.#quote.date)}`, `An ${this.business.quote.customer}`, ...this.business.quote.items.map((i) => `${i.quantity} ${i.unit} ${i.name}: ${euro(itemCents(i))}`), `Gesamtbetrag ${euro(this.#quoteCents())}`]);
    const file = this.#files.get(fileId);
    if (!file) throw missing();
    // pdf.js nimmt sich den Speicher, den man ihm gibt.
    return file.slice();
  }

  async attach(voucherId: string, file: Uint8Array<ArrayBuffer>): Promise<{ id: string }> {
    await sleep(this.#pauseMs);
    const id = randomUUID();
    this.#files.set(id, file);
    this.#voucher(voucherId).voucher.files.push(id);
    return { id };
  }

  /** Was die nachgebaute Seite eines Belegs zeigt. */
  receipt(id: string): { number: string; cents: number; open: boolean; paidOn?: string; /** Eine Rechnung an einen Kunden. */ sold?: true } {
    const invoice = this.#invoices.find((i) => i.id === id);
    if (invoice) return { number: invoice.number, cents: this.#open(invoice.number, invoice.grossCents), open: !invoice.paid, sold: true };
    const { voucher } = this.#voucher(id);
    return { number: voucher.voucherNumber ?? '', cents: this.#open(voucher.voucherNumber ?? '', Math.round(voucher.totalGrossAmount * 100)), open: voucher.voucherStatus === 'open', ...(this.#privately.has(id) ? { paidOn: this.#privately.get(id)! } : {}) };
  }
  /** Was der Knopf „Zahlung erfassen“ dort tut. */
  payPrivately(id: string, day: string): void { this.#voucher(id).voucher.voucherStatus = 'paid'; this.#privately.set(id, day); }
  /** Was „ausbuchen“ im Fenster „Forderung ausbuchen“ tut. */
  writeOff(id: string): void { const invoice = this.#invoices.find((i) => i.id === id); if (invoice) invoice.paid = true; }
  /** Was der Papierkorb neben der Zahlung dort tut. */
  undoPrivate(id: string): void { this.#voucher(id).voucher.voucherStatus = 'open'; this.#privately.delete(id); }

  async upload(file: Uint8Array<ArrayBuffer>): Promise<{ id: string; voucherId: string }> {
    // Was sich nicht lesen lässt, liegt danach ohne Angaben da, wie in Lexware auch.
    const read = readText(await this.#read(file.slice()).catch(() => ''), this.business.company);
    return this.#store({
      type: read.kind === 'creditNote' ? 'purchasecreditnote' : 'purchaseinvoice', voucherStatus: 'unchecked', ...(read.number ? { voucherNumber: read.number } : {}), voucherDate: read.date ?? this.#today,
      contactName: read.supplier ?? 'Sammellieferant', totalGrossAmount: Math.abs(read.grossCents ?? 0) / 100, voucherItems: [],
    }, file, new Date().toISOString());
  }
}
