import { isDeepStrictEqual } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Page } from 'playwright-core';
import type { BankLine } from '../core/bankFile.ts';
import { euro } from '../core/decide.ts';
import type { Logbook, Outcome, Trigger, VoucherState } from '../storage/logbook.ts';
import { readState } from './bookVoucher.ts';
import type { PublicApi } from './publicApi.ts';

const app = 'https://app.lexware.de';

/** Ein Bankumsatz aus der Weboberfläche. `suggested`: Lexware schlägt selbst etwas vor, verbucht ist noch nichts. */
export interface Transaction extends BankLine { id: string; account: string; state: 'open' | 'suggested' | 'assigned' }

/** Lieber anhalten als raten: Sieht die Seite anders aus als erwartet, wird nichts gelesen und nichts geändert. */
const unknown = (what: string): never => { throw new Error(`Die Lexware-Seite sieht anders aus als erwartet (${what}). Ich habe angehalten.`); };

const amountPattern = /^(-?)((?:\d{1,3}(?:\.\d{3})+|\d+)),(\d{2}) €$/;
function parseAmount(text: string): number {
  const m = amountPattern.exec(text.replace(/\s/g, ' ').trim()) ?? unknown('Betrag');
  const cents = Number(m[2]!.replaceAll('.', '')) * 100 + Number(m[3]);
  return m[1] ? -cents : cents;
}

async function open(page: Page, path: string): Promise<void> {
  const response = await page.goto(`${app}${path}`);
  if (response?.status() === 403) throw new Error('Lexware hat den Zugriff abgelehnt (403). Ich versuche es nicht weiter.');
  const login = page.locator('input[name=password]');
  await login.or(page.locator('h1')).first().waitFor({ timeout: 20_000 }).catch(() => unknown('keine Überschrift'));
  if (await login.count() > 0) throw new Error('Du bist bei Lexware nicht angemeldet. Mit „npm run login“ öffnet sich das Fenster dafür, fürs Testkonto mit „npm run login:testkonto“.');
}

/** Fenster und API-Schlüssel müssen zum selben Konto gehören, sonst träfe eine Änderung das falsche. */
export async function checkAccount(page: Page, companyName: string): Promise<void> {
  await open(page, '/dashboard/');
  const heading = page.locator('h1').filter({ hasText: /\S/ }).first();
  await heading.waitFor({ timeout: 20_000 });
  const shown = (await heading.innerText()).trim();
  if (shown !== companyName) throw new Error('Im Browser ist ein anderes Lexware-Konto angemeldet als das, zu dem der API-Schlüssel gehört. Ich habe nichts geändert.');
}

/** Alle Umsätze, die Lexware unter „Finanzen → Umsätze“ führt. Liest nur. Mit `until` hört er bei diesem Umsatz auf, der dann auf der Seite zu sehen ist. */
export async function readTransactions(page: Page, until?: string): Promise<Transaction[]> {
  await open(page, '/fis/app/transactions');
  const counter = page.getByText(/^\d+–\d+ von \d+$/);
  await counter.waitFor({ timeout: 20_000 }).catch(() => unknown('Zähler der Umsätze'));
  const found = new Map<string, Transaction>();
  for (;;) {
    const [from, to, total] = (await counter.innerText()).match(/\d+/g)!.map(Number) as [number, number, number];
    if (total === 0) return [];
    const wanted = found.size + to - from + 1;
    // Lange Listen zeichnet die Seite nur dort, wo man gerade hinsieht.
    const scroller = page.locator('.MuiDataGrid-virtualScroller');
    for (let quiet = 0; found.size < wanted && quiet < 20;) {
      const before = found.size;
      for (const row of await visibleRows(page)) found.set(row.id, row);
      if (until && found.has(until)) return [...found.values()];
      if (found.size >= wanted) break;
      quiet = found.size > before ? 0 : quiet + 1;
      if (await scroller.count() > 0) await scroller.evaluate((e) => { e.scrollTop += e.clientHeight / 2; });
      await sleep(150);
    }
    if (found.size !== wanted) unknown(`${found.size} statt ${wanted} Umsätze gelesen`);
    if (to >= total) return [...found.values()];
    const shown = await counter.innerText();
    await page.getByRole('button', { name: 'Zur nächsten Seite' }).click();
    await page.waitForFunction((old) => ![...document.querySelectorAll('p')].some((p) => p.textContent === old), shown, { timeout: 15_000 });
  }
}

async function visibleRows(page: Page): Promise<Transaction[]> {
  const raw = await page.locator('[role=row][data-id]').evaluateAll((rows) => rows.map((row) => {
    const cell = (field: string) => row.querySelector(`[data-field="${field}"]`);
    return {
      id: row.getAttribute('data-id') ?? '', account: cell('account')?.querySelector('[aria-label]')?.getAttribute('aria-label') ?? '',
      texts: [...cell('recipientOrSenderName')?.querySelectorAll('p') ?? []].map((p) => p.textContent.trim()),
      amount: cell('amount')?.textContent ?? '', assignment: cell('assignment')?.textContent.trim() ?? '',
      suggested: cell('assignment')?.querySelector('[aria-label="Vorschlag annehmen"]') != null,
    };
  }));
  return raw.map(({ id, account, texts, amount, assignment, suggested }) => {
    const at = texts.findIndex((t) => /^\d{2}\.\d{2}\.\d{4}$/.test(t));
    if (!id || at < 0) unknown('Umsatz ohne Kennung oder Datum');
    const state = suggested ? 'suggested' : assignment === 'Manuell zuordnen' ? 'open' : /^\d+ Zuordnung(en)?$/.test(assignment) ? 'assigned' : unknown(`Zuordnung „${assignment.slice(0, 40)}“`);
    return { id, account, state, date: texts[at]!.split('.').reverse().join('-'), name: texts.slice(0, at).join(' '), purpose: texts.slice(at + 1).join(' '), cents: parseAmount(amount) };
  });
}

export interface Assigned { outcome: Outcome; detail: string }

/**
 * Verknüpft einen Umsatz mit den Belegen, die er bezahlt, so wie der Nutzer es von Hand täte.
 * Geklickt wird erst, wenn Lexware selbst vorrechnet, dass nichts offen bleibt. Ob es geklappt hat, sagt die Public API und nicht die Seite.
 */
export async function assignTransaction(page: Page, api: Pick<PublicApi, 'get'>, logbook: Logbook, { transaction, voucherIds, trigger, reason, waitMs = 60_000 }: { transaction: Transaction; voucherIds: string[]; trigger: Trigger; reason: string; waitMs?: number }): Promise<Assigned> {
  const refuse = (why: string): never => { throw new Error(`Nicht verknüpft: ${why}`); };
  if (logbook.unresolved().length > 0) refuse('Im Logbuch steht eine Änderung mit unklarem Ergebnis.');
  if (transaction.state !== 'open') refuse('Der Umsatz ist schon zugeordnet oder Lexware schlägt selbst etwas vor.');
  const vouchers: { id: string; number: string; name: string; openCents: number; before: VoucherState; after: VoucherState }[] = [];
  for (const id of new Set(voucherIds)) {
    const { state, number, name, type } = await readState(api, id);
    if (!(transaction.cents < 0 ? ['purchaseinvoice'] : ['salesinvoice', 'invoice']).includes(type)) refuse('Diese Belegart ordne ich noch nicht zu.');
    if (state.status !== 'open') refuse(`Der Beleg ${number ?? id} hat den Status ${state.status}.`);
    if (!number) refuse('Der Beleg hat keine Nummer, in der Oberfläche wäre er nicht sicher zu finden.');
    // Ein Teil kann schon bezahlt oder mit einer Gutschrift verrechnet sein.
    const openCents = Math.round((await api.get<{ openAmount: number }>(`/payments/${id}`)).openAmount * 100);
    vouchers.push({ id, number: number!, name: name ?? '', openCents, before: state, after: { ...state, status: 'paid' } });
  }
  if (vouchers.length === 0 || vouchers.reduce((s, v) => s + v.openCents, 0) !== Math.abs(transaction.cents)) refuse('Die Belege ergeben nicht genau den Betrag des Umsatzes.');

  // Frisch nachsehen: Seit dem Lesen kann der Nutzer den Umsatz selbst zugeordnet haben.
  const current = (await readTransactions(page, transaction.id)).find((t) => t.id === transaction.id);
  if (!isDeepStrictEqual(current, transaction)) refuse('Der Umsatz steht in Lexware nicht mehr so da wie eben.');
  const row = page.locator(`[role=row][data-id="${transaction.id}"]`);
  await row.getByText('Manuell zuordnen', { exact: true }).click({ timeout: 10_000 });
  const dialog = page.getByRole('dialog');
  const close = async () => { await dialog.getByRole('button', { name: 'Schließen' }).click({ timeout: 5000 }).catch(() => {}); };
  try {
    await dialog.getByRole('heading', { name: 'Umsatz zuordnen' }).waitFor({ timeout: 10_000 });
    const head = (await dialog.innerText()).replace(/\s+/g, ' ');
    if (!head.includes(transaction.name) || !head.includes(transaction.date.split('-').reverse().join('.')) || parseAmount(await dialog.getByRole('heading').filter({ hasText: /€/ }).first().innerText()) !== transaction.cents) unknown('anderer Umsatz im Fenster');
    for (const v of vouchers) {
      await dialog.getByPlaceholder('Erfasste Belege').fill(v.number);
      // Die Suche findet auch Ähnliches. Es zählt nur die Zeile mit genau dieser Nummer und diesem Betrag.
      const line = dialog.locator('tbody tr')
        .filter({ has: page.getByTestId('vouchers-number').getByText(v.number, { exact: true }) })
        .filter({ has: page.getByTestId('vouchers-amount').getByText(new RegExp(`^(${[v.openCents, v.before.grossCents].map((c) => euro(c).replaceAll('.', '\\.').replace(/\s/g, '\\s')).join('|')})$`)) });
      await line.first().waitFor({ timeout: 15_000 });
      if (await line.count() !== 1) refuse(`Den Beleg ${v.number} gibt es mehrfach.`);
      await line.locator('input[type=checkbox]').check({ timeout: 5000 });
    }
    const summary = new RegExp(`${vouchers.length} gewählte[r]? Belege? .*Noch offen: 0,00 €`);
    for (let i = 0; !summary.test((await dialog.innerText()).replace(/\s+/g, ' ')); i++) {
      if (i === 20) unknown('Lexware rechnet einen offenen Rest vor');
      await sleep(100);
    }
  } catch (error) {
    await close();
    throw error;
  }

  const what = `Zahlung vom ${transaction.date.split('-').reverse().join('.')} über ${euro(transaction.cents)}`;
  const entries = vouchers.map((v) => logbook.intend({ voucherId: v.id, subject: `${v.name}, Nr. ${v.number}, ${euro(v.openCents)}`, before: v.before, after: v.after, trigger, reason: `${what}. ${reason}`.trim() }));
  let problem = '';
  try { await dialog.getByRole('button', { name: 'Zuordnen', exact: true }).click({ timeout: 10_000 }); } catch { problem = 'Der Klick auf „Zuordnen“ ist nicht bestätigt.'; }

  const outcomes: Assigned[] = [];
  for (const [i, v] of vouchers.entries()) {
    let result: Assigned = { outcome: 'unclear', detail: '' };
    for (const deadline = Date.now() + waitMs; ;) {
      try {
        const { state } = await readState(api, v.id);
        if (isDeepStrictEqual(state, v.after)) result = { outcome: 'done', detail: '' };
        else if (isDeepStrictEqual(state, v.before)) result = { outcome: 'unclear', detail: 'Der Beleg ist bisher nicht bezahlt.' };
        else result = { outcome: 'failed', detail: `In Lexware steht etwas anderes: ${JSON.stringify(state)}` };
      } catch (error) { result = { outcome: 'unclear', detail: `Zurücklesen gescheitert: ${(error as Error).message}` }; }
      if (result.outcome !== 'unclear' || Date.now() > deadline) break;
      await sleep(1000);
    }
    const detail = result.outcome === 'done' ? '' : [problem, result.detail].filter(Boolean).join(' ');
    logbook.conclude(entries[i]!, result.outcome, detail);
    outcomes.push({ outcome: result.outcome, detail });
  }
  return outcomes.find((o) => o.outcome === 'unclear') ?? outcomes.find((o) => o.outcome === 'failed') ?? outcomes[0]!;
}
