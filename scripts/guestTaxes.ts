import { writeFile } from 'node:fs/promises';
import type { GuestTax } from '../src/knowledge/guestTaxes.ts';

/**
 * Holt die Sätze für Kurtaxe und Bettensteuer und schreibt sie nach `src/knowledge/guestTaxes.json`: `npm run kurtaxe`, vor jeder neuen Version.
 * Belegritter selbst lädt nichts nach, sonst verriete der Abruf, wo der Nutzer unterwegs ist.
 */
const from = 'https://keyset.cloud/kurtaxe/v1/orte.json';

interface Said { text: string }
interface Child { underAge: number; cents: number; next?: { cents: number } }
interface Period { label: string; ranges: { from: string; to: string }[]; adult: { cents: number; next?: { cents: number } }; children?: Child[] }
interface Change extends Said { from: string }
interface Levy { name: string; counting: { countsDepartureDay: boolean }; periods?: Period[]; zones?: { label: string; area?: Said; periods: Period[] }[]; area?: Said; maxNights?: Said | null; family?: Said; stayCap?: Said; oneNight?: Said; reduced?: { label: string; percentOff?: number }[]; exemptions?: Said[]; remarks?: Said[]; hostDuty?: Said; change?: Change; newRules?: Change }
interface Lodging { name: string; rate: { percent?: number; cents?: number; perPerson?: boolean; next?: { percent?: number; cents?: number } } | null; tiers?: { label?: string; overCents?: number; upToCents?: number | null; cents?: number; percent?: number }[]; beyond?: Said; basis?: Said; maxNights?: Said | null; maxMonths?: Said | null; exemptions?: Said[]; remarks?: Said[]; hostDuty?: Said; change?: Change; startsOn?: Change }
interface Place { name: string; short: string; districts?: string[]; state: string; district: string; levy: Levy | null; lodgingTax: Lodging | null; noLevy?: Said; checked: { on: string } }

const euro = (cents: number) => `${(cents / 100).toFixed(2).replace('.', ',')} €`, percent = (n: number) => `${String(n).replace('.', ',')} %`;
const day = (d: string) => d.split('-').reverse().join('.'), short = (d: string) => `${day(d)}.`;
const texts = (...said: (Said | null | undefined)[]) => said.flatMap((s) => s?.text ?? []);
const changes = (...all: (Change | undefined)[]) => all.flatMap((c) => (c ? [`Ab ${day(c.from)}: ${c.text}`] : []));

function periodText({ label, ranges, adult, children = [] }: Period, change?: Change): string {
  const next = (to?: { cents: number }) => (to && change ? ` (ab ${day(change.from)}: ${euro(to.cents)})` : '');
  const whole = ranges.length === 1 && ranges[0]!.from === '01-01' && ranges[0]!.to === '12-31';
  return `${whole ? label : `${label} (${ranges.map((r) => `${short(r.from)} bis ${short(r.to)}`).join(', ')})`}: ${euro(adult.cents)}${next(adult.next)} je Person und Tag${children.map((c) => `, unter ${c.underAge} Jahren ${c.cents === 0 ? 'frei' : euro(c.cents)}${next(c.next)}`).join('')}`;
}

type Tax = Omit<GuestTax, 'place' | 'also' | 'state' | 'checked'>;

function levyOf(l: Levy): Tax {
  return {
    name: l.name, kind: 'Kurtaxe',
    rates: [...(l.periods ?? []).map((p) => periodText(p, l.change)), ...(l.zones ?? []).flatMap((z) => z.periods.map((p) => `${z.label}, ${periodText(p, l.change)}${z.area ? `. ${z.area.text}` : ''}`)), `An- und Abreisetag zählen ${l.counting.countsDepartureDay ? 'als zwei Tage' : 'zusammen als ein Tag'}.`],
    free: [...texts(...(l.exemptions ?? [])), ...(l.reduced ?? []).map((r) => `Ermäßigt: ${r.label}${r.percentOff ? `, ${percent(r.percentOff)} weniger` : ''}`)],
    notes: [...texts(l.area, l.maxNights, l.family, l.stayCap, l.oneNight, ...(l.remarks ?? [])), ...changes(l.change, l.newRules)],
    ...(l.hostDuty ? { host: l.hostDuty.text } : {}),
  };
}

function lodgingOf(l: Lodging): Tax {
  const amount = (r: { percent?: number; cents?: number }) => (r.percent !== undefined ? percent(r.percent) : euro(r.cents ?? 0));
  const { rate } = l;
  return {
    name: l.name, kind: 'Bettensteuer',
    rates: [
      ...(rate ? [`${amount(rate)}${rate.percent === undefined ? ` je ${rate.perPerson ? 'Person und ' : ''}Nacht` : ''}${rate.next && l.change ? ` (ab ${day(l.change.from)}: ${amount(rate.next)})` : ''}`] : []),
      ...(l.tiers ?? []).map((t) => `${t.label ?? `${t.overCents ? `über ${euro(t.overCents)} ` : ''}${t.upToCents ? `bis ${euro(t.upToCents)}` : ''}`.trim()}: ${amount(t)}`), ...texts(l.beyond, l.basis),
    ],
    free: texts(...(l.exemptions ?? [])), notes: [...texts(l.maxNights, l.maxMonths, ...(l.remarks ?? [])), ...changes(l.startsOn, l.change)],
    ...(l.hostDuty ? { host: l.hostDuty.text } : {}),
  };
}

/** Städte, die in den Daten oben fehlen, aus https://www.steuerzahler.de/fileadmin/user_upload/Kommunaldatenbank/2026/Bettensteuer/Anhang_-_Bettensteuer.pdf, gelesen am 28.12.2026. Wer befreit ist und wer die Steuer schuldet, steht dort nicht. */
const gross = 'vom Übernachtungspreis mit Umsatzsteuer', net = 'vom Übernachtungspreis ohne Umsatzsteuer', each = 'je Person und Nacht';
const others: [place: string, state: string, name: string, rate: string][] = [
  ['Bergisch Gladbach', 'Nordrhein-Westfalen', 'Beherbergungssteuer', `5 % ${gross}`], ['Essen', 'Nordrhein-Westfalen', 'Beherbergungssteuer', `5 % ${gross}`], ['Herne', 'Nordrhein-Westfalen', 'Beherbergungssteuer', `5 % ${gross}`],
  ['Kleve', 'Nordrhein-Westfalen', 'Beherbergungssteuer', `5 % ${gross}`], ['Wuppertal', 'Nordrhein-Westfalen', 'Infrastrukturförderabgabe', `5 % ${gross}`], ['Paderborn', 'Nordrhein-Westfalen', 'Beherbergungssteuer', `3 % ${gross}`],
  ['Langenhagen', 'Niedersachsen', 'Beherbergungssteuer', `5 % ${net}`], ['Hameln', 'Niedersachsen', 'Übernachtungssteuer', `4 % ${gross}`], ['Hildesheim', 'Niedersachsen', 'Beherbergungssteuer', `4 % ${gross}`],
  ['Lüneburg', 'Niedersachsen', 'Beherbergungssteuer', `4 % ${gross}`], ['Osnabrück', 'Niedersachsen', 'Beherbergungssteuer', `3,5 % ${gross}`],
  ['Hannover', 'Niedersachsen', 'Beherbergungssteuer', 'Je Tag nach dem Übernachtungspreis mit Umsatzsteuer: bis 25 € nichts, bis 50 € 3 €, bis 100 € 4 €, je weitere 50 € 1 € mehr, über 450 € 12 €'],
  ['Rüsselsheim am Main', 'Hessen', 'Übernachtungsteuer', `5 % ${net}`],
  ['Ludwigshafen am Rhein', 'Rheinland-Pfalz', 'Übernachtungssteuer', `5 % ${net}`], ['Mannheim', 'Baden-Württemberg', 'Beherbergungssteuer', `4,5 % ${net}`], ['Offenburg', 'Baden-Württemberg', 'Übernachtungssteuer', `3,50 € ${each}`],
  ['Ludwigsburg', 'Baden-Württemberg', 'Übernachtungssteuer', `2,00 € ${each}`], ['Ravensburg', 'Baden-Württemberg', 'City Tax', `2,00 € ${each}`], ['Tübingen', 'Baden-Württemberg', 'Übernachtungssteuer', `2,00 € ${each}`],
  ['Halle (Saale)', 'Sachsen-Anhalt', 'Beherbergungssteuer', `4 % ${gross}`], ['Saarbrücken', 'Saarland', 'Beherbergungssteuer', `3,5 % ${gross}`],
  ['Gera', 'Thüringen', 'Übernachtungssteuer', 'Je Tag nach dem Übernachtungspreis mit Umsatzsteuer: unter 40 € 1 €, ab 40 € 1,50 €, ab 80 € 2 €'],
];

/** In derselben Liste, aber keine Steuer: Den Tourismusbeitrag erlaubt § 13 des hessischen Gesetzes über kommunale Abgaben zusammen mit dem Kurbeitrag, und schuldig ist ihn der Gast. */
const tourism = ['Frankfurt am Main', 'Marburg', 'Offenbach am Main'];

const answer = await fetch(from, { signal: AbortSignal.timeout(60_000) });
if (!answer.ok) throw new Error(`${from} antwortet mit ${answer.status}.`);
const { places } = await answer.json() as { places: Place[] };
// Schrumpft die Liste stark, stimmt dort etwas nicht. Dann bleibt es bei der bisherigen.
if (!(places.length >= 340)) throw new Error(`Nur ${places.length} Orte, das kann nicht stimmen.`);
const listed = places.flatMap((p): GuestTax[] => {
  const base = { place: p.short, ...(p.districts ? { also: p.districts } : {}), state: p.state, checked: p.checked.on };
  const taxes = [...(p.levy ? [levyOf(p.levy)] : []), ...(p.lodgingTax ? [lodgingOf(p.lodgingTax)] : [])];
  return taxes.length > 0 ? taxes.map((t) => ({ ...base, ...t })) : p.noLevy ? [{ ...base, kind: 'keine', rates: [], notes: [p.noLevy.text] }] : [];
});
const known = new Set(places.filter((p) => p.lodgingTax).map((p) => p.short));
const added = [...others.filter(([place]) => !known.has(place)).map(([place, state, name, rate]): GuestTax => ({ place, state, checked: '2026-12-28', kind: 'Bettensteuer', name, rates: [rate], notes: ['Wer befreit ist und wer die Steuer schuldet, steht in der Satzung der Stadt.'], source: 'steuerzahler' })),
  ...tourism.filter((place) => !places.some((p) => p.short === place && p.levy)).map((place): GuestTax => ({ place, state: 'Hessen', checked: '2026-12-28', kind: 'Kurtaxe', name: 'Tourismusbeitrag', rates: [`2,00 € ${each}`], notes: ['Wer befreit ist, steht in der Satzung der Stadt.'], host: 'Den Beitrag schuldet der Gast. Der Vermieter zieht ihn für die Stadt ein, wenn die Satzung das verlangt.', source: 'steuerzahler' }))];
const clean = (t: GuestTax) => JSON.stringify(Object.fromEntries(Object.entries(t).filter(([, v]) => !Array.isArray(v) || v.length > 0 || v === t.rates))).replace(/\s*[\u2013\u2014]\s*/g, ' bis ').replaceAll('\u00b7', ',');
await writeFile(new URL('../src/knowledge/guestTaxes.json', import.meta.url), `[\n${[...listed, ...added].sort((a, b) => a.place.localeCompare(b.place, 'de')).map(clean).join(',\n')}\n]\n`);
console.log(`${new Set([...listed, ...added].map((t) => t.place)).size} Orte, davon ${added.length} ergänzt. ${[...listed, ...added].filter((t) => t.kind === 'Kurtaxe').length}-mal Kurtaxe, ${[...listed, ...added].filter((t) => t.kind === 'Bettensteuer').length}-mal Bettensteuer.`);
