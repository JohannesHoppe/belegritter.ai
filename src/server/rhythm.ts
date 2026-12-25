import { dayOf } from '../core/day.ts';
import { euro } from '../core/decide.ts';
import { morningLines } from '../core/morning.ts';
import { count } from '../core/words.ts';
import type { RhythmStore } from '../storage/rhythmStore.ts';
import type { Chat } from './chat.ts';
import type { Live } from './live.ts';
import type { Workbench } from './workbench.ts';

export interface RhythmTools {
  store: RhythmStore;
  /** Fehlt, solange Belegritter nicht mit Lexware verbunden ist, und im Übungsbetrieb. */
  workbench: () => Pick<Workbench, 'round' | 'overview' | 'reports' | 'log'> | undefined;
  chat: Pick<Chat, 'tell'>;
  live: Pick<Live, 'busy'>;
  everyMs: number;
  now?: () => Date;
}

/** Vorher schläft der Nutzer vermutlich noch. Eine Meldung um Mitternacht wäre beim Aufstehen schon alt. */
const morningHour = 6;
const berlinHour = (at: Date) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' }).format(at));

/** Lässt Belegritter regelmäßig von sich aus nachsehen. Er darf dabei nie mehr als sonst und meldet sich nur, wenn es etwas zu sagen gibt. */
export class Rhythm {
  readonly #tools: RhythmTools;
  readonly #now: () => Date;
  #timer: NodeJS.Timeout | undefined;
  #running = false;
  #lastProblem = '';

  constructor(tools: RhythmTools) {
    this.#tools = tools;
    this.#now = tools.now ?? (() => new Date());
  }

  /** Sieht jede Minute nach, ob eine Runde fällig ist. So holt er nach, was im Ruhezustand des Rechners ausfiel. */
  start(): void { this.#timer = setInterval(() => { void this.tick(); }, 60_000); }
  stop(): void { clearInterval(this.#timer); }

  async tick(): Promise<void> {
    const { store, live, everyMs } = this.#tools;
    const workbench = this.#tools.workbench();
    const now = this.#now(), since = now.getTime() - Date.parse(store.lastRound ?? '');
    // Was der Nutzer gerade tut, geht vor. Ist die Uhr zurückgestellt, zählt die letzte Runde nicht.
    if (!workbench || this.#running || live.busy || (since >= 0 && since < everyMs)) return;
    this.#running = true;
    store.beginRound(now.toISOString());
    try {
      const { ok, stopped, text, asked } = await workbench.round();
      if (stopped) return;
      const problem = ok ? '' : text;
      // Dasselbe Problem jede Stunde zu melden, hilft niemandem.
      if (problem !== '' && problem !== this.#lastProblem) this.#tools.chat.tell({ text: `Ich wollte gerade nach neuen Belegen sehen, aber es ging nicht: ${problem}`, state: 'failed' });
      this.#lastProblem = problem;
      if (!ok || this.#report(workbench, now)) return;
      if (asked > 0) this.#tools.chat.tell({ text: `Beim Nachsehen ${asked === 1 ? 'ist eine Rückfrage' : `sind ${asked} Rückfragen`} dazugekommen.`, page: 'questions' });
    } catch (error) {
      // Kam ihm der Nutzer im selben Augenblick zuvor, ist die nächste Runde früh genug.
      console.error(error);
    } finally {
      this.#running = false;
    }
  }

  /** Einmal am Tag, und nur, wenn sich seit der letzten Meldung etwas geändert hat. */
  #report(workbench: Pick<Workbench, 'overview' | 'reports' | 'log'>, now: Date): boolean {
    const { store, chat } = this.#tools, last = store.lastReport;
    if (berlinHour(now) < morningHour || (last && dayOf(last.at) === dayOf(now))) return false;
    const { open, missing } = workbench.overview();
    const overdue = workbench.reports().invoices.filter((i) => i.daysOverdue > 0);
    const booked = workbench.log().filter((e) => e.by === 'rule' && e.outcome === 'done' && e.receipt && (!last || e.at > last.at)).length;
    const items = morningLines({ booked, questions: open.questions, receipts: open.receipts, overdue: { count: overdue.length, text: euro(overdue.reduce((sum, i) => sum + i.openCents, 0)) }, missing: missing.map((m) => m.message) });
    const text = items.join('\n');
    store.reported(now.toISOString(), text);
    if (items.length === 0 || text === last?.text) return false;
    chat.tell({ text: 'Das ist heute offen:', items, page: open.questions > 0 ? 'questions' : 'overview' });
    return true;
  }
}
