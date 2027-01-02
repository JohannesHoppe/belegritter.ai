/** Ein ganzer Arbeitstag in der App, bedient wie von einem Nutzer: eine Startadresse, danach nur klicken. Was er schreibt, versteht die KI aus `BELEGRITTER_KI`. Legt im Testkonto je Lauf einen Beleg und drei Umsätze an. */
import { commands } from '../../src/core/commands.ts';
import type { PressName } from '../../src/core/orders.ts';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright-core';
import { openBrowser } from '../../src/browser.ts';
import { countedInMonth } from '../../src/core/books.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { readEntries } from '../../src/lexware/readBooks.ts';
import { checkAccount, importTransactions } from '../../src/lexware/transactions.ts';
import { parseSettings } from '../../src/settings.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { RuleStore } from '../../src/storage/ruleStore.ts';
import { receipts, type Receipt } from '../../testdaten/belege.ts';
import { html } from '../../testdaten/erzeugen.ts';
import { openTestAccount, testAccount } from '../../testdaten/testkonto.ts';
import { openChat } from '../fixtures/openChat.ts';
import { removeFolder } from '../fixtures/removeFolder.ts';

const run = String(Date.now()).slice(-7);
/** Der Server rechnet Fristen mit dem echten Tag. Beleg, Umsätze und Frist liegen deshalb auf heute. */
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
const dueDay = Number(today.slice(8));
const base = receipts.find((r) => r.scenario === 'A1')!;
const receipt: Receipt = { ...base, supplier: { ...base.supplier, name: `Turmfunk ${run} GmbH` }, number: `APP-${run}`, date: today };
const cinema = `Kino ${run}`;
const unknown = `Kistenwerk ${run}`;
const customs = `Zollhaus ${run}`;
/** Je Lauf ein anderer Betrag, denn daran erkennt Belegritter die Abhebung. */
const withdrawn = 30000 + Number(run.slice(-4)), withdrawnText = `${Math.floor(withdrawn / 100)},${String(withdrawn % 100).padStart(2, '0')} €`;
const root = join(import.meta.dirname, '..', '..');
const problems: string[] = [];
/** Was der Server abgelehnt hat, mit Grund. */
const refused: Promise<string>[] = [];
let api: PublicApi, directory: string, server: ChildProcess, browser: Browser, page: Page, pdf: Buffer;

before(async () => {
  assert.ok(process.env.BELEGRITTER_KI, 'Was der Nutzer schreibt, versteht nur eine KI. BELEGRITTER_KI nennt den Anbieter.');
  api = await openTestAccount();
  directory = await mkdtemp(join(tmpdir(), 'belegritter-app-'));
  browser = await chromium.launch({ channel: 'chrome' });
  const paper = await browser.newPage();
  await paper.setContent(html(receipt));
  pdf = await paper.pdf({ format: 'A4' });
  await paper.close();

  // Was sonst die Bank tut. Das Lexware-Fenster gehört danach allein dem Server.
  const window = await openBrowser(parseSettings(['--testkonto', '--unsichtbar']));
  try {
    const lexware = window.context.pages()[0]!;
    await checkAccount(lexware, await testAccount(api));
    const line = (name: string, purpose: string, cents: number) => ({ date: today, name, purpose, cents });
    const imported = await importTransactions(lexware, new Logbook(':memory:'), { account: 'Übungskonto Burgbank', trigger: { kind: 'user', device: 'desktop' }, lines: [
      line(receipt.supplier.name, `Rechnung ${receipt.number}`, -3990), line(cinema, 'Kartenzahlung', -1850), line(unknown, 'Lastschrift', -4711), line(`Burgbank ${run}`, 'Geldautomat', -withdrawn),
    ] });
    assert.equal(imported.outcome, 'done', imported.detail);
  } finally { await window.close(); }

  const database = join(directory, 'belegritter.db');
  const rules = new RuleStore(database);
  rules.add({ type: 'book', name: 'Telefon', text: 'Turmfunk ist immer Telekommunikation.', when: { suppliers: [`Turmfunk ${run}`] }, category: 'Telekommunikation', autonomous: false });
  rules.add({ type: 'book', name: 'Kino', text: 'Kino ist immer privat.', when: { suppliers: [cinema] }, category: 'Privatentnahmen', autonomous: false });
  // Der Turmfunk ist bezahlt, das Zollhaus nicht. Nur das zweite darf fehlen.
  for (const payee of [`Turmfunk ${run}`, customs]) rules.add({ type: 'expect', name: payee, text: `${payee} muss bis zum ${dueDay}. überwiesen sein.`, payees: [payee], dueDay });
  rules.close();
  server = spawn(process.execPath, [join(root, 'src/server/main.ts'), '--testkonto', '--unsichtbar', ...(process.env.BELEGRITTER_MITSCHNITT ? ['--mitschnitt'] : [])], {
    stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, BELEGRITTER_KEY_FILE: process.env.BELEGRITTER_TESTKONTO_KEY_FILE, BELEGRITTER_DATENBANK: database, BELEGRITTER_LOGBUCH: join(directory, 'logbuch.db'), BELEGRITTER_TAKT_MINUTEN: '0', BELEGRITTER_ORDNER: join(directory, 'ordner'), BELEGRITTER_MODELLE: process.env.BELEGRITTER_MODELLE ?? join(root, 'data/modelle') },
  });
  const url = await new Promise<string>((resolve, reject) => {
    server.stdout!.on('data', (text: Buffer) => { const found = /http:\S+/.exec(text.toString()); if (found) resolve(found[0]); });
    server.once('exit', () => reject(new Error('Der Server ist nicht gestartet.')));
  });
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) problems.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) refused.push(r.text().then((text) => `${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}: ${text}`, () => `${r.status()} ${r.url()}`)); });
  page.on('requestfailed', (r) => { if (r.failure()?.errorText !== 'net::ERR_ABORTED') problems.push(`${r.method()} ${new URL(r.url()).pathname}: ${r.failure()?.errorText}`); });
  page.on('pageerror', (e) => problems.push(e.message));
  await page.goto(url);
  // Das Gespräch ist die Startseite.
  await page.getByTestId('chat-text').waitFor();
  // Wie jeder Nutzer: Ein neues Konto wird erst nur angesehen.
  assert.equal(await page.getByTestId('stage-name').innerText(), 'Nur ansehen');
  await page.getByTestId('mode-switch').click();
  await page.getByTestId('confirm-ok').click();
  // Beim Arbeiten steht oben kein Band, nur der Weg zurück.
  await page.getByTestId('stage').waitFor({ state: 'hidden' });
  await page.getByTestId('mode-switch').getByText('Nur ansehen').waitFor();
});
after(async () => {
  if (server?.exitCode === null) { server.kill('SIGTERM'); await once(server, 'exit'); }
  await browser?.close();
  if (directory) await removeFolder(directory);
});

/** Scheitert ein Schritt, zeigt er, was Belegritter getan hat und was auf der Seite steht. */
const step = (name: string, work: () => Promise<void>) => test(name, async (t) => {
  try { await work(); } catch (error) {
    const seen = async (id: string) => (await page.getByTestId(id).innerText({ timeout: 2000 }).catch(() => '')).slice(0, 2500);
    const talk = (await page.getByRole('log').innerText({ timeout: 2000 }).catch(() => '')).slice(-2500);
    t.diagnostic(`Schritte:\n${await seen('live-steps')}\nUmsätze:\n${await seen('transactions')}\nGespräch:\n${talk}`);
    throw error;
  }
});

/** Startet eine Aufgabe und wartet, bis der Knopf wieder frei ist oder verschwindet. */
async function job(name: string): Promise<void> {
  await page.getByTestId(`job-${name}`).click();
  await idle();
}
/** Sagt im Gespräch einen Satz. Dafür braucht der Test eine KI, siehe `BELEGRITTER_KI` in docs/tests.md. */
async function say(text: string): Promise<void> {
  await openChat(page);
  await page.getByTestId('chat-text').fill(text);
  await page.getByTestId('chat-send').click();
  await page.getByTestId('chat-user').getByText(text).last().waitFor();
}
/** Stellt eine Frage und liest die Antwort darauf. */
async function ask(text: string): Promise<string> {
  await openChat(page);
  const answers = page.getByTestId('chat-ritter'), before = await answers.count();
  await say(text);
  await answers.nth(before).waitFor({ timeout: 120_000 });
  await idle();
  return (await answers.allInnerTexts()).slice(before).join('\n');
}
/** Gibt im Gespräch einen Auftrag wie ein Knopf. Welche gerade zu sehen sind, hängt vom Stand des Kontos ab. */
async function press(name: PressName): Promise<void> {
  await page.getByTestId('nav-gespraech').click();
  await page.evaluate((press) => fetch('/api/chat', { method: 'POST', body: JSON.stringify({ press }) }), name);
  await page.getByTestId('chat-user').getByText(commands[name].say).last().waitFor();
}
async function idle(): Promise<void> {
  await page.getByTestId('live-now').getByTestId('stop').waitFor({ timeout: 10_000 }).catch(() => {});
  await page.getByTestId('live-now').getByTestId('stop').waitFor({ state: 'detached', timeout: 240_000 });
}
/** Sucht einen Eintrag über das Suchfeld, denn eine lange Liste zeigt nur ihre erste Seite. */
async function row(list: string, text: string) {
  const all = page.getByTestId(list);
  await all.getByTestId('list-search').fill(text);
  return all.getByRole('listitem').or(all.getByRole('row')).or(all.getByRole('button')).filter({ hasText: text }).first();
}

step('neuer Beleg: auswählen, hochladen, buchen lassen, Rückfrage mit Ja beantworten', async () => {
  await page.getByTestId('nav-belege').click();
  await page.getByTestId('inbox-files').setInputFiles({ name: `${receipt.number}.pdf`, mimeType: 'application/pdf', buffer: pdf });
  await page.getByTestId('inbox-state').getByText('1 Datei ist noch nicht in Lexware').waitFor();
  await job('uploadReceipts');
  await page.getByTestId('inbox-state').getByText('Im Ordner liegt gerade keine neue Datei').waitFor();
  await (await row('receipts', receipt.supplier.name)).click();
  await page.getByTestId('receipt-book').click();
  await idle();
  await page.getByTestId('nav-rueckfragen').click();
  const question = page.getByTestId('question').filter({ hasText: receipt.supplier.name });
  await question.waitFor();
  assert.match(await question.getByTestId('proposal').innerText(), /Telekommunikation/);
  await question.getByTestId('answer-book').click();
  await question.waitFor({ state: 'detached', timeout: 60_000 });
});

step('Umsätze: Zahlung verknüpfen, Privates bestätigen, fehlenden Beleg sehen', async () => {
  await page.getByTestId('nav-umsaetze').click();
  await job('readTransactions');
  await page.getByTestId('view-missing').click();
  await page.getByTestId('missing-hint').waitFor();
  await (await row('transactions', unknown)).waitFor();
  await (await row('transactions', cinema)).waitFor({ state: 'detached', timeout: 5000 });
  await page.getByTestId('view-open').click();
  await row('transactions', cinema);
  await page.getByTestId('transactions').getByRole('button', { name: `Als privat buchen: ${cinema}` }).click();
  await (await row('transactions', cinema)).waitFor({ state: 'detached', timeout: 90_000 });
  await press('linkTransactions');
  await page.getByRole('log').getByTestId('chat-yes').click();
  await page.getByTestId('chat-ritter').last().getByText(/Fertig\. .*eindeutig/).waitFor({ timeout: 240_000 });
  await press('openInvoices');
  await page.getByTestId('chat-ritter').last().getByText(/offen, zusammen/).waitFor({ timeout: 60_000 });
  await page.getByTestId('nav-umsaetze').click();
  await page.getByTestId('view-open').click();
  await (await row('transactions', receipt.supplier.name)).waitFor({ state: 'detached', timeout: 5000 });
  await (await row('transactions', unknown)).waitFor();
});

step('Umbuchung: abgehobenes Geld steht nach einem Ja in der Kasse, und der Umsatz ist zugeordnet', async () => {
  await say(`Ich habe ${withdrawnText} abgehoben und in die Kasse gelegt`);
  await page.getByTestId('chat-ritter').getByText(/auch ins Kassenbuch ein/).last().waitFor({ timeout: 240_000 });
  await page.getByRole('log').getByTestId('chat-yes').click();
  await page.getByTestId('chat-ritter').getByText('Die Umbuchung ist gebucht und steht auch in der Kasse.').last().waitFor({ timeout: 240_000 });
  await page.getByTestId('nav-umsaetze').click();
  await page.getByTestId('view-open').click();
  await (await row('transactions', `Burgbank ${run}`)).waitFor({ state: 'detached', timeout: 5000 });
});

step('Übersicht: nur die Zahlung melden, die wirklich fehlt', async () => {
  await page.getByTestId('nav-uebersicht').click();
  const missing = page.getByTestId('missing').getByRole('listitem');
  await missing.first().waitFor();
  assert.equal(await missing.count(), 1);
  assert.match(await missing.innerText(), new RegExp(`Keine Zahlung an ${customs} gefunden`));
});

step('Monatsprüfung: nennt genau die Belege, die Lexware als ungeprüft führt', async () => {
  // Der abgelaufene Monat mit den wenigsten gebuchten Belegen, denn jeder kostet eine Anfrage.
  const entries = await readEntries(api);
  const unchecked = entries.filter((e) => e.status === 'unchecked' && e.date);
  const thisMonth = new Date().toISOString().slice(0, 7);
  const months = [...new Set(unchecked.map((e) => e.date!.slice(0, 7)))].filter((m) => m < thisMonth && countedInMonth(entries, m).length > 0);
  const month = months.sort((a, b) => countedInMonth(entries, a).length - countedInMonth(entries, b).length)[0];
  assert.ok(month, 'Im Testkonto gibt es keinen passenden Monat.');
  const expected = unchecked.filter((e) => e.date!.startsWith(month)).length;

  await page.getByTestId('nav-berichte').click();
  await page.getByTestId('view-month').click();
  await page.getByTestId('month').click();
  await page.getByRole('option', { name: new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01`)) }).click();
  await job('readMonth');
  const todos = page.getByTestId('month-todos');
  await todos.waitFor();
  assert.match(await todos.getByTestId('todo-unchecked').innerText(), new RegExp(`^${expected} Belege? `));
  assert.equal(await todos.getByTestId('todo-running').count(), 0);
});

step('F1 und F2: im Gespräch nach dem Logbuch fragen', async () => {
  // Das Modell antwortet in eigenen Worten oder zeigt die Liste aus dem Logbuch. Die Tatsachen müssen in beiden Fällen stimmen.
  const says = (answer: string, ...facts: (string | RegExp)[]) => { for (const fact of facts) assert.ok(typeof fact === 'string' ? answer.includes(fact) : fact.test(answer), `Es fehlt „${fact}“ in:\n${answer}`); };
  says(await ask('Was hast du heute gemacht?'), /Turmfunk/, /hochgeladen/, 'Telekommunikation', '39,90', 'Kino', '18,50', /privat/i, withdrawnText.replace(/ €$/, ''));
  says(await ask(`Warum ist die Rechnung ${receipt.number} Telekommunikation?`), 'Telekommunikation', /bestätigt/);
  // Auch die Zahlung stand mit Namen in der Frage, zu der er Ja gesagt hat.
  const alone = await ask('Was hast du heute allein gebucht?');
  says(alone, /nichts/i);
  for (const confirmed of [receipt.number, 'Kino']) assert.ok(!alone.includes(confirmed), `„${confirmed}“ hat der Nutzer bestätigt:\n${alone}`);
});

step('das Logbuch nennt alles, und Lexware führt den Beleg als bezahlt', async () => {
  await page.getByTestId('nav-logbuch').click();
  await (await row('log', `${receipt.number}`)).waitFor();
  const log = await page.getByTestId('log').innerText();
  for (const text of [`${receipt.number}.pdf`, 'Telekommunikation', 'offen → bezahlt']) assert.ok(log.includes(text), `Im Logbuch fehlt: ${text}`);
  // Schlägt Lexware die Kategorie nach einigen gleichen Zahlungen selbst vor, heißt sie dort kürzer.
  await (await row('log', cinema)).waitFor();
  const booked = await page.getByTestId('log').innerText();
  const change = booked.split('\n').find((l) => l.startsWith('ohne Beleg'));
  assert.match(change ?? booked, /^ohne Beleg → Privatentnahmen( allgemein( \(\d+\))?)?$/);
  const { content } = await api.get<{ content: { id: string }[] }>(`/voucherlist?voucherType=any&voucherStatus=any&voucherNumber=${receipt.number}`);
  assert.equal(content.length, 1);
  assert.match((await api.get<{ voucherStatus: string }>(`/vouchers/${content[0]!.id}`)).voucherStatus, /^paid/);
  // Im Testkonto liegen Rechnungen ohne Datei aus anderen Läufen. Ihr Vorschaubild gibt es nicht, und die Seite zeigt dafür ein Zeichen.
  for (const one of await Promise.all(refused)) {
    const without = /^409 GET \/api\/documents\/([\w-]+): \{"code":"file"/.exec(one)?.[1];
    if (!without || (await api.get<{ files: unknown[] }>(`/vouchers/${without}`)).files.length > 0) problems.push(one);
  }
  assert.deepEqual(problems, []);
});
