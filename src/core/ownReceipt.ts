import { german } from './day.ts';
import { euro } from './decide.ts';

/** Eine Ausgabe, zu der es keinen Beleg gibt. Der Nutzer schreibt selbst auf, was war. */
export interface OwnReceipt { /** JJJJ-MM-TT */ date: string; cents: number; what: string; /** Wer das Geld bekam. */ payee: string; /** Warum es keinen Beleg gibt. */ why: string }

export const ownNumber = (date: string, n: number) => `EIGEN-${date}${n > 1 ? `-${n}` : ''}`;

/** Steht in Lexware als Beschreibung am Beleg, höchstens 255 Zeichen. Daran erkennt Belegritter denselben Eigenbeleg wieder. */
export const describeOwn = ({ what, payee, why }: OwnReceipt): string => `Eigenbeleg: ${what}, ${payee}. Kein Beleg, weil: ${why}`.slice(0, 255).trim();

export const ownPaper = (own: OwnReceipt, number: string, company: string, today: string): string[] => [
  company, '', 'Eigenbeleg', '', `Belegnummer: ${number}`, `Datum der Ausgabe: ${german(own.date)}`, `Empfänger: ${own.payee}`, `Wofür: ${own.what}`, `Betrag: ${euro(own.cents)}`, `Warum es keinen Beleg gibt: ${own.why}`, '',
  `Ausgestellt am ${german(today)}`,
];
