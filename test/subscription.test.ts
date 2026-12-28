import assert from 'node:assert/strict';
import { test } from 'node:test';
import { licenseState, storedLicense } from '../src/core/license.ts';
import type { PublicApi } from '../src/lexware/publicApi.ts';
import { Live } from '../src/server/live.ts';
import { Workbench } from '../src/server/workbench.ts';
import { Logbook } from '../src/storage/logbook.ts';
import { PermissionStore } from '../src/storage/permissionStore.ts';
import { QuestionStore } from '../src/storage/questionStore.ts';
import { RuleStore } from '../src/storage/ruleStore.ts';
import { TextStore } from '../src/storage/textStore.ts';
import { Subscription } from '../src/server/subscription.ts';
import { OwnStore } from '../src/storage/ownStore.ts';

const shop = 'https://abo.example.com';

test('30 Tage frei, in der letzten Woche mit Hinweis, danach ist Schluss', () => {
  const on = (today: string) => licenseState({ id: 'a', startedOn: '2027-01-01' }, today);
  assert.deepEqual(on('2027-01-01'), { kind: 'trial', daysLeft: 30, remind: false });
  assert.deepEqual(on('2027-01-23'), { kind: 'trial', daysLeft: 8, remind: false });
  assert.deepEqual(on('2027-01-24'), { kind: 'trial', daysLeft: 7, remind: true });
  assert.deepEqual(on('2027-01-30'), { kind: 'trial', daysLeft: 1, remind: true });
  assert.deepEqual(on('2027-01-31'), { kind: 'over', paidBefore: false });
  assert.deepEqual(on('2026-12-01'), { kind: 'trial', daysLeft: 30, remind: false }, 'eine verstellte Uhr verlängert nichts und sperrt nichts');
});

test('nach dem bezahlten Zeitraum bleibt eine Woche Luft', () => {
  const on = (today: string) => licenseState({ id: 'a', startedOn: '2027-01-01', ordered: true, paidUntil: '2027-03-01' }, today).kind;
  assert.deepEqual(['2027-02-15', '2027-03-01', '2027-03-08', '2027-03-09'].map(on), ['paid', 'paid', 'paid', 'over']);
});

test('fragt erst nach einer Bestellung, schickt nur die Nummer und fragt erst nach dem bezahlten Zeitraum wieder', async (t) => {
  const store = new OwnStore(':memory:', 'license'), asked: string[] = [];
  t.after(() => { store.close(); });
  let today = '2027-01-01', answer = () => Response.json({});
  const subscription = new Subscription({ store, shop, today: () => today, fetch: async (url) => { asked.push(String(url)); return answer(); } });
  const kind = () => subscription.state?.kind;
  assert.equal(kind(), 'trial');
  await subscription.refresh();
  assert.deepEqual(asked, []);

  const { id } = storedLicense(store.own)!;
  subscription.ordered();
  today = '2027-02-05';
  await subscription.refresh();
  assert.deepEqual(asked, [`${shop}/stand?id=${id}`]);
  assert.equal(kind(), 'over', 'bestellt, aber nicht bezahlt');
  assert.deepEqual([subscription.notice?.month, subscription.notice?.year, subscription.notice?.ordered], [`${shop}/monat?id=${id}`, `${shop}/jahr?id=${id}`, true]);

  answer = () => Response.json({ paidUntil: '2027-03-05' });
  await subscription.refresh();
  assert.equal(kind(), 'paid');
  await subscription.refresh();
  assert.equal(asked.length, 2, 'der Zeitraum ist bezahlt');

  today = '2027-03-06';
  answer = () => new Response('', { status: 503 });
  await assert.rejects(subscription.refresh(), /nicht nachsehen/);
  answer = () => { throw new TypeError('fetch failed'); };
  await assert.rejects(subscription.refresh(), /nicht nachsehen/, 'an Lexware liegt es nicht');
  assert.equal(kind(), 'paid', 'eine Störung sperrt niemanden sofort aus');
});

test('ohne Verkauf gibt es weder Testzeit noch Sperre', async () => {
  const store = { own: undefined as string | undefined };
  const subscription = new Subscription({ store, shop: undefined, today: () => '2027-01-01', fetch: () => { throw new Error('hier fragt niemand'); } });
  assert.equal(subscription.state, undefined);
  await subscription.refresh();
  assert.equal(store.own, undefined);
  subscription.ordered();
  assert.deepEqual([store.own, subscription.notice, subscription.over, subscription.news(), subscription.facts], [undefined, undefined, undefined, undefined, undefined]);
});

test('spricht eine Woche vorher, am letzten Tag und danach je einmal darüber', (t) => {
  const store = new OwnStore(':memory:', 'license');
  t.after(() => { store.close(); });
  let today = '2027-01-01';
  const subscription = new Subscription({ store, shop, today: () => today }), said: [string, string][] = [];
  for (; today < '2027-02-04'; today = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10)) { const news = subscription.news(); if (news) said.push([today, news]); }
  assert.deepEqual(said.map(([day]) => day), ['2027-01-24', '2027-01-30', '2027-01-31']);
  assert.match(said[0]![1], /noch 7 Tage kostenlos.*9 € im Monat oder 90 € im Jahr.*musst du nichts tun/);
  assert.match(said[2]![1], /Testtage sind vorbei.*Regeln und das Logbuch/);
});

test('nach der Testzeit nimmt er keine Arbeit an, bis bezahlt ist, und zeigt weiter Regeln und Logbuch', async (t) => {
  const store = new OwnStore(':memory:', 'license'), live = new Live();
  t.after(() => { store.close(); });
  let today = '2027-01-01', paid = {};
  const subscription = new Subscription({ store, shop, today: () => today, fetch: async () => Response.json(paid) });
  const api = { get: async (path: string) => (path === '/profile' ? { companyName: 'Burg Zinne', organizationId: 'burg' } : { content: [], last: true, totalPages: 1 }) } as unknown as PublicApi;
  const permissions = new PermissionStore(':memory:');
  const workbench = new Workbench({ live, api, inbox: '/gibt/es/nicht', rules: new RuleStore(':memory:'), questions: new QuestionStore(':memory:'), texts: new TextStore(':memory:'), logbook: new Logbook(':memory:'), permissions, subscription, today: () => today,
    page: () => Promise.reject(new Error('kein Fenster')), readFile: () => Promise.reject(new Error('kein Beleg')), adaptTexts: async () => ({ left: [] }), checkReading: () => {}, loadReading: async () => {} });
  await workbench.start();
  workbench.setMode({ mode: 'work' });
  assert.equal(workbench.overview().subscription, undefined);
  assert.equal((await workbench.begin({ job: 'readMonth', month: '2026-12' })).ok, true);

  today = '2027-02-01';
  assert.equal(workbench.overview().subscription?.over, true);
  assert.throws(() => workbench.begin({ job: 'readMonth', month: '2026-12' }), /Testtage sind vorbei/);
  await assert.rejects(async () => workbench.createSales('entwurf'), /Testtage sind vorbei/);
  assert.deepEqual([workbench.rules(), workbench.log()], [[], []]);

  workbench.orderedSubscription();
  assert.match((await workbench.begin({ job: 'checkSubscription' })).text, /noch nicht angekommen/);
  paid = { paidUntil: '2027-03-01' };
  assert.match((await workbench.begin({ job: 'checkSubscription' })).text, /dein Abo ist bezahlt/);
  assert.equal(workbench.overview().subscription, undefined);
  assert.equal((await workbench.begin({ job: 'readMonth', month: '2026-12' })).ok, true);
});
