import { setTimeout as sleep } from 'node:timers/promises';
import type { Page } from 'playwright-core';
import type { ContactCard } from '../core/doubledContacts.ts';
import { NeverPressed } from '../core/neverPress.ts';
import { explain } from '../core/words.ts';
import type { Logbook, Trigger } from '../storage/logbook.ts';
import { all, contactName, type ListedContact, type Reader } from './readBooks.ts';
import { lookAgain, openLexware, unknown, type Assigned } from './transactions.ts';

/** Alle Kontakte, auch die im Archiv. */
export async function readContactCards(api: Reader): Promise<ContactCard[]> {
  return (await all<ListedContact>(api, '/contacts?size=250')).map((c) => {
    const { customer, vendor } = c.roles ?? {}, address = c.addresses?.billing?.[0], name = contactName(c);
    return {
      id: c.id, name, listed: c.person && !c.company ? [c.person.lastName, c.person.firstName].filter(Boolean).join(', ') : name, person: !c.company, archived: c.archived,
      ...(c.company?.contactPersons?.length ? { people: c.company.contactPersons.map((p) => [p.firstName, p.lastName].filter(Boolean).join(' ')).filter(Boolean) } : {}),
      number: String(customer?.number ?? vendor?.number ?? ''), roles: [...(customer ? ['customer' as const] : []), ...(vendor ? ['vendor' as const] : [])],
      ...(c.company?.vatRegistrationId ? { vatId: c.company.vatRegistrationId } : {}), ...(address?.zip ? { zip: address.zip } : {}), ...(address?.city ? { city: address.city } : {}),
    };
  });
}

/** Wie viele Belege an jedem Kontakt hängen, eigene und erfasste. */
export async function countDocuments(api: Reader, ids: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  for (const id of ids) counts.set(id, (await api.get<{ totalElements: number }>(`/voucherlist?voucherType=any&voucherStatus=any&contactId=${encodeURIComponent(id)}&size=1`)).totalElements);
  return counts;
}

/** Legt einen Kontakt ins Archiv oder holt ihn mit `back` zurück. Lexware fragt dabei nicht nach. Ob es geklappt hat, sagt die Public API. */
export async function archiveContact(page: Page, api: Reader, logbook: Logbook, { contact, back = false, trigger, reason, waitMs = 60_000 }: { contact: ContactCard; back?: boolean; trigger: Trigger; reason: string; waitMs?: number }): Promise<Assigned> {
  const { id, name, number, listed } = contact;
  const isArchived = async () => { const now = await api.get<ListedContact>(`/contacts/${encodeURIComponent(id)}`); return { archived: now.archived, name: contactName(now) }; };
  const before = await isArchived();
  if (before.name !== name) throw new Error(`Nicht geändert: Der Kontakt „${name}“ heißt inzwischen anders.`);
  if (before.archived !== back) return { outcome: 'done', detail: back ? 'Der Kontakt war schon zurück.' : 'Der Kontakt lag schon im Archiv.' };

  await openLexware(page, `/contacts/list?rowsPerPage=20&orderBy=name&order=asc&page=1&showArchived=${back}&query=${encodeURIComponent(number)}&tags=&contactType=contact`);
  // Die Zeilen tragen keine Kennung. Nummer und Name zusammen sind eindeutig.
  const rows = page.locator('tbody tr'), texts = () => rows.evaluateAll((list) => list.map((r) => [...r.querySelectorAll('td')].map((c) => (c.textContent ?? '').replace(/\s+/g, ' ').trim())));
  let at = -1;
  for (const end = Date.now() + 30_000; at < 0; await sleep(200)) {
    const fits = (await texts()).flatMap((cells, i) => (cells.includes(number) && cells.includes(listed.replace(/\s+/g, ' ').trim()) ? [i] : []));
    if (fits.length > 1) unknown('Kontakt mehrfach in der Liste');
    if (fits.length === 1) at = fits[0]!;
    else if (Date.now() > end) unknown('Kontakt nicht in der Liste');
  }
  const boxes = rows.locator('input[type=checkbox]');
  await rows.nth(at).locator('input[type=checkbox]').click({ timeout: 10_000 });
  const button = page.getByRole('button', { name: back ? 'Wiederherstellen' : 'Archivieren', exact: true });
  await button.waitFor({ timeout: 10_000 });
  const chosen = await boxes.evaluateAll((list) => list.flatMap((b, i) => ((b as HTMLInputElement).checked ? [i] : [])));
  if (chosen.length !== 1 || chosen[0] !== at || !(await texts())[at]?.includes(number)) unknown('Auswahl in der Kontaktliste');

  const entry = logbook.intend({ archiving: { id, name, number }, ...(back ? { back: true as const } : {}), subject: `${name}, Nr. ${number}`, trigger, reason });
  let result: Assigned = { outcome: 'unclear', detail: '' };
  try {
    await button.click({ timeout: 10_000 });
    result = await lookAgain(waitMs, back ? 'Der Kontakt liegt bisher noch im Archiv.' : 'Der Kontakt liegt bisher nicht im Archiv.', async () => ({ outcome: (await isArchived()).archived === back ? 'failed' : 'done', detail: '' }));
  } catch (error) { result = { outcome: error instanceof NeverPressed ? 'failed' : 'unclear', detail: explain(error) }; }
  return logbook.finish(entry, result);
}
