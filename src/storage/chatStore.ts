import type { DatabaseSync } from 'node:sqlite';
import type { Known } from '../core/aliases.ts';
import { mainMigrations, openDatabase } from './database.ts';

/** Was eine Nachricht mindestens hat. Alles Weitere bewahrt der Speicher unverändert auf. */
export interface Stored { text: string; items?: string[]; state?: string }
/** `after`: die Nachricht, nach der es geschah. `shown`: die Nachrichten, die dabei entstanden. */
export interface Round { after: number; steps: unknown[]; shown: number[] }
/** Ein Auftrag mit mehreren Schritten, in den Worten des Nutzers und mit dem, was davon schon erledigt ist. */
export interface Plan { day: string; said: string; steps: { text: string; done: boolean }[] }
interface Row { id: number; at: string; content: string; state: string | null }

/** Das ganze Gespräch, das älteste zuerst. `Task` ist, was nach einem Ja geschieht, und übersteht einen Neustart. */
export class ChatStore<Message extends Stored, Task> {
  readonly #db: DatabaseSync;
  readonly #now: () => Date;

  constructor(path: string, now: () => Date = () => new Date()) {
    this.#now = now;
    this.#db = openDatabase(path, mainMigrations);
  }

  /** `goesOn`: Nach der Antwort macht der Assistent mit seinem Auftrag weiter, auch nach einem Neustart. */
  add(message: Message, task?: Task, goesOn = false): number {
    const { state, ...content } = message;
    return Number(this.#db.prepare('INSERT INTO chat (at, content, words, state, task, goes_on) VALUES (?, ?, ?, ?, ?, ?)')
      .run(this.#now().toISOString(), JSON.stringify(content), words(message), state ?? null, task === undefined ? null : JSON.stringify(task), goesOn ? 1 : 0).lastInsertRowid);
  }

  /** Setzt an die Stelle der Ankündigung, was daraus wurde. */
  replace(id: number, message: Message): void {
    const { state, ...content } = message;
    this.#db.prepare('UPDATE chat SET content = ?, words = ?, state = ? WHERE id = ?').run(JSON.stringify(content), words(message), state ?? null, id);
  }

  remove(id: number): void { this.#db.prepare('DELETE FROM chat WHERE id = ?').run(id); }

  /** Nimmt eine Antwort genau einmal an. Ohne Ergebnis war die Nachricht schon beantwortet. */
  settle(id: number, answer: boolean | 'withdrawn'): Task | undefined {
    const row = this.#db.prepare("UPDATE chat SET state = ? WHERE id = ? AND state = 'waiting' RETURNING task").get(answer === 'withdrawn' ? answer : answer ? 'accepted' : 'declined', id) as { task: string } | undefined;
    return row && JSON.parse(row.task) as Task;
  }

  /** Was nach einem Ja geschähe, solange die Frage offen ist. */
  task(id: number): Task | undefined {
    const row = this.#db.prepare("SELECT task FROM chat WHERE id = ? AND state = 'waiting'").get(id) as { task: string } | undefined;
    return row && JSON.parse(row.task) as Task;
  }

  goesOn(id: number): boolean { return this.#db.prepare('SELECT 1 FROM chat WHERE id = ? AND goes_on = 1').get(id) !== undefined; }

  /** Hält fest, was der Assistent nach einer Nachricht nachsah und tat. Es sind Texte des Modells und Ergebnisse, wie sie zwischen beiden hin- und hergingen. */
  keepRound(round: Round): void {
    this.#db.prepare('INSERT INTO rounds VALUES (?, ?, ?) ON CONFLICT (after) DO UPDATE SET steps = excluded.steps, shown = excluded.shown').run(round.after, JSON.stringify(round.steps), JSON.stringify(round.shown));
  }

  /** Die letzten Runden ab einer Nachricht, die älteste zuerst. */
  rounds(from: number, limit: number): Round[] {
    const rows = this.#db.prepare('SELECT after, steps, shown FROM rounds WHERE after >= ? ORDER BY after DESC LIMIT ?').all(from, limit) as unknown as { after: number; steps: string; shown: string }[];
    return rows.reverse().map(({ after, steps, shown }) => ({ after, steps: JSON.parse(steps) as unknown[], shown: JSON.parse(shown) as number[] }));
  }

  /** Personen, die im Gespräch vorkamen. Es geht nach einem Neustart noch einmal an das Modell, auch wenn ihre Zahlungen und Belege dann nicht geladen sind. */
  get people(): Known[] { return (this.#db.prepare('SELECT name, also FROM people').all() as { name: string; also: string }[]).map(({ name, also }) => ({ name, also: JSON.parse(also) as string[] })); }
  set people(people: readonly Known[]) {
    const add = this.#db.prepare('INSERT INTO people VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET also = excluded.also');
    for (const { name, also = [] } of people) add.run(name, JSON.stringify(also));
  }

  get plan(): Plan | undefined {
    const row = this.#db.prepare('SELECT day, said, steps FROM plan').get() as { day: string; said: string; steps: string } | undefined;
    return row && { day: row.day, said: row.said, steps: JSON.parse(row.steps) as Plan['steps'] };
  }
  /** Es gibt immer nur einen. Ist alles erledigt, braucht ihn niemand mehr. */
  set plan(plan: Plan | undefined) {
    if (!plan || plan.steps.every((s) => s.done)) this.#db.exec('DELETE FROM plan');
    else this.#db.prepare('INSERT INTO plan VALUES (1, ?, ?, ?) ON CONFLICT (one) DO UPDATE SET day = excluded.day, said = excluded.said, steps = excluded.steps').run(plan.day, plan.said, JSON.stringify(plan.steps));
  }

  /** Alles, was auf ein Ja oder Nein wartet, das älteste zuerst. */
  waiting(): (Message & { id: number; at: string })[] {
    const rows = this.#db.prepare("SELECT id, at, content, state FROM chat WHERE state = 'waiting' ORDER BY id").all() as unknown as Row[];
    return rows.map(({ id, at, content, state }) => ({ ...JSON.parse(content) as Message, id, at, state: state! }));
  }

  /** Nach einem Neustart läuft nichts mehr. Das soll im Gespräch auch so dastehen. */
  interruptRunning(): void { this.#db.exec("UPDATE chat SET state = 'interrupted' WHERE state = 'running'"); }

  list({ before, search = '', limit }: { before?: number; search?: string; limit: number }): (Message & { id: number; at: string })[] {
    const rows = this.#db.prepare('SELECT id, at, content, state FROM chat WHERE id < ? AND instr(words, ?) > 0 ORDER BY id DESC LIMIT ?').all(before ?? Number.MAX_SAFE_INTEGER, search.toLocaleLowerCase('de'), limit) as unknown as Row[];
    return rows.reverse().map(({ id, at, content, state }) => ({ ...JSON.parse(content) as Message, id, at, ...(state === null ? {} : { state }) }));
  }

  /** Wie viele Nachrichten und Runden es gibt. */
  counts(): { messages: number; rounds: number } { return this.#db.prepare('SELECT (SELECT count(*) FROM chat) AS messages, (SELECT count(*) FROM rounds) AS rounds').get() as unknown as { messages: number; rounds: number }; }

  close(): void { this.#db.close(); }
}

const words = ({ text, items = [] }: Stored) => [text, ...items].join('\n').toLocaleLowerCase('de');
