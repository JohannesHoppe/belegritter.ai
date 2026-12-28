import { setTimeout as sleep } from 'node:timers/promises';
import type { Locator, Page } from 'playwright-core';
import { SourceGone, type BankPayment } from '../core/mailSearch.ts';
import type { Mail, Mailbox } from '../mail/gmail.ts';

const site = 'https://www.amazon.de';
/** Zehn Bestellungen stehen auf einer Seite. Mehr als diese Seiten blättert er je Jahr nicht durch. */
const perPage = 10, maxPages = 40;
/** Abgebucht wird beim Versand. Die Bestellung ist deshalb älter als die Abbuchung, selten einen Tag jünger. */
const daysBefore = 45, daysAfter = 1;
const day = 86_400_000;
/** So viele Bestellungen hintereinander ohne Rechnung sind kein Zufall mehr. */
const suspicious = 5;

const orderNumber = /(?<![\d-])(?:\d{3}|D\d{2})-\d{7}-\d{7}(?!\d)/;
const months = ['januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember'];

export interface Order { number: string; date: string; /** Alles, was auf der Karte steht. */ text: string; page: string }

/** Ob eine Abbuchung von Bestellungen bei Amazon stammt. Der Cloud-Dienst rechnet anderswo ab. */
export const isAmazon = ({ name, purpose }: Pick<BankPayment, 'name' | 'purpose'>): boolean => /amazon|amzn/i.test(`${name} ${purpose}`) && !/\baws\b|web services/i.test(`${name} ${purpose}`);

/** Nummer und Tag einer Bestellung aus dem Text ihrer Karte. */
export function readOrder(text: string): { number: string; date: string } | undefined {
  const number = orderNumber.exec(text)?.[0], found = /(\d{1,2})\. (\p{L}+) (\d{4})/u.exec(text);
  const month = months.indexOf(found?.[2]!.toLowerCase() ?? '') + 1;
  return number && found && month > 0 ? { number, date: `${found[3]}-${String(month).padStart(2, '0')}-${found[1]!.padStart(2, '0')}` } : undefined;
}

/** Womit er sucht: mit der Bestellnummer, wenn die Bank sie nennt, sonst mit Tag und Betrag. */
export const orderQueries = ({ purpose, date, cents }: BankPayment): string[] => [orderNumber.exec(purpose)?.[0] ?? `${date} ${(Math.abs(cents) / 100).toFixed(2).replace('.', ',')}`];

/** Nach der Anmeldung führt Amazon über denselben Namen mit einem eigenen Port zurück. */
const sameSite = (address: string) => { const { protocol, hostname } = new URL(address); return `${protocol}//${hostname}` === site; };

const changed = (what: string) => new SourceGone(`Die Seite von Amazon sieht anders aus als erwartet (${what}). Ich habe angehalten. Lade die Rechnung bitte dort selbst herunter und leg sie in deinen Belegordner.`);

/**
 * Liest in *Meine Bestellungen* im Fenster des Nutzers, in seiner eigenen Anmeldung. Jede Bestellung ist hier, was im Postfach eine Mail ist, ihre Rechnungen sind die Anhänge.
 * Er blättert und öffnet nur, was hinter „Rechnung“ steht. Fragt Amazon nach Passwort, Code oder Captcha, hält er an.
 */
export class Amazon implements Mailbox {
  readonly #page: Page;
  readonly #mayContinue: () => void;
  readonly #pause: () => Promise<unknown>;
  /** Bestellungen ohne den Link zur Rechnung, solange er ihn noch nirgends gesehen hat. */
  #without = 0;
  readonly #years = new Map<number, { orders: Order[]; /** Ältere gibt es in diesem Jahr nicht mehr. */ complete: boolean; pages: number }>();

  constructor(page: Page, { mayContinue = () => {}, pause = () => sleep(1500 + Math.random() * 1500) }: { mayContinue?: () => void; pause?: () => Promise<unknown> } = {}) {
    this.#page = page;
    this.#mayContinue = mayContinue;
    this.#pause = pause;
  }

  /** Öffnet die Bestellungen und wartet, bis der Nutzer sich angemeldet hat, falls Amazon das verlangt. */
  async signIn(): Promise<void> {
    await this.#page.goto(`${site}/your-orders/orders`);
    while (!await this.#filter().isVisible().catch(() => false)) {
      this.#mayContinue();
      await sleep(500);
    }
  }

  async find(query: string, most: number): Promise<string[]> {
    if (orderNumber.test(query)) return (await this.#orders(Number.POSITIVE_INFINITY, query)).filter((o) => o.number === query).map((o) => o.number);
    const [date = '', amount = ''] = query.split(' '), paid = Date.parse(date), from = paid - daysBefore * day;
    const near = (await this.#orders(paid)).filter((o) => Date.parse(o.date) >= from && Date.parse(o.date) <= paid + daysAfter * day);
    // Steht der Betrag schon auf der Karte, ist es fast sicher diese. Bei Teillieferungen steht dort eine andere Summe.
    const rank = (o: Order) => (o.text.includes(amount) ? 0 : 1);
    return near.sort((a, b) => rank(a) - rank(b) || b.date.localeCompare(a.date)).slice(0, most).map((o) => o.number);
  }

  async open(id: string): Promise<Mail> {
    const order = [...this.#years.values()].flatMap((y) => y.orders).find((o) => o.number === id);
    if (!order) throw new Error(`Die Bestellung ${id} habe ich bei Amazon nicht gesehen.`);
    if (this.#page.url() !== order.page) await this.#go(order.page);
    const card = this.#cards().filter({ hasText: id });
    if (await card.count() !== 1) throw changed(`Bestellung ${id}`);
    const links = this.#page.locator('a[href*="invoice.pdf"]:visible');
    const button = card.getByText(/^(Rechnung|Invoice)$/).first();
    // Die Karte steht schon da, bevor Amazon den Link einsetzt.
    if (!await button.waitFor({ timeout: 3000 }).then(() => true, () => false)) {
      // Storniertes und Unverschicktes hat keine Rechnung. Fehlt der Link aber überall, heißt er bei Amazon inzwischen anders.
      if (++this.#without >= suspicious) throw changed('an keiner Bestellung steht „Rechnung“');
      return { id, attachments: [] };
    }
    this.#without = Number.NEGATIVE_INFINITY;
    // Ein noch offenes Fenster von der Bestellung davor zeigte deren Rechnungen.
    await this.#page.keyboard.press('Escape');
    await links.first().waitFor({ state: 'hidden', timeout: 5000 }).catch(() => { throw changed('Fenster mit den Rechnungen'); });
    await button.click({ timeout: 10_000 });
    await links.first().waitFor({ timeout: 8000 }).catch(() => undefined);
    this.#mustBeSignedIn();
    const addresses = [...new Set(await links.evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href)))];
    if (addresses.some((a) => !sameSite(a))) throw changed('Adresse einer Rechnung');
    // Die Händler von Amazon stellen manche Rechnung erst auf Anfrage aus. Dann steht hier keine.
    return { id, attachments: addresses.map((address, i) => ({ mailId: id, name: `Amazon ${id}${i > 0 ? ` (${i + 1})` : ''}.pdf`, bytes: 0, read: () => this.#load(address) })) };
  }

  #filter = (): Locator => this.#page.locator('select[name="timeFilter"], select#time-filter, select#orderFilter').locator('visible=true').or(this.#cards()).first();
  #cards = (): Locator => this.#page.locator('.js-order-card');

  /** Alle Bestellungen aus dem Jahr der Abbuchung und davor, so weit wie nötig zurück. Mit `number` hört er auf, sobald sie auftaucht. */
  async #orders(paid: number, number?: string): Promise<Order[]> {
    const now = new Date().getFullYear();
    const last = Number.isFinite(paid) ? paid : Date.now(), first = last - (number ? 365 : daysBefore) * day;
    const found: Order[] = [];
    for (let year = Math.min(now, new Date(last + daysAfter * day).getFullYear()); year >= new Date(first).getFullYear(); year--) {
      const known = this.#years.get(year) ?? { orders: [], complete: false, pages: 0 };
      this.#years.set(year, known);
      const enough = () => known.complete || (number ? known.orders.some((o) => o.number === number) : known.orders.some((o) => Date.parse(o.date) < first));
      while (!enough() && known.pages < maxPages) await this.#readPage(year, known);
      found.push(...known.orders);
      if (number && found.some((o) => o.number === number)) break;
    }
    return found;
  }

  async #readPage(year: number, known: { orders: Order[]; complete: boolean; pages: number }): Promise<void> {
    this.#mayContinue();
    await this.#go(`${site}/your-orders/orders?timeFilter=year-${year}&startIndex=${known.pages * perPage}`);
    const texts = await this.#cards().evaluateAll((cards) => cards.map((c) => (c as HTMLElement).innerText));
    const orders = texts.map((text) => {
      const order = readOrder(text.replace(/\s+/g, ' '));
      if (!order) throw changed('Nummer und Tag einer Bestellung');
      return { ...order, text, page: this.#page.url() };
    });
    const fresh = orders.filter((o) => !known.orders.some((k) => k.number === o.number));
    known.orders.push(...fresh);
    known.pages++;
    known.complete = fresh.length === 0;
  }

  async #go(address: string): Promise<void> {
    await this.#pause();
    await this.#page.goto(address);
    this.#mustBeSignedIn();
    await this.#filter().waitFor({ timeout: 15_000 }).catch(() => { this.#mustBeSignedIn(); throw changed('Liste der Bestellungen'); });
  }

  #mustBeSignedIn(): void {
    if (/\/(ap|ax|errors)\//.test(new URL(this.#page.url()).pathname)) throw new SourceGone('Amazon möchte, dass du dich noch einmal ausweist. Starte die Suche bitte neu und melde dich im Fenster an.');
  }

  /** Holt die Datei so, wie der Browser es beim Klick auf den Link täte. */
  async #load(address: string): Promise<Uint8Array> {
    this.#mayContinue();
    await this.#pause();
    const content = await this.#page.evaluate(async (url) => {
      const answer = await fetch(url);
      if (!answer.ok) return undefined;
      const bytes = new Uint8Array(await answer.arrayBuffer());
      let text = '';
      for (let i = 0; i < bytes.length; i += 32_768) text += String.fromCharCode(...bytes.subarray(i, i + 32_768));
      return btoa(text);
    }, address);
    if (content === undefined) throw new Error('Amazon hat die Rechnung nicht herausgegeben.');
    return new Uint8Array(Buffer.from(content, 'base64'));
  }
}
