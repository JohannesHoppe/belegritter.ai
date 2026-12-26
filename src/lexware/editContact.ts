import type { ContactCard } from '../core/doubledContacts.ts';
import type { ContactFacts } from '../core/contactFacts.ts';
import { companyKey } from '../core/rules.ts';
import { explain } from '../core/words.ts';
import type { Logbook, Trigger } from '../storage/logbook.ts';
import type { Booked } from './bookVoucher.ts';
import { readContactCards } from './contacts.ts';
import { certainlyNot, type PublicApi } from './publicApi.ts';
import { contactName, type ListedContact } from './readBooks.ts';

type Lists = Record<string, string[] | undefined>;
interface Address { supplement?: string; street?: string; zip?: string; city?: string; countryCode: string }
/** Ein Kontakt, wie die Public API ihn liefert. Beim Ändern geht alles zurück, auch was Belegritter nicht kennt. */
interface FullContact extends Omit<ListedContact, 'addresses' | 'company'> { version: number; company?: { name: string; contactPersons?: { firstName?: string; lastName: string; emailAddress?: string }[] }; addresses?: { billing?: Address[]; shipping?: Address[] }; emailAddresses?: Lists; phoneNumbers?: Lists }

/** Was mit einem Kontakt geschehen soll. `body` ist der ganze Kontakt danach. Ohne `id` entsteht ein neuer. */
export interface ContactEdit { id?: string; name: string; /** Für den Nutzer, etwa „E-Mail: neu@… (bisher alt@…)“. */ changes: string[]; /** Was unverändert bleibt und leicht übersehen wird. */ hints: string[]; body: object }
export interface NewContact { name: string; role: 'customer' | 'vendor'; person?: { salutation?: string } }

const place = (a: Partial<Address>) => [a.supplement, a.street, [a.zip, a.city].filter(Boolean).join(' '), a.countryCode && a.countryCode !== 'DE' ? a.countryCode : ''].filter(Boolean).join(', ');
const line = (what: string, now: string, before?: string) => `${what}: ${now}${before ? ` (bisher ${before})` : ''}`;
const tooMany = (what: string) => new Error(`An diesem Kontakt stehen mehrere ${what} derselben Art. Dann lässt Lexware mich nichts daran ändern. Mach das bitte selbst in Lexware.`);

/** Gibt es genau eine Angabe, ist sie gemeint, gleich welcher Art. Sonst kommt die neue zu den geschäftlichen. */
function exchange(lists: Lists | undefined, kind: string, value: string): { lists: Lists; before?: string } {
  const used = Object.entries(lists ?? {}).filter(([, v]) => v?.length), [only] = used, at = used.length === 1 && kind !== 'mobile' ? only![0] : kind;
  const before = lists?.[at]?.[0];
  return { lists: { ...lists, [at]: [value] }, ...(before ? { before } : {}) };
}

/** Trägt die Angaben ein und nennt, was sich dadurch ändert. */
function withFacts<T extends Partial<FullContact>>(contact: T, { email, phone, address }: ContactFacts): { body: T; changes: string[] } {
  const body = { ...contact }, changes: string[] = [];
  if (email) {
    const { lists, before } = exchange(contact.emailAddresses, 'business', email);
    if (before?.toLowerCase() !== email.toLowerCase()) { body.emailAddresses = lists; changes.push(line('E-Mail', email, before)); }
  }
  if (phone) {
    const { lists, before } = exchange(contact.phoneNumbers, phone.mobile ? 'mobile' : 'business', phone.number);
    if (before !== phone.number) { body.phoneNumbers = lists; changes.push(line(phone.mobile ? 'Handy' : 'Telefon', phone.number, before)); }
  }
  if (address) {
    const old = contact.addresses?.billing?.[0], next = { ...address, countryCode: old?.countryCode ?? 'DE' };
    if (!old || place(old) !== place(next)) { body.addresses = { ...contact.addresses, billing: [next] }; changes.push(line('Rechnungsadresse', place(next), old && place(old))); }
  }
  return { body, changes };
}

/** Liest nur. Ohne `changes` steht alles schon so da. */
export async function planEdit(api: Pick<PublicApi, 'get'>, id: string, facts: ContactFacts): Promise<ContactEdit> {
  const contact = await api.get<FullContact>(`/contacts/${encodeURIComponent(id)}`), people = contact.company?.contactPersons ?? [];
  const many = (lists?: Lists) => Object.values(lists ?? {}).some((v) => (v?.length ?? 0) > 1);
  // Mit mehreren Einträgen einer Art lehnt die Public API jede Änderung ab.
  if (many(contact.emailAddresses)) throw tooMany('E-Mail-Adressen');
  if (many(contact.phoneNumbers)) throw tooMany('Rufnummern');
  if ([contact.addresses?.billing, contact.addresses?.shipping].some((a) => (a?.length ?? 0) > 1)) throw tooMany('Adressen');
  if (people.length > 1) throw tooMany('Ansprechpartner');
  const { body, changes } = withFacts(contact, facts), [person] = people, shipping = contact.addresses?.shipping?.[0];
  const hints = [
    facts.email && person?.emailAddress && person.emailAddress !== facts.email ? `Bei der Ansprechperson ${[person.firstName, person.lastName].filter(Boolean).join(' ')} bleibt ${person.emailAddress} stehen.` : '',
    facts.address && shipping ? `Die Lieferadresse bleibt: ${place(shipping)}` : '',
  ].filter(Boolean);
  return { id, name: contactName(contact), changes, hints, body };
}

/** Gibt es den Namen schon, auch im Archiv, entstünde eine Dublette. */
/** Der Kontakt mit diesem Namen, falls es ihn schon gibt. */
export const sameName = async (api: Pick<PublicApi, 'get'>, name: string): Promise<ContactCard | undefined> => (await readContactCards(api)).find((c) => companyKey(c.name) === companyKey(name));

export async function planNew(api: Pick<PublicApi, 'get'>, { name, role, person }: NewContact, facts: ContactFacts): Promise<ContactEdit | { exists: ContactCard }> {
  const exists = await sameName(api, name);
  if (exists) return { exists };
  const words = name.trim().split(/\s+/), lastName = words.at(-1)!, firstName = words.slice(0, -1).join(' ');
  const who = person ? { person: { ...(person.salutation ? { salutation: person.salutation } : {}), ...(firstName ? { firstName } : {}), lastName } } : { company: { name } };
  const { body, changes } = withFacts({ version: 0, roles: { [role]: {} }, ...who }, facts);
  return { name, changes: [`${person ? 'Person' : 'Firma'}: ${name}, als ${role === 'customer' ? 'Kunde' : 'Lieferant'}`, ...changes], hints: [], body };
}

/** Legt an oder ändert. Hat inzwischen jemand anderes den Kontakt geändert, lehnt Lexware wegen der alten `version` ab. */
export async function saveContact(api: Pick<PublicApi, 'get' | 'post' | 'put'>, logbook: Logbook, { id, name, changes, body }: ContactEdit, trigger: Trigger): Promise<Booked & { id?: string }> {
  if (!id && await sameName(api, name)) throw new Error(`Den Kontakt „${name}“ gibt es inzwischen schon.`);
  const entry = logbook.intend({ contactEdit: { ...(id ? { id, version: (body as { version: number }).version } : {}), name, changes }, subject: name, trigger, reason: id ? 'Du hast die neuen Angaben genannt.' : 'Du wolltest den Kontakt anlegen.' });
  const conclude = (outcome: Booked['outcome'], detail = '') => logbook.finish(entry, { entry, outcome, detail, ...(now ? { id: now } : {}) });
  let now = id;
  try {
    ({ id: now } = id ? await api.put<{ id: string }>(`/contacts/${encodeURIComponent(id)}`, body) : await api.post<{ id: string }>('/contacts', body));
  } catch (error) {
    if (certainlyNot(error)) return conclude('failed', /version/.test(explain(error)) ? 'Der Kontakt wurde gerade eben an anderer Stelle geändert. Sag es mir bitte noch einmal.' : /email/i.test(explain(error)) ? 'Lexware hält die E-Mail-Adresse für ungültig.' : explain(error));
    // Kam nur die Antwort nicht an, zeigt das Nachlesen, was gilt.
  }
  try {
    now ??= (await sameName(api, name))?.id;
    if (!now) return conclude('unclear', 'Ich sehe den Kontakt noch nicht. Sieh bitte in Lexware nach, bevor du es noch einmal versuchst.');
    const stands = await api.get<Record<string, unknown>>(`/contacts/${encodeURIComponent(now)}`), wanted = body as Record<string, unknown>;
    const missing = ['emailAddresses', 'phoneNumbers', 'addresses'].filter((k) => !holds(stands[k], wanted[k]));
    return missing.length === 0 ? conclude('done') : conclude('unclear', 'In Lexware steht nicht alles so da. Sieh dir den Kontakt dort bitte an.');
  } catch (error) { return conclude('unclear', `Nachsehen gescheitert: ${explain(error)}`); }
}

/** Steht alles Gewünschte auch da? Lexware ergänzt leere Felder. */
function holds(stands: unknown, wanted: unknown): boolean {
  if (wanted === undefined || wanted === '') return true;
  if (typeof wanted !== 'object' || wanted === null) return stands === wanted;
  return typeof stands === 'object' && stands !== null && Object.entries(wanted).every(([k, v]) => holds((stands as Record<string, unknown>)[k], v));
}
