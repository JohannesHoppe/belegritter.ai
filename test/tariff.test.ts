import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openBrowser } from '../src/browser.ts';
import { storedTariff, tariffFrom, tariffIsStale, tariffWarning } from '../src/core/tariff.ts';
import { readTariff } from '../src/lexware/tariff.ts';
import type { PublicApi } from '../src/lexware/publicApi.ts';
import { Live } from '../src/server/live.ts';
import { Workbench } from '../src/server/workbench.ts';
import { Logbook } from '../src/storage/logbook.ts';
import { PermissionStore } from '../src/storage/permissionStore.ts';
import { QuestionStore } from '../src/storage/questionStore.ts';
import { RuleStore } from '../src/storage/ruleStore.ts';
import { TextStore } from '../src/storage/textStore.ts';
import { OwnStore } from '../src/storage/ownStore.ts';

test('die Funktionen des Vertrags entscheiden, sonst der Name', () => {
  assert.equal(tariffFrom('Lexware Office M', ['INVOICING'])?.enough, false);
  assert.equal(tariffFrom('Ein alter Name', ['INVOICING', 'PUBLIC_API'])?.enough, true);
  assert.deepEqual(['Lexware Office XL', 'Lexware Office L', 'Lexware Office S', 'Lexware Office (Testphase)', 'Ein alter Name'].map((n) => tariffFrom(n)?.enough), [true, false, false, true, undefined]);
  assert.match(tariffWarning(tariffFrom('Lexware Office M')!), /Version XL.*„Lexware Office M“/);
});

test('eine passende Version gilt einen Monat, die Testphase einen Tag, eine zu kleine nie', () => {
  const stored = (name: string) => ({ organizationId: 'burg', readOn: '2026-12-20', tariff: tariffFrom(name)! });
  const stale = (name: string) => ['2026-12-19', '2026-12-20', '2026-12-21', '2027-01-19'].map((day) => tariffIsStale(stored(name), day));
  assert.deepEqual(stale('XL'), [true, false, false, true]);
  assert.deepEqual(stale('Testphase'), [true, false, true, true]);
  assert.deepEqual(stale('M'), [true, true, true, true]);
  assert.equal(tariffIsStale(undefined, '2026-12-20'), true);
  const store = new OwnStore(':memory:', 'tariff');
  store.own = JSON.stringify(stored('M'));
  assert.deepEqual(storedTariff(store.own, 'burg'), stored('M'));
  for (const [text, id] of [[store.own, 'turm'], ['{', 'burg'], ['null', 'burg'], ['{"organizationId":"burg"}', 'burg']] as const) assert.equal(storedTariff(text, id), undefined);
  store.close();
});

test('liest die Version unter „Mein Vertrag“, auch wenn Name und Funktionen spät kommen', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-')), browser = await openBrowser({ visible: false, profileDir: dir });
  t.after(async () => { await browser.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5 }); });
  const page = browser.context.pages()[0]!;
  let name = '', features: string[] | undefined;
  await page.route('**/*', (r) => (r.request().url().endsWith('/subscription/v1')
    ? r.fulfill(features ? { json: { businessFeatures: features } } : { status: 500, body: '' })
    : r.fulfill({ contentType: 'text/html; charset=utf-8', body: `<h1>Mein Vertrag</h1><h6>Aktueller Vertrag</h6><div class="ContractItemsGrid-container"><span id="n"></span><span>bis 23.01.2027</span></div>
<script>setTimeout(() => { n.innerHTML = '${name}&nbsp; '; }, 600); setTimeout(() => fetch('/subscription/pactum-rest/subscription/v1'), 900);</script>` })));
  const read = (n: string, f?: string[]) => { name = n; features = f; return readTariff(page); };
  assert.deepEqual(await read('Lexware Office M', ['INVOICING']), { name: 'Lexware Office M', enough: false, trial: false });
  assert.deepEqual(await read('Lexware Office (Testphase)', ['PUBLIC_API']), { name: 'Lexware Office (Testphase)', enough: true, trial: true });
  assert.equal((await read('Lexware Office XL')).enough, true, 'ohne Liste der Funktionen zählt der Name');
  await assert.rejects(read('Ein alter Name'), /Mein Vertrag/, 'was unklar ist, gilt weder als passend noch als zu klein');
});

test('der Hinweis bleibt über einen Neustart, bis Lexware die passende Version zeigt', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-')), browser = await openBrowser({ visible: false, profileDir: dir });
  t.after(async () => { await browser.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5 }); });
  const page = browser.context.pages()[0]!;
  let version = 'M';
  await page.route('**/*', (r) => (r.request().url().endsWith('/subscription/v1')
    ? r.fulfill({ json: { businessFeatures: version === 'XL' ? ['PUBLIC_API'] : [] } })
    : r.fulfill({ contentType: 'text/html; charset=utf-8', body: `<h1>Burg Zinne</h1><div class="ContractItemsGrid-container"><span>Lexware Office ${version}</span></div><script>if (location.pathname.startsWith('/subscription')) fetch('/subscription/pactum-rest/subscription/v1')</script>` })));
  const tariff = new OwnStore(':memory:', 'tariff'), api = { get: async (path: string) => (path === '/profile' ? { companyName: 'Burg Zinne', organizationId: 'burg' } : { content: [], last: true, totalPages: 1 }) } as unknown as PublicApi;
  const open = async () => {
    const workbench = new Workbench({ live: new Live(), api, inbox: dir, rules: new RuleStore(':memory:'), questions: new QuestionStore(':memory:'), texts: new TextStore(':memory:'), logbook: new Logbook(':memory:'), permissions: new PermissionStore(':memory:'), tariff, today: () => '2026-12-27', page: async () => page,
      readFile: () => Promise.reject(new Error('Hier wird nichts gelesen.')), adaptTexts: async () => ({ left: [] }), checkReading: () => {}, loadReading: async () => {} });
    await workbench.start();
    return workbench;
  };
  const first = await open();
  assert.equal(first.overview().tariff, undefined, 'vor dem ersten Blick behauptet er nichts');
  await first.begin({ job: 'signIn' });
  assert.match(first.overview().tariff ?? '', /„Lexware Office M“/);
  await first.begin({ job: 'checkTariff' });
  assert.ok(first.overview().tariff, 'Nachsehen allein löst nichts');
  const second = await open();
  assert.ok(second.overview().tariff, 'auch nach einem Neustart');
  version = 'XL';
  await second.begin({ job: 'checkTariff' });
  assert.equal(second.overview().tariff, undefined);
  tariff.close();
});
