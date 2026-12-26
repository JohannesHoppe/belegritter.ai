/** Unterbrechungen am echten Lexware, im Testkonto: Antwort verloren, keine Verbindung, Stopp mitten in Anfrage und Klick. Danach steht alles genau einmal da. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { Live, watchedApi } from '../../src/server/live.ts';
import { LexwareWindow } from '../../src/server/lexwareWindow.ts';
import { Workbench, type Tools } from '../../src/server/workbench.ts';
import { parseSettings } from '../../src/settings.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { PermissionStore } from '../../src/storage/permissionStore.ts';
import { dayOf } from '../../src/core/day.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';

type Fault = 'antwort-verloren' | 'haengt';
const live = new Live(), logbook = new Logbook(':memory:'), told: string[] = [], stamp = dayOf().replaceAll('-', '') + String(Date.now() % 100_000);
live.tell = (text) => { told.push(text); console.log(`# ${text}`); };
let shown = 0;
live.subscribe(() => { for (const s of live.activity.steps.filter((x) => x.id > shown)) { shown = s.id; console.log(`${s.at.slice(11, 19)} ${s.channel}: ${s.text}`); } });
logbook.beforeWriting = () => live.mayContinue();
const window = new LexwareWindow(parseSettings(['--testkonto', '--unsichtbar']), live);
let fault: Fault | undefined, reached = 0, plain: PublicApi, workbench: Workbench;

/** Steht zwischen Belegritter und Lexware und stört beim Schreiben genau einmal, was verlangt ist. Lexware selbst bekommt jede Anfrage unverändert. */
const between = createServer((req, res) => {
  const parts: Buffer[] = [];
  req.on('data', (d: Buffer) => parts.push(d)).on('end', async () => {
    const headers = Object.fromEntries(['authorization', 'accept', 'content-type'].flatMap((n) => (typeof req.headers[n] === 'string' ? [[n, req.headers[n]]] : [])));
    try {
      const answer = await fetch(`https://api.lexware.io/v1${req.url}`, { method: req.method!, headers, ...(parts.length > 0 ? { body: Buffer.concat(parts) } : {}) }), body = Buffer.from(await answer.arrayBuffer());
      if (req.method !== 'GET') {
        reached++;
        const now = fault;
        fault = undefined;
        if (now === 'antwort-verloren') return req.socket.destroy();
        if (now === 'haengt') return;
      }
      res.writeHead(answer.status, { 'content-type': answer.headers.get('content-type') ?? 'application/json' }).end(body);
    } catch { req.socket.destroy(); }
  });
});

before(async () => {
  await new Promise<void>((resolve) => between.listen(0, '127.0.0.1', resolve));
  plain = await openTestAccount();
  const api = await openTestAccount({ baseUrl: `http://127.0.0.1:${(between.address() as AddressInfo).port}`, signal: () => live.signal });
  const permissions = new PermissionStore(':memory:');
  permissions.set((await plain.get<{ organizationId: string }>('/profile')).organizationId, true);
  workbench = new Workbench({ live, logbook, permissions, api: watchedApi(api, live), inbox: '', page: () => window.page(), today: () => dayOf(), checkReading: () => {}, rules: { list: () => [] }, questions: { open: () => [], left: () => [] } } as unknown as Tools);
  await workbench.start();
});
after(async () => { await window.close(); between.closeAllConnections(); between.close(); logbook.close(); });

const until = async (done: () => boolean) => { for (const end = Date.now() + 60_000; !done(); await new Promise((r) => setTimeout(r, 20))) if (Date.now() > end) throw new Error('Das kam nie.'); };
const add = async (name: string) => { const plan = await workbench.planNewContact({ name, role: 'customer' }, { address: { street: 'Burgweg 3', zip: '12345', city: 'Musterstadt' } }); assert.ok(!('exists' in plan)); return workbench.saveContact(plan); };
const inLexware = async (name: string) => (await plain.get<{ totalElements: number }>(`/contacts?name=${encodeURIComponent(name)}`)).totalElements;

test('die Antwort geht verloren: Der Kontakt steht genau einmal da', async () => {
  const name = `Burg Antwortlos ${stamp}`, before = reached;
  fault = 'antwort-verloren';
  assert.ok(await add(name));
  assert.deepEqual([await inLexware(name), reached - before, logbook.list().at(-1)!.outcome], [1, 1, 'done']);
});

test('Stopp mitten in der Anfrage, dann Weiter: Der Entwurf steht genau einmal da', async () => {
  const name = `Burg Mittendrin ${stamp}`, id = await add(name), before = reached;
  const { draft } = await workbench.proposeSales({ kind: 'quotation', customer: name, items: [{ name: 'Workshop', quantity: 1, unit: 'Tag', unitCents: 120_000 }] }, 'Angebot');
  fault = 'haengt';
  const made = workbench.createSales(draft);
  await until(() => reached > before);
  live.pause();
  await new Promise((r) => setTimeout(r, 1500));
  live.resume();
  await made;
  const { content } = await plain.get<{ content: { contactId?: string }[] }>('/voucherlist?voucherType=quotation&voucherStatus=draft&size=50&sort=createdDate,DESC');
  assert.deepEqual([content.filter((v) => v.contactId === id).length, reached - before, logbook.list().at(-1)!.outcome], [1, 1, 'done']);
  assert.ok(told.some((s) => /ist in Lexware angekommen/.test(s)), told.join('\n'));
});

test('Stopp mitten im Fenster, dann Weiter: Der Kontakt liegt danach im Archiv', async () => {
  const name = `Burg Fensterlos ${stamp}`, id = await add(name), known = logbook.list().length;
  let card = (await workbench.contactCards()).find((c) => c.id === id);
  for (const end = Date.now() + 60_000; !card && Date.now() < end;) { await new Promise((r) => setTimeout(r, 3000)); card = (await workbench.contactCards()).find((c) => c.id === id); }
  assert.ok(card);
  // Einmal beim Suchen im Fenster, einmal gleich nach dem Klick.
  for (const [back, at] of [[false, () => live.activity.steps.some((s) => s.state === 'running' && /ins Archiv/.test(s.text))], [true, () => logbook.list().length > known + 1]] as const) {
    const moved = workbench.archiveContacts([card], back);
    await until(at);
    if (!back) await new Promise((r) => setTimeout(r, 1500));
    const began = Date.now();
    live.pause();
    await new Promise((r) => setTimeout(r, 4000));
    const stood = live.activity.steps.at(-1)?.text;
    live.resume();
    assert.deepEqual(await moved, { done: 1 }, `${stood}, ${Date.now() - began} ms`);
    assert.equal((await plain.get<{ archived: boolean }>(`/contacts/${id}`)).archived, !back);
  }
});

test('das Fenster verliert das Internet: Belegritter wartet und macht dann weiter', async () => {
  const name = `Burg Funkloch ${stamp}`, id = await add(name), page = await window.page();
  let card = (await workbench.contactCards()).find((c) => c.id === id);
  for (const end = Date.now() + 60_000; !card && Date.now() < end;) { await new Promise((r) => setTimeout(r, 3000)); card = (await workbench.contactCards()).find((c) => c.id === id); }
  assert.ok(card);
  await page.context().setOffline(true);
  const moved = workbench.archiveContacts([card], false);
  setTimeout(() => { void page.context().setOffline(false); }, 3000);
  assert.deepEqual(await moved, { done: 1 });
  assert.equal((await plain.get<{ archived: boolean }>(`/contacts/${id}`)).archived, true);
});
