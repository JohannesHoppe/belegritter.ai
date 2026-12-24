import { euro } from '../core/decide.ts';

export interface Paper { supplier: string; address: string; iban: string; number: string; /** JJJJ-MM-TT */ date: string; positions: { text: string; netCents: number; taxPercent: number }[]; note?: string }

export const company = 'Elektro Ritterberg';
export const german = (iso: string) => iso.split('-').reverse().join('.');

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

/** Ein kleines, echtes PDF mit Text. So geht ein Übungsbeleg denselben Weg wie jeder andere. */
export function toPdf(text: string[]): Uint8Array<ArrayBuffer> {
  // Das PDF ist in WinAnsi kodiert. Darin liegt nur das Eurozeichen anders als in Latin-1.
  const shown = text.map((l) => `(${l.replaceAll('\u00a0', ' ').replace(/[\\()]/g, '\\$&').replaceAll('€', '\\200')}) Tj T*`).join('\n');
  const stream = `BT /F1 12 Tf 18 TL 60 780 Td\n${shown}\nET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 5 0 R /Resources << /Font << /F1 4 0 R >> >> >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`,
  ];
  let file = '%PDF-1.4\n';
  const starts = objects.map((o, i) => { const at = file.length; file += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const table = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${starts.map((s) => `${String(s).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(file, 'latin1'));
}
