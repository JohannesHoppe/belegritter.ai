import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser, type OpenBrowser } from '../src/browser.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
import { fetchFromBank, type FetchTools } from '../src/lexware/bankSync.ts';
import { Logbook } from '../src/storage/logbook.ts';

interface Fake {
  /** Name, Häkchen und die Zeile, die am Ende dasteht. Ohne Zeile wurde das Konto übersprungen. */
  accounts: [name: string, chosen: boolean, line?: string][];
  /** `none`: kein Konto angebunden. `locked`: Es läuft schon ein Abruf. `back`: Lexware springt aus dem Abruf zur Auswahl zurück. `busy`: Es springt zurück, bevor etwas begann. `unknown`: ein Verfahren ohne jeden Knopf. `empty`: Das Ergebnis bleibt leer. `tan`: Die Bank fragt. `gone`: Das Fenster verschwindet. */
  way?: 'none' | 'locked' | 'back' | 'busy' | 'unknown' | 'empty' | 'tan' | 'forever' | 'gone';
}
let browser: OpenBrowser, dir: string, page: Page, fake: Fake, started = 0, cancelled = 0;

const syncPage = ({ accounts, way }: Fake) => `<h1>Finanzen</h1><button data-testid="ButtonStartSync" onclick="open_()">Aktualisieren</button><div id="d"></div><script>
const accounts = ${JSON.stringify(accounts)}, way = ${JSON.stringify(way ?? '')}, title = '<h2>Konten-Aktualisierung</h2><button aria-label="Schließen" onclick="fetch(\\'/abbrechen\\');shut()">x</button>';
const box = (html) => { d.innerHTML = '<div role="dialog">' + html + '</div>'; }, shut = () => { d.innerHTML = ''; };
const cancel = '<button data-testid="BankSyncActionButtonCancel" onclick="fetch(\\'/abbrechen\\');shut()">Abbrechen</button>';
const open_ = () => way === 'none' ? box('<h2>Alles auf den neuesten Stand bringen?</h2><button onclick="shut()">abbrechen</button><button>Konto anbinden</button>')
  : box(title + accounts.map(([n, c]) => '<li><span data-testid="BankSyncInput_' + n + '"><input type="checkbox" ' + (c ? 'checked' : '') + '></span>' + n + '</li>').join('') + cancel + '<button data-testid="BankSyncActionButtonStart" ' + (way === 'locked' ? 'disabled' : '') + ' onclick="start()">Aktualisieren</button>');
const start = async () => { await fetch('/start'); way === 'tan' ? box(title + '<h3>TAN</h3><input id="tan">' + cancel + '<button data-testid="BankSyncActionButtonNext" onclick="run()">Weiter</button>') : way === 'busy' ? (box(title), setTimeout(open_, 400)) : way === 'unknown' ? box(title + '<p>Unbekannter SCA Fehler</p>') : run(); };
const run = () => { box(title + '<p>Neue Umsätze werden abgerufen.</p>'); if (way !== 'forever') setTimeout(way === 'back' ? open_ : way === 'gone' ? shut : end, 400); };
const end = () => box(title + '<p>Die Konten-Aktualisierung ist abgeschlossen.</p><p>Es wurden keine Konten synchronisiert.</p>' + accounts.filter((a) => a[2] && way !== 'empty').map(([n, , l]) => '<li><div>BA</div><div><div>' + n + '</div><div>' + l + '</div></div></li>').join('') + '<button data-testid="BankSyncActionButtonDone" onclick="shut()">Ok (5)</button>');
</script>`;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'belegritter-'));
  browser = await openBrowser({ visible: false, profileDir: dir });
  page = await browser.context.newPage();
  await browser.context.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/start') started++;
    if (pathname === '/abbrechen') cancelled++;
    return route.fulfill({ contentType: 'text/html', body: `<meta charset="utf-8">${syncPage(fake)}` });
  });
});
after(async () => {
  await browser?.close();
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

function setUp(next: Fake) {
  fake = next;
  started = cancelled = 0;
  const logbook = new Logbook(':memory:');
  return { logbook, go: (more: Partial<FetchTools> = {}) => fetchFromBank(page, { logbook, trigger: { kind: 'user', device: 'desktop' }, mayContinue: () => {}, needsUser: () => {}, ...more }) };
}

test('ruft nur die ausgewählten Konten ab und liest das Ergebnis Zeile für Zeile', async () => {
  const { logbook, go } = setUp({ accounts: [['Geschäftskonto', true, '1.012 neue Umsätze'], ['Kreditkarte', true, '1 neuer Umsatz'], ['Tagesgeld', true, 'Die Bank antwortet nicht.<br>Code 9'], ['Depot', true], ['Altes Konto', false]] });
  const { outcome, accounts } = await go();
  assert.equal(outcome, 'done');
  assert.deepEqual(accounts, [{ name: 'Geschäftskonto', count: 1012 }, { name: 'Kreditkarte', count: 1 }, { name: 'Tagesgeld', problem: 'Die Bank antwortet nicht. Code 9' }, { name: 'Depot' }]);
  assert.equal(started, 1);
  assert.equal(await page.getByRole('dialog').count(), 0);
  assert.match(showEntry(logbook.list()[0]!), /neue Umsätze bei der Bank abgerufen\n {2}abgerufen, von dir bestätigt \(Rechner\)\n {2}Geschäftskonto: 1012 neue Umsätze\. Kreditkarte: 1 neuer Umsatz\. Tagesgeld: Die Bank antwortet nicht\. Code 9\. Depot: übersprungen/);
});

test('ohne ein einziges Konto leitet Lexware zur Einrichtung um', async () => {
  const { logbook, go } = setUp({ accounts: [] });
  await page.route('**/fis/app/transactions', (route) => route.fulfill({ contentType: 'text/html', body: '<script>location.href = "/fis/app/ftu"</script>' }));
  await page.route('**/ftu', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<h1>Bank einrichten</h1>' }));
  await assert.rejects(go(), /kein Bankkonto angebunden/);
  assert.equal(logbook.list().length, 0);
  await page.unroute('**/fis/app/transactions');
});

test('beginnt nicht, wenn nichts abzurufen ist, und schreibt dann auch nichts ins Logbuch', async () => {
  const one: Fake['accounts'] = [['Geschäftskonto', true]];
  for (const [next, why] of [[{ accounts: one, way: 'none' }, /kein Bankkonto angebunden/], [{ accounts: [['Geschäftskonto', false]] }, /kein Konto zum Aktualisieren ausgewählt/], [{ accounts: one, way: 'locked' }, /ruft gerade schon/]] satisfies [Fake, RegExp][]) {
    const { logbook, go } = setUp(next);
    await assert.rejects(go(), why);
    assert.deepEqual([started, logbook.list().length, await page.getByRole('dialog').count()], [0, 0, 0]);
  }
});

test('eine TAN gibt nur der Nutzer ein, und ein Stopp bricht den Abruf in Lexware ab', async () => {
  const accounts: Fake['accounts'] = [['Geschäftskonto', true, '2 neue Umsätze']];
  let asked = 0;
  const { go } = setUp({ accounts, way: 'tan' });
  const needsUser = () => { asked++; void page.getByTestId('BankSyncActionButtonNext').click({ delay: 600 }); };
  assert.equal((await go({ needsUser })).outcome, 'done');
  assert.equal(asked, 1);

  const stopped = setUp({ accounts, way: 'tan' });
  let stop = false;
  await assert.rejects(stopped.go({ needsUser: () => { stop = true; }, mayContinue: () => { if (stop) throw new Error('Angehalten.'); } }), /Angehalten/);
  assert.equal(cancelled, 1);
  assert.equal(stopped.logbook.list()[0]!.outcome, 'unclear');
});

test('kein Ergebnis ist nie ein Erfolg: Rücksprung, ewiges Laden, verschwundenes Fenster, nur Fehler', async () => {
  const good: Fake['accounts'] = [['Geschäftskonto', true, '2 neue Umsätze']];
  for (const [next, outcome, why] of [[{ accounts: good, way: 'busy' }, 'failed', /nicht begonnen/], [{ accounts: good, way: 'back' }, 'unclear', /abgebrochen/], [{ accounts: good, way: 'unknown' }, 'unclear', /kennt das Verfahren nicht/], [{ accounts: good, way: 'empty' }, 'unclear', /zeigt nicht/], [{ accounts: good, way: 'forever' }, 'unclear', /ungewöhnlich lange/], [{ accounts: good, way: 'gone' }, 'unclear', /ist zu/], [{ accounts: [['Geschäftskonto', true, 'PIN falsch']] }, 'failed', /PIN falsch/]] satisfies [Fake, string, RegExp][]) {
    const { logbook, go } = setUp(next);
    const result = await go({ maxMs: 2500, goneMs: 800 });
    assert.equal(result.outcome, outcome);
    assert.match(result.detail, why);
    assert.equal(logbook.list()[0]!.outcome, outcome);
  }
});
