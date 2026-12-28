import { z } from 'zod';
import { fuelStations } from '../core/catalog.ts';
import { checkRule, plain, type Condition, type Rule } from '../core/rules.ts';
import { day } from './fields.ts';

/** Eine Regel in festen Feldern. Ein starkes Modell füllt sie aus dem Gespräch, gespeichert wird erst nach dem Ja des Nutzers. */
export const ruleFields = z.object({
  art: z.enum(['kategorie', 'vorlegen', 'frist', 'ueberweisung_vorbereiten', 'nie_ueberweisen']).describe('kategorie: Belege so buchen. vorlegen: nie selbst buchen, immer zeigen. frist: jeden Monat muss bis zu einem Tag bezahlt sein'),
  satz: z.string().describe('Die Regel als ganzer Satz, möglichst in den Worten des Nutzers'),
  titel: z.string().describe('Zwei bis vier Wörter'),
  lieferanten: z.array(z.string()).describe('Firmen oder Ämter, auf die sie passt. Einer davon genügt'),
  tankstellen: z.boolean().describe('Gilt für alle Tankstellen'),
  woerter: z.array(z.string()).describe('Nur wenn die Regel nicht für alles von diesem Lieferanten gilt: Waren oder Leistungen auf dem Beleg, als kurzes Grundwort. „Mehl“ passt auch auf „Weizenmehl“, nicht auf „Mehlsilo“. Sonst leer'),
  abEuro: z.number().nullable().describe('Ab diesem Betrag, er selbst zählt mit'),
  bisEuro: z.number().nullable().describe('Bis zu diesem Betrag, er selbst zählt mit. „Unter 10 €“ ist 9.99'),
  vorTag: day.nullable().describe('Nur bei art vorlegen: alle Belege, die älter sind als dieser Tag, etwa weil bis dahin die Kanzlei gebucht hat'),
  kategorie: z.string().describe('Nur bei art kategorie, genau wie in Lexware, sonst leer. Privates heißt „privat“'),
  ohneRueckfrage: z.boolean().describe('Nur bei art kategorie: true, wenn der Nutzer ausdrücklich will, dass du künftig nicht mehr fragst, etwa „von allein“. „Immer“ allein genügt nicht'),
  tagImMonat: z.int().nullable().describe('Nur bei art frist'),
  verwendungszweck: z.string().describe('Nur bei ueberweisung_vorbereiten, sonst leer. Platzhalter wie {Monat}, {Jahr}, {Belegnummer} sind erlaubt'),
  ersetzt: z.string().describe('Wortlaut der vorhandenen Regel, an deren Stelle diese tritt, sonst leer'),
  iban: z.string().describe('Nur wenn der Nutzer sie nennt, sonst leer'),
});
export type RuleFields = z.infer<typeof ruleFields>;

const cents = (amount: number) => Math.round(amount * 100);

/** Baut die Regel. Was nicht aufgeht, wirft einen Satz, mit dem das Modell weiterkommt. */
export function ruleFrom(f: RuleFields, categories: string[]): Rule {
  const base = { name: f.titel.trim() || f.satz.trim().slice(0, 40), text: f.satz };
  if (f.art === 'frist') return checkRule({ type: 'expect', ...base, payees: f.lieferanten, dueDay: f.tagImMonat });
  const suppliers = [...f.lieferanten, ...(f.tankstellen ? fuelStations : [])], when: Condition = {
    ...(suppliers.length > 0 ? { suppliers } : {}), ...(f.woerter.length > 0 ? { words: f.woerter } : {}),
    ...(f.abEuro === null ? {} : { fromCents: cents(f.abEuro) }), ...(f.bisEuro === null ? {} : { toCents: cents(f.bisEuro) }),
  };
  if (f.art === 'vorlegen') return checkRule({ type: 'ask', ...base, when: { ...when, ...(f.vorTag ? { before: f.vorTag } : {}) } });
  if (f.vorTag) throw new Error('Einen Tag kennt nur art vorlegen.');
  if (f.art === 'nie_ueberweisen') return checkRule({ type: 'transfer', ...base, when, prepare: 'never' });
  if (f.art === 'ueberweisung_vorbereiten') return checkRule({ type: 'transfer', ...base, when, prepare: 'always', ...(f.verwendungszweck.trim() ? { purpose: f.verwendungszweck } : {}), ...(f.iban.trim() ? { iban: f.iban } : {}) });
  const wanted = plain(f.kategorie), named = (name: string) => categories.find((c) => plain(c) === name);
  // „Privat“ ist in Lexware auch eine Überschrift über mehreren Kategorien. Gemeint ist die Entnahme.
  const category = (/^privat(entnahmen?)?$/.test(wanted) ? named('privatentnahmen') : undefined) ?? named(wanted) ?? (wanted.startsWith('privatentnahme') ? named('privat') : undefined);
  if (!category) throw new Error(`Die Kategorie „${f.kategorie}“ gibt es in Lexware nicht. Nimm eine davon: ${categories.join('; ')}`);
  return checkRule({ type: 'book', ...base, when, category, autonomous: f.ohneRueckfrage });
}
