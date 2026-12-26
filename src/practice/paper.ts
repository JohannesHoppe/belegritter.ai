import { german } from '../core/day.ts';
import { euro } from '../core/decide.ts';

export interface Paper { supplier: string; address: string; iban: string; number: string; /** JJJJ-MM-TT */ date: string; positions: { text: string; netCents: number; taxPercent: number }[]; note?: string; /** Eine englische Rechnung in Dollar, ohne Umsatzsteuer. Die Beträge der Posten sind dann Cent dieser Währung. */ currency?: 'USD' }

/** An wen die Belege gerichtet sind. */
export interface Recipient { company: string; address: [street: string, city: string] }

/** Steuer je Satz auf die Summe gerechnet, wie auf Rechnungen üblich. */
const taxes = ({ positions }: Paper) => [...new Set(positions.map((p) => p.taxPercent))].map((rate) => ({ rate, cents: Math.round(positions.filter((p) => p.taxPercent === rate).reduce((s, p) => s + p.netCents, 0) * rate / 100) }));
const net = ({ positions }: Paper) => positions.reduce((s, p) => s + p.netCents, 0);
export const taxCents = (paper: Paper) => taxes(paper).reduce((s, t) => s + t.cents, 0);
export const gross = (paper: Paper) => net(paper) + taxCents(paper);
/** Brutto und Steuer je Satz. */
export const byRate = (paper: Paper) => taxes(paper).map(({ rate, cents }) => ({ rate, taxCents: cents, grossCents: cents + paper.positions.filter((p) => p.taxPercent === rate).reduce((s, p) => s + p.netCents, 0) }));

const dollars = (cents: number) => `$${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2 }).format(cents / 100)}`;
const inDollars = (paper: Paper, { company, address }: Recipient): string[] => [
  paper.supplier, paper.address, '', company, ...address, '', 'Invoice', `Invoice number: ${paper.number}`, `Date of issue: ${new Date(`${paper.date}T12:00:00Z`).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' })}`, '',
  ...paper.positions.map((p) => `${p.text}   ${dollars(p.netCents)}`), `Total ${dollars(net(paper))}`, `Amount due ${dollars(net(paper))} USD`, '', ...(paper.note ? [paper.note] : []), '', 'Erfundener Beleg aus dem Übungsbetrieb',
];

export const lines = (paper: Paper, { company, address }: Recipient): string[] => paper.currency ? inDollars(paper, { company, address }) : [
  paper.supplier, paper.address, '', company, ...address, '', 'Rechnung', `Rechnungsnummer: ${paper.number}`, `Datum: ${german(paper.date)}`, '',
  ...paper.positions.map((p) => `${p.text}   ${p.taxPercent} %   ${euro(p.netCents)}`), `Summe netto ${euro(net(paper))}`,
  ...taxes(paper).map((t) => `Umsatzsteuer ${t.rate} % ${euro(t.cents)}`), `Gesamtbetrag brutto ${euro(gross(paper))}`, '',
  // Ohne Bankverbindung ist es eine Quittung.
  paper.iban ? `Zahlbar innerhalb von 14 Tagen auf IBAN ${paper.iban}` : 'Bezahlt mit Karte', ...(paper.note ? [paper.note] : []), '', 'Erfundener Beleg aus dem Übungsbetrieb',
];
