import { repeated, type Contact } from './books.ts';
import { companyKey } from './rules.ts';

export interface ContactCard extends Contact {
  /** Ansprechpartner einer Firma. */ people?: string[];
  /** Wie die Kontaktliste in Lexware ihn nennt, Personen mit dem Nachnamen zuerst. */ listed: string; /** So steht sie in der Kontaktliste, bei Kunden die Kundennummer. */ number: string;
  roles: ('customer' | 'vendor')[]; person: boolean; zip?: string; city?: string; archived: boolean;
}
/** Von gleichen Kontakten bleibt `keep`. `apart` sind solche mit einer Rolle, die `keep` fehlt: einmal Kunde, einmal Lieferant ist keine Dublette. */
export interface ContactPlan { keep: ContactCard; archive: ContactCard[]; apart: ContactCard[] }

/** Unter Sammelkontakten liegen Belege verschiedener Firmen. Lexware bringt sie mit. */
export const isCollective = (c: Pick<Contact, 'name'>): boolean => /^sammel(?:lieferant|kunde)/i.test(c.name);

/** Kontakte mit gleicher Umsatzsteuer-ID oder gleichem Namen. Zwei Menschen gleichen Namens an verschiedenen Orten sind zwei Menschen. */
export function doubledContacts(cards: ContactCard[]): ContactCard[][] {
  const own = cards.filter((c) => !c.archived && !isCollective(c)), used = new Set<string>();
  const byName = (c: ContactCard) => { const key = companyKey(c.name); return key && [key, ...(c.person ? [c.zip ?? ''] : [])].join('|'); };
  return [...repeated(own, (c) => c.vatId?.replace(/\s/g, '').toUpperCase()), ...repeated(own, byName)].flatMap((group) => {
    const left = group.filter((c) => !used.has(c.id));
    if (left.length < 2) return [];
    for (const c of left) used.add(c.id);
    return [left];
  });
}

/** Es bleibt der Kontakt mit den meisten Belegen, bei Gleichstand der ältere. Wer Kunde und Lieferant zugleich ist, geht vor. */
export function planArchive(group: ContactCard[], documents: Map<string, number>): ContactPlan {
  const count = (c: ContactCard) => documents.get(c.id) ?? 0;
  const [keep, ...rest] = group.toSorted((a, b) => b.roles.length - a.roles.length || count(b) - count(a) || a.number.localeCompare(b.number, 'de', { numeric: true }));
  const covered = (c: ContactCard) => c.roles.every((r) => keep!.roles.includes(r));
  return { keep: keep!, archive: rest.filter(covered), apart: rest.filter((c) => !covered(c)) };
}

const contact = /(?<!\p{L})(?:kontakt|kunde|lieferant)/iu, archive = /archiv/iu;
const notNow = /(?<!\p{L})(?:regel|merk|notier|warum|wieso|beleg|rechnung|angebot)/iu;
/** Will der Nutzer einen Kontakt aus dem Archiv zurück? */
export const wantsContactBack = (text: string): boolean => /aus dem archiv|wiederherstell|reaktivier|stell .* wieder her|wieder aus dem/iu.test(text);
/** Kleine Modelle halten „doppelt“ für doppelte Belege oder Zahlungen. */
export const meansArchive = (text: string): boolean => !text.trim().endsWith('?') && !notNow.test(text) && ((contact.test(text) && (archive.test(text) || wantsContactBack(text) || /doppelt/iu.test(text))) || /(?<!\p{L})archivier/iu.test(text) || /aus dem archiv/iu.test(text));
