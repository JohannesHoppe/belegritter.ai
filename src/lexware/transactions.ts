import { once } from 'node:events';
import { appears, hasRows } from './loading.ts';
import { highestFee, type FeeTax } from '../core/payout.ts';
import { isDeepStrictEqual } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Locator, Page } from 'playwright-core';
import { bankColumns, mailColumn, mailHeading, toBankCsv, type BankLine } from '../core/bankFile.ts';
import { billTypes, creditTypes, maxDiscount } from '../core/assignPayment.ts';
import { german } from '../core/day.ts';
import { brokenOff, NeverPressed, permitting } from '../core/neverPress.ts';
import { shortDay } from '../core/cash.ts';
import { bareAmount, euro } from '../core/decide.ts';
import { privateAccount } from '../core/privatePayments.ts';
import { sameCategory, taxFree } from '../core/withoutReceipt.ts';
import { escaped, isPrivate } from '../core/rules.ts';
import { failedAfterMs, recent, type AnyEntry, type Logbook, type Movements, type Outcome, type Trigger, type VoucherState } from '../storage/logbook.ts';
import { describeState, readLike, readState, stateWord, isPayment, stillUnclear, withCategories } from './bookVoucher.ts';
import { isStop, type PublicApi } from './publicApi.ts';
import { explain, isClosed } from '../core/words.ts';

const app = 'https://app.lexware.de';

/** Ein Bankumsatz aus der Weboberfläche. `suggested`: Lexware schlägt selbst etwas vor, verbucht ist noch nichts. `partial`: Ein Teil ist zugeordnet, offen ist noch `openCents`. */
export interface Transaction extends BankLine { id: string; account: string; state: 'open' | 'suggested' | 'partial' | 'assigned'; openCents?: number }

/** Was an einem Umsatz noch zuzuordnen ist, mit seinem Vorzeichen. */
export const restCents = ({ cents, openCents }: Pick<Transaction, 'cents' | 'openCents'>): number => openCents ?? cents;

/** Lieber anhalten als raten: Sieht die Seite anders aus als erwartet, wird nichts gelesen und nichts geändert. */
export const unknown = (what: string): never => { throw new Error(`Die Lexware-Seite sieht anders aus als erwartet (${what}). Ich habe angehalten. Sieh bitte in Lexware nach, ob dort etwas im Weg ist, und versuch es noch einmal.`); };

const amountPattern = /^(-?)((?:\d{1,3}(?:\.\d{3})+|\d+)),(\d{2}) €$/;
export function parseAmount(text: string): number {
  const m = amountPattern.exec(text.replace(/\s/g, ' ').trim()) ?? unknown('Betrag');
  const cents = Number(m[2]!.replaceAll('.', '')) * 100 + Number(m[3]);
  return m[1] ? -cents : cents;
}

/** So bricht die Seite einen Aufruf ab, wenn sie sich gerade selbst neu lädt oder weiterleitet. */
const interrupted = /net::ERR_ABORTED|interrupted by another navigation/;
/** Verlässt die Seite, damit die nächste wirklich neu lädt. Lädt sie sich nach einem Klick gerade selbst neu, bricht das den Aufruf ab. Er ändert nichts, deshalb folgt ein zweiter. */
export async function leavePage(page: Page): Promise<void> {
  for (let left = 3; ; left--) {
    try { await page.goto('about:blank'); return; } catch (error) { if (left === 0 || !(error instanceof Error && interrupted.test(error.message))) throw error; }
  }
}

/** Der Nutzer muss sich im Lexware-Fenster anmelden. */
export class NotSignedIn extends Error {}

export async function openLexware(page: Page, path: string): Promise<void> {
  // Beim allerersten Start richtet Chrome sein Profil ein und öffnet Seiten so lange nicht. Auf einem langsamen Rechner dauert das.
  const address = `${app}${path}`, go = () => page.goto(address, { timeout: 60_000 });
  const again = (when: (message: string) => boolean, next: () => ReturnType<typeof go>) => (error: unknown) => (error instanceof Error && when(error.message) ? next() : Promise.reject(error));
  // Lädt sich die offene Seite gerade selbst neu oder leitet sie noch weiter, etwa nach einem Klick, bricht das den Aufruf ab. Ein Aufruf ändert nichts, deshalb folgt ein zweiter.
  // Der abgebrochene Aufruf kann dabei noch unterwegs sein und dem nächsten zuvorkommen, und der wieder dem übernächsten. Nach fünf Aufrufen ist Schluss.
  const next = (left: number): ReturnType<typeof go> => go().catch(again((m) => left > 0 && m.includes(`interrupted by another navigation to "${address}"`), () => next(left - 1)));
  const response = await go().catch(again((m) => interrupted.test(m), () => next(3)));
  if (response?.status() === 403) throw new Error('Lexware hat den Zugriff abgelehnt (403), deshalb höre ich hier auf. Öffne Lexware bitte in deinem Browser und sieh nach, ob du dort hineinkommst.');
  const login = page.locator('input[name=password]');
  // Verlangt Lexware einen zweiten Schritt, etwa einen Code, steht dort weder ein Passwortfeld noch eine Überschrift.
  const signingIn = () => new URL(page.url()).pathname.startsWith('/sign-in');
  await login.or(page.locator('h1')).first().waitFor({ timeout: 20_000 }).catch(async () => {
    if (signingIn()) return;
    // Auch gewöhnliche Seiten binden so etwas unsichtbar ein. Deshalb zählt es erst, wenn sonst nichts dasteht.
    if (await page.locator('iframe[src*="captcha" i], iframe[src*="challenges.cloudflare.com"]').filter({ visible: true }).count() > 0) throw new NotSignedIn('Lexware will wissen, ob du ein Mensch bist. Beantworte das bitte dort und starte es dann noch einmal.');
    unknown('keine Überschrift');
  });
  if (signingIn() || await login.count() > 0) throw new NotSignedIn('Du bist bei Lexware nicht angemeldet. Melde dich an und starte es dann noch einmal.');
}

/** Lädt die Seite ganz neu. Zwischen zwei Adressen, die sich nur hinter dem „#“ unterscheiden, lüde der Browser sonst nichts. */
export async function openAnew(page: Page, path: string): Promise<void> {
  await leavePage(page);
  await openLexware(page, path);
}

/** Der Betrieb, der auf der Startseite von Lexware steht. */
async function shownAccount(page: Page): Promise<string> {
  await openLexware(page, '/dashboard/');
  const heading = page.locator('h1').filter({ hasText: /\S/ }).first();
  await heading.waitFor({ timeout: 20_000 });
  // In einem breiten Fenster steht hinter dem Betrieb noch der Name des Nutzers, als eigenes Element.
  return heading.evaluate((h) => { const texts = document.createTreeWalker(h, NodeFilter.SHOW_TEXT); while (texts.nextNode()) if (texts.currentNode.textContent?.trim()) return texts.currentNode.textContent.trim(); return ''; });
}

export interface Account { companyName: string; organizationId: string }

const field = (value: unknown, name: string): unknown => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[name] : undefined);
/** Lexware nennt in vielen eigenen Antworten, zu welchem Konto sie gehören. */
const ownersIn = (body: unknown): string[] => [body, field(body, 'organization'), field(body, 'currentOrganization')].map((part) => field(part, 'organizationId')).filter((id) => typeof id === 'string');

/** Hört mit, während Lexware seine Startseite lädt, und ruft nichts ab. Die Frist beginnt erst mit der Frage nach dem Ergebnis, denn bis die Seite offen ist, dauert es auf einem langsamen Rechner. `other`: Es kamen nur Antworten zu einem anderen Konto. */
function heardAccount(page: Page, organizationId: string): { within: (ms: number) => Promise<'own' | 'other' | 'none'>; stop: () => void } {
  let others = false, over = false;
  const own = page.waitForResponse(async (r) => {
    if (over) return true;
    if (!['xhr', 'fetch'].includes(r.request().resourceType())) return false;
    const owners = ownersIn(await r.json().catch(() => undefined));
    others ||= owners.length > 0;
    return owners.includes(organizationId);
  }, { timeout: 0 }).then(() => 'own' as const);
  own.catch(() => {});
  return {
    within: (ms) => Promise.race([own, once(AbortSignal.timeout(ms), 'abort').then(() => (others ? 'other' as const : 'none' as const))]),
    // Mit der nächsten Antwort ist Schluss.
    stop: () => { over = true; },
  };
}

/** Fenster und API-Schlüssel müssen zum selben Konto gehören, sonst träfe eine Änderung das falsche. Zwei Konten können gleich heißen, deshalb zählt auch die Kennung. */
export async function checkAccount(page: Page, { companyName, organizationId }: Account, waitMs = 20_000): Promise<void> {
  const answers = heardAccount(page, organizationId);
  try {
    // Lädt sich die vorige Seite im selben Augenblick selbst neu, steht dort noch deren Überschrift. Deshalb zählt erst der zweite Blick.
    const first = await shownAccount(page), shown = first === companyName ? first : await shownAccount(page);
    if (shown.startsWith('Ups!')) throw new Error('Lexware zeigt gerade nur eine Fehlerseite. Versuch es bitte in ein paar Minuten noch einmal.');
    if (shown === 'Firmenname bearbeiten') throw new Error('In Lexware fehlt der Name deines Betriebs, deshalb kann ich nicht prüfen, ob es das richtige Konto ist. Trag ihn dort bitte unter Einstellungen, Firmendaten ein.');
    const heard = shown === companyName ? await answers.within(waitMs) : 'other';
    if (heard === 'other') throw new Error('In Lexware ist ein anderes Konto angemeldet als das, zu dem dein API-Schlüssel gehört. Ich habe nichts geändert. Melde dich dort bitte ab und mit dem richtigen Konto wieder an.');
    if (heard === 'none') unknown('Kennung des Kontos');
  } finally { answers.stop(); }
}

/** Alle Umsätze, die Lexware unter „Finanzen → Umsätze“ führt. Liest nur. Mit `until` hört er bei diesem Umsatz auf, der dann auf der Seite zu sehen ist. */
export async function readTransactions(page: Page, until?: string): Promise<Transaction[]> {
  await openLexware(page, '/fis/app/transactions');
  return (await readGrid(page, visibleRows, until)).filter(isShown);
}

/** Hat das Konto ein Lexware Geschäftskonto, steht über den Umsätzen eine zweite Tabelle mit vorgemerkten. Sie zählen noch nicht. */
const mainGrid = (page: Page) => page.locator('[role=grid]').last();
/** So lange muss eine Liste leer bleiben, bis Belegritter es glaubt. */
const emptyMs = 5000;
/** Ob ein Hinweis auf eine leere Liste stehen bleibt. Kurz erscheint er auch, bevor die Zeilen da sind. */
export async function staysEmpty(rows: Locator): Promise<boolean> {
  return !await hasRows(rows, emptyMs);
}
/** Was sich nicht zuordnen lässt: einer, den der Nutzer ausgeblendet hat, oder ein Umsatz über 0,00 €. Bei dem bietet Lexware das Ausblenden erst an (`offered`). */
export interface HiddenTransaction extends BankLine { id: string; account: string; hidden: 'yes' | 'offered' }
const isShown = (r: Transaction | HiddenTransaction): r is Transaction => !('hidden' in r);

export async function readGrid<Row extends { id: string }>(page: Page, visible: (page: Page) => Promise<Row[]>, until?: string): Promise<Row[]> {
  // Zähler und Knopf gibt es je Tabelle einmal. Gemeint ist wie bei `mainGrid` die untere.
  const counter = page.getByText(/^[\d.]+–[\d.]+ von [\d.]+$/).last();
  const found = new Map<string, Row>();
  for (let empty = 0; ;) {
    const { shown, from, to, total } = await readCounter(counter);
    if (total === 0) {
      // Auch bevor die Zeilen geladen sind, steht hier eine Null. Sie zählt erst, wenn sie bleibt: Zu früh geglaubt, läse Belegritter vorhandene Umsätze ein zweites Mal ein.
      if (empty++ < 3 && await hasRows(mainGrid(page).locator('[role=row][data-id]'), emptyMs)) { await sleep(200); continue; }
      return [];
    }
    const wanted = found.size + to - from + 1;
    // Lange Listen zeichnet die Seite nur dort, wo man gerade hinsieht.
    const scroller = page.locator('.MuiDataGrid-virtualScroller').last();
    // Ein langsamer Rechner zeichnet sie erst, wenn er schon weitergerollt ist. Fehlen am Ende Zeilen, beginnt er oben noch einmal und lässt der Seite mehr Zeit.
    for (const pause of [150, 400, 1000]) {
      if (found.size >= wanted) break;
      // Unten bleibt er noch kurz stehen, denn manche Zeilen kommen nach.
      for (let still = 0, toTop = pause > 150; still < 6; toTop = false) {
        for (const row of await visible(page)) found.set(row.id, row);
        if (until && found.has(until)) return [...found.values()];
        if (found.size >= wanted) break;
        const moved = await scroller.count() > 0 && await scroller.evaluate((e, top) => { const from = e.scrollTop; e.scrollTop = top ? 0 : from + e.clientHeight / 2; return e.scrollTop !== from; }, toTop);
        still = moved ? 0 : still + 1;
        await sleep(pause);
      }
    }
    if (found.size !== wanted) unknown(`${found.size} statt ${wanted} Zeilen gelesen`);
    if (to >= total) return [...found.values()];
    await page.getByRole('button', { name: 'Zur nächsten Seite' }).last().click();
    await page.waitForFunction((old) => ![...document.querySelectorAll('p')].filter((p) => /^[\d.]+–[\d.]+ von [\d.]+$/.test(p.textContent ?? '')).at(-1)?.textContent?.includes(old), shown, { timeout: 15_000 });
    // Der Zähler springt sofort um, die Zeilen kommen nach. Bleiben sie aus, fällt das beim Zählen auf.
    await page.waitForFunction((known) => [...document.querySelectorAll<HTMLElement>('[role=row][data-id]')].some((r) => !known.includes(r.dataset['id'] ?? '')), [...found.keys()], { timeout: 20_000 }).catch((error: unknown) => { if (isStop(error) || isClosed(error)) throw error; });
  }
}

/** Lexware zeichnet den Zähler neu, während es Zeilen nachlädt. Dazwischen ist er kurz leer oder weg. */
export async function readCounter(counter: Pick<Locator, 'innerText'>): Promise<{ shown: string; from: number; to: number; total: number }> {
  for (const until = Date.now() + 20_000; Date.now() < until; await sleep(100)) {
    const shown = await counter.innerText({ timeout: 2000 }).catch(() => '');
    const [from, to, total] = shown.replaceAll('.', '').match(/\d+/g)?.map(Number) ?? [];
    if (from !== undefined && to !== undefined && total !== undefined) return { shown, from, to, total };
  }
  return unknown('Zähler der Zeilen');
}

async function visibleRows(page: Page): Promise<(Transaction | HiddenTransaction)[]> {
  const read = () => mainGrid(page).locator('[role=row][data-id]').evaluateAll((rows) => rows.map((row) => {
    const cell = (field: string) => row.querySelector(`[data-field="${field}"]`);
    return {
      id: row.getAttribute('data-id') ?? '', account: cell('account')?.querySelector('[aria-label]')?.getAttribute('aria-label') ?? '',
      texts: [...cell('recipientOrSenderName')?.querySelectorAll('p') ?? []].map((p) => p.textContent.trim()),
      amount: cell('amount')?.textContent ?? '', assignment: cell('assignment')?.textContent.trim() ?? '',
      suggested: cell('assignment')?.querySelector('[aria-label="Vorschlag annehmen"]') != null,
    };
  }));
  let raw = await read();
  // Nach einem Import zeichnet Lexware die Zuordnung später als den Rest der Zeile. Bleibt sie leer, hält `unknown` unten an.
  for (let i = 0; i < 50 && raw.some((r) => r.assignment === ''); i++) {
    await sleep(200);
    raw = await read();
  }
  // „Mehr Details“ steht an einem ganz zugeordneten Umsatz, solange die Maus darüber ist.
  return raw.map(({ id, account, texts, amount, assignment, suggested }) => {
    const at = texts.findIndex((t) => /^\d{2}\.\d{2}\.\d{4}$/.test(t));
    if (!id || at < 0) unknown('Umsatz ohne Kennung oder Datum');
    const line = { id, account, date: texts[at]!.split('.').reverse().join('-'), name: texts.slice(0, at).join(' '), purpose: texts.slice(at + 1).join(' '), cents: parseAmount(amount) };
    if (/^Ausblenden$|^Ausgeblendet$/.test(assignment)) return { ...line, hidden: assignment === 'Ausgeblendet' ? 'yes' : 'offered' };
    const rest = suggested ? undefined : /^(?:\d+ Zuordnung(?:en)?|Mehr Details)\s*noch offen (.+)$/.exec(assignment)?.[1];
    const state = suggested ? 'suggested' : rest ? 'partial' : assignment === 'Manuell zuordnen' ? 'open' : /^(\d+ Zuordnung(en)?|Mehr Details)$/.test(assignment) ? 'assigned' : unknown(`Zuordnung „${assignment.slice(0, 40)}“`);
    return { ...line, state, ...(rest ? { openCents: parseAmount(rest) } : {}) };
  });
}

export interface Assigned { outcome: Outcome; detail: string }

const spaces = (text: string) => text.replace(/\s+/g, ' ').trim();
type Api = Pick<PublicApi, 'get'>;
/** Was der Anbieter einer Sammelauszahlung einbehalten hat. */
export interface PayoutFee { cents: number; tax: FeeTax }
interface Due { id: string; number: string; name: string; /** Mindert die Zahlung: eine Gutschrift oder bei Auszahlungen ein Beleg über Gebühren. */ minus: boolean; openCents: number; before: VoucherState; after: VoucherState }

/** Belege, die eine Zahlung über `cents` zusammen mit dem Skonto oder der Gebühr genau begleicht. Alles andere lehnt er ab. Mit `refunds` darf auch eine Einnahmenminderung für sich ausgezahlt werden. */
export async function due(api: Api, voucherIds: string[], cents: number, discountCents: number, fee: PayoutFee | undefined, refuse: (why: string) => never, partial = false, refunds = false): Promise<Due[]> {
  const vouchers: Due[] = [];
  for (const id of new Set(voucherIds)) {
    const { state, number, name, type } = await readState(api, id);
    const minus = creditTypes(cents).includes(type) || (fee !== undefined && type === 'purchaseinvoice');
    const refund = refunds && cents < 0 && type === 'salescreditnote';
    if (!minus && !refund && !billTypes(cents).includes(type)) refuse('Diese Belegart ordne ich nicht zu. Mach es bitte in Lexware selbst.');
    if (state.status !== 'open') refuse(`Der Beleg ${number ?? 'ohne Nummer'} ist in Lexware ${stateWord(state.status)}.`);
    if (!number) refuse('Der Beleg hat keine Nummer, in der Oberfläche wäre er nicht sicher zu finden.');
    // Ein Teil kann schon bezahlt oder mit einer Gutschrift verrechnet sein.
    const openCents = Math.round((await api.get<{ openAmount: number }>(`/payments/${id}`)).openAmount * 100);
    vouchers.push({ id, number: number!, name: name ?? '', minus, openCents, before: state, after: { ...state, status: type.endsWith('creditnote') ? 'paidoff' : 'paid' } });
  }
  if (!fee) {
    if (vouchers.length > 0 && vouchers.every((v) => v.minus)) refuse('Diese Belegart ordne ich nicht zu. Mach es bitte in Lexware selbst.');
    // Lexware lässt eine Gutschrift erst wählen, wenn eine Rechnung gewählt ist.
    vouchers.sort((a, b) => Number(a.minus) - Number(b.minus));
  }
  const open = vouchers.reduce((s, v) => s + (v.minus ? -v.openCents : v.openCents), 0);
  if (discountCents !== 0 && (vouchers.length !== 1 || discountCents < 0 || discountCents > open * maxDiscount)) refuse('Skonto gibt es nur für einen einzelnen Beleg und in üblicher Höhe.');
  if (fee && (cents <= 0 || discountCents !== 0 || fee.cents < 0 || fee.cents > open * highestFee || vouchers[0]?.minus !== false)) refuse('So lässt sich die Auszahlung nicht aufteilen.');
  if (partial) {
    const [only] = vouchers, leftCents = open - Math.abs(cents);
    if (vouchers.length !== 1 || discountCents !== 0 || fee || cents === 0 || leftCents <= 0) return refuse('Als Teilzahlung passt das nicht, der offene Betrag am Beleg ist ein anderer.');
    return [{ ...only!, before: { ...only!.before, openCents: open }, after: { ...only!.before, openCents: leftCents } }];
  }
  if (vouchers.length === 0 || open !== Math.abs(cents) + discountCents + (fee?.cents ?? 0)) refuse('Die Belege ergeben nicht genau den gezahlten Betrag.');
  return vouchers;
}

/** So lange wartet Belegritter, bis eine Änderung in Lexware zu sehen ist. Meist dauert es Sekunden, manchmal Minuten. */
const patienceMs = 5 * 60_000;
/** Erst dicht nachsehen, dann seltener. Wer nur kurz warten will, sieht auch früher nach. */
const pause = (since: number, waitMs: number) => sleep(Math.min(10_000, Math.max(Math.min(1000, waitMs / 20), (Date.now() - since) / 5)));


/** Erst ins Logbuch, dann klicken. Ob es geklappt hat, sagt die Public API und nicht die Seite. */
export async function pay(api: Api, logbook: Logbook, vouchers: Due[], { trigger, reason, waitMs, paidBy, leftCents }: { trigger: Trigger; reason: string; waitMs: number; leftCents?: number; /** Der Umsatz auf dem Konto. Bei Barem gibt es keinen. */ paidBy?: string }, click: () => Promise<void>): Promise<Assigned> {
  const entries = vouchers.map((v) => logbook.intend({ voucherId: v.id, subject: `${v.name}, Nr. ${v.number}, ${euro(v.openCents)}`, before: v.before, after: v.after, ...(paidBy === undefined ? {} : { paidBy }), ...(leftCents ? { leftCents } : {}), trigger, reason }));
  let problem = '';
  try { await click(); } catch (error) {
    if (error instanceof NeverPressed) {
      for (const entry of entries) logbook.conclude(entry, 'failed', error.message);
      return { outcome: 'failed', detail: error.message };
    }
    problem = 'Der Klick ist nicht bestätigt.';
  }
  const outcomes: Assigned[] = [];
  for (const [i, v] of vouchers.entries()) {
    // Nach einem Stopp klärt das Nachsehen zum ersten Beleg alle offenen auf einmal.
    const known = logbook.entry(entries[i]!);
    if (known?.outcome && known.outcome !== 'unclear') { outcomes.push({ outcome: known.outcome, detail: known.detail ?? '' }); continue; }
    let result: Assigned = { outcome: 'unclear', detail: '' };
    for (const since = Date.now(); ;) {
      try {
        const state = await readLike(api, v.id, v.after);
        if (isDeepStrictEqual(state, v.after)) result = { outcome: 'done', detail: '' };
        else if (isDeepStrictEqual(state, v.before)) result = { outcome: 'unclear', detail: v.before.status === 'paid' ? 'Die Zahlung steht bisher noch am Beleg.' : 'Der Beleg ist bisher nicht bezahlt.' };
        // Bezahlt ist er, nur hat zugleich jemand etwas anderes daran geändert.
        else if (problem === '' && state.status === v.after.status && state.status !== v.before.status) result = { outcome: 'done', detail: `Am Beleg wurde inzwischen noch etwas geändert: ${describeState(state)}.` };
        else {
          // Was daraus wurde, sieht beim nächsten Nachsehen vielleicht anders aus. Ein endgültiges „gescheitert“ gäbe einen zweiten Versuch frei.
          result = { outcome: 'unclear', detail: `In Lexware steht etwas anderes: ${describeState(state)}.` };
          break;
        }
      } catch (error) {
        result = { outcome: 'unclear', detail: `Zurücklesen gescheitert: ${explain(error)}` };
        // Nach einem Stopp wartet er hier nicht weiter. Wie es ausging, klärt er, sobald der Nutzer weitermachen lässt.
        if (isStop(error)) break;
      }
      if (result.outcome !== 'unclear' || Date.now() - since > waitMs) break;
      await pause(since, waitMs);
    }
    const detail = result.outcome === 'done' ? result.detail : [problem, result.detail].filter(Boolean).join(' ');
    outcomes.push(await logbook.finish(entries[i]!, { outcome: result.outcome, detail }));
  }
  return outcomes.find((o) => o.outcome === 'unclear') ?? outcomes.find((o) => o.outcome === 'failed') ?? outcomes[0]!;
}

/** Listen in Lexware zeigen eine Änderung manchmal erst nach vielen Sekunden. Solange sie fehlt, sieht Belegritter noch einmal nach; danach ist das Ergebnis unklar und nicht gescheitert. */
export async function lookAgain(waitMs: number, missing: string, look: () => Promise<Assigned>): Promise<Assigned> {
  for (const since = Date.now(); ;) {
    await pause(since, waitMs);
    const result = await look().catch((error: unknown): Assigned => {
      // Lädt die Liste gerade langsam, sagt das nichts über die Änderung. Ohne Fenster oder Anmeldung hilft Warten nicht.
      if (isStop(error) || error instanceof NotSignedIn || isClosed(error)) throw error;
      return { outcome: 'unclear', detail: explain(error) };
    });
    if (result.outcome === 'done') return result;
    if (Date.now() - since > waitMs) return { outcome: 'unclear', detail: result.outcome === 'failed' ? missing : result.detail };
  }
}

/** Was als Nächstes geändert werden soll: ein Umsatz, Belege, die Kasse oder die Liste der Umsätze. */
interface Touched { line?: BankLine & { id: string }; voucherIds?: string[]; cash?: true; bank?: true }
/**
 * Solange unklar ist, ob eine Änderung ankam, ginge sie womöglich ein zweites Mal hinaus. Deshalb rührt Belegritter nichts an, was dieselbe Zahlung, denselben Beleg, die Kasse oder denselben Import betrifft.
 * Alles andere geht weiter: Eine andere Zahlung an einen anderen Beleg kann sich damit nicht überschneiden.
 */
export function refuseIfUnclear(logbook: Logbook, { line, voucherIds = [], cash, bank }: Touched, refuse: (why: string) => never): void {
  const alike = (other: BankLine & { id: string }) => line !== undefined && (other.id === line.id || same(other, line));
  const inTheWay = logbook.open().find((e) =>
    'place' in e ? (e.place === 'cash' ? cash : bank)
    : 'transaction' in e ? alike(e.transaction)
    : 'released' in e ? alike(e.released)
    : 'hidden' in e ? alike(e.hidden)
    // Ohne Umsatz ist es eine Zahlung aus der Kasse oder aus eigener Tasche.
    : 'voucherId' in e && isPayment(e) && (voucherIds.includes(e.voucherId) || (e.paidBy === undefined ? cash : e.paidBy === line?.id)));
  if (inTheWay) refuse(stillUnclear(inTheWay));
}

/** Füllt einen Dialog aus. Passt etwas nicht, schließt er ihn wieder, ohne zu speichern. */
async function fillDialog(page: Page, fill: (dialog: Locator) => Promise<void>): Promise<Locator> {
  const dialog = page.getByRole('dialog').first();
  try {
    await dialog.waitFor({ timeout: 10_000 });
    await fill(dialog);
    return dialog;
  } catch (error) {
    // Eine aufgeklappte Auswahl hat ebenfalls einen Knopf „Schließen“.
    await dialog.getByRole('button', { name: 'Schließen' }).first().click({ timeout: 5000 }).catch(() => {});
    throw error;
  }
}

/** Einen eben gebuchten Beleg führt Lexware in der Suche erst nach einer Weile. */
class NotListed extends Error {}

/** Die Suche findet auch Ähnliches. Es zählt nur die Zeile, in der genau diese Nummer und dieser Betrag stehen. */
async function findVoucher(dialog: Locator, search: string, v: Due, refuse: (why: string) => never): Promise<Locator> {
  // Bei genau zwei Zeichen fängt Lexware nicht an zu suchen.
  if (v.number.length === 2) refuse(`Nach der kurzen Belegnummer ${v.number} sucht Lexware nicht. Ordne diese Zahlung bitte dort von Hand zu.`);
  await dialog.getByPlaceholder(search).fill(v.number);
  const amounts = [v.openCents, v.before.grossCents].map((c) => euro(c).replaceAll('.', '\\.').replace(/\s/g, '\\s')).join('|');
  const line = dialog.locator('tbody tr').filter({ has: dialog.page().getByText(v.number, { exact: true }) })
    .filter({ has: dialog.page().getByTestId('vouchers-amount').getByText(new RegExp(`^(${amounts})$`)) });
  await line.first().waitFor({ timeout: 8000 }).catch(() => { throw new NotListed(`Lexware zeigt den Beleg ${v.number} in der Suche noch nicht. Versuch es in ein paar Minuten noch einmal.`); });
  if (await line.count() !== 1) refuse(`Den Beleg ${v.number} gibt es mehrfach.`);
  return line;
}

const paidBy = (t: Transaction, reason: string) => `Zahlung vom ${german(t.date)} über ${euro(t.cents)}. ${reason}`.trim();

/** Das Fenster muss den gemeinten Umsatz zeigen. */
async function checkShown(dialog: Locator, transaction: Transaction, heading = 'Umsatz zuordnen'): Promise<void> {
  await dialog.getByRole('heading', { name: heading, exact: true }).waitFor({ timeout: 10_000 });
  const text = spaces(await dialog.innerText());
  // Lange Namen kürzt das Fenster mit drei Punkten.
  // Ohne Namen zeigt das Fenster Striche und die Liste ersatzweise IBAN, E-Mail oder ebenfalls Striche.
  const nameless = /^(-+|[A-Z]{2}\d{2}[A-Z\d ]{8,}|\S+@\S+)$/.test(spaces(transaction.name));
  const named = (await dialog.getByRole('heading').allInnerTexts()).map(spaces).some((h) => h === spaces(transaction.name) || (/.{10}(\.\.\.|…)$/.test(h) && spaces(transaction.name).startsWith(h.replace(/\s*(\.\.\.|…)$/, ''))) || (nameless && h === '---'));
  if (!named || !text.includes(german(transaction.date)) || parseAmount(await dialog.getByRole('heading').filter({ hasText: /€/ }).first().innerText()) !== transaction.cents) unknown('anderer Umsatz im Fenster');
}

/** Nimmt den Vorschlag von Lexware nur an, wenn er genau den Beleg nennt, zu dem Belegritter selbst gekommen ist. Abgelehnt wird nichts, denn Lexware schlägt es danach nie wieder vor. */
async function acceptSuggestion(page: Page, transaction: Transaction, vouchers: Due[], discountCents: number, refuse: (why: string) => never): Promise<() => Promise<void>> {
  await page.locator(`[role=row][data-id="${transaction.id}"] [data-field=assignment]`).getByRole('heading').first().click({ timeout: 10_000 });
  const dialog = await fillDialog(page, async (d) => {
    await checkShown(d, transaction);
    // Der Vorschlag kommt erst kurz nach dem Umsatz.
    await d.getByRole('button', { name: /^annehmen$/i }).waitFor({ timeout: 10_000 });
    const lines = (await d.innerText()).split('\n').map(spaces).filter(Boolean);
    const numbers = lines.flatMap((l, i) => /^belegnummer$/i.test(l) ? [lines[i + 1]] : []);
    const [only] = vouchers;
    if (vouchers.length !== 1 || numbers.length !== 1 || numbers[0] !== only!.number || !lines.slice(lines.findIndex((l) => /^vorschlag$/i.test(l))).includes(spaces(euro(only!.openCents)))) refuse('Lexware schlägt hier etwas anderes vor als ich. Sieh es dir dort bitte selbst an.');
    if (lines.some((l) => /skonto von/i.test(l)) !== discountCents > 0) refuse('Lexware rechnet hier anders mit Skonto als ich. Sieh es dir dort bitte selbst an.');
  });
  return () => dialog.getByRole('button', { name: /^annehmen$/i }).click({ timeout: 10_000 });
}

/**
 * Verknüpft einen Umsatz mit den Belegen, die er bezahlt, so wie der Nutzer es von Hand täte.
 * Geklickt wird erst, wenn Lexware selbst vorrechnet, dass nichts offen bleibt.
 */
export async function assignTransaction(page: Page, lexware: Api, logbook: Logbook, { transaction, voucherIds, discountCents = 0, overCents = 0, dunningCents = 0, partial = false, fee, trigger, reason, waitMs = patienceMs, mayContinue = () => {} }: { transaction: Transaction; voucherIds: string[]; /** Der Beleg bleibt mit dem Rest offen. */ partial?: boolean; /** Was über die Belege hinaus gezahlt wurde. Sie gelten als bezahlt, dieser Rest bleibt am Umsatz offen. */ overCents?: number; /** So viel zahlte der Kunde als Mahngebühr mit. */ dunningCents?: number; /** Der Umsatz ist eine Sammelauszahlung. Dann dürfen auch Gutschriften und ein Beleg über Gebühren dabei sein, und was ohne Beleg fehlt, ist die Gebühr. */ fee?: PayoutFee; mayContinue?: () => void; /** Was der Nutzer als Skonto bestätigt hat. */ discountCents?: number; trigger: Trigger; reason: string; waitMs?: number }): Promise<Assigned> {
  const api = withCategories(lexware), refuse = (why: string): never => { throw new Error(`Nicht verknüpft: ${why}`); };
  refuseIfUnclear(logbook, { line: transaction, voucherIds }, refuse);
  if (transaction.state === 'assigned') refuse('Der Umsatz ist schon zugeordnet.');
  if (transaction.state === 'partial' && discountCents !== 0) refuse('Skonto gibt es nur, wenn von der Zahlung noch nichts zugeordnet ist.');
  if (overCents !== 0 && (transaction.state === 'partial' || discountCents !== 0 || voucherIds.length === 0 || overCents < 0 || overCents >= Math.abs(transaction.cents))) refuse('So lässt sich der Umsatz nicht aufteilen.');
  if (dunningCents !== 0 && (transaction.state === 'partial' || transaction.cents <= 0 || discountCents !== 0 || overCents !== 0 || fee || voucherIds.length !== 1 || dunningCents < 0 || dunningCents >= transaction.cents)) refuse('So lässt sich die Mahngebühr nicht buchen.');
  if (partial && (transaction.state === 'partial' || discountCents !== 0 || overCents !== 0 || dunningCents !== 0 || fee)) refuse('So lässt sich die Teilzahlung nicht zuordnen.');
  if (fee && (transaction.state === 'partial' || overCents !== 0)) refuse('So lässt sich die Auszahlung nicht aufteilen.');
  const leftCents = Math.sign(transaction.cents) * overCents;
  const vouchers = await due(api, voucherIds, restCents(transaction) - leftCents - dunningCents, discountCents, fee, refuse, partial), lackCents = partial ? vouchers[0]!.after.openCents! : 0;
  refuseIfJustChanged(logbook, transaction, refuse);

  const how = { trigger, waitMs, reason: paidBy(transaction, reason), paidBy: transaction.id, leftCents };
  // Bis zum Klick ist nichts geändert. Deshalb darf dieser Teil von vorn beginnen, mit neu geladener Seite.
  for (const deadline = Date.now() + waitMs; ;) {
    try {
      const click = await prepare(page, transaction, vouchers, { discountCents, overCents, dunningCents, lackCents, ...(fee ? { fee } : {}) }, refuse);
      const result = await pay(api, logbook, vouchers, how, click);
      // Wer gleich den Rest zuordnet, braucht ihn erst in der Liste.
      return overCents && result.outcome === 'done' ? await lookAgain(waitMs, 'Der Beleg ist bezahlt, aber der offene Rest ist am Umsatz bisher nicht zu sehen.', async () => categorized(await readTransactions(page, transaction.id), transaction.id, leftCents)) : result;
    } catch (error) {
      if (!(error instanceof NotListed) || Date.now() > deadline) throw error;
      mayContinue();
      await sleep(3000);
    }
  }
}

/** Die Liste springt nach einer Änderung manchmal für Minuten auf den alten Stand zurück. Dann ginge dieselbe Zahlung zweimal hinaus. */
function refuseIfJustChanged(logbook: Logbook, transaction: Transaction, refuse: (why: string) => never): void {
  const { id } = transaction;
  const about = (e: AnyEntry) => ('transaction' in e ? e.transaction.id === id : 'released' in e ? e.released.id === id : 'paidBy' in e && e.paidBy === id);
  const last = logbook.list().filter((e) => e.outcome === 'done' && recent(e, Date.now()) && about(e)).at(-1);
  if (last && !('released' in last) && restCents(transaction) !== ('leftCents' in last ? last.leftCents ?? 0 : 0)) refuse('Das habe ich eben erst gebucht, Lexware zeigt es nur noch nicht. Sieh in ein paar Minuten noch einmal nach.');
}

/** Öffnet das Fenster zu einem Umsatz, den Lexware noch nicht oder erst zum Teil zugeordnet hat. */
async function openAssignment(page: Page, { id, state }: Transaction): Promise<void> {
  const cell = page.locator(`[role=row][data-id="${id}"] [data-field=assignment]`);
  const opener = state === 'partial' ? cell.locator('p').first() : cell.getByText('Manuell zuordnen', { exact: true }), dialog = page.getByRole('dialog').first();
  // Zeichnet die Liste die Zeile gerade neu, geht der Klick ins Leere. Er öffnet nur das Fenster, deshalb darf er sich wiederholen, solange keines da ist.
  for (let tries = 0; tries < 3 && !(await dialog.isVisible()); tries++) {
    try { await opener.click({ timeout: 10_000 }); } catch (error) {
      // Das Fenster kam verspätet und liegt jetzt über der Zeile.
      if (!(await dialog.isVisible())) throw error;
    }
    await dialog.waitFor({ timeout: 5000 }).catch((error: unknown) => { if (isStop(error)) throw error; });
  }
}
/** Zu einem Teil gehört erst noch der Klick, der den Rest zuordnen lässt. */
async function another(dialog: Locator, { state }: Transaction): Promise<void> {
  if (state === 'partial') await dialog.getByRole('button', { name: /^weitere zuordnung$/i }).click({ timeout: 10_000 });
}

/** Füllt das Fenster zu einem Umsatz aus. Zurück kommt der Klick, der ihn zuordnet. */
async function prepare(page: Page, transaction: Transaction, vouchers: Due[], { discountCents, overCents, dunningCents, lackCents, fee }: { discountCents: number; overCents: number; dunningCents: number; /** Was am Beleg offen bleibt. */ lackCents: number; fee?: PayoutFee }, refuse: (why: string) => never): Promise<() => Promise<void>> {
  // Frisch nachsehen: Seit dem Lesen kann der Nutzer den Umsatz selbst zugeordnet haben.
  const current = (await readTransactions(page, transaction.id)).find((t) => t.id === transaction.id);
  // Einen eigenen Vorschlag ergänzt Lexware auch noch, während Belegritter schon arbeitet.
  if (!current || current.state === 'assigned' || !isDeepStrictEqual({ ...current, state: transaction.state }, transaction)) return refuse('Der Umsatz steht in Lexware nicht mehr so da wie eben.');
  if (current.state === 'suggested' && (overCents || dunningCents || lackCents || fee)) refuse('Lexware schlägt für diesen Umsatz selbst etwas vor. Lehne es dort erst ab, dann buche ich ihn.');
  if (current.state === 'suggested') return acceptSuggestion(page, transaction, vouchers, discountCents, refuse);
  const gap = discountCents || overCents || dunningCents || lackCents || (fee?.cents ?? 0);
  await openAssignment(page, transaction);
  const dialog = await fillDialog(page, async (d) => {
    await another(d, transaction);
    await checkShown(d, transaction);
    for (const v of vouchers) await (await findVoucher(d, 'Erfasste Belege', v, refuse)).locator('input[type=checkbox]').check({ timeout: 5000 });
    // Lexware rechnet mit Kommazahlen. Geht alles auf, steht dort manchmal trotzdem „Zu viel erhalten: 0,00 €“.
    const rest = gap ? `Zu ${overCents || dunningCents ? 'viel' : 'wenig'} ${transaction.cents < 0 ? 'gezahlt' : 'erhalten'}: ${euro(gap).replace(/\s/g, ' ')}` : '(?:Noch offen|Zu (?:viel|wenig) (?:gezahlt|erhalten)): 0,00 €';
    const summary = new RegExp(`${vouchers.length} gewählte[r]? Belege? .*${rest}`);
    for (let i = 0; !summary.test(spaces(await d.innerText())); i++) {
      if (i === 20) unknown('Lexware rechnet einen offenen Rest vor');
      await sleep(100);
    }
  });
  const assign = () => dialog.getByRole('button', { name: 'Zuordnen', exact: true }).click({ timeout: 10_000 });
  if (!gap) return assign;
  const why = fee ? (fee.tax === 'with' ? 'PAYMENT_FEE_VST' : 'PAYMENT_FEE') : discountCents ? 'CASH_DISCOUNT' : dunningCents ? 'DUNNING_COST' : 'NONE';
  // Bei einer Differenz fragt Lexware nach dem Grund. Kennt es nur eine Möglichkeit, bucht es schon beim ersten Klick, deshalb gehört auch der hinter den Eintrag im Logbuch.
  return async () => {
    await assign();
    const reason = dialog.getByText('Differenz festgestellt');
    await reason.or(page.locator('body:not(:has([role=dialog]))')).first().waitFor({ timeout: 10_000 });
    if (!await reason.isVisible()) return;
    await dialog.locator(`input[type=radio][value=${why}]`).check({ timeout: 5000 });
    await assign();
  };
}

/**
 * Ordnet einem Umsatz ohne Beleg eine Kategorie zu, etwa „Privatentnahmen“, und nur ohne Umsatzsteuer. Mit `cents` gilt das nur für diesen Teil, der Rest bleibt offen.
 * Bei Kontogebühren und Zinsen stellt er die Steuer, die Lexware vorgibt, auf „Keine“.
 * Hat Lexware selbst einen Vorschlag, nimmt er ihn nur an, wenn er dasselbe sagt.
 */
export async function assignCategory(page: Page, logbook: Logbook, { transaction, category, cents = restCents(transaction), trigger, reason, waitMs = patienceMs }: { transaction: Transaction; category: string; /** Mit dem Vorzeichen des Umsatzes. */ cents?: number; trigger: Trigger; reason: string; waitMs?: number }): Promise<Assigned> {
  const refuse = (why: string): never => { throw new Error(`Nicht gebucht: ${why}`); };
  refuseIfUnclear(logbook, { line: transaction }, refuse);
  const { id } = transaction;
  const leftCents = restCents(transaction) - cents;
  if (cents === 0 || Math.sign(cents) !== Math.sign(transaction.cents) || Math.abs(cents) > Math.abs(restCents(transaction))) refuse('Der Teil ist größer als der offene Betrag.');
  const current = (await readTransactions(page, id)).find((t) => t.id === id);
  if (!current || current.state === 'assigned' || !isDeepStrictEqual({ ...current, state: transaction.state }, transaction)) return refuse('Der Umsatz steht in Lexware nicht mehr so da wie eben.');
  refuseIfJustChanged(logbook, current, refuse);
  const suggested = current.state === 'suggested';
  if (suggested && leftCents !== 0) refuse('Lexware schlägt für diesen Umsatz selbst etwas vor. Lehne es dort erst ab, dann teile ich ihn auf.');
  if (suggested) await page.locator(`[role=row][data-id="${id}"] [data-field=assignment]`).getByRole('heading').first().click({ timeout: 10_000 });
  else await openAssignment(page, current);
  let chosen = category;
  const dialog = await fillDialog(page, async (d) => {
    await another(d, current);
    await checkShown(d, transaction);
    if (suggested) {
      await d.getByRole('button', { name: /^annehmen$/i }).waitFor({ timeout: 10_000 });
      const lines = (await d.innerText()).split('\n').map(spaces).filter(Boolean);
      const after = (label: RegExp) => lines.flatMap((l, i) => (label.test(l) ? [lines[i + 1] ?? ''] : []));
      const [shown = '', ...more] = after(/^kategorie$/i);
      if (more.length > 0 || after(/^belegnummer$/i).length > 0 || !(sameCategory(shown, category) || (category === privateAccount && isPrivate(shown))) || after(/^steuer$/i).join() !== 'Keine') refuse('Lexware schlägt hier etwas anderes vor als ich. Sieh es dir dort bitte selbst an.');
      chosen = shown;
      return;
    }
    await d.getByRole('tab', { name: 'Kategorie wählen' }).click({ timeout: 10_000 });
    chosen = await chooseCategory(d, category, refuse);
    const tax = d.getByTestId('taxRate-select');
    if (taxFree.includes(category) && await tax.inputValue() !== '0') {
      await tax.locator('xpath=..').getByRole('combobox').click({ timeout: 5000 });
      await page.getByRole('option', { name: 'Keine', exact: true }).click({ timeout: 5000 });
    }
    if (await tax.inputValue() !== '0') refuse(`„${category}“ rechnet mit Umsatzsteuer. Dafür braucht es einen Beleg.`);
    const amount = d.locator('input[name=voucherAmount]');
    const plain = (value: number) => bareAmount(Math.abs(value));
    if (await amount.inputValue() !== plain(restCents(transaction))) unknown('Betrag');
    if (leftCents === 0) return;
    await amount.fill(plain(cents).replaceAll('.', ''));
    await page.keyboard.press('Tab');
    if ((await amount.inputValue()).replaceAll('.', '') !== plain(cents).replaceAll('.', '')) unknown('Betrag');
  });
  const entry = logbook.intend({ transaction: lineOf(transaction), category: chosen, ...(cents === transaction.cents ? {} : { partCents: cents, leftCents }), subject: `${transaction.name}, ${euro(cents)}${cents === transaction.cents ? '' : ` von ${euro(transaction.cents)}`}`, trigger, reason: paidBy(transaction, reason) });
  let result: Assigned = { outcome: 'unclear', detail: '' };
  try {
    await dialog.getByRole('button', { name: suggested ? /^annehmen$/i : /^zuordnen$/i }).click({ timeout: 10_000 });
    if (suggested) await withoutAutomation(page, dialog);
    await dialog.waitFor({ state: 'hidden', timeout: 30_000 });
    result = await lookAgain(waitMs, 'Die Zuordnung ist bisher nicht zu sehen.', async () => categorized(await readTransactions(page, id), id, leftCents));
  } catch (error) { result = brokenOff(error); }
  return logbook.finish(entry, result);
}

/** Nach dem Annehmen bietet Lexware manchmal an, solche Umsätze oder Umbuchungen künftig von selbst zu verbuchen. Schließen nimmt nur diesen einen Vorschlag an. */
async function withoutAutomation(page: Page, dialog: Locator): Promise<void> {
  const offer = page.getByRole('dialog').filter({ hasText: /Wiederkehrende Vorschläge automatisiert verbuchen\?|Automatisierte Verbuchung (?:aktivieren|erweitert|aus Partner-Schnittstellen)/ }).last();
  await Promise.race([offer.waitFor({ timeout: 30_000 }), dialog.waitFor({ state: 'hidden', timeout: 30_000 })]);
  if (await offer.isVisible()) await page.keyboard.press('Escape');
}

function categorized(rows: Transaction[], id: string, leftCents = 0): Assigned {
  const row = rows.find((r) => r.id === id);
  if (!row) return { outcome: 'unclear', detail: 'Der Umsatz ist in Lexware nicht mehr zu sehen.' };
  const left = row.state === 'assigned' ? 0 : restCents(row);
  return left === leftCents ? { outcome: 'done', detail: '' } : { outcome: 'failed', detail: 'Der Umsatz ist in Lexware nicht so zugeordnet.' };
}

const lineOf = ({ state: _, account: __, openCents: ___, ...line }: Transaction): BankLine & { id: string } => line;

/** Öffnet das Fenster zu einem ganz oder zum Teil zugeordneten Umsatz und liest, was daran hängt, je Zuordnung eine Zeile. */
async function openAssigned(page: Page, transaction: Transaction): Promise<{ dialog: Locator; was: string[] }> {
  const current = (await readTransactions(page, transaction.id)).find((t) => t.id === transaction.id);
  if (!isDeepStrictEqual(current, transaction)) throw new Error('Nicht gelöst: Der Umsatz steht in Lexware nicht mehr so da wie eben.');
  if (transaction.state === 'partial') await openAssignment(page, transaction);
  else if (transaction.state === 'assigned') {
    // Erst unter der Maus wird aus „1 Zuordnung“ der Verweis auf die Details. Zeichnet die Seite die Zeile dabei neu, merkt sie die Maus nicht.
    const cell = page.locator(`[role=row][data-id="${transaction.id}"] [data-field=assignment]`), details = cell.getByText('Mehr Details', { exact: true });
    for (let i = 0; i < 5 && await details.count() === 0; i++) {
      await page.mouse.move(0, 0);
      await cell.hover({ timeout: 10_000 });
      await details.waitFor({ timeout: 1000 }).catch(() => {});
    }
    await details.click({ timeout: 10_000 });
  } else throw new Error('Nicht gelöst: Der Umsatz ist nicht zugeordnet.');
  let was: string[] = [];
  const dialog = await fillDialog(page, async (d) => {
    await checkShown(d, transaction, transaction.state === 'partial' ? 'Umsatz zuordnen' : 'Zuordnung');
    // Die Zuordnungen lädt das Fenster nach, und die Nummer einer Kategorie noch etwas später als ihren Namen.
    for (let i = 0; ; i++) {
      const lines = (await d.innerText()).split('\n').map(spaces).filter(Boolean);
      const count = Number(lines.map((l) => /^(\d+) Zuordnung(?:en)?$/.exec(l)?.[1]).find(Boolean));
      // Das Fenster zeigt höchstens fünf auf einmal.
      if (count > 5) throw new Error('Nicht gelöst: An diesem Umsatz hängen mehr als fünf Zuordnungen. Löse sie bitte selbst in Lexware.');
      was = assignments(lines);
      const complete = lines.every((l, at) => !/^steuer:/i.test(l) || / \(\d+\)$/.test(lines[at - 1] ?? ''));
      if (count > 0 && was.length === count && (complete || i === 50)) return;
      if (i === 50) unknown('Zuordnungen im Fenster');
      await sleep(200);
    }
  });
  return { dialog, was };
}

/** Jede Zuordnung endet mit ihrem Betrag, bei einem Teil gefolgt vom Betrag des ganzen Belegs. */
function assignments(lines: string[]): string[] {
  const from = lines.findIndex((l) => /^zuordnungen auflösen$/i.test(l)), to = lines.findIndex((l) => /^bereits zugeordnet:?$/i.test(l));
  const parts: string[][] = [];
  let ended = true;
  for (const text of from < 0 ? [] : lines.slice(from + 1, Math.max(to, 0)).filter((l) => !/^automatisiert verbucht$/i.test(l))) {
    const amount = amountPattern.test(text);
    if (ended && !amount) parts.push([]);
    if (!/^steuer: keine$/i.test(text)) parts.at(-1)?.push(text);
    ended = amount;
  }
  return ended ? parts.map((p) => p.join(', ')) : [];
}

/** Was an einem Umsatz hängt. Liest nur. */
export async function readAssignments(page: Page, transaction: Transaction): Promise<string[]> {
  const { dialog, was } = await openAssigned(page, transaction);
  await dialog.getByRole('button', { name: 'Schließen' }).click({ timeout: 5000 });
  return was;
}

/** Eine Stornobuchung bleibt für immer in den Büchern. Sie braucht eine eigene Begründung, deshalb macht sie der Nutzer selbst. */
const lockedRelease = 'Die Zuordnung ist festgeschrieben. Lexware kann sie nur noch stornieren, und das bleibt in den Büchern sichtbar. Mach das bitte selbst in Lexware, wenn du es möchtest.';

/** Löst alle Zuordnungen eines Umsatzes. Lexware fragt dabei nicht nach, deshalb muss vorher genau das dastehen, was der Nutzer bestätigt hat. */
export async function releaseTransaction(page: Page, logbook: Logbook, { transaction, was, trigger, reason, waitMs = patienceMs }: { transaction: Transaction; was: string[]; trigger: Trigger; reason: string; waitMs?: number }): Promise<Assigned> {
  refuseIfUnclear(logbook, { line: transaction }, (why) => { throw new Error(`Nicht gelöst: ${why}`); });
  const { dialog, was: shown } = await openAssigned(page, transaction);
  const button = dialog.getByRole('button', { name: /^zuordnungen auflösen$/i });
  // In welcher Reihenfolge Lexware mehrere Belege zeigt, steht nicht fest.
  const no = !isDeepStrictEqual([...shown].sort(), [...was].sort()) ? 'An dem Umsatz hängt inzwischen etwas anderes.' : !await button.isEnabled() ? 'Lexware lässt diese Zuordnung nicht lösen.' : '';
  if (no) {
    await dialog.getByRole('button', { name: 'Schließen' }).click({ timeout: 5000 });
    throw new Error(`Nicht gelöst: ${no}`);
  }
  const entry = logbook.intend({ released: lineOf(transaction), was, subject: `${transaction.name}, ${euro(transaction.cents)}`, trigger, reason: paidBy(transaction, reason) });
  let result: Assigned = { outcome: 'unclear', detail: '' };
  try {
    await button.click({ timeout: 10_000 });
    const cancel = page.getByRole('dialog').filter({ hasText: 'Festgeschriebene Zuordnung stornieren?' }).last();
    const asks = await Promise.race([dialog.waitFor({ state: 'hidden', timeout: 30_000 }).then(() => false), cancel.waitFor({ timeout: 30_000 }).then(() => true, () => new Promise<never>(() => {}))]);
    if (asks) {
      await cancel.getByRole('button', { name: /^abbrechen$/i }).click({ timeout: 10_000 });
      result = { outcome: 'failed', detail: lockedRelease };
    } else result = await lookAgain(waitMs, 'Die Zuordnung ist bisher noch zu sehen.', async () => released(await readTransactions(page, transaction.id), transaction));
  } catch (error) { result = brokenOff(error); }
  return logbook.finish(entry, result);
}

function released(rows: Transaction[], { id, cents }: Pick<Transaction, 'id' | 'cents'>): Assigned {
  const row = rows.find((r) => r.id === id);
  if (!row) return { outcome: 'unclear', detail: 'Der Umsatz ist in Lexware nicht mehr zu sehen.' };
  return row.state !== 'assigned' && restCents(row) === cents ? { outcome: 'done', detail: '' } : { outcome: 'failed', detail: 'Der Umsatz ist in Lexware noch zugeordnet.' };
}

/** Die Umsätze, die der Nutzer ausgeblendet hat. Liest nur. In der gewöhnlichen Liste stehen sie nicht. */
export async function readHidden(page: Page, until?: string): Promise<HiddenTransaction[]> {
  await openLexware(page, '/fis/app/transactions');
  await page.locator('[role=combobox][aria-labelledby="transaction-type-label"]').click({ timeout: 30_000 });
  await page.getByRole('option', { name: 'Ausgeblendete Umsätze', exact: true }).click({ timeout: 10_000 });
  const rows = mainGrid(page).locator('[role=row][data-id]'), none = page.getByText('Es wurden keine Umsätze gefunden.', { exact: true });
  // Bis der Filter wirkt, stehen noch die Zeilen von vorher da.
  for (const end = Date.now() + 30_000; ; await sleep(200)) {
    const shown = (await rows.locator('[data-field=assignment]').allInnerTexts()).map(spaces);
    if (shown.length > 0 && shown.every((t) => t === 'Ausgeblendet')) break;
    if (shown.length === 0 && await none.isVisible() && await staysEmpty(rows)) return [];
    if (Date.now() > end) unknown('ausgeblendete Umsätze');
  }
  return (await readGrid(page, visibleRows, until)).filter((r): r is HiddenTransaction => !isShown(r) && r.hidden === 'yes');
}

const isHidden = async (page: Page, id: string): Promise<Assigned> => (await readHidden(page, id)).some((r) => r.id === id) ? { outcome: 'done', detail: '' } : { outcome: 'failed', detail: 'Der Umsatz ist in Lexware nicht ausgeblendet.' };
const isBack = async (page: Page, id: string): Promise<Assigned> => (await readTransactions(page, id)).some((r) => r.id === id) ? { outcome: 'done', detail: '' } : { outcome: 'failed', detail: 'Der Umsatz ist in Lexware noch ausgeblendet.' };

/** Lexware blendet nur aus, wozu es selbst nichts vorschlägt. */
async function rejectSuggestion(page: Page, transaction: Transaction): Promise<void> {
  await page.locator(`[role=row][data-id="${transaction.id}"] [data-field=assignment]`).getByRole('heading').first().click({ timeout: 10_000 });
  const dialog = page.getByRole('dialog').last();
  await checkShown(dialog, transaction);
  await permitting('Ablehnen', () => dialog.getByRole('button', { name: /^ablehnen$/i }).click({ timeout: 10_000 }));
  await dialog.waitFor({ state: 'hidden', timeout: 30_000 });
  const { outcome } = await lookAgain(60_000, '', async () => ({ outcome: (await readTransactions(page, transaction.id)).some((t) => t.id === transaction.id && t.state === 'open') ? 'done' : 'failed', detail: '' }));
  if (outcome !== 'done') throw new Error('Der Vorschlag von Lexware steht noch am Umsatz.');
}

/** Kreuzt den Umsatz an und öffnet das Fenster zum Ausblenden. Kästchen gibt es nur im Reiter „Umsätze zuordnen“. Steht er dort nicht, kommt nichts zurück. */
async function openHiding(page: Page, transaction: Transaction): Promise<Locator | undefined> {
  const { id } = transaction;
  await openLexware(page, '/fis/app/transactions');
  await page.getByRole('button', { name: /^Umsätze zuordnen/ }).click({ timeout: 30_000 });
  await mainGrid(page).locator('[role=row][data-id] input[type=checkbox]').first().waitFor({ timeout: 30_000 });
  // Beim Wechsel des Reiters stehen kurz noch die Zeilen von vorher da. Hier darf keine ganz zugeordnete dabei sein. Über 0,00 € gibt es nichts zuzuordnen, da steht nur „Ausblenden“.
  for (const end = Date.now() + 30_000; ; await sleep(200)) {
    const shown = (await mainGrid(page).locator('[role=row][data-id] [data-field=assignment]').allInnerTexts()).map(spaces);
    if (shown.length > 0 && shown.every((t) => t === 'Manuell zuordnen' || t === 'Ausblenden' || /noch offen/.test(t))) break;
    if (Date.now() > end) unknown('Reiter „Umsätze zuordnen“');
  }
  const row = (await readGrid(page, visibleRows, id)).find((r) => r.id === id);
  if (!row) return undefined;
  if (!same(row, transaction)) return unknown('anderer Umsatz im Reiter „Umsätze zuordnen“');
  await page.locator(`[role=row][data-id="${id}"] input[type=checkbox]`).check({ timeout: 10_000 });
  await page.getByText('Du hast einen Umsatz ausgewählt.').waitFor({ timeout: 10_000 });
  // Der Pfeil trägt keinen Namen. Er steht gleich hinter „Kategorisieren“.
  await page.getByRole('button', { name: /^kategorisieren$/i }).last().locator('xpath=following::button[1]').click({ timeout: 10_000 });
  const hide = page.getByRole('button', { name: /^ausblenden$/i });
  await hide.waitFor({ timeout: 10_000 }).catch(() => { throw new Error('Lexware bietet das Ausblenden hier nicht an. Bei Umsätzen des Lexware Geschäftskontos geht es nicht.'); });
  await hide.click({ timeout: 10_000 });
  const dialog = page.getByRole('dialog').filter({ hasText: 'Umsätze ausblenden?' }).last();
  await dialog.waitFor({ timeout: 10_000 });
  return dialog;
}

/** Blendet einen Umsatz aus. Mit `keep` nur, solange der gleiche zweite noch dasteht, sonst fehlte die Zahlung ganz. */
export async function hideTransaction(page: Page, logbook: Logbook, { transaction, keep, note, trigger, reason, waitMs = patienceMs }: { transaction: Transaction; keep?: Transaction; note: string; trigger: Trigger; reason: string; waitMs?: number }): Promise<Assigned> {
  const refuse = (why: string): never => { throw new Error(`Nicht ausgeblendet: ${why}`); };
  refuseIfUnclear(logbook, { line: transaction }, refuse);
  if (keep) refuseIfUnclear(logbook, { line: keep }, refuse);
  if (keep && !(await readTransactions(page, keep.id)).some((t) => t.id === keep.id && same(t, keep))) refuse('Der zweite gleiche Umsatz steht in Lexware nicht mehr da.');
  const current = (await readTransactions(page, transaction.id)).find((t) => t.id === transaction.id);
  if (!current || !isDeepStrictEqual({ ...current, state: transaction.state }, transaction)) return refuse('Der Umsatz steht in Lexware nicht mehr so da wie eben.');
  if (current.state === 'assigned' || current.state === 'partial') refuse('An dem Umsatz hängt schon eine Zuordnung. Die muss erst gelöst werden.');
  refuseIfJustChanged(logbook, current, refuse);
  const entry = logbook.intend({ hidden: lineOf(transaction), subject: `${transaction.name}, ${euro(transaction.cents)}`, trigger, reason: paidBy(transaction, reason) });
  let result: Assigned = { outcome: 'unclear', detail: '' }, pressed = false, rejected = false;
  try {
    let dialog: Locator | undefined;
    // Nach dem Einlesen kommen die Vorschläge von Lexware nach und nach. Kommt einer dazwischen, wechselt der Umsatz den Reiter.
    for (let tries = 0; !dialog; tries++) {
      if (tries === 4) throw new Error('Lexware zeigt den Umsatz nicht unter „Umsätze zuordnen“. Nur dort lässt er sich ausblenden.');
      if ((await readTransactions(page, transaction.id)).some((t) => t.id === transaction.id && t.state === 'suggested')) { await rejectSuggestion(page, transaction); rejected = true; }
      dialog = await openHiding(page, transaction);
    }
    await dialog.locator('textarea[name=ignoreReason]').fill(note);
    pressed = true;
    await dialog.getByRole('button', { name: /^ausblenden$/i }).click({ timeout: 10_000 });
    await dialog.waitFor({ state: 'hidden', timeout: 30_000 });
    result = await lookAgain(waitMs, 'Der Umsatz steht bisher nicht unter den ausgeblendeten.', () => isHidden(page, transaction.id));
  } catch (error) { result = pressed ? brokenOff(error) : { outcome: 'failed', detail: [explain(error), rejected ? 'Den Vorschlag von Lexware zu diesem Umsatz habe ich davor schon abgelehnt.' : ''].filter(Boolean).join(' ') }; }
  return logbook.finish(entry, result);
}

export async function showAgain(page: Page, logbook: Logbook, { transaction, trigger, reason, waitMs = patienceMs }: { transaction: HiddenTransaction; trigger: Trigger; reason: string; waitMs?: number }): Promise<Assigned> {
  refuseIfUnclear(logbook, { line: transaction }, (why) => { throw new Error(`Nicht eingeblendet: ${why}`); });
  const { id, account: _, hidden: __, ...line } = transaction;
  if (!isDeepStrictEqual((await readHidden(page, id)).find((r) => r.id === id), transaction)) throw new Error('Nicht eingeblendet: Der Umsatz steht in Lexware nicht mehr bei den ausgeblendeten.');
  await page.locator(`[role=row][data-id="${id}"]`).click({ timeout: 10_000 });
  const button = page.getByRole('button', { name: /^einblenden$/i });
  await checkShown(page.getByRole('dialog').filter({ has: button }).last(), { ...line, id, account: '', state: 'open' }, 'Ausgeblendeter Umsatz');
  const entry = logbook.intend({ hidden: { ...line, id }, back: true, subject: `${line.name}, ${euro(line.cents)}`, trigger, reason });
  let result: Assigned = { outcome: 'unclear', detail: '' };
  try {
    await button.click({ timeout: 10_000 });
    await button.waitFor({ state: 'hidden', timeout: 30_000 });
    result = await lookAgain(waitMs, 'Der Umsatz ist bisher noch ausgeblendet.', () => isBack(page, id));
  } catch (error) { result = brokenOff(error); }
  return logbook.finish(entry, result);
}

/** Wählt eine Kategorie im Feld „Konto“ und nennt sie so, wie Lexware sie schreibt, mit ihrer Nummer. */
async function chooseCategory(d: Locator, category: string, refuse: (why: string) => never): Promise<string> {
  const field = d.getByRole('combobox', { name: /^(Konto|Kategorie)$/ });
  await field.fill(category.replace(/ \(\d+\)$/, ''));
  const option = d.page().getByRole('option').filter({ hasText: new RegExp(`^${escaped(category)}( \\(\\d+\\))?`) });
  await option.first().waitFor({ timeout: 10_000 }).catch(async () => refuse(await d.page().getByText('Mehr anzeigen', { exact: true }).isVisible()
    ? `Lexware zeigt nur drei ähnliche Kategorien, und „${category}“ ist nicht dabei. Ordne diesen Umsatz bitte selbst zu.` : `Die Kategorie „${category}“ gibt es hier nicht.`));
  const names = (await option.allInnerTexts()).map((t) => t.split('\n')[0]!.trim());
  const exact = names.filter((n) => n === category || n.replace(/ \(\d+\)$/, '') === category);
  if (exact.length !== 1) refuse(`Die Kategorie „${category}“ ist nicht eindeutig: ${names.join(', ')}.`);
  await option.nth(names.indexOf(exact[0]!)).click({ timeout: 5000 });
  if (await field.inputValue() !== exact[0]) unknown('Kategorie');
  return exact[0]!;
}

export const same = (a: BankLine, b: BankLine) => a.date === b.date && a.cents === b.cents && spaces(a.name) === spaces(b.name) && spaces(a.purpose) === spaces(b.purpose);

/** Stehen die neuen Zeilen jetzt da? Gezählt wird, weil zwei gleiche Umsätze am selben Tag vorkommen. */
function arrived(lines: Movements['lines'], rows: BankLine[]): Assigned {
  const added = lines.map((l) => rows.filter((r) => same(r, l)).length - l.already);
  const wanted = lines.map((l) => lines.filter((o) => same(o, l)).length);
  if (added.every((n, i) => n === wanted[i])) return { outcome: 'done', detail: '' };
  return added.every((n) => n === 0) ? { outcome: 'failed', detail: 'In Lexware steht nichts Neues.' } : { outcome: 'unclear', detail: 'In Lexware steht etwas anderes als erwartet. Bitte dort ansehen.' };
}

const rowsOf = (page: Page, place: Movements['place']): Promise<BankLine[]> => place === 'bank' ? readTransactions(page) : readCash(page);

/** Schreibt neue Zeilen auf Bank oder Kasse und liest sie zurück. Nichts wird wiederholt. */
async function enter(page: Page, logbook: Logbook, movements: Movements, waitMs: number, click: () => Promise<void>): Promise<Assigned> {
  const entry = logbook.intend(movements);
  let result: Assigned = { outcome: 'unclear', detail: '' };
  try {
    await click();
    result = await lookAgain(waitMs, 'Die Einträge sind bisher nicht zu sehen.', async () => arrived(movements.lines, await rowsOf(page, movements.place)));
  } catch (error) { result = brokenOff(error); }
  return logbook.finish(entry, result);
}

/** Beim Start aufrufen, bevor etwas geschrieben wird. Liest nur und wiederholt nichts. */
export async function resolveMovements(page: Page, logbook: Logbook, now = Date.now()): Promise<({ entry: number } & Assigned)[]> {
  const sure = (at: string, result: Assigned): Assigned => (result.outcome === 'failed' && now - Date.parse(at) < failedAfterMs ? { outcome: 'unclear', detail: 'In Lexware ist die Änderung bisher nicht zu sehen.' } : result);
  const results: ({ entry: number } & Assigned)[] = [];
  for (const { id, at, place, lines, outcome: known } of logbook.unresolvedMovements()) {
    const result = sure(at, arrived(lines, await rowsOf(page, place)));
    if (result.outcome !== 'unclear' || known === undefined) logbook.conclude(id, result.outcome, `Nachträglich geprüft. ${result.detail}`.trim());
    results.push({ entry: id, ...result });
  }
  for (const { id, at, transaction, leftCents, outcome: known } of logbook.unresolvedCategories()) {
    const result = sure(at, categorized(await readTransactions(page, transaction.id), transaction.id, leftCents));
    // Die Liste zeigt nur, dass etwas zugeordnet ist, nicht was.
    const detail = result.outcome === 'done' ? 'Der Umsatz ist zugeordnet. Hast du ihn inzwischen selbst zugeordnet, gilt das.' : result.detail;
    if (result.outcome !== 'unclear' || known === undefined) logbook.conclude(id, result.outcome, `Nachträglich geprüft. ${detail}`);
    results.push({ entry: id, ...result });
  }
  for (const { id, at, released: line, outcome: known } of logbook.unresolvedReleases()) {
    const result = sure(at, released(await readTransactions(page, line.id), line));
    if (result.outcome !== 'unclear' || known === undefined) logbook.conclude(id, result.outcome, `Nachträglich geprüft. ${result.detail}`.trim());
    results.push({ entry: id, ...result });
  }
  for (const { id, at, hidden: line, back, outcome: known } of logbook.unresolvedHidings()) {
    const result = sure(at, await (back ? isBack : isHidden)(page, line.id));
    if (result.outcome !== 'unclear' || known === undefined) logbook.conclude(id, result.outcome, `Nachträglich geprüft. ${result.detail}`.trim());
    results.push({ entry: id, ...result });
  }
  return results;
}

const notConnected = 'Nicht verbunden';
/** Die Konten, in die sich eine Datei einlesen lässt. Gleichnamige fehlen, denn sie sind nicht zu unterscheiden. Liest nur. */
export async function readFileAccounts(page: Page): Promise<string[]> {
  await openLexware(page, '/fis/app/accounts');
  const rows = page.locator('tr').filter({ has: page.getByRole('heading') });
  // Ohne ein einziges Konto kommt keine Zeile.
  if (!await hasRows(rows, 8000)) return [];
  const all = await Promise.all((await rows.all()).map(async (row) => ({ name: spaces(await row.getByRole('heading').first().innerText()), free: (await row.innerText()).includes(notConnected) })));
  return all.filter((a) => a.name && a.free && all.filter((b) => b.name === a.name).length === 1).map((a) => a.name);
}

/** Liest von Hand erfasste Umsätze über den CSV-Import ein. Was in Lexware schon genauso steht, hält ihn auf, denn Lexware prüft nicht auf Doppelte. */
export async function importTransactions(page: Page, logbook: Logbook, { account, lines, trigger, reason = 'Von Hand erfasst.', waitMs = patienceMs }: { account: string; lines: BankLine[]; trigger: Trigger; reason?: string; waitMs?: number }): Promise<Assigned> {
  const refuse = (why: string): never => { throw new Error(`Nicht importiert: ${why}`); };
  refuseIfUnclear(logbook, { bank: true }, refuse);
  if (lines.length === 0) refuse('Es gibt keine Umsätze.');
  const known = await readTransactions(page);
  // Die Liste kann kurz den alten Stand zeigen. Was er eben erst eingelesen hat, steht im Logbuch.
  const justNow = logbook.list().flatMap((e) => ('place' in e && e.place === 'bank' && e.outcome === 'done' && recent(e, Date.now()) ? e.lines : []));
  const twice = lines.filter((l) => known.some((k) => k.account === account && same(k, l)) || justNow.some((k) => same(k, l)));
  if (twice.length > 0) refuse(`${twice.length === 1 ? 'Ein Umsatz steht' : `${twice.length} Umsätze stehen`} schon genauso in Lexware, etwa ${twice[0]!.name} vom ${german(twice[0]!.date)} über ${euro(twice[0]!.cents)}.`);

  await openLexware(page, '/fis/app/accounts');
  const row = page.locator('tr').filter({ has: page.getByRole('heading', { name: account, exact: true }) });
  if (!await hasRows(row, 8000)) refuse(`Das Konto „${account}“ gibt es in Lexware nicht.`);
  if (await row.count() !== 1) refuse(`Das Konto „${account}“ gibt es mehrfach.`);
  // Nur Konten ohne Bankanbindung: Bei allen anderen kämen dieselben Umsätze auch von der Bank.
  if (!(await row.innerText()).includes(notConnected)) refuse(`Das Konto „${account}“ holt seine Umsätze selbst bei der Bank.`);
  await row.getByRole('button', { name: 'Mehr' }).click({ timeout: 10_000 });
  await page.getByRole('menuitem', { name: 'Umsätze importieren' }).click({ timeout: 10_000 });
  const dialog = await fillDialog(page, async (d) => {
    await d.getByRole('heading', { name: account, exact: true }).waitFor({ timeout: 10_000 });
    await d.locator('input[type=file]').setInputFiles({ name: 'belegritter.csv', mimeType: 'text/csv', buffer: Buffer.from(toBankCsv(lines, [mailHeading])) });
    await d.getByText('belegritter.csv', { exact: true }).waitFor({ timeout: 10_000 });
    await d.getByRole('button', { name: 'weiter' }).click({ timeout: 10_000 });
    // Die Kopfzeile zählt Lexware mit.
    await d.getByText(`${lines.length + 1} Umsätze in CSV-Datei erkannt.`).waitFor({ timeout: 15_000 }).catch(() => unknown('Anzahl der erkannten Umsätze'));
    if (await d.getByRole('switch').isChecked()) await d.getByRole('switch').uncheck({ timeout: 5000 });
    const columns = d.locator('thead').getByPlaceholder('Nicht importieren');
    // Der Schalter lädt die Vorschau neu, dabei ist die Tabelle kurz weg.
    for (let i = 0; await columns.count() !== bankColumns.length + 1; i++) {
      if (i === 50) unknown('Spalten der Datei');
      await sleep(100);
    }
    const choose = async (i: number, name: string) => {
      if (await columns.nth(i).inputValue() !== name) {
        await columns.nth(i).fill(name);
        await page.getByRole('option', { name, exact: true }).click({ timeout: 5000 });
      }
      if (await columns.nth(i).inputValue() !== name) unknown(`Spalte ${name}`);
    };
    for (const [i, name] of bankColumns.entries()) await choose(i, name);
    // „Die folgenden Spalteninhalte müssen für den Import zugeordnet werden“ steht nur bei einem PayPal-Konto noch da.
    if (await d.getByText(`"${mailColumn}"`).first().isVisible()) await choose(bankColumns.length, mailColumn);
    for (const [i, name] of bankColumns.entries()) if (await columns.nth(i).inputValue() !== name) unknown(`Spalte ${name}`);
  });
  const subject = `${lines.length} ${lines.length === 1 ? 'Umsatz' : 'Umsätze'} auf ${account}`;
  return enter(page, logbook, { place: 'bank', subject, lines: lines.map((l) => ({ ...l, already: known.filter((k) => same(k, l)).length })), trigger, reason }, waitMs,
    async () => {
      await dialog.getByRole('button', { name: 'Umsätze importieren' }).click({ timeout: 10_000 });
      // Erst wenn das Formular weg ist, darf er die Seite wechseln.
      await dialog.locator('thead').waitFor({ state: 'hidden', timeout: 30_000 });
    });
}

/** Alle Einträge im Kassenbuch. Mit `until` hält er auf der Seite an, auf der dieser steht. `name` ist die Kategorie mit ihrer Nummer. */
export async function readCash(page: Page, until?: string): Promise<(BankLine & { id: string })[]> {
  await openLexware(page, '/cashboxes/cashbox');
  // Ohne Einträge gibt es keinen Zähler.
  const none = page.getByText('Es wurden keine Buchungen gefunden.');
  // Das Eröffnen lässt sich nicht zurücknehmen. Den Knopf dafür drückt Belegritter nie.
  const notOpened = page.getByRole('button', { name: /Kassenbuch eröffnen/i });
  await none.or(page.getByText(/^[\d.]+–[\d.]+ von [\d.]+$/)).or(notOpened).first().waitFor({ timeout: 20_000 }).catch(() => unknown('Einträge im Kassenbuch'));
  if (await notOpened.isVisible()) throw new Error('In Lexware hast du noch kein Kassenbuch eröffnet. Hast du aus der eigenen Tasche bezahlt, sag mir stattdessen, dass du den Beleg privat bezahlt hast.');
  if (await none.isVisible() && await staysEmpty(page.locator('[role=row][data-id]'))) return [];
  return readGrid(page, async () => {
    const raw = await page.locator('[role=row][data-id]').evaluateAll((rows) => rows.map((row) => {
      const cell = (field: string) => [...row.querySelectorAll(`[data-field="${field}"] p`)].map((p) => p.textContent.trim());
      return { id: row.getAttribute('data-id') ?? '', date: cell('voucherDate')[0] ?? '', name: cell('postingCategoryId')[0] ?? '', purpose: cell('note').join(' '), amount: cell('totalGrossAmount')[0] ?? '' };
    }));
    return raw.map(({ date, amount, ...row }) => {
      if (!row.id || !/^\d{2}\.\d{2}\.\d{4}$/.test(date)) unknown('Kasseneintrag ohne Kennung oder Datum');
      return { ...row, date: date.split('.').reverse().join('-'), cents: parseAmount(amount) };
    });
  }, until);
}

export interface CashEntry { date: string; cents: number; trigger: Trigger; waitMs?: number; /** Der Nutzer weiß, dass das Gleiche schon dasteht, und meint ein zweites Mal. */ again?: boolean; /** Barzahlung eines Belegs, oder eine Kategorie ohne Beleg wie „Privateinlagen“. */ for: { voucherId: string; reason: string } | { category: string; note: string } }

/** Was laut Lexware in der Kasse ist. Das Kassenbuch muss offen sein. */
export const readCashBalance = async (page: Page): Promise<number> => parseAmount(await page.getByRole('heading', { name: 'Aktueller Bestand' }).locator('xpath=following-sibling::h2').innerText({ timeout: 10_000 }));

/** Trägt eine Einnahme oder Ausgabe ins Kassenbuch ein. */
export async function enterCash(page: Page, lexware: Api, logbook: Logbook, { date, cents, trigger, waitMs = patienceMs, again = false, for: what }: CashEntry): Promise<Assigned> {
  const api = withCategories(lexware), refuse = (why: string): never => { throw new Error(`Nicht in die Kasse eingetragen: ${why}`); };
  refuseIfUnclear(logbook, { cash: true, ...('voucherId' in what ? { voucherIds: [what.voucherId] } : {}) }, refuse);
  const vouchers = 'voucherId' in what ? await due(api, [what.voucherId], cents, 0, undefined, refuse, false, true) : [];
  const rows = await readCash(page);
  const balance = await readCashBalance(page);
  const short = shortDay(rows, balance, { date, cents });
  if (short) refuse(`Am ${german(short.date)} waren nur ${euro(short.cents)} in der Kasse.`);
  const mayEnter = await appears(page.getByRole('button', { name: 'Buchung erfassen' }), 10_000);
  if (await page.getByText('In Verarbeitung', { exact: true }).count() > 0) refuse('Lexware verarbeitet gerade noch eine andere Buchung in der Kasse. Versuch es bitte gleich noch einmal.');
  if (!mayEnter) refuse('In diesem Lexware-Zugang darfst du in der Kasse nichts eintragen.');
  const kind = cents < 0 ? 'Ausgabe' : 'Einnahme';
  let line: BankLine = { date, name: '', purpose: '', cents };
  // Beim allerersten Öffnen liegt Lexwares Einführung über der Seite und fängt jeden Klick ab.
  await page.getByRole('button', { name: 'Buchung erfassen' }).click({ timeout: 10_000 }).catch((error: unknown) => {
    if ((error as Error).name === 'TimeoutError') refuse('Etwas liegt über dem Kassenbuch, vermutlich Lexwares Einführung. Schließ sie bitte einmal in Lexware, dann versuch es noch einmal.');
    throw error;
  });
  const dialog = await fillDialog(page, async (d) => {
    await d.getByRole('tab', { name: 'voucherId' in what ? 'Mit Beleg' : 'Mit Kategorien' }).click({ timeout: 10_000 });
    await d.getByRole('radio', { name: kind }).check({ timeout: 5000 });
    // Jedes Teilfeld einzeln: In einem Zug getippt springt die Eingabe manchmal zu früh weiter.
    // Kurz nach dem Öffnen setzt die Seite noch einmal das heutige Datum ein. Deshalb nachsehen und bis zu dreimal eingeben.
    const shown = () => d.locator('input[aria-hidden=true]').first().inputValue();
    for (let attempt = 0; attempt < 3 && await shown() !== german(date); attempt++) {
      for (const [i, name] of ['Tag', 'Monat', 'Jahr'].entries()) {
        await d.getByRole('spinbutton', { name }).click({ timeout: 5000 });
        await page.keyboard.type(german(date).split('.')[i]!, { delay: 60 });
      }
      await sleep(300);
    }
    if (await shown() !== german(date)) unknown('Datum');
    if ('voucherId' in what) {
      await (await findVoucher(d, 'Nach Beleg suchen...', vouchers[0]!, refuse)).locator('input[type=radio]').check({ timeout: 5000 });
      // Die Suche dauert, und so lange kann die Seite das Datum noch zurücksetzen.
      if (await shown() !== german(date)) unknown('Datum');
      return;
    }
    const chosen = await chooseCategory(d, what.category, refuse);
    // Vorsteuer gibt es nur mit Rechnung, und Einnahmen mit Umsatzsteuer brauchen einen Beleg.
    if (await d.getByTestId('cashBoxVoucherItems.0.taxRate-select').inputValue() !== '0') refuse(`„${what.category}“ rechnet mit Umsatzsteuer. Dafür braucht es einen Beleg.`);
    const amount = bareAmount(Math.abs(cents));
    const input = d.locator('input[name="cashBoxVoucherItems.0.amount"]');
    await input.fill(amount.replaceAll('.', ''));
    await page.keyboard.press('Tab');
    if ((await input.inputValue()).replaceAll('.', '') !== amount.replaceAll('.', '')) unknown('Betrag');
    await d.getByPlaceholder('Notiz eingeben...').fill(what.note);
    line = { date, name: chosen, purpose: what.note, cents };
    if (!again && rows.some((r) => same(r, line))) refuse(`Am ${german(date)} steht genau das schon im Kassenbuch, ${euro(cents)}. War es ein zweites Mal, gib ihm bitte einen anderen Zweck.`);
  });
  const click = async () => {
    await dialog.getByRole('button', { name: `${kind} erfassen` }).click({ timeout: 10_000 });
    await dialog.waitFor({ state: 'hidden', timeout: 30_000 });
  };
  if ('voucherId' in what) return pay(api, logbook, vouchers, { trigger, waitMs, reason: `Bar bezahlt am ${german(date)} über ${euro(cents)}. ${what.reason}`.trim() }, click);
  return enter(page, logbook, { place: 'cash', subject: `${kind} in der Kasse, ${euro(Math.abs(cents))}`, lines: [{ ...line, already: rows.filter((r) => same(r, line)).length }], trigger, reason: 'Von dir bestätigt.' }, waitMs, click);
}
