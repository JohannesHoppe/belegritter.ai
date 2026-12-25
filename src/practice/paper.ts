import { german } from '../core/day.ts';
import { euro } from '../core/decide.ts';

export interface Paper { supplier: string; address: string; iban: string; number: string; /** JJJJ-MM-TT */ date: string; positions: { text: string; netCents: number; taxPercent: number }[]; note?: string }

export const company = 'Elektro Ritterberg';

/** Steuer je Satz auf die Summe gerechnet, wie auf Rechnungen üblich. */
const taxes = ({ positions }: Paper) => [...new Set(positions.map((p) => p.taxPercent))].map((rate) => ({ rate, cents: Math.round(positions.filter((p) => p.taxPercent === rate).reduce((s, p) => s + p.netCents, 0) * rate / 100) }));
const net = ({ positions }: Paper) => positions.reduce((s, p) => s + p.netCents, 0);
export const gross = (paper: Paper) => net(paper) + taxes(paper).reduce((s, t) => s + t.cents, 0);

export const lines = (paper: Paper): string[] => [
  paper.supplier, paper.address, '', company, 'Burgweg 1', '12345 Musterstadt', '', 'Rechnung', `Rechnungsnummer: ${paper.number}`, `Datum: ${german(paper.date)}`, '',
  ...paper.positions.map((p) => `${p.text}   ${p.taxPercent} %   ${euro(p.netCents)}`), `Summe netto ${euro(net(paper))}`,
  ...taxes(paper).map((t) => `Umsatzsteuer ${t.rate} % ${euro(t.cents)}`), `Gesamtbetrag brutto ${euro(gross(paper))}`, '',
  `Zahlbar innerhalb von 14 Tagen auf IBAN ${paper.iban}`, ...(paper.note ? [paper.note] : []), '', 'Erfundener Beleg aus dem Übungsbetrieb',
];
