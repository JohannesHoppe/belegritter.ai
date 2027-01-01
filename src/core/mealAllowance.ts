import { german } from './day.ts';
import { euro } from './decide.ts';
import { shiftDay } from './period.ts';

/** Ein Tag oder eine Reise, für die es statt der Essensbelege eine Pauschale gibt (§ 9 Abs. 4a EStG). */
export interface MealFacts { /** JJJJ-MM-TT */ from: string; to: string; /** Mit Übernachtung zählen An- und Abreisetag auch ohne acht Stunden. */ nights: boolean; /** HH:MM, als er Wohnung und Betrieb verließ. */ left?: string; back?: string; /** Nur, wenn der Nutzer keine Uhrzeiten nennt. */ hours?: number; place: string; why: string }
export interface MealDay { date: string; cents: number }
/** So steht es auf dem Eigenbeleg. */
export interface Meals { days: MealDay[]; away: string }

export const mealCategory = 'Verpflegungsmehraufwendungen';
const part = 1400, full = 2800, minHours = 8, maxDays = 92;

/** Warum es die Pauschale hier nicht gibt oder der Nutzer sie nicht so buchen kann. */
export const noMeals = {
  abroad: 'Im Ausland gelten je Land andere Beträge, und die kenne ich nicht. Die Liste gibt es beim Bundesfinanzministerium. Frag im Zweifel deinen Steuerberater.',
  staff: 'Ich buche hier nur deine eigene Verpflegung. Was Mitarbeiter bekommen, gehört in die Lohnabrechnung. Frag dazu bitte deinen Steuerberater.',
  company: 'Bei einer Gesellschaft wie der GmbH erstattet die Firma dir die Pauschale. Wie das gebucht wird, klär bitte mit deinem Steuerberater.',
} as const;

const minutes = (time: string) => { const [h, m] = time.split(':').map(Number); return h! * 60 + m!; };

/** Rechnet die Pauschale Tag für Tag aus. `lack`: Dafür fehlt eine Angabe. `no`: Dafür gibt es keine. */
export function mealDays({ from, to, nights, left, back, hours }: MealFacts): { days: MealDay[] } | { lack: string } | { no: string } {
  if (to < from) return { lack: 'Der letzte Tag liegt vor dem ersten. Von wann bis wann warst du weg?' };
  if (from.slice(0, 4) !== to.slice(0, 4)) return { no: 'Die Reise geht über den Jahreswechsel. Welcher Teil in welches Jahr gehört, klär bitte mit deinem Steuerberater.' };
  if (nights) {
    if (from === to) return { lack: 'Mit Übernachtung brauche ich auch den Tag, an dem du zurückkamst. Wann war das?' };
    const days: MealDay[] = [];
    for (let date = from; date <= to; date = shiftDay(date, 1)) days.push({ date, cents: date === from || date === to ? part : full });
    // Nach drei Monaten am selben Ort endet die Pauschale. Ob es ein Ort war, weiß nur der Nutzer.
    return days.length > maxDays ? { no: 'Am selben Ort gibt es die Pauschale höchstens drei Monate lang. Klär eine so lange Reise bitte mit deinem Steuerberater.' } : { days };
  }
  if (to > shiftDay(from, 1)) return { lack: 'Warst du mehrere Tage unterwegs und jede Nacht zu Hause? Dann sag mir die Tage bitte einzeln, mit den Uhrzeiten.' };
  const timed = left !== undefined && back !== undefined;
  if (from !== to && !timed) return { lack: 'Um wie viel Uhr bist du los, und wann warst du zurück?' };
  if (!timed && hours === undefined) return { lack: 'Wie lange warst du von zu Hause und deinem Betrieb weg? Am besten mit Uhrzeiten, etwa von 7:30 bis 18 Uhr.' };
  // Über Mitternacht zählt beides zusammen, und zwar an dem Tag, auf den mehr davon fällt.
  const first = timed ? (from === to ? minutes(back) : 24 * 60) - minutes(left) : hours! * 60, second = timed && from !== to ? minutes(back) : 0;
  if (first <= 0) return { lack: 'Die Uhrzeiten passen nicht zusammen. Wann bist du los, und wann warst du zurück?' };
  if (first + second <= minHours * 60) return { no: 'Die Pauschale gibt es erst, wenn du mehr als 8 Stunden von Wohnung und Betrieb weg warst.' };
  return { days: [{ date: second > first ? to : from, cents: part }] };
}

export const awayText = ({ nights, left, back, hours }: MealFacts): string => (nights ? 'mit Übernachtung' : left !== undefined && back !== undefined ? `${left} bis ${back} Uhr` : `${String(hours).replace('.', ',')} Stunden`);
export const mealCents = (days: MealDay[]) => days.reduce((sum, d) => sum + d.cents, 0);
export const mealSpan = (days: MealDay[]) => (days.length === 1 ? german(days[0]!.date) : `${german(days[0]!.date)} bis ${german(days.at(-1)!.date)}`);

/** Die Nummer trägt alle Tage, damit keiner zweimal zählt. */
export const mealNumber = (days: MealDay[]) => `VERPFLEGUNG-${days[0]!.date}${days.length > 1 ? `-BIS-${days.at(-1)!.date}` : ''}`;
export function coversDays(number: string | undefined, days: MealDay[]): boolean {
  const [, from, to = from] = /^VERPFLEGUNG-(\d{4}-\d\d-\d\d)(?:-BIS-(\d{4}-\d\d-\d\d))?$/.exec(number ?? '') ?? [];
  return from !== undefined && days.some(({ date }) => date >= from && date <= to!);
}

/** Wie sich der Betrag zusammensetzt, etwa „2 Tage zu je 14,00 €“. */
export const mealSums = (days: MealDay[]): string[] => [part, full].flatMap((cents) => { const n = days.filter((d) => d.cents === cents).length; return n === 0 ? [] : [`${n === 1 ? '1 Tag' : `${n} Tage`} zu je ${euro(cents)}`]; });
