import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contactFactsIn, meansContact, type ContactFacts } from '../src/core/contactFacts.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
import { planEdit, planNew, saveContact } from '../src/lexware/editContact.ts';
import { LexwareError } from '../src/lexware/publicApi.ts';
import { Logbook } from '../src/storage/logbook.ts';

test('E-Mail, Telefon und Anschrift stehen Zeichen für Zeichen so da, wie der Nutzer sie nannte', () => {
  const cases: [string, ReturnType<typeof meansContact>, ContactFacts][] = [
    ['Die Schmiede Amboss hat eine neue E-Mail-Adresse: post@amboss.example', 'editContact', { email: 'post@amboss.example' }],
    ['Burg Zinne ist umgezogen, neue Adresse: Am Wall 3a, 12345 Zinnstadt', 'editContact', { address: { street: 'Am Wall 3a', zip: '12345', city: 'Zinnstadt' } }],
    ['Burg Zinne sitzt jetzt in Mühlweg 5, 12345 Bad Zinnau am Berg', 'editContact', { address: { street: 'Mühlweg 5', zip: '12345', city: 'Bad Zinnau am Berg' } }],
    ['Die Adresse der Mühle ändert sich, Anschrift Burgweg 3, 12345 Musterstadt.', 'editContact', { address: { street: 'Burgweg 3', zip: '12345', city: 'Musterstadt' } }],
    ['Die Mühle ist umgezogen nach An der Burg 7 in 54321 Turmau.', 'editContact', { address: { street: 'An der Burg 7', zip: '54321', city: 'Turmau' } }],
    ['Leg die Burgtor GmbH, Hauptstr. 5, 12345 Musterstadt, post@burgtor.example als Kunden an', 'addContact', { email: 'post@burgtor.example', address: { street: 'Hauptstr. 5', zip: '12345', city: 'Musterstadt' } }],
    ['Leg die Burgtor GmbH, Hauptstr. 5, 12345 Musterstadt an, sie ist Lieferant', 'addContact', { address: { street: 'Hauptstr. 5', zip: '12345', city: 'Musterstadt' } }],
    ['Leg die Mühle 63599 GmbH, Burgweg 3, 12345 Musterstadt, als neuen Kunden an', 'addContact', { address: { street: 'Burgweg 3', zip: '12345', city: 'Musterstadt' } }],
    ['Die Rechnungsadresse der Mühle ist jetzt Straße des 17. Juni 5, 12345 Turmau', 'editContact', { address: { street: 'Straße des 17. Juni 5', zip: '12345', city: 'Turmau' } }],
    ['Die Handynummer von Burg Zinne ist 0151 000 11 22', 'editContact', { phone: { number: '0151 000 11 22', mobile: true } }],
    ['Telefon der Schmiede: +49 351 0000-12', 'editContact', { phone: { number: '+49 351 0000-12', mobile: false } }],
    ['Turmfunk hat eine neue Anschrift', 'editContact', {}],
  ];
  for (const [text, command, facts] of cases) assert.deepEqual([meansContact(text), contactFactsIn(text)], [command, facts], text);
  for (const text of ['Schick die Rechnung an post@amboss.example', 'Auf RE-1007 stimmt die Adresse nicht, richtig ist Am Wall 3, 12345 Zinnstadt', 'Welche Adresse hat die Mühle?', 'Leg den Lieferanten Rabenpost ins Archiv', 'Merk dir: Der Kunde ist per Handy unter 0151 0001122 erreichbar', 'Leg ein Angebot für den Kunden Mühle an']) assert.equal(meansContact(text), undefined, text);
});

interface Full { id: string; version: number; archived: boolean; [more: string]: unknown }
const amboss = (more: object = {}): Full => ({ id: 'k1', version: 3, archived: false, roles: { customer: { number: 10001 } }, company: { name: 'Schmiede Amboss GmbH' }, emailAddresses: { office: ['alt@amboss.example'] }, note: 'Bleibt.', ...more });
/** `fail` wirft nach dem Schreiben: Dann kam nur die Antwort nicht an. */
function lexware(contacts: Full[], fail?: Error, before = false) {
  const sent: string[] = [];
  const write = (contact: Full) => { sent.push(JSON.stringify(contact)); if (fail && before) throw fail; contacts.splice(0, contacts.length, ...contacts.filter((c) => c.id !== contact.id), contact); if (fail) throw fail; return { id: contact.id }; };
  return {
    sent, contacts,
    get: async <T>(path: string) => (path.startsWith('/contacts?') ? { content: contacts, last: true } : structuredClone(contacts.find((c) => path === `/contacts/${c.id}`))) as T,
    put: async <T>(_path: string, body: unknown) => write({ ...(body as Full), version: (body as Full).version + 1 }) as T,
    post: async <T>(_path: string, body: unknown) => write({ ...(body as Full), id: 'neu', archived: false }) as T,
  };
}
const user = { kind: 'user', device: 'desktop' } as const;

test('ändert nur das Genannte und schickt alles andere unverändert zurück', async () => {
  const api = lexware([amboss({ company: { name: 'Schmiede Amboss GmbH', contactPersons: [{ firstName: 'Zita', lastName: 'Zinne', emailAddress: 'zita@amboss.example' }] }, addresses: { billing: [{ street: 'Alt 1', zip: '11111', city: 'Altstadt', countryCode: 'AT' }], shipping: [{ street: 'Lager 2', zip: '11111', city: 'Altstadt', countryCode: 'AT' }] } })]), logbook = new Logbook(':memory:');
  const plan = await planEdit(api, 'k1', { email: 'neu@amboss.example', address: { street: 'Neu 3', zip: '22222', city: 'Neustadt' } });
  assert.deepEqual(plan.changes, ['E-Mail: neu@amboss.example (bisher alt@amboss.example)', 'Rechnungsadresse: Neu 3, 22222 Neustadt, AT (bisher Alt 1, 11111 Altstadt, AT)']);
  assert.deepEqual(plan.hints, ['Bei der Ansprechperson Zita Zinne bleibt zita@amboss.example stehen.', 'Die Lieferadresse bleibt: Lager 2, 11111 Altstadt, AT']);
  assert.deepEqual(api.sent, [], 'vor dem Ja nichts');
  assert.equal((await saveContact(api, logbook, plan, user)).outcome, 'done');
  const [now] = api.contacts;
  assert.deepEqual([now!.version, now!.note, now!.emailAddresses, (now!.addresses as { shipping: object[] }).shipping.length], [4, 'Bleibt.', { office: ['neu@amboss.example'] }, 1]);
  assert.match(showEntry(logbook.list()[0]!), /Kontakt geändert: E-Mail: neu@amboss\.example/);
  assert.deepEqual((await planEdit(api, 'k1', { email: 'NEU@amboss.example' })).changes, []);
  logbook.close();
});

test('eine Handynummer verdrängt keine Festnetznummer, und bei mehreren Angaben einer Art hält er an', async () => {
  const plan = await planEdit(lexware([amboss({ phoneNumbers: { business: ['0351 1'] } })]), 'k1', { phone: { number: '0151 2', mobile: true } });
  assert.deepEqual([(plan.body as Full).phoneNumbers, plan.changes], [{ business: ['0351 1'], mobile: ['0151 2'] }, ['Handy: 0151 2']]);
  for (const more of [{ emailAddresses: { business: ['a@b.example', 'c@d.example'] } }, { phoneNumbers: { fax: ['1', '2'] } }, { addresses: { shipping: [{ countryCode: 'DE' }, { countryCode: 'DE' }] } }, { company: { name: 'x', contactPersons: [{ lastName: 'a' }, { lastName: 'b' }] } }]) await assert.rejects(planEdit(lexware([amboss(more)]), 'k1', { email: 'x@y.example' }), /mehrere/);
});

test('ein neuer Kontakt entsteht genau einmal, auch wenn die Antwort verloren geht', async () => {
  const logbook = new Logbook(':memory:'), lost = lexware([], new Error('fetch failed'));
  assert.ok('exists' in await planNew(lexware([amboss({ archived: true })]), { name: 'Schmiede Amboss', role: 'customer' }, {}));
  const plan = await planNew(lost, { name: 'Zita Zinne', role: 'customer', person: { salutation: 'Frau' } }, { email: 'zita@zinne.example' });
  assert.ok(!('exists' in plan));
  assert.deepEqual([plan.changes, plan.body], [['Person: Zita Zinne, als Kunde', 'E-Mail: zita@zinne.example'], { version: 0, roles: { customer: {} }, person: { salutation: 'Frau', firstName: 'Zita', lastName: 'Zinne' }, emailAddresses: { business: ['zita@zinne.example'] } }]);
  assert.equal((await saveContact(lost, logbook, plan, user)).outcome, 'done');
  await assert.rejects(saveContact(lost, logbook, plan, user), /inzwischen schon/);
  assert.equal(lost.sent.length, 1);
  assert.equal((await saveContact(lexware([], new Error('fetch failed'), true), logbook, plan, user)).outcome, 'unclear');
  logbook.close();
});

test('was Lexware ablehnt, ist nicht gespeichert', async () => {
  const logbook = new Logbook(':memory:');
  for (const [message, detail] of [['Abgelehnt wegen version (invalid_value).', /an anderer Stelle geändert/], ['Abgelehnt wegen emailAddresses[0].emailAddress (invalid_email).', /für ungültig/]] as const) {
    const api = lexware([amboss()], new LexwareError(message, 406), true), result = await saveContact(api, logbook, await planEdit(api, 'k1', { email: 'x@y.example' }), user);
    assert.equal(result.outcome, 'failed');
    assert.match(result.detail, detail);
  }
  logbook.close();
});
