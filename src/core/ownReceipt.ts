import { german } from './day.ts';
import { euro } from './decide.ts';
import { mealNumber, mealSpan, mealSums, type Meals } from './mealAllowance.ts';

/** Eine Ausgabe, zu der es keinen Beleg gibt. Der Nutzer schreibt selbst auf, was war. Bei der Verpflegungspauschale ist `what` der Ort und `why` der Anlass. */
export interface OwnReceipt { /** JJJJ-MM-TT */ date: string; cents: number; what: string; /** Wer das Geld bekam. */ payee: string; /** Warum es keinen Beleg gibt. */ why: string; meals?: Meals }

export const ownNumber = ({ date, meals }: Pick<OwnReceipt, 'date' | 'meals'>, n: number) => (meals ? mealNumber(meals.days) : `EIGEN-${date}${n > 1 ? `-${n}` : ''}`);

/** Steht in Lexware als Beschreibung am Beleg, höchstens 255 Zeichen. Daran erkennt Belegritter denselben Eigenbeleg wieder. */
export const describeOwn = ({ what, payee, why, meals }: OwnReceipt): string => (meals ? `Verpflegungspauschale ${mealSpan(meals.days)}, ${meals.away}: ${what}. Anlass: ${why}` : `Eigenbeleg: ${what}, ${payee}. Kein Beleg, weil: ${why}`).slice(0, 255).trim();

export const ownPaper = (own: OwnReceipt, number: string, company: string, today: string): string[] => (own.meals ? [
  company, '', 'Eigenbeleg: Verpflegungspauschale', '', `Belegnummer: ${number}`, `Ort: ${own.what}`, `Anlass: ${own.why}`, `Abwesend: ${own.meals.away}`, '',
  ...own.meals.days.map((d) => `${german(d.date)}: ${euro(d.cents)}`), '', `${mealSums(own.meals.days).join(', ')}, zusammen ${euro(own.cents)}`, '', `Ausgestellt am ${german(today)}`,
] : [
  company, '', 'Eigenbeleg', '', `Belegnummer: ${number}`, `Datum der Ausgabe: ${german(own.date)}`, `Empfänger: ${own.payee}`, `Wofür: ${own.what}`, `Betrag: ${euro(own.cents)}`, `Warum es keinen Beleg gibt: ${own.why}`, '',
  `Ausgestellt am ${german(today)}`,
]);
