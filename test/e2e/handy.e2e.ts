/** Der Zugang vom Handy über die ganze Strecke: Vermittler, Rechner im Übungsbetrieb und ein Handy im Browser. `npm run test:handy` baut vorher die Oberfläche. Braucht kein Testkonto und keine KI. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { after, before, test } from 'node:test';
import { devices, type Browser, type BrowserContextOptions, type Page } from 'playwright-core';
import { openCode, pairingUrl } from '../fixtures/phonePages.ts';
import { openChat } from '../fixtures/openChat.ts';
import { phoneStage, type PhoneStage } from '../fixtures/phoneStage.ts';

let stage: PhoneStage, base: string, relayAt: string, browser: Browser, computer: Page, phone: Page;

before(async () => {
  stage = await phoneStage();
  ({ base, relayAt, browser, computer } = stage);
  phone = stage.watch(await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage());
  await stage.follow(phone);
});
after(() => stage?.close());

/** Wartet am Rechner, bis etwas ganz im Fenster steht. Playwright rollt beim Klicken selbst und merkte sonst nicht, dass der Nutzer es suchen muss. */
const inWindow = (id: string) => computer.waitForFunction((id) => {
  const box = document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect();
  return box && box.height > 0 && box.top >= 0 && box.bottom <= innerHeight;
}, id, { timeout: 5_000 }).catch(() => { throw new Error(`Am Rechner steht ${id} nicht ganz im Fenster.`); });

test('koppeln, Belege ansehen, wiederkommen und entfernt werden', async () => {
  await phone.goto(base);
  await phone.getByRole('heading', { name: 'Kopple dein Handy' }).waitFor();

  const url = await pairingUrl(computer);
  await inWindow('phone-code');

  await openCode(phone, url);
  await phone.getByTestId('pair-accept').waitFor();
  assert.equal(await computer.getByTestId('phone').count(), 0, 'Ohne Tippen wird nichts gekoppelt.');
  await phone.getByTestId('pair-accept').click();
  const number = await phone.getByTestId('pair-number').textContent();
  assert.equal(await computer.getByTestId('phone-number').textContent(), number, 'Beide zeigen dieselbe Zahl.');
  await inWindow('phone-accept');
  // Die Eingabetaste allein bestätigt nichts.
  await computer.keyboard.press('Enter');
  assert.equal(await computer.getByTestId('phone').count(), 0);
  await computer.getByTestId('phone-accept').click();
  await phone.getByTestId('chat-text').waitFor();
  assert.equal(new URL(phone.url()).hash, '', 'Das Geheimnis bleibt nicht in der Adresse stehen.');
  await computer.getByTestId('phone').waitFor();
  assert.equal(await computer.getByTestId('phone-code').count(), 0);
  assert.equal(await phone.getByTestId('practice-leave').count(), 0, 'Umschalten geht nur am Rechner.');

  await phone.getByTestId('nav-toggle').click();
  await phone.getByTestId('nav-belege').click();
  await phone.locator('app-show-button button').first().click();
  await phone.getByRole('dialog').waitFor();
  assert.equal(new URL(phone.url()).pathname, '/app/belege');
  await phone.reload();
  await phone.locator('app-show-button button').first().waitFor();

  const opened = Date.now();
  await phone.goto(base);
  await phone.getByTestId('chat-text').waitFor();
  const ready = Date.now();

  // Was der Nutzer am Rechner tippt, zeigt das Handy von selbst.
  await openChat(computer);
  const typed = 'Am Rechner getippt.', sent = Date.now();
  await computer.getByTestId('chat-text').fill(typed);
  await computer.getByTestId('chat-send').click();
  await phone.getByText(typed).first().waitFor().catch(async (error: unknown) => {
    // Das Protokoll zeigt, wie weit der Satz kam: Rechner, Server, Leitung oder nur nicht auf den Schirm.
    console.log([
      `GETIPPT  am Server: ${await stage.said(typed)}`,
      `GETIPPT  am Rechner zu sehen: ${await computer.getByText(typed).count()}, noch im Eingabefeld: ${await computer.getByTestId('chat-text').inputValue() === typed}`,
      `GETIPPT  am Handy: ${(await phone.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 600)}`,
      `GETIPPT  Fehler in den Seiten: ${stage.problems.join(' | ') || 'keine'}`,
      `GETIPPT  Zeiten seit dem Neuladen: Gespräch zu sehen nach ${ready - opened} ms, getippt nach ${sent - opened} ms`,
      stage.story(opened),
      await stage.state(),
    ].join('\n'));
    throw error;
  });
  await computer.getByTestId('nav-uebersicht').click();
  await computer.getByTestId('phone').waitFor();
  assert.deepEqual(stage.problems, []);
  const secret = url.split('.').at(-1)!;
  assert.ok(stage.seen.length > 0 && !stage.seen.some((url) => url.includes(secret)), 'Das Geheimnis geht nie an den, der die Seite ausliefert.');

  // Eine fremde Seite, die ihn einbettet, bekommt nichts zu sehen.
  const foreign = await phone.context().newPage();
  await foreign.goto(new URL('handy/symbol-192.png', base).href);
  await foreign.evaluate((url) => { document.body.append(Object.assign(document.createElement('iframe'), { src: url })); }, base);
  await foreign.frameLocator('iframe').getByText('nicht in einer anderen Seite').waitFor();
  await foreign.close();

  // Ist der Rechner aus, sagt das Handy es. Danach verbindet es sich ohne einen Fingertipp.
  stage.disconnect();
  await phone.goto(base);
  await phone.getByRole('heading', { name: 'Dein Rechner antwortet nicht' }).waitFor();
  await stage.reconnect();
  await phone.getByTestId('chat-text').waitFor({ timeout: 45_000 });

  await computer.getByTestId('phone-remove').click();
  await computer.getByTestId('confirm-ok').click();
  await computer.getByTestId('phone').waitFor({ state: 'detached' });
  await phone.goto(base);
  await phone.getByRole('heading', { name: 'Dein Rechner antwortet nicht' }).waitFor();
});

/** Lässt den Rechner einen QR-Code zeigen und öffnet ihn auf einem neuen Handy, bis dort gefragt wird. */
async function scanned(prepare?: (() => void) | string, device: BrowserContextOptions = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }) {
  const fresh = await browser.newContext(device);
  if (prepare) await fresh.addInitScript(prepare);
  const one = await fresh.newPage(), packets: string[] = [];
  one.setDefaultTimeout(15_000);
  one.on('request', (r) => { if (r.url().startsWith(relayAt)) packets.push(r.url()); });
  const scan = async () => {
    await openCode(one, await pairingUrl(computer));
    await one.getByTestId('pair-accept').click();
  };
  /** Scannen, am Rechner bestätigen und warten, bis das Gespräch da ist. */
  const pair = async () => {
    await scan();
    await one.getByTestId('pair-number').waitFor();
    await computer.getByTestId('phone-accept').click();
    await one.getByTestId('chat-text').waitFor();
  };
  return { one, packets, scan, pair, end: () => fresh.close() };
}
const notPaired = 'Das Handy konnte nicht gekoppelt werden. Versuch es bitte noch einmal.';

test('kann das Handy seinen Schlüssel nicht speichern, erfährt der Rechner nichts von ihm', async () => {
  const { one, packets, scan, end } = await scanned(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value: { privateKey?: unknown; own?: unknown }, key) {
      if (value.privateKey || value.own) throw new DOMException('The object can not be cloned.', 'DataCloneError');
      return put.call(this, value, key);
    };
  });
  await scan();
  await one.getByText(notPaired).waitFor();
  assert.deepEqual(packets, [], 'Kein Paket geht hinaus.');
  assert.equal(await computer.getByTestId('phone-number').count() + await computer.getByTestId('phone').count(), 0);
  await end();
  await computer.reload();
  await computer.getByTestId('phones').waitFor();
});

test('lehnt der Rechner ab, ist das Handy nicht gekoppelt, und der nächste Versuch klappt', async () => {
  const { one, scan, pair, end } = await scanned();
  await scan();
  await one.getByTestId('pair-number').waitFor();
  await computer.getByTestId('phone-decline').click();
  await one.getByText('Das Koppeln hat nicht geklappt.').waitFor();
  const kept = () => one.evaluate(() => new Promise<unknown[]>((resolve, reject) => {
    const open = indexedDB.open('belegritter', 1);
    open.onerror = () => { reject(open.error!); };
    open.onsuccess = () => { const all = open.result.transaction('handy').objectStore('handy').getAllKeys(); all.onsuccess = () => { open.result.close(); resolve(all.result); }; };
  }));
  assert.deepEqual(await kept(), [], 'Auf dem Handy bleibt nichts liegen.');
  await one.reload();
  await one.getByRole('heading', { name: 'Kopple dein Handy' }).waitFor();
  assert.equal(await computer.getByTestId('phone').count(), 0);

  await pair();
  await computer.getByTestId('phone').waitFor();
  assert.deepEqual(await kept(), ['rechner']);
  await end();
});

test('am iPhone koppelt der Browser, und die App auf dem Startbildschirm übernimmt ohne Frage', async () => {
  // So trennt das iPhone beide: jeder eigene Speicher, gemeinsam ist nur die Adresse beim Ablegen.
  const iPhone = (standalone: boolean) => `Object.defineProperty(navigator, 'standalone', { value: ${standalone} });`;
  const safari = await scanned(iPhone(false));
  await safari.scan();
  await safari.one.getByTestId('pair-number').waitFor();
  await computer.getByTestId('phone-accept').click();
  await safari.one.getByTestId('install').waitFor();
  const phones = await computer.getByTestId('phone').count();
  const manifest = await safari.one.evaluate(async () => (await fetch(document.querySelector<HTMLLinkElement>('link[rel=manifest]')!.href)).json() as Promise<Record<string, unknown>>);
  assert.deepEqual([manifest['display'], 'start_url' in manifest], ['standalone', false], 'Eine feste Startadresse nähme dem Symbol den Code.');
  // Wer es sich später überlegt, findet die Anleitung in der Übersicht wieder.
  await safari.one.getByTestId('install-later').click();
  await safari.one.getByTestId('chat-text').waitFor();
  await safari.one.goto(new URL('uebersicht', base).href);
  await safari.one.getByTestId('push-install').click();
  await safari.one.getByTestId('install').waitFor();

  const home = await scanned(iPhone(true)), kept = safari.one.url();
  await openCode(home.one, kept);
  await home.one.getByTestId('chat-text').waitFor();
  assert.equal(await computer.getByTestId('phone-number').count(), 0, 'Der Rechner fragt nicht noch einmal.');
  assert.equal(await computer.getByTestId('phone').count(), phones, 'Es kommt kein Handy dazu.');
  // Das Symbol öffnet jedes Mal dieselbe Adresse mit dem verbrauchten Code.
  await home.one.goto('about:blank');
  await openCode(home.one, kept);
  await home.one.getByTestId('chat-text').waitFor();
  await safari.one.goto(base);
  await safari.one.getByText('Dann öffne mich bitte dort.').waitFor();
  await Promise.all([safari.end(), home.end()]);
});

test('Benachrichtigungen lassen sich einschalten, erscheinen auf dem Handy und lassen sich ausschalten', async () => {
  // Den Push-Dienst gibt es hier nicht. Erlaubnis und Empfänger sind echt, nur die Adresse ist erfunden.
  const { one, pair, end } = await scanned(() => {
    const address = { endpoint: 'https://web.push.apple.com/probe', keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) } };
    let now: object | null = null;
    PushManager.prototype.subscribe = () => { now = { ...address, toJSON: () => address, unsubscribe: async () => { now = null; return true; } }; return Promise.resolve(now as PushSubscription); };
    PushManager.prototype.getSubscription = () => Promise.resolve(now as PushSubscription | null);
  });
  await one.context().grantPermissions(['notifications'], { origin: new URL(base).origin });
  await pair();
  await one.goto(new URL('uebersicht', base).href);
  await one.getByTestId('push-on').click();
  await one.getByTestId('push-off').waitFor();

  const devtools = await one.context().newCDPSession(one), origin = new URL(base).origin;
  // Bleibt die Meldung aus, sagt erst das, ob der Worker fehlte, sie nicht bekam oder nicht anzeigen durfte.
  const seen: string[] = [];
  const worker = new Promise<string>((resolve) => { devtools.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
    seen.push(...registrations.map((r) => `Registrierung ${r.registrationId} ${r.scopeURL}${r.isDeleted ? ' gelöscht' : ''}`));
    const [found] = registrations; if (found) resolve(found.registrationId);
  }); });
  devtools.on('ServiceWorker.workerVersionUpdated', ({ versions }) => { seen.push(...versions.map((v) => `Worker ${v.registrationId} ${v.scriptURL} ${v.runningStatus} ${v.status}`)); });
  devtools.on('ServiceWorker.workerErrorReported', ({ errorMessage: e }) => { seen.push(`Fehler im Worker ${e.registrationId}: ${e.errorMessage}`); });
  await devtools.send('ServiceWorker.enable');
  await devtools.send('ServiceWorker.deliverPushMessage', { origin, registrationId: await worker, data: 'Ich habe 2 Fragen an dich.' });
  seen.push(`zugestellt an ${await worker}`);
  const shown = () => one.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => n.title));
  for (let i = 0; i < 50 && (await shown()).length === 0; i++) await one.waitForTimeout(100);
  if ((await shown()).length === 0) seen.push(`Erlaubnis: ${await one.evaluate(() => Notification.permission)}`);
  assert.deepEqual(await shown(), ['Ich habe 2 Fragen an dich.'], seen.join('\n'));

  await one.getByTestId('push-off').click();
  await one.getByTestId('push-on').waitFor();
  await end();
});

// Nachgestellt sind Größe, Bildpunkte, Finger und Kennung. Das echte Safari prüft `iphone.e2e.ts`.
for (const name of ['Galaxy S9+', 'Pixel 7', 'Pixel 7 landscape', 'Galaxy Tab S4', 'iPhone SE', 'iPhone 15 Pro Max', 'iPad Mini']) test(`${name}: jede Seite passt, und alles Wichtige ist erreichbar`, async () => {
  const device = devices[name];
  assert.ok(device, name);
  const { one, pair, end } = await scanned(undefined, device);
  await pair();
  // Solange das Gespräch lädt, rutscht das Feld noch.
  const at = () => one.getByTestId('chat-text').boundingBox();
  let field = await at();
  for (let still = 0; still < 5; still++) { await one.waitForTimeout(60); const next = await at(); if (next?.y !== field?.y) still = -1; field = next; }
  const { height } = one.viewportSize()!;
  assert.ok(field && field.y >= 0 && field.y + field.height <= height, 'Das Eingabefeld steht im Bild.');
  // Ein Finger tippt auf die Beschriftung, die im leeren Feld steht. Auch dann muss es losgehen.
  await one.touchscreen.tap(field.x + field.width / 2, field.y + field.height / 2);
  await one.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'chat-text', undefined, { timeout: 3_000 });
  for (const page of ['', 'uebersicht', 'rueckfragen', 'belege', 'umsaetze', 'berichte', 'regeln', 'logbuch']) {
    await one.goto(new URL(page, base).href);
    await one.locator('main h1').first().waitFor();
    // Die Inhalte kommen nach der Überschrift vom Rechner.
    await one.waitForTimeout(250);
    const wide = await one.evaluate(() => [...document.querySelectorAll('main *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('.cdk-visually-hidden') && !(function rolls(p: Element | null): boolean { return !!p && (['auto', 'scroll', 'hidden'].includes(getComputedStyle(p).overflowX) || rolls(p.parentElement)); })(e.parentElement)).map((e) => `${e.tagName}.${e.className}`).slice(0, 3));
    assert.deepEqual([wide, await one.evaluate(() => document.documentElement.scrollWidth <= innerWidth)], [[], true], `/${page} ragt über den Rand.`);
  }
  await end();
});

test('scheitert ein Schritt am Rechner, zeigt das Protokoll, ob der Server steht oder der Browser', { skip: process.platform === 'win32' }, async () => {
  /** Hält ein Programm an, lädt die Übersicht, bis die Zeit um ist, und fragt dann nach dem Zustand. */
  const stopped = async (pid: number) => {
    process.kill(pid, 'SIGSTOP');
    try {
      await assert.rejects(computer.goto(new URL('/uebersicht', computer.url()).href, { timeout: 4_000 }), /Timeout/);
      return await stage.state();
    } finally { process.kill(pid, 'SIGCONT'); }
  };
  const processes = execFileSync('ps', ['-axo', 'pid=,ppid=,args='], { encoding: 'utf8' }).split('\n').map((line) => /^\s*(\d+)\s+(\d+)\s+(.*)/.exec(line));
  const chrome = Number(processes.find((p) => Number(p?.[2]) === process.pid && /--remote-debugging-/.test(p?.[3] ?? ''))?.[1]);
  assert.ok(chrome, 'Der Browser ist gefunden.');

  const server = await stopped(stage.serverPid);
  console.log(server.replace(/^/gm, 'SERVER ANGEHALTEN  '));
  assert.match(server, /direkt aus Node: keine Antwort/);
  assert.match(server, /Browser: Antwort nach/);
  assert.match(server, /Browser: wartet auf: .*GET \/uebersicht seit/);
  await sleep(2_500);
  const after = await stage.state();
  console.log(after.replace(/^/gm, 'SERVER LÄUFT WIEDER  '));
  assert.match(after, /direkt aus Node: Antwort 200/);
  assert.match(after, /Vermittler: [1-9]\d* Anfragen vom Handy, zuletzt .*(GET|POST) auf Leitung \d+ vor \d+\.\d s \((offen|\d{3} nach \d+\.\d s)\)/);
  assert.match(after, /Ereignisschleife stand in zwei Minuten: \d+\.\d s bis vor/, 'Auch hinterher steht da, dass er stand.');

  await computer.goto(new URL('/uebersicht', computer.url()).href);
  const inBrowser = await stopped(chrome);
  console.log(inBrowser.replace(/^/gm, 'BROWSER ANGEHALTEN  '));
  assert.match(inBrowser, /direkt aus Node: Antwort 200/);
  assert.match(inBrowser, /Browser: keine Antwort nach/);

  await computer.goto(new URL('/uebersicht', computer.url()).href);
  for (const text of [server, after, inBrowser]) assert.doesNotMatch(text, /[#?]|key=|belegritter-\d/, 'Keine Kopplungsadresse und kein Schlüssel im Protokoll.');
});

/** Steht am Schluss, denn danach liegt die zweite Fassung auf dem Server. */
test('geht eine neue Fassung online, während die App offen ist, lädt sie sich beim nächsten Tippen neu und bleibt gekoppelt', async () => {
  const { one, pair, end } = await scanned(undefined, devices['iPhone 15']!);
  await pair();
  const toReceipts = async () => { await one.getByTestId('nav-toggle').click(); await one.getByTestId('nav-belege').click(); };
  const script = () => one.evaluate(() => document.querySelector('script[src*="main-"]')?.getAttribute('src'));
  const first = await script(), cannot = one.getByText('Diese Seite lässt sich gerade nicht öffnen.');
  let loaded = 0;
  one.on('request', (r) => { if (r.resourceType() === 'document') loaded += 1; });
  await one.getByTestId('chat-text').fill('Welche Belege fehlen im');

  // Im Funkloch lädt sie sich nicht neu, sonst stünde die Fehlerseite des Browsers da.
  await one.route(`${base}**`, (route) => route.abort());
  await toReceipts();
  await cannot.waitFor();
  assert.equal(loaded, 0);
  await one.unroute(`${base}**`);

  await stage.update();
  await toReceipts();
  await one.locator('app-show-button button').first().waitFor();
  assert.equal(new URL(one.url()).pathname, '/app/belege');
  assert.equal(loaded, 1);
  assert.notEqual(await script(), first);
  await one.getByTestId('nav-toggle').click();
  await openChat(one);
  assert.equal(await one.getByTestId('chat-text').inputValue(), 'Welche Belege fehlen im', 'Das Angefangene bleibt.');

  // Auch das iPhone kommt nach dem Entfernen nicht mehr hinein. Die Handys der anderen Tests stehen noch daneben.
  for (let left = await computer.getByTestId('phone').count(); left > 0; left -= 1) {
    await computer.getByTestId('phone-remove').first().click();
    await computer.getByTestId('confirm-ok').click();
    await computer.waitForFunction((n) => document.querySelectorAll('[data-testid="phone"]').length === n, left - 1);
  }
  await one.goto(base);
  await one.getByRole('heading', { name: 'Dein Rechner antwortet nicht' }).waitFor();
  await end();
});

test('antwortet der Server im Aufbau nicht, nennt das Protokoll die offene Anfrage', { skip: process.platform === 'win32' }, async (t) => {
  const told: string[] = [];
  t.mock.method(console, 'log', (text: string) => { told.push(text); });
  await assert.rejects(phoneStage({ silentPath: '/uebersicht', patience: 8000, slow: 4000 }), (error: Error) => {
    assert.match(error.message, /^Im Aufbau gescheitert nach \S+ s: Übersicht laden\. page\.goto: Timeout 8000ms/);
    assert.match(error.message, /^Rechner: Last \d+ %/m);
    assert.match(error.message, /^Rechner: am meisten beschäftigt: .*unser Server/m);
    assert.match(error.message, /^Server: \/uebersicht direkt aus Node: keine Antwort/m);
    // Der Server lebt und meldet sich, nur diese Anfrage bleibt liegen.
    assert.match(error.message, /^Server: letzte Meldung vor [0-3]\.\d s/m);
    assert.match(error.message, /^Server: offene Anfragen: .*GET \/uebersicht seit/m);
    assert.match(error.message, /^Browser: wartet auf: GET \/uebersicht seit/m);
    return true;
  });
  // Schon vorher steht es im Protokoll, auch wenn der Schritt am Ende doch noch gelingt.
  const early = told.find((text) => text.startsWith('AUFBAU Übersicht laden dauert schon 4.0 s'));
  assert.match(early ?? '', /^Browser: wartet auf: GET \/uebersicht seit/m);
  assert.doesNotMatch([...told].join('\n'), /[?#]\S*[A-Za-z0-9_-]{20}/, 'Kein Schlüssel im Protokoll.');
});
