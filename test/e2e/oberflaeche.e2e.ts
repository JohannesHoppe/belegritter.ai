/**
 * Hat Lexware an einer Stelle, die Belegritter braucht, seine Oberfläche geändert? Geht jede Aktion im Testkonto mit dem echten Programmcode bis unmittelbar vor den letzten Klick
 * und verlässt sie dann. Verschickt, gebucht oder exportiert wird dabei nichts. Fehlt ein offener Umsatz mit passendem Beleg, legt der Lauf ihn an.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser } from '../../src/browser.ts';
import { exportForAdvisor } from '../../src/lexware/advisorExport.ts';
import { fetchFromBank } from '../../src/lexware/bankSync.ts';
import { bwaPeriod, downloadBwa } from '../../src/lexware/bwa.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { previewMail, sendMail } from '../../src/lexware/sendSales.ts';
import { prepareTransfer } from '../../src/lexware/prepareTransfer.ts';
import { draftStanding, type StandingPlan } from '../../src/lexware/standingDraft.ts';
import { assignCategory, assignTransaction, checkAccount, enterCash, importTransactions, readAssignments, readCash, readTransactions, releaseTransaction, type Transaction } from '../../src/lexware/transactions.ts';
import { readPdfText } from '../../src/documents/pdfText.ts';
import { parseSettings } from '../../src/settings.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { inventedIban } from '../../testdaten/belege.ts';
import { openTestAccount, testAccount } from '../../testdaten/testkonto.ts';

/** Vor jedem ändernden Klick steht ein Eintrag im Logbuch. Dieses hier nimmt keinen an, also kommt es nie zum Klick. Nur fehlende Übungsdaten legt ein eigenes, echtes an. */
class LastClick extends Error {}
class ReadOnlyLogbook extends Logbook {
  override intend(): number { throw new LastClick('Bis hierher und nicht weiter.'); }
}
const logbook = new ReadOnlyLogbook(':memory:'), trigger = { kind: 'user', device: 'desktop' } as const, reason = 'Nur bis vor den letzten Klick.';
const account = 'Übungskonto Burgbank', supplier = 'Zinnhandel Oberfläche GmbH', payer = 'Oberfläche Kartenzahlung';
let api: PublicApi, page: Page, paidVoucher = '', close = async () => {}, transactions: Transaction[] = [];
const scripts: Promise<string>[] = [];

/** Die Aktion kommt bis zum Logbuch, und danach liegt der Knopf bereit, den Belegritter als Nächstes drücken würde. */
async function upTo(button: string | RegExp, action: () => Promise<unknown>): Promise<void> {
  await assert.rejects(action(), LastClick);
  const last = page.getByRole('button', { name: button, ...(typeof button === 'string' ? { exact: true } : {}) }).filter({ visible: true }).last();
  assert.equal(await last.isEnabled({ timeout: 5000 }), true, `Der Knopf ${String(button)} ist gesperrt`);
}

/** Der offene Beleg mit dieser Nummer. Fehlt er, legt der Lauf ihn an. */
async function voucherOver(gross: number, number: string): Promise<string> {
  const { content } = await api.get<{ content: { id: string; voucherStatus: string }[] }>(`/voucherlist?voucherType=purchaseinvoice&voucherStatus=any&voucherNumber=${number}`);
  let id = content[0]?.id;
  if (!id) {
    const categories = await api.get<{ id: string; name: string }[]>('/posting-categories'), tax = Math.round((gross - gross / 1.19) * 100) / 100;
    ({ id } = await api.post<{ id: string }>('/vouchers', {
      type: 'purchaseinvoice', voucherStatus: 'open', voucherNumber: number, voucherDate: '2026-12-01T00:00:00.000+01:00', dueDate: '2027-01-15T00:00:00.000+01:00', totalGrossAmount: gross, totalTaxAmount: tax,
      taxType: 'gross', useCollectiveContact: true, contactName: supplier, voucherItems: [{ amount: gross, taxAmount: tax, taxRatePercent: 19, categoryId: categories.find((c) => c.name === 'Bürobedarf')!.id }],
    }));
  }
  return id;
}

before(async () => {
  api = await openTestAccount();
  const browser = await openBrowser(parseSettings(['--testkonto', '--unsichtbar']));
  close = () => browser.close();
  page = browser.context.pages()[0] ?? await browser.context.newPage();
  page.on('response', (response) => { if (/\.js(\?|$)/.test(response.url())) scripts.push(response.text().catch(() => '')); });
  await checkAccount(page, await testAccount(api));
});
after(async () => {
  await close();
  logbook.close();
});

test('Umsätze: Liste mit Zeilen, Beträgen und Zuordnungen lesen', async () => {
  transactions = await readTransactions(page);
  assert.ok(transactions.length > 0);
  // Dieser Umsatz ist festgeschrieben und ändert sich nie.
  const known = transactions.find((t) => t.name.startsWith('Siegelwachs') && t.date === '2026-01-14') ?? assert.fail('Der festgeschriebene Umsatz „Siegelwachs“ fehlt.');
  assert.ok(known.id && known.account === account && known.purpose && known.cents < 0 && known.state === 'assigned', JSON.stringify(known));
});

test('Umsätze: das Fenster einer Zuordnung lesen und bis vor „Zuordnungen auflösen“ gehen', async () => {
  const assigned = transactions.find((t) => t.state === 'assigned') ?? assert.fail('Kein zugeordneter Umsatz im Testkonto');
  const was = await readAssignments(page, assigned);
  assert.ok(was.length > 0);
  await upTo(/^zuordnungen auflösen$/i, () => releaseTransaction(page, logbook, { transaction: assigned, was, trigger, reason }));
});

test('Umsätze: einem Beleg zuordnen, bis vor „Zuordnen“', async (t) => {
  const find = () => transactions.find((t) => t.name === payer && ['open', 'suggested'].includes(t.state));
  let transaction = find();
  if (!transaction) {
    const own = new Logbook(':memory:'), purpose = `Einkauf ${Date.now()}`, cents = -(1000 + Date.now() % 9000);
    const { outcome, detail } = await importTransactions(page, own, { account, lines: [{ date: '2026-12-10', name: payer, purpose, cents }], trigger });
    assert.equal(outcome, 'done', detail);
    own.close();
    transactions = await readTransactions(page);
    transaction = find();
  }
  assert.ok(transaction);
  paidVoucher = await voucherOver(-transaction.cents / 100, `OF-${-transaction.cents}`);
  t.diagnostic(`Geprüfter Weg: ${transaction.state === 'suggested' ? 'Vorschlag annehmen' : 'Beleg suchen und ankreuzen'}`);
  await upTo(/^(Zuordnen|annehmen)$/i, () => assignTransaction(page, api, logbook, { transaction, voucherIds: [paidVoucher], trigger, reason }));
});

test('Umsätze: ohne Beleg einer Kategorie zuordnen, bis vor „Zuordnen“', async () => {
  const transaction = transactions.find((t) => t.state === 'open' && t.cents < 0) ?? assert.fail('Kein offener Umsatz im Testkonto');
  await upTo('Zuordnen', () => assignCategory(page, logbook, { transaction, category: 'Privatentnahmen allgemein (2100)', trigger, reason }));
});

test('Umsätze: aus einer Datei einlesen, bis vor „Umsätze importieren“', () => upTo('Umsätze importieren', () => importTransactions(page, logbook, { account, lines: [{ date: '2026-12-10', name: 'Nie importiert', purpose: `Oberfläche ${Date.now()}`, cents: -100 }], trigger })));

test('Bank abrufen: ohne angebundene Bank bietet Lexware nur das Anbinden an', async () => {
  // Belegritter schließt das Fenster sofort wieder. Wer nur in Abständen nachsieht, verpasst es.
  const seen = 'belegritter-test-angebot';
  await page.addInitScript((key) => {
    new MutationObserver(() => {
      if ([...document.querySelectorAll('[role=dialog]')].some((d) => d.textContent.includes('Alles auf den neuesten Stand bringen?'))) sessionStorage.setItem(key, 'ja');
    }).observe(document, { childList: true, subtree: true, characterData: true });
  }, seen);
  await assert.rejects(fetchFromBank(page, { logbook, trigger, mayContinue: () => {}, needsUser: () => {} }), /kein Bankkonto angebunden/);
  assert.equal(await page.evaluate((key) => sessionStorage.getItem(key), seen), 'ja', 'das Angebot, eine Bank anzubinden, war zu sehen');
});

test('E-Mail: Rechnung und Angebot, fertig und als Entwurf, bis vor den Knopf zum Senden', async () => {
  for (const kind of ['invoice', 'quotation'] as const) {
    for (const status of ['draft', kind === 'invoice' ? 'open' : 'open,accepted']) {
      const { content } = await api.get<{ content: { id: string }[] }>(`/voucherlist?voucherType=${kind}&voucherStatus=${status}&size=1`);
      const id = content[0]?.id ?? assert.fail(`Im Testkonto fehlt ${kind} mit dem Stand ${status}`);
      const mail = await previewMail(page, api, { id, kind });
      assert.ok(mail.subject && mail.text && mail.to.length === 1 && mail.attachments.length === 1, `${kind} ${status}`);
      await assert.rejects(sendMail(page, api, logbook, mail, trigger), LastClick);
      const button = page.frameLocator('iframe[src*="mail/send"]').getByRole('button', { name: status === 'draft' ? 'Abschließen & senden' : 'Senden', exact: true });
      assert.equal(await button.isEnabled({ timeout: 5000 }), true);
      const { voucherStatus } = await api.get<{ voucherStatus: string }>(`/${kind}s/${id}`);
      assert.equal(voucherStatus === 'draft', status === 'draft', 'das Öffnen allein schließt nichts ab');
    }
  }
});

test('Was sich im Testkonto nicht öffnen lässt, steht unverändert im Programm von Lexware', async () => {
  const shipped = (await Promise.all(scripts)).join('\n');
  const wanted = [
    // Bankabruf mit angebundener Bank
    'ButtonStartSync', 'BankSyncInput_', 'BankSyncActionButtonStart', 'BankSyncActionButtonCancel', 'BankSyncActionButtonNext', 'BankSyncActionButtonDone', 'Konten-Aktualisierung', 'Alles auf den neuesten Stand bringen?', 'Es sind keine Konten verfügbar', 'Neue Umsätze werden abgerufen', 'Unbekannter SCA Fehler', '{{count}} neue Umsätze', '{{count}} neuer Umsatz',
    // Skonto, Vorschläge, Umsätze ohne Betrag
    'CASH_DISCOUNT', 'Differenz festgestellt', 'Zu wenig gezahlt', 'Zu wenig erhalten', 'Ausblenden', 'Ausgeblendet', 'Festgeschriebene Zuordnung stornieren?',
    // Daran erkennt er am Beleg, dass eine E-Mail hinausging
    '"versendet am {{', '"erneut versendet am {{',
  ];
  assert.deepEqual(wanted.filter((text) => !shipped.includes(text)), []);
});

test('Kasse: Kassenbuch lesen und eine Ausgabe eintragen, bis vor „Ausgabe erfassen“', async () => {
  await readCash(page);
  await upTo('Ausgabe erfassen', () => enterCash(page, api, logbook, { date: '2026-12-15', cents: -1, trigger, for: { category: 'Privatentnahmen allgemein (2100)', note: 'Oberfläche' } }));
});

test('Dauerbeleg: Liste lesen und die Maske ausfüllen, bis vor „Entwurf speichern“', async () => {
  const today = new Date(), first = `${today.getFullYear() + 1}-02-15`;
  const plan: StandingPlan = { supplier: 'Hausverwaltung Zinne GmbH', label: `Oberfläche ${today.getTime()}`, cents: 85_000, interval: 'vierteljährlich', first, account: 'Miete (unbewegliche Wirtschaftsgüter) (6310)', tax: '19%' };
  await assert.rejects(draftStanding(page, logbook, plan, trigger, today.toISOString().slice(0, 10)), LastClick);
  assert.equal(await page.frameLocator('iframe[src*="voucher-template"]').getByRole('button', { name: /^entwurf speichern$/i }).isEnabled({ timeout: 5000 }), true);
});

test('Überweisung: die Maske am Beleg ausfüllen, bis vor „Überweisung speichern“', async () => {
  const prepare = (voucherId: string) => prepareTransfer(page, api, logbook, { voucherId, supplier, transfer: { recipient: 'Zinnhandel Oberflaeche GmbH', iban: inventedIban('4711'), cents: 100, purpose: 'Bis hierher' } }, trigger, reason);
  // Zu diesem Beleg gibt es einen passenden Umsatz. Lexware blendet den Knopf dann aus.
  await assert.rejects(prepare(paidVoucher), /passende Abbuchung/);
  // Zu diesem Betrag gibt es keinen.
  await assert.rejects(prepare(await voucherOver(43_210.98, 'OF-MASKE')), LastClick);
  const form = page.frameLocator('iframe[src*="voucher-editor"]');
  assert.equal(await form.getByRole('button', { name: 'Überweisung speichern' }).isEnabled({ timeout: 5000 }), true);
  assert.equal(await form.getByRole('button', { name: 'Jetzt übermitteln' }).count(), 1, 'der Knopf, den er nie drückt, heißt noch so');
});

test('BWA: Zeitraum wählen und die Datei holen', async () => {
  const download = await downloadBwa(page, bwaPeriod({ from: '2026-10', to: '2026-10' })!);
  assert.match((await readPdfText(await readFile(await download.path()))).pages.join(' ').replace(/\s+/g, ' '), /BWA \| Oktober 2026/);
});

test('Export für die Steuerkanzlei: Monat und Art wählen, bis vor „Export starten“', () => upTo('Export starten', () => exportForAdvisor(page, '2026-01', { start: () => { logbook.intend(); } })));
